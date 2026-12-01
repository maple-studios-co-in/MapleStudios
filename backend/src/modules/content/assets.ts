import { createHash } from "node:crypto";
import { once } from "node:events";
import { finished, pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import mongoose from "mongoose";
import { AppError } from "../../lib/AppError.js";
import { assets, bucket, db, reserve, settle } from "./storage.js";
import { id, type Asset } from "./workflow.js";

export const maxBytes = 25 * 1024 * 1024;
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
};
export function validSignature(mime: string, b: Buffer) {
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
        /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(b.toString("ascii", 8, 12))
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
): Promise<Asset> {
  if (!uploadsEnabled())
    throw AppError.unavailable(
      "Production private uploads await verified media recovery.",
    );
  const mime = req.get("content-type") ?? "";
  if (!Object.hasOwn(extensions, mime))
    throw new AppError(415, "FORMAT", "Unsupported review asset type.");
  const length = req.get("content-length");
  const limit = length === undefined ? maxBytes : Number(length);
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > maxBytes)
    throw new AppError(
      413,
      "SIZE",
      "Asset must be between one byte and 25 MiB.",
    );
  const fileId = new mongoose.mongo.ObjectId();
  const ticket = fileId.toHexString();
  await reserve(ticket, limit);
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
      if (head.length === 16 && !validSignature(mime, head))
        throw AppError.badRequest(
          "File signature does not match its media type.",
        );
      hash.update(chunk);
      if (!out.write(chunk)) await once(out, "drain");
    }
    if (!validSignature(mime, head) || (length !== undefined && size !== limit))
      throw AppError.badRequest("Incomplete or invalid asset.");
    out.end();
    await completion;
    await recheck();
    const sha256 = hash.digest("hex");
    await assets().insertOne({
      _id: fileId,
      projectId,
      itemId,
      mime,
      size,
      sha256,
      createdAt: new Date(),
    });
    recorded = true;
    await settle(ticket, limit, size);
    return { id: fileId.toHexString(), mime, size, sha256 };
  } catch (error) {
    if (recorded) throw error; // Preserve durable asset metadata if quota settlement needs offline recovery.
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
  }
}
export async function download(
  res: Response,
  projectId: string,
  assetId: string,
) {
  const stored = await assets().findOne({
    _id: new mongoose.mongo.ObjectId(id.parse(assetId)),
    projectId,
  });
  if (!stored) throw AppError.notFound();
  res.set({
    "Content-Type": stored.mime,
    "Content-Length": String(stored.size),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition":
      (stored.mime === "application/pdf" ? "attachment" : "inline") +
      '; filename="' +
      stored._id +
      "." +
      extensions[stored.mime] +
      '"',
  });
  await pipeline(bucket().openDownloadStream(stored._id), res);
}
