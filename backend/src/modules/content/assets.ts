import { createHash } from "node:crypto";
import { once } from "node:events";
import { finished, pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Readable } from "node:stream";
import type { Request, Response } from "express";
import mongoose from "mongoose";
import { AppError } from "../../lib/AppError.js";
import { assets, bucket, db, reserve, settle, type StoredAsset } from "./storage.js";
import { id, type Asset } from "./workflow.js";
import { contentR2Store, mediaObjectKey, type StoredObject, type R2Store } from "../../lib/r2.js";
import {protectMedia,r2Primary,recoveryObjectKey,type RecoveryObject} from "../../lib/r2-recovery.js";

export const maxBytes = 25 * 1024 * 1024;
/** A sound track for a reel's edit: MP3 or M4A only, told by what the file holds and never by its name, up to this size. */
export const audioMimes = ["audio/mpeg", "audio/mp4"];
export const audioBytes = 20 * 1024 * 1024;
export const uploadsEnabled = () =>
  process.env.NODE_ENV !== "production" ||
  (process.env.CONTENT_PRIVATE_UPLOADS_ENABLED === "true" &&
    (process.env.CONTENT_MEDIA_RECOVERY_VERIFIED === "true" ||
      (process.env.CONTENT_MEDIA_BACKUP_MODE === "local" && process.env.CONTENT_MEDIA_LOCAL_RECOVERY_VERIFIED === "true")));
const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
};
export function validSignature(mime: string, b: Buffer, readAsMp4 = false) {
  switch (mime) {
    case "image/jpeg":
      return b.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    case "image/png":
      return b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    case "application/pdf":
      return b.toString("ascii", 0, 5) === "%PDF-";
    case "image/webp":
      return (
        b.toString("ascii", 0, 4) === "RIFF" &&
        b.toString("ascii", 8, 12) === "WEBP"
      );
    case "video/mp4":
      return (
        b.length >= 16 &&
        b.readUInt32BE(0) >= 16 &&
        b.toString("ascii", 4, 8) === "ftyp" &&
        // An upload from outside is held to the common MP4 brands. A file Maple has itself read as an MP4 with a
        // video track (a generated clip) may carry any brand: refusing it here would lose something already paid for.
        (readAsMp4 || /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(b.toString("ascii", 8, 12)))
      );
    case "audio/mpeg":
      // An ID3 tag, or an MPEG Layer III frame.
      return b.toString("latin1", 0, 3) === "ID3" || (b.length >= 2 && b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 && ((b[1]! >> 1) & 3) === 1);
    case "audio/mp4":
      return (
        b.length >= 16 &&
        b.readUInt32BE(0) >= 16 &&
        b.toString("ascii", 4, 8) === "ftyp" &&
        /^(M4A |M4B |mp4[12]|isom|iso[2-9])$/.test(b.toString("ascii", 8, 12))
      );
    default:
      return false;
  }
}
export async function upload(
  req: Request,
  projectId: string,
  itemId: string,
  recheck: () => Promise<void>,
  options: { readAsMp4?: boolean } = {},
): Promise<Asset> {
  if (!uploadsEnabled())
    throw AppError.unavailable(
      "Production private uploads await verified media recovery.",
    );
  const mime = req.get("content-type") ?? "";
  if (!Object.hasOwn(extensions, mime))
    throw new AppError(415, "FORMAT", "Unsupported review asset type.");
  const length = req.get("content-length");
  const cap = audioMimes.includes(mime) ? audioBytes : maxBytes;
  const limit = length === undefined ? cap : Number(length);
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > cap)
    throw new AppError(
      413,
      "SIZE",
      audioMimes.includes(mime) ? "A sound track must be between one byte and 20 MiB." : "Asset must be between one byte and 25 MiB.",
    );
  let remoteStore: R2Store | null;
  try { remoteStore = contentR2Store(); } catch { throw AppError.unavailable("Private asset storage configuration is unavailable."); }
  let remote: StoredObject | undefined;
  let recovery: RecoveryObject | undefined;
  if(r2Primary()&&!remoteStore)throw AppError.unavailable("Private R2 primary storage is unavailable.");
  const fileId = new mongoose.mongo.ObjectId();
  const ticket = fileId.toHexString();
  try { await reserve(ticket, limit); } catch (error) { remoteStore?.close(); throw error; }
  const out = bucket().openUploadStreamWithId(fileId, fileId.toHexString());
  const completion = finished(out);
  void completion.catch(() => {});
  let recorded = false;
  let size = 0,
    head = Buffer.alloc(0);
  const hash = createHash("sha256");
  const timeout = setTimeout(
    () => req.destroy(new Error("Upload timed out")),
    120000,
  );
  try {
    for await (const part of req) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
      size += chunk.length;
      if (size > limit)
        throw new AppError(413, "SIZE", "Upload exceeds its size limit.");
      if (head.length < 16)
        head = Buffer.concat([head, chunk.subarray(0, 16 - head.length)]);
      if (head.length === 16 && !validSignature(mime, head, options.readAsMp4))
        throw AppError.badRequest(
          "File signature does not match its media type.",
        );
      hash.update(chunk);
      if (!out.write(chunk)) await once(out, "drain");
    }
    if (!validSignature(mime, head, options.readAsMp4) || (length !== undefined && size !== limit))
      throw AppError.badRequest("Incomplete or invalid asset.");
    out.end();
    await completion;
    await recheck();
    const sha256 = hash.digest("hex");
    if (remoteStore) {
      try {
        remote = await remoteStore.put(mediaObjectKey(projectId, itemId, ticket), bucket().openDownloadStream(fileId), size, sha256, mime);
        if(r2Primary())recovery=await protectMedia(remoteStore,recoveryObjectKey(projectId,itemId,ticket),bucket().openDownloadStream(fileId),size,sha256);
      }
      catch { throw AppError.unavailable("Private asset storage is temporarily unavailable."); }
      await recheck();
    }
    await assets().insertOne({
      _id: fileId,
      projectId,
      itemId,
      mime,
      size,
      sha256,
      createdAt: new Date(),
      ...(remote ? { r2: remote } : {}),
      ...(recovery ? {storage:"r2" as const,r2Recovery:recovery}:{}),
    });
    recorded = true;
    if(recovery){
      await db().collection("content_media.chunks").deleteMany({files_id:fileId});
      await db().collection("content_media.files").deleteOne({_id:fileId});
    }
    await settle(ticket, limit, size);
    return { id: fileId.toHexString(), mime, size, sha256 };
  } catch (error) {
    if (recorded) throw error; // Preserve durable asset metadata if quota settlement needs offline recovery.
    if (remote && remoteStore) await remoteStore.remove(remote.key).catch(() => {});
    if (recovery && remoteStore) await remoteStore.remove(recovery.key).catch(() => {});
    if (!out.writableFinished) {
      try {
        await out.abort();
      } catch {
        /* explicit cleanup below also handles aborted streams */
      }
      out.destroy();
    }
    await assets().deleteOne({ _id: fileId });
    await db()
      .collection("content_media.chunks")
      .deleteMany({ files_id: fileId });
    await db().collection("content_media.files").deleteOne({ _id: fileId });
    await settle(ticket, limit, 0);
    throw error;
  } finally {
    clearTimeout(timeout);
    remoteStore?.close();
  }
}
export async function download(
  res: Response,
  projectId: string,
  assetId: string,
  authorize?: () => Promise<void>,
) {
  const stored = await assets().findOne({
    _id: new mongoose.mongo.ObjectId(id.parse(assetId)),
    projectId,
  });
  // An archived file is kept for recovery only. To the application it is gone.
  if (!stored || stored.archivedRender) throw AppError.notFound();
  if (!Number.isSafeInteger(stored.size) || stored.size <= 0 || stored.size > (stored.mime === "video/mp4" ? 250 * 1024 * 1024 : maxBytes))
    throw AppError.unavailable("Private asset size is invalid.");
  const headers = {
    "Content-Type": stored.mime,
    "Content-Length": String(stored.size),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition":
      // A PDF and a sound track are handed over as files to save, never opened in the page.
      (stored.mime === "application/pdf" || audioMimes.includes(stored.mime) ? "attachment" : "inline") +
      '; filename="' +
      stored._id +
      "." +
      extensions[stored.mime] +
      '"',
  };
  const opened = await openStored(stored, projectId);
  try {
    // Storage reads may take time; recheck current account and record access
    // after staging, before sending headers or any private response bytes.
    await authorize?.();
    res.set(headers);
    await pipeline(opened.source, res);
  } finally { opened.close(); }
}
/** Opens a stored asset after checking that its recorded storage location is still the configured one. */
async function openStored(stored: mongoose.mongo.WithId<StoredAsset>, projectId: string) {
  let remoteStore: R2Store | null = null;
  let source: Readable | undefined;
  try {
    if (stored.r2) {
      try { remoteStore = contentR2Store(); } catch { throw AppError.unavailable("Private asset storage configuration is unavailable."); }
      if (remoteStore) {
        if (stored.r2.bucket !== remoteStore.config.bucket || stored.r2.endpoint !== remoteStore.config.endpoint || stored.r2.key !== mediaObjectKey(projectId, stored.itemId, stored._id.toHexString()))
          throw AppError.unavailable("Private asset storage location has changed.");
        try { source = await remoteStore.get(stored.r2.key, stored.size, stored.sha256); }
        catch { throw AppError.unavailable("Private asset storage is temporarily unavailable."); }
      }
    }
    if(stored.storage==='r2'&&!source)throw AppError.unavailable("Private R2 primary storage is unavailable.");
    // Legacy local and mirrored assets retain their original recovery behavior.
    source ??= bucket().openDownloadStream(stored._id);
    const stream = source, store = remoteStore;
    return { source: stream, close: () => { stream.destroy(); store?.close(); } };
  } catch (error) { source?.destroy(); remoteStore?.close(); throw error; }
}
/**
 * Reads one still image of an item into memory for server-side composition.
 * Callers must already have authorized reading the item. Returns null when the
 * asset is missing, is not a still image, or is larger than the given limit.
 */
export async function imageBytes(projectId: string, itemId: string, assetId: string, limit: number): Promise<{ mime: string; bytes: Buffer } | null> {
  return assetBytes(projectId, itemId, assetId, limit, ["image/png", "image/jpeg", "image/webp"]);
}
/**
 * Reads one stored file of an item into memory, when it is one of the given types and no larger than the limit.
 * Callers must already have authorized reading the item. The bytes are checked against the stored size and hash.
 */
export async function assetBytes(projectId: string, itemId: string, assetId: string, limit: number, mimes: string[]): Promise<{ mime: string; bytes: Buffer } | null> {
  const stored = await assets().findOne({ _id: new mongoose.mongo.ObjectId(id.parse(assetId)), projectId, itemId });
  if (!stored || stored.archivedRender || !mimes.includes(stored.mime)) return null;
  if (!Number.isSafeInteger(stored.size) || stored.size <= 0 || stored.size > Math.min(limit, maxBytes)) return null;
  const opened = await openStored(stored, projectId);
  try {
    const chunks: Buffer[] = [], hash = createHash("sha256");
    let size = 0;
    for await (const part of opened.source) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
      size += chunk.length;
      if (size > stored.size) throw AppError.unavailable("Private asset size is invalid.");
      hash.update(chunk); chunks.push(chunk);
    }
    if (size !== stored.size || hash.digest("hex") !== stored.sha256) throw AppError.unavailable("Private asset failed its integrity check.");
    return { mime: stored.mime, bytes: Buffer.concat(chunks) };
  } finally { opened.close(); }
}
/**
 * Copies one stored asset of an item to a file on disk, for server-side work that needs a file (putting a video together).
 * Callers must already have authorized reading the item. The copy is checked against the stored size and hash; a file that
 * fails the check is removed. Returns null when the asset is missing, is not one of the given types, or is larger than the limit.
 */
export async function saveAssetTo(projectId: string, itemId: string, assetId: string, path: string, limit: number, mimes: string[]): Promise<{ mime: string; size: number } | null> {
  const stored = await assets().findOne({ _id: new mongoose.mongo.ObjectId(id.parse(assetId)), projectId, itemId });
  if (!stored || stored.archivedRender || !mimes.includes(stored.mime)) return null;
  if (!Number.isSafeInteger(stored.size) || stored.size <= 0 || stored.size > limit) return null;
  const opened = await openStored(stored, projectId);
  try {
    const hash = createHash("sha256"), out = createWriteStream(path, { flags: "wx", mode: 0o600 });
    let size = 0;
    await pipeline(opened.source, async function* (source: AsyncIterable<Buffer | string>) {
      for await (const part of source) {
        const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
        size += chunk.length;
        if (size > stored.size) throw AppError.unavailable("Private asset size is invalid.");
        hash.update(chunk);
        yield chunk;
      }
    }, out);
    if (size !== stored.size || hash.digest("hex") !== stored.sha256) throw AppError.unavailable("Private asset failed its integrity check.");
    return { mime: stored.mime, size: stored.size };
  } catch (error) {
    await rm(path, { force: true }).catch(() => {});
    throw error;
  } finally { opened.close(); }
}
/**
 * Takes one stored file away for good: its record, its bytes and its share of the storage quota. For a file Maple made
 * itself and no longer has any use for, such as a copy made for a save that was then refused, or an older render.
 * Callers hold the write gate and have made sure nothing names the file.
 *
 * Only a file whose bytes are in Maple's own database is taken away. A file with a copy in remote storage is left
 * exactly as it is and reported as "remote": a remote original and its encrypted recovery copy are kept for as long as
 * any retained backup names them (docs/platform/r2-private-storage.md), which this code cannot know.
 */
export async function removeLocalAsset(projectId: string, itemId: string, assetId: string): Promise<{ outcome: "removed"; size: number } | { outcome: "remote" | "missing" }> {
  const _id = new mongoose.mongo.ObjectId(id.parse(assetId));
  const asset = await assets().findOne({ _id, projectId, itemId }) as { size: number; r2?: unknown; r2Recovery?: unknown; storage?: string } | null;
  if (!asset) return { outcome: "missing" };
  if (asset.r2 || asset.r2Recovery || asset.storage === "r2") return { outcome: "remote" };
  // The record goes first, so the file can no longer be served or named while its bytes are being taken away.
  if (!(await assets().deleteOne({ _id, projectId, itemId })).deletedCount) return { outcome: "missing" };
  await db().collection("content_media.chunks").deleteMany({ files_id: _id });
  await db().collection("content_media.files").deleteOne({ _id });
  await db().collection<{ _id: string; bytes: number }>("content_control").updateOne({ _id: "quota" }, { $inc: { bytes: -asset.size } });
  return { outcome: "removed", size: asset.size };
}
/** How long a file stays held after it was last put on a draft. Far longer than any save takes. */
export const attachHoldMs = 10 * 60000;
/**
 * Holds stored files of an item for a moment because a save is about to name them (on a draft, or on a slide): none of
 * them is archived until the hold has run out, by which time the save is long finished and can be seen. False when one of
 * them is not stored under this item or is already archived, in which case nothing may name it.
 *
 * The time is the database's own, here and where the hold is read, so two servers whose clocks differ agree on it.
 */
export async function holdForAttach(projectId: string, itemId: string, assetIds: string[]) {
  const ids = [...new Set(assetIds)].map((value) => new mongoose.mongo.ObjectId(id.parse(value)));
  if (!ids.length) return true;
  const held = await assets().updateMany({ _id: { $in: ids }, projectId, itemId, archivedRender: { $exists: false } }, [{ $set: { attachHeldAt: "$$NOW" } }]);
  return held.matchedCount === ids.length;
}
/**
 * Whether a file of an item is a video held in remote storage only, which is the one kind that can be archived, and its
 * size. "local" is a file whose bytes are (also) in Maple's own database. Changes nothing.
 */
export async function remoteVideo(projectId: string, itemId: string, assetId: string): Promise<{ outcome: "remote"; size: number } | { outcome: "local" | "missing" }> {
  const asset = await assets().findOne({ _id: new mongoose.mongo.ObjectId(id.parse(assetId)), projectId, itemId });
  if (!asset) return { outcome: "missing" };
  return asset.storage === "r2" && asset.r2Recovery && asset.mime === "video/mp4" ? { outcome: "remote", size: asset.size } : { outcome: "local" };
}
/**
 * Marks the finished video of a dropped render as archived, when its bytes are held in remote storage only. The mark is
 * the claim: from here the file is not served and cannot be named by a save. Callers hold the write gate, and look at the
 * item after the claim to see that nothing names the file.
 *
 * The mark carries the value of the quota's note it is made under (`n`). A file already marked under the same note is the
 * same claim again; one marked under any other note is not this worker's, and is "held". So is a file a save took hold
 * of a moment ago.
 */
export async function claimForArchive(projectId: string, itemId: string, assetId: string, renderId: string, n: string): Promise<{ outcome: "claimed"; size: number } | { outcome: "local" | "missing" | "held" }> {
  const _id = new mongoose.mongo.ObjectId(id.parse(assetId));
  const asset = await assets().findOne({ _id, projectId, itemId });
  if (!asset) return { outcome: "missing" };
  if (asset.storage !== "r2" || !asset.r2Recovery || asset.mime !== "video/mp4") return { outcome: "local" };
  if (asset.archivedRender) return asset.archivedRender.n === n ? { outcome: "claimed", size: asset.size } : { outcome: "held" };
  const claimed = await assets().updateOne(
    { _id, projectId, itemId, storage: "r2", "library.retain": { $ne: true }, archivedRender: { $exists: false }, $expr: { $or: [{ $eq: [{ $type: "$attachHeldAt" }, "missing"] }, { $lt: ["$attachHeldAt", { $subtract: ["$$NOW", attachHoldMs] }] }] } },
    [{ $set: { archivedRender: { renderId: { $literal: renderId }, n: { $literal: n }, at: "$$NOW" } } }],
  );
  if (claimed.modifiedCount) return { outcome: "claimed", size: asset.size };
  // Not marked by this write: marked under this note by another worker in the same moment, or held.
  const now = await assets().findOne({ _id, projectId, itemId });
  return now?.archivedRender?.n === n ? { outcome: "claimed", size: now.size } : { outcome: "held" };
}
/**
 * Takes off the archived mark that was made under one note, and no other: the file is an ordinary stored file of its item
 * again, counted in the quota as before. A mark made under a later note for the same render is left alone.
 */
export async function releaseArchiveClaim(assetId: string, n: string) {
  // Without a value there is nothing to match on: a filter with an undefined value would match a missing one, or, on a
  // connection set to ignore undefined, every mark. Such a call does nothing.
  if (typeof n !== "string" || !n) return;
  await assets().updateOne({ _id: new mongoose.mongo.ObjectId(id.parse(assetId)), "archivedRender.n": n }, { $unset: { archivedRender: "" } });
}
/** Takes off an archived mark that carries no note's value at all. Only a build from before marks had one wrote such a mark. */
export async function releaseUnownedArchiveClaim(assetId: string) {
  await assets().updateOne({ _id: new mongoose.mongo.ObjectId(id.parse(assetId)), archivedRender: { $exists: true }, "archivedRender.n": { $not: { $type: "string" } } }, { $unset: { archivedRender: "" } });
}
/**
 * Copies one stored file to another parent in the same project: a new private asset with the same bytes and type.
 * Used where a file must belong to two things at once, such as an item's image kept in a product's library. Callers must
 * already have authorized reading the source and writing the target. Returns null when the source is missing, is not one
 * of the given types, or is larger than the limit.
 */
export async function copyAsset(projectId: string, fromItemId: string, assetId: string, toItemId: string, mimes: string[], limit: number, recheck: () => Promise<void>, options: { readAsMp4?: boolean } = {}): Promise<Asset | null> {
  const held = await assetBytes(projectId, fromItemId, assetId, limit, mimes);
  if (!held) return null;
  const body = Readable.from([held.bytes]) as unknown as Request;
  body.get = ((name: string) => name === "content-type" ? held.mime : name === "content-length" ? String(held.bytes.length) : undefined) as Request["get"];
  return upload(body, projectId, toItemId, recheck, options);
}
