import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import { r2Primary, type RecoveryObject } from "../../lib/r2-recovery.js";
import { AppError } from "../../lib/AppError.js";
import type { Asset, Item } from "./workflow.js";

export const db = () => {
  const database = mongoose.connection.db;
  if (!database) throw AppError.unavailable();
  return database;
};
export const items = () => db().collection<Item>("content_items");
export type StoredAsset = Omit<Asset, "id"> & {
  library?: {title:string;category:"general"|"reference"|"product"|"logo"|"campaign";favorite:boolean;retain:boolean;revision:number};
  projectId: string;
  itemId: string;
  createdAt: Date;
  r2?: { key: string; bucket: string; endpoint: string };
  storage?: "r2";
  r2Recovery?: RecoveryObject;
  /**
   * Set on the finished video of a render that was dropped from its reel while its file is in remote storage: the file
   * and its recovery copy are kept, so every retained backup can still be restored, but the file is no longer served,
   * can no longer be attached or used, and is not counted in the content quota. Names the render it belongs to.
   */
  archivedRender?: { renderId: string; /** The value of the quota's note this mark was made under. Only that note's work may take the mark off. */ n: string; at: Date };
  /** When this file was last put on a draft. A file is not archived for a while after, so a save on its way is not undercut. */
  attachHeldAt?: Date;
};
export const assets = () => db().collection<StoredAsset>("content_assets");
export const bucket = () =>
  new mongoose.mongo.GridFSBucket(db(), { bucketName: "content_media" });
type Gate = { _id: string; active: string[]; pauseUntil: Date };
export async function withWrite<T>(work: () => Promise<T>) {
  const state = db().collection<Gate>("content_control");
  await ensureSingleton(state, {
    _id: "gate",
    active: [],
    pauseUntil: new Date(0),
  });
  const token = randomUUID();
  const entered = await state.updateOne(
    {
      _id: "gate",
      $expr: { $lte: ["$pauseUntil", "$$NOW"] },
      "active.127": { $exists: false },
    },
    { $push: { active: token } },
  );
  if (!entered.modifiedCount)
    throw AppError.unavailable(
      "Content writes are paused or busy. Retry shortly.",
    );
  try {
    return await work();
  } finally {
    await state.updateOne({ _id: "gate" }, { $pull: { active: token } });
  }
}
async function ensureSingleton<T extends { _id: string }>(
  collection: mongoose.mongo.Collection<T>,
  document: T,
) {
  try {
    await collection.updateOne(
      { _id: document._id } as mongoose.mongo.Filter<T>,
      { $setOnInsert: document } as mongoose.mongo.UpdateFilter<T>,
      { upsert: true },
    );
  } catch (error) {
    if (
      !(error instanceof mongoose.mongo.MongoServerError) ||
      error.code !== 11000
    )
      throw error;
  }
}
type Quota = {
  _id: string;
  bytes: number;
  reservations?: Record<string, number>;
  /** Archiving in progress, one note for each file. See `ArchiveNote`. */
  archiving?: Record<string, ArchiveNote>;
};
export async function reserve(ticket: string, bytes: number) {
  const q = db().collection<Quota>("content_control");
  await ensureSingleton(q, { _id: "quota", bytes: 0 });
  const cap = Number(process.env.CONTENT_QUOTA_BYTES ?? 1024 ** 3);
  if (!Number.isSafeInteger(cap) || cap <= 0)
    throw AppError.unavailable("Content quota is unavailable.");
  const staging = Number(process.env.CONTENT_STAGING_QUOTA_BYTES ?? 512 * 1024 ** 2);
  if(r2Primary()) {
    if(!Number.isSafeInteger(staging)||staging<=0||staging>1024**3)
      throw AppError.unavailable("Upload staging configuration is unavailable.");
    const spaces=await Promise.all([statfs(process.env.CONTENT_STAGING_PATH??process.cwd()),statfs(tmpdir())]);
    if(spaces.some(space=>space.bavail*space.bsize<2*1024**3))
      throw AppError.unavailable("Upload storage is busy. Please retry later.");
  }
  const r = await q.updateOne(
    {
      _id: "quota",
      bytes: { $lte: cap - bytes },
      [`reservations.${ticket}`]: { $exists: false },
      ...(r2Primary()?{$expr:{$lte:[{$sum:{$map:{input:{$objectToArray:{$ifNull:["$reservations",{}]}},as:"reservation",in:"$$reservation.v"}}},staging-bytes]}}:{}),
    },
    { $inc: { bytes }, $set: { [`reservations.${ticket}`]: bytes } },
  );
  if (!r.modifiedCount) {
    if(r2Primary()&&(await q.findOne({_id:"quota"}))!.bytes<=cap-bytes)
      throw AppError.unavailable("Other uploads are using the staging space. Finish or cancel an upload, then retry.");
    throw new AppError(413, "QUOTA", "Content storage quota reached.");
  }
}
/** How many bytes the content quota still has room for. A paid run is refused before it starts when its results could not be stored. */
export async function quotaRoom() {
  const cap = Number(process.env.CONTENT_QUOTA_BYTES ?? 1024 ** 3);
  if (!Number.isSafeInteger(cap) || cap <= 0) return 0;
  const quota = await db().collection<Quota>("content_control").findOne({ _id: "quota" });
  return cap - (quota?.bytes ?? 0);
}
// Match the ticket to make retries idempotent after an uncertain database acknowledgement.
export async function settle(ticket: string, reserved: number, stored: number) {
  const key = "reservations." + ticket;
  await db()
    .collection<Quota>("content_control")
    .updateOne(
      { _id: "quota", [key]: reserved },
      { $inc: { bytes: stored - reserved }, $unset: { [key]: "" } },
    );
}
/**
 * Archiving one dropped render's video changes three documents (this quota, the file's record and the render's), and
 * there is no transaction across them. So the quota carries a note for each archiving in progress, and every change of
 * that note is one conditional write: it moves from "claimed" to "uncharged" in the same write that takes the bytes off,
 * which therefore happens exactly once however many workers are at it and wherever one of them stops. The note carries a
 * random value set when it is written, and every later write names that value, so a worker that was held up cannot act
 * on a later note for the same file.
 *
 * claimed: begun, the bytes still counted. uncharged: the bytes are off. aborting: given up, the bytes still counted.
 */
export type ArchiveNote = { phase: "claimed" | "uncharged" | "aborting"; n: string; size: number; renderId: string };
const noteKey = (assetId: string) => "archiving." + assetId;
const quotas = () => db().collection<Quota>("content_control");
/** Begins archiving a file, unless a note for it is already there. */
export async function beginArchive(assetId: string, renderId: string, size: number) {
  await quotas().updateOne({ _id: "quota", [noteKey(assetId)]: { $exists: false } }, { $set: { [noteKey(assetId)]: { phase: "claimed", n: randomUUID(), size, renderId } } });
}
/** The notes of archiving in progress: asset ID to note. */
export async function archiveNotes(): Promise<Record<string, ArchiveNote>> {
  return (await quotas().findOne({ _id: "quota" }))?.archiving ?? {};
}
/** Takes the file's bytes off the quota, once: only from "claimed", and only for this very note. True when this call did it. */
export async function unchargeArchive(assetId: string, note: ArchiveNote) {
  const key = noteKey(assetId);
  return (await quotas().updateOne({ _id: "quota", [key + ".n"]: note.n, [key + ".phase"]: "claimed" }, { $inc: { bytes: -note.size }, $set: { [key + ".phase"]: "uncharged" } })).modifiedCount > 0;
}
/** Gives up an archiving whose bytes are still counted. Does nothing once they are off. True when this call did it. */
export async function abortArchive(assetId: string, note: ArchiveNote) {
  const key = noteKey(assetId);
  return (await quotas().updateOne({ _id: "quota", [key + ".n"]: note.n, [key + ".phase"]: "claimed" }, { $set: { [key + ".phase"]: "aborting" } })).modifiedCount > 0;
}
/** Removes this very note, if it is still in the phase the caller saw. */
export async function endArchive(assetId: string, note: ArchiveNote) {
  const key = noteKey(assetId);
  await quotas().updateOne({ _id: "quota", [key + ".n"]: note.n, [key + ".phase"]: note.phase }, { $unset: { [key]: "" } });
}
