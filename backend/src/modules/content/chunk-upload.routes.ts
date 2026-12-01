import { Router, type Request } from "express";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { finished } from "node:stream/promises";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { registerTick } from "../../lib/scheduler.js";
import { assertPermission } from "../access/policy.js";
import { Project } from "../business/business.model.js";
import {
  assets,
  bucket,
  db,
  items,
  reserve,
  settle,
  withWrite,
  type StoredAsset,
} from "./storage.js";
import { uploadsEnabled, validSignature } from "./assets.js";
import {
  contentR2Store,
  mediaObjectKey,
  type StoredObject,
  type R2Store,
} from "../../lib/r2.js";
import { id, type Asset } from "./workflow.js";
import {protectMedia,r2Primary,recoveryObjectKey,type RecoveryObject} from "../../lib/r2-recovery.js";

export const videoMaxBytes = 250 * 1024 * 1024,
  uploadChunkBytes = 8 * 1024 * 1024;
const ttl = 24 * 3600000,
  lease = 10 * 60000;
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const init = z
  .object({
    eventId: z.string().uuid(),
    mime: z.literal("video/mp4"),
    size: z.number().int().min(16).max(videoMaxBytes),
    sha256: digest,
  })
  .strict();
type Session = {
  _id: string;
  projectId: string;
  itemId: string;
  actor: string;
  eventId: string;
  mime: "video/mp4";
  size: number;
  sha256: string;
  createdAt: Date;
  expiresAt: Date;
  state:
    | "initializing"
    | "open"
    | "completing"
    | "publishing"
    | "complete"
    | "cancelled";
  token?: string;
  attemptId?: string;
  attemptAt?: Date;
  prepared?: StoredAsset;
  asset?: Asset;
  cleaned?: boolean;
  error?: string;
};
type Chunk = {
  _id: string;
  sessionId: string;
  index: number;
  size: number;
  sha256: string;
  data: mongoose.mongo.Binary;
};
const sessions = () => db().collection<Session>("content_upload_sessions"),
  chunks = () => db().collection<Chunk>("content_upload_chunks");
const oid = (v: unknown) => new mongoose.mongo.ObjectId(id.parse(v));
const base = "/projects/:projectId/items/:id/uploads",
  path = base + "/:uploadId";
export const uploadSessionRoutes = Router();
async function authorize(req: Request) {
  const projectId = id.parse(req.params.projectId),
    itemId = id.parse(req.params.id);
  const [project, item] = await Promise.all([
    Project.findOne({ _id: projectId, deleted: { $ne: true } }),
    items().findOne({ _id: oid(itemId), projectId, deleted: { $ne: true } }),
  ]);
  if (!project || !item) throw AppError.notFound();
  const ctx = {
    projectId,
    ownerId: item.contributorIds.includes(req.admin!.id)
      ? req.admin!.id
      : item.ownerId || undefined,
  };
  await assertPermission(req, "content", "read", ctx);
  await assertPermission(req, "content", "upload", ctx);
  if (["archived", "completed"].includes(project.status) || item.archived)
    throw AppError.conflict(
      "Reopen the project and content item before uploading.",
    );
  if (!uploadsEnabled())
    throw AppError.unavailable(
      "Private uploads require verified media recovery.",
    );
  return { projectId, itemId };
}
async function owned(req: Request) {
  const ctx = await authorize(req),
    session = await sessions().findOne({
      _id: id.parse(req.params.uploadId),
      ...ctx,
      actor: req.admin!.id,
    });
  if (!session) throw AppError.notFound("Upload session not found.");
  if (
    +session.expiresAt < Date.now() &&
    !["complete", "publishing", "cancelled"].includes(session.state)
  ) {
    await cancel(session);
    throw AppError.conflict("Upload session expired. Start a new upload.");
  }
  return session;
}
function storage() {
  try {
    return contentR2Store();
  } catch {
    throw AppError.unavailable(
      "Private asset storage configuration is unavailable.",
    );
  }
}
async function capacity() {
  const row = await db()
    .collection<{ _id: string; bytes: number }>("content_control")
    .findOne({ _id: "quota" });
  return Math.max(
    0,
    Number(process.env.CONTENT_QUOTA_BYTES ?? 1024 ** 3) - (row?.bytes ?? 0),
  );
}
async function wire(row: Session) {
  const received = await chunks()
    .find(
      { sessionId: row._id },
      { projection: { _id: 0, index: 1, size: 1, sha256: 1 } },
    )
    .sort({ index: 1 })
    .toArray();
  return {
    id: row._id,
    status:
      row.state === "initializing"
        ? "open"
        : row.state === "publishing"
          ? "completing"
          : row.state,
    chunkSize: uploadChunkBytes,
    totalChunks: Math.ceil(row.size / uploadChunkBytes),
    received,
    size: row.size,
    mime: row.mime,
    sha256: row.sha256,
    expiresAt: row.expiresAt.toISOString(),
    ...(row.error ? { error: row.error } : {}),
    ...(row.state === "completing" && row.attemptAt
      ? { retryAfter: new Date(+row.attemptAt + lease).toISOString() }
      : {}),
    ...(row.state === "complete" ? { asset: row.asset } : {}),
  };
}
async function response(row: Session) {
  return { upload: await wire(row), remainingBytes: await capacity() };
}
async function removeAttempt(row: Session, store?: R2Store | null) {
  if (!row.attemptId) return;
  const fileId = oid(row.attemptId);
  await db()
    .collection("content_media.chunks")
    .deleteMany({ files_id: fileId });
  await db().collection("content_media.files").deleteOne({ _id: fileId });
  let own: R2Store | null = null;
  try {
    const remote = store ?? (own = storage());
    if (remote) {
      await remote.remove(
        mediaObjectKey(row.projectId, row.itemId, row.attemptId),
      );
      if(r2Primary()||row.prepared?.r2Recovery)await remote.remove(recoveryObjectKey(row.projectId,row.itemId,row.attemptId));
    }
  } finally {
    own?.close();
  }
}
async function cancel(row: Session) {
  if (row.state === "complete")
    throw AppError.conflict("The upload is complete. Its asset is retained.");
  if (row.state === "publishing")
    throw AppError.conflict(
      "The verified upload is being finalized. Check its status.",
    );
  const current = await sessions().findOneAndUpdate(
    {
      _id: row._id,
      state: { $in: ["initializing", "open", "completing", "cancelled"] },
    },
    { $set: { state: "cancelled" } },
    { returnDocument: "after" },
  );
  if (!current)
    throw AppError.conflict("The upload is being finalized. Check its status.");
  // A cancelled worker can still be using local disk while a remote request
  // finishes. Its reservation remains held until that worker has drained.
  if(current.attemptId&&(activeWork.has(row._id)||(current.attemptAt&&+current.attemptAt+lease>=Date.now()))){
    await sessions().updateOne({_id:row._id,state:"cancelled"},{$set:{cleaned:false}});
    return {...current,state:"cancelled" as const};
  }
  await chunks().deleteMany({ sessionId: row._id });
  await removeAttempt(current);
  await settle(row._id, row.size, 0);
  await sessions().updateOne(
    { _id: row._id, state: "cancelled" },
    { $set: { cleaned: !current.attemptAt || +current.attemptAt + lease < Date.now() } },
  );
  return { ...current, state: "cancelled" as const };
}
// A fully verified prepared record is durable. Replaying publication after an
// uncertain acknowledgement only inserts the same asset and settles once.
async function publish(req: Request, row: Session) {
  if (!row.prepared || !row.attemptId)
    throw AppError.unavailable("Upload finalization requires recovery.");
  await authorize(req);
  const current = await sessions().findOne({
    _id: row._id,
    state: "publishing",
    token: row.token,
  });
  if (!current) {
    const done = await sessions().findOne({ _id: row._id, state: "complete" });
    if (done) return done;
    throw AppError.conflict("Upload changed. Check its status.");
  }
  await assets().updateOne(
    { _id: oid(row.attemptId) },
    { $setOnInsert: row.prepared },
    { upsert: true },
  );
  const asset = {
    id: row.attemptId,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
  };
  // Keep the staging reservation until every local media byte is released.
  if(row.prepared.storage==='r2'){
    await db().collection("content_media.chunks").deleteMany({files_id:oid(row.attemptId)});
    await db().collection("content_media.files").deleteOne({_id:oid(row.attemptId)});
  }
  await chunks().deleteMany({ sessionId: row._id });
  await settle(row._id, row.size, row.size);
  await sessions().updateOne(
    { _id: row._id, state: "publishing", token: row.token },
    { $set: { state: "complete", asset }, $unset: { prepared: "", token: "" } },
  );
  return (await sessions().findOne({ _id: row._id }))!;
}
uploadSessionRoutes.post(base, async (req, res) => {
  const result = await withWrite(async () => {
    const ctx = await authorize(req),
      input = init.parse(req.body);
    const sessionId = createHash("sha256")
      .update(
        `${req.admin!.id}:${ctx.projectId}:${ctx.itemId}:${input.eventId}`,
      )
      .digest("hex")
      .slice(0, 24);
    const createdAt = new Date();
    let created = false;
    try {
      await sessions().insertOne({
        _id: sessionId,
        ...ctx,
        actor: req.admin!.id,
        ...input,
        createdAt,
        expiresAt: new Date(+createdAt + ttl),
        state: "initializing",
      });
      created = true;
    } catch (e) {
      if (!(e instanceof mongoose.mongo.MongoServerError) || e.code !== 11000)
        throw e;
    }
    let row = (await sessions().findOne({ _id: sessionId }))!;
    if (
      row.size !== input.size ||
      row.mime !== input.mime ||
      row.sha256 !== input.sha256
    )
      throw AppError.conflict(
        "This upload identifier belongs to a different file. Start a new upload.",
      );
    if (
      +row.expiresAt < Date.now() &&
      !["complete", "cancelled", "publishing"].includes(row.state)
    ) {
      await cancel(row);
      throw AppError.conflict("Upload session expired. Start a new upload.");
    }
    if (row.state === "initializing") {
      // A replay after an uncertain reserve acknowledgement reuses the ticket.
      const quota = await db()
        .collection<{
          _id: string;
          reservations?: Record<string, number>;
        }>("content_control")
        .findOne({ _id: "quota" });
      if (quota?.reservations?.[sessionId] !== row.size) {
        try {
          await reserve(sessionId, row.size);
        } catch (e) {
          const held = await db()
            .collection<{
              _id: string;
              reservations?: Record<string, number>;
            }>("content_control")
            .findOne({ _id: "quota" });
          if (held?.reservations?.[sessionId] !== row.size) {
            if(e instanceof AppError&&e.code==='QUOTA')throw new AppError(413,'QUOTA',`Not enough workspace storage: ${Math.floor((await capacity())/1024/1024)} MiB available. Ask the workspace owner to free space or review the storage limit.`);
            throw e;
          }
        }
      }
      try {
        await authorize(req);
        await sessions().updateOne(
          { _id: sessionId, state: "initializing" },
          { $set: { state: "open" } },
        );
      } catch (error) {
        await cancel(row);
        throw error;
      }
      row = (await sessions().findOne({ _id: sessionId }))!;
      // Cancellation may win before reservation becomes visible; settle again
      // after the reserve acknowledgement so no cancelled ticket holds capacity.
      if (row.state === "cancelled") await settle(row._id, row.size, 0);
    }
    return { created, ...(await response(row)) };
  });
  res
    .status(result.created ? 201 : 200)
    .json({ upload: result.upload, remainingBytes: result.remainingBytes });
});
uploadSessionRoutes.get(path, async (req, res) => {
  const result = await withWrite(async () => {
    let row = await owned(req);
    if (row.state === "publishing") row = await publish(req, row);
    return response(row);
  });
  res.json(result);
});
uploadSessionRoutes.put(path + "/chunks/:index", async (req, res) => {
  const result = await withWrite(async () => {
    const row = await owned(req);
    if (row.state !== "open")
      throw AppError.conflict("This upload no longer accepts chunks.");
    const index = z.coerce
        .number()
        .int()
        .min(0)
        .max(Math.ceil(row.size / uploadChunkBytes) - 1)
        .parse(req.params.index),
      sha256 = digest.parse(req.get("x-chunk-sha256"));
    if (req.get("content-type") !== "application/octet-stream")
      throw new AppError(
        415,
        "FORMAT",
        "Upload chunks must use application/octet-stream.",
      );
    const expected = Math.min(
        uploadChunkBytes,
        row.size - index * uploadChunkBytes,
      ),
      length = req.get("content-length");
    if (length !== undefined && Number(length) !== expected)
      throw AppError.badRequest(
        "Chunk length does not match its file position.",
      );
    const parts: Buffer[] = [];
    let size = 0;
    const hash = createHash("sha256");
    const timeout = setTimeout(
      () => req.destroy(new Error("Upload chunk timed out")),
      120000,
    );
    try {
      for await (const part of req) {
        const bytes = Buffer.isBuffer(part) ? part : Buffer.from(part);
        size += bytes.length;
        if (size > expected)
          throw new AppError(413, "SIZE", "Chunk exceeds its expected size.");
        parts.push(bytes);
        hash.update(bytes);
      }
    } finally {
      clearTimeout(timeout);
    }
    if (size !== expected || hash.digest("hex") !== sha256)
      throw AppError.badRequest(
        "Chunk checksum or length did not match. Retry this chunk.",
      );
    const bytes = Buffer.concat(parts, size);
    if (index === 0 && !validSignature(row.mime, bytes.subarray(0, 16)))
      throw AppError.badRequest("The file is not a supported MP4 video.");
    await authorize(req);
    if (!(await sessions().findOne({ _id: row._id, state: "open" })))
      throw AppError.conflict("Upload changed. Check its status.");
    const key = `${row._id}:${index}`;
    try {
      await chunks().insertOne({
        _id: key,
        sessionId: row._id,
        index,
        size,
        sha256,
        data: new mongoose.mongo.Binary(bytes),
      });
    } catch (e) {
      if (!(e instanceof mongoose.mongo.MongoServerError) || e.code !== 11000)
        throw e;
      const previous = await chunks().findOne(
        { _id: key },
        { projection: { data: 0 } },
      );
      if (previous?.size !== size || previous.sha256 !== sha256)
        throw AppError.conflict(
          "A different chunk is already stored at this position. Cancel and restart this upload.",
        );
    }
    const latest = await sessions().findOne({ _id: row._id });
    if (latest?.state === "cancelled") {
      await chunks().deleteOne({ _id: key });
      throw AppError.conflict("Upload was cancelled.");
    }
    return response(latest ?? row);
  });
  res.json(result);
});
uploadSessionRoutes.delete(path, async (req, res) => {
  const result = await withWrite(async () =>
    response(await cancel(await owned(req))),
  );
  res.json(result);
});
uploadSessionRoutes.post(path + "/complete", async (req, res) => {
  const result = await withWrite(async () => {
    z.object({}).strict().parse(req.body);
    const row = await owned(req);
    if (row.state === "complete") return response(row);
    if (row.state === "publishing") return response(await publish(req, row));
    if (row.state === "cancelled")
      throw AppError.conflict("Upload was cancelled.");
    if(activeWork.has(row._id))return response(row);
    const receipts = await chunks()
      .find({ sessionId: row._id }, { projection: { data: 0 } })
      .sort({ index: 1 })
      .toArray();
    if (
      receipts.length !== Math.ceil(row.size / uploadChunkBytes) ||
      receipts.some(
        (p, i) =>
          p.index !== i ||
          p.size !==
            Math.min(uploadChunkBytes, row.size - i * uploadChunkBytes),
      )
    )
      throw AppError.conflict(
        "Upload every chunk before completing this file.",
      );
    const token = randomUUID(),
      attemptId = new mongoose.mongo.ObjectId().toHexString(),
      old = row;
    const claimed = await sessions().findOneAndUpdate(
      {
        _id: row._id,
        $or: [
          { state: "open" },
          {
            state: "completing",
            attemptAt: { $lt: new Date(Date.now() - lease) },
          },
        ],
      },
      {
        $set: { state: "completing", token, attemptId, attemptAt: new Date() },
        $unset: { error: "" },
      },
      { returnDocument: "after" },
    );
    if (!claimed)
      throw AppError.conflict(
        "This upload is already being verified. Check its status.",
      );
    const pending = finishUpload(req, claimed, old, receipts.length).catch(
      async (error) => {
        await sessions().updateOne(
          {
            _id: claimed._id,
            token: claimed.token,
            state: { $in: ["completing", "publishing"] },
          },
          {
            $set: {
              error:
                error instanceof AppError
                  ? error.message
                  : "Upload finalization needs recovery. Retry after the indicated time or contact an administrator.",
            },
          },
        );
      },
    ).finally(async()=>{
      try{
        const cancelled=await sessions().findOne({_id:claimed._id,state:"cancelled",token:claimed.token});
        if(cancelled)await withWrite(async()=>{
          await removeAttempt(cancelled);
          await chunks().deleteMany({sessionId:cancelled._id});
          await settle(cancelled._id,cancelled.size,0);
          await sessions().updateOne({_id:cancelled._id,state:"cancelled",token:claimed.token},{$set:{cleaned:true}});
        });
      }finally{
        if (activeWork.get(claimed._id) === pending)
          activeWork.delete(claimed._id);
      }
    });
    activeWork.set(claimed._id, pending);
    void pending.catch(() => {});
    return response(claimed);
  });
  res.status(result.upload.status === "completing" ? 202 : 200).json(result);
});
const activeWork = new Map<string, Promise<void>>();
/** Awaitable for graceful drain/tests; status remains durable in Mongo. */
export async function waitForUploadWork(sessionId: string) {
  await activeWork.get(sessionId);
}
async function finishUpload(
  req: Request,
  row: Session,
  old: Session,
  count: number,
) {
  return withWrite(async () => {
    const token = row.token!,
      attemptId = row.attemptId!;
    let store: R2Store | null = null,
      remote: StoredObject | undefined;
    let recovery: RecoveryObject | undefined;
    const out = bucket().openUploadStreamWithId(oid(attemptId), attemptId),
      completion = finished(out);
    void completion.catch(() => {});
    try {
      if (old.state === "completing") await removeAttempt(old);
      let size = 0;
      const hash = createHash("sha256");
      // Fetch one bounded Mongo document at a time, never buffer the whole video.
      for (let index = 0; index < count; index++) {
        const chunk = await chunks().findOne({ _id: `${row._id}:${index}` });
        if (!chunk)
          throw AppError.conflict(
            "An upload chunk is missing. Resume the upload.",
          );
        const bytes = Buffer.from(chunk.data.buffer);
        if (
          bytes.length !== chunk.size ||
          createHash("sha256").update(bytes).digest("hex") !== chunk.sha256
        )
          throw AppError.badRequest(
            "Stored chunk integrity failed. Cancel and restart the upload.",
          );
        size += bytes.length;
        hash.update(bytes);
        if (index === 0 && !validSignature(row.mime, bytes.subarray(0, 16)))
          throw AppError.badRequest("Invalid MP4 signature.");
        if (!out.write(bytes)) await once(out, "drain");
      }
      out.end();
      await completion;
      if (size !== row.size || hash.digest("hex") !== row.sha256)
        throw AppError.badRequest(
          "The complete file checksum did not match. Cancel and reselect the original file.",
        );
      await authorize(req);
      if (
        !(await sessions().findOne({
          _id: row._id,
          state: "completing",
          token,
        }))
      )
        throw AppError.conflict("Upload was cancelled or replaced.");
      store = storage();
      if(r2Primary()&&!store)throw AppError.unavailable("Private R2 primary storage is unavailable.");
      if (store)
        remote = await store.put(
          mediaObjectKey(row.projectId, row.itemId, attemptId),
          bucket().openDownloadStream(oid(attemptId)),
          row.size,
          row.sha256,
          row.mime,
        );
      if(store&&r2Primary())recovery=await protectMedia(store,recoveryObjectKey(row.projectId,row.itemId,attemptId),bucket().openDownloadStream(oid(attemptId)),row.size,row.sha256);
      await authorize(req);
      const prepared: StoredAsset = {
        projectId: row.projectId,
        itemId: row.itemId,
        mime: row.mime,
        size: row.size,
        sha256: row.sha256,
        createdAt: new Date(),
        ...(remote ? { r2: remote } : {}),
        ...(recovery ? {storage:"r2" as const,r2Recovery:recovery}:{}),
      };
      const publishing = await sessions().findOneAndUpdate(
        { _id: row._id, state: "completing", token },
        { $set: { state: "publishing", prepared } },
        { returnDocument: "after" },
      );
      if (!publishing)
        throw AppError.conflict("Upload was cancelled or replaced.");
      await publish(req, publishing);
    } catch (e) {
      if (!out.writableFinished) {
        try {
          await out.abort();
        } catch { /* Explicit attempt cleanup below also handles aborted GridFS streams. */ }
        out.destroy();
      }
      // Never remove a verified asset after an uncertain acknowledgement.
      if (!(await assets().findOne({ _id: oid(attemptId) }))) {
        await removeAttempt(row, store);
        await sessions().updateOne(
          { _id: row._id, token, state: { $in: ["completing", "publishing"] } },
          {
            $set: {
              state: "open",
              error:
                e instanceof AppError
                  ? e.message
                  : "Upload verification could not finish. Retry or cancel the upload.",
            },
            $unset: { token: "", attemptId: "", attemptAt: "", prepared: "" },
          },
        );
      }
      throw e;
    } finally {
      store?.close();
    }
  });
}
export async function expireUploadSessions(now = new Date()) {
  if (process.env.CONTENT_WORKSPACE_ENABLED !== "true") return;
  await withWrite(async () => {
    const stale = await sessions()
      .find({
        $or: [
          {
            expiresAt: { $lt: now },
            state: { $in: ["initializing", "open", "completing"] },
          },
          { state: "cancelled", cleaned: { $ne: true } },
        ],
      })
      .limit(20)
      .toArray();
    for (const row of stale) await cancel(row);
    // Completed receipts remain for idempotent client retries; only binary staging is discarded.
    for (const row of await sessions()
      .find({ state: "complete" })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray())
      await chunks().deleteMany({ sessionId: row._id });
  });
}
registerTick("content-upload-expiry", expireUploadSessions);
