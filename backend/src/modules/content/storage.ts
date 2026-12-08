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
  projectId: string;
  itemId: string;
  createdAt: Date;
  r2?: { key: string; bucket: string; endpoint: string };
  storage?: "r2";
  r2Recovery?: RecoveryObject;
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
