import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Project } from "../modules/business/business.model.js";
import { signAccessToken } from "../middleware/auth.js";
import { db, assets, bucket, items } from "../modules/content/storage.js";
import * as r2 from "../lib/r2.js";
import {waitForUploadWork} from "../modules/content/chunk-upload.routes.js";
import * as storage from "../modules/content/storage.js";
const app = createApp(),
  chunkSize = 8 * 1024 * 1024;
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const video = (size: number) => {
  const b = Buffer.alloc(size);
  b.writeUInt32BE(24);
  b.write("ftyp", 4);
  b.write("isom", 8);
  return b;
};
let root: string, token: string, actor: string, itemId: string;
const fake = {
  config: {
    bucket: "private",
    endpoint: "https://example.r2.cloudflarestorage.com",
  },
  close: vi.fn(),
  remove: vi.fn(async () => {}),
  put: vi.fn(
    async (key: string, source: Readable, size: number, sha256: string) => {
      const h = createHash("sha256");
      let count = 0;
      for await (const part of source) {
        h.update(part);
        count += part.length;
      }
      expect(count).toBe(size);
      expect(h.digest("hex")).toBe(sha256);
      return {
        key,
        bucket: "private",
        endpoint: "https://example.r2.cloudflarestorage.com",
      };
    },
  ),
};
beforeEach(async () => {
  for (const name of [
    "content_upload_sessions",
    "content_upload_chunks",
    "content_items",
    "content_assets",
    "content_control",
    "content_media.files",
    "content_media.chunks",
  ])
    await db().collection(name).deleteMany({});
  vi.clearAllMocks();
  vi.spyOn(r2, "contentR2Store").mockReturnValue(fake as unknown as r2.R2Store);
  const owner = await AdminUser.create({
    name: "Owner",
    email: "owner@example.test",
    role: "owner",
    passwordHash: "unused",
  });
  actor = owner.id;
  token = signAccessToken({
    sub: actor,
    email: owner.email,
    role: "owner",
    ver: 0,
  });
  const project = await Project.create({
    kind: "internal",
    title: "Reels",
    status: "draft",
  });
  const item = await request(app)
    .post(`/api/v1/content/projects/${project.id}/items`)
    .auth(token, { type: "bearer" })
    .send({ title: "Reel", format: "reel", channels: ["instagram"] });
  itemId = item.body.item.id;
  root = `/api/v1/content/projects/${project.id}/items/${itemId}/uploads`;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const call = (method: "post" | "get" | "put" | "delete", path = "") =>
  request(app)[method](root + path)
    .auth(token, { type: "bearer" });
async function start(file: Buffer, extra = {}) {
  const body = {
    eventId: crypto.randomUUID(),
    mime: "video/mp4",
    size: file.length,
    sha256: hash(file),
    ...extra,
  };
  const result = await call("post").send(body);
  expect(result.status, result.text).toBe(201);
  return { upload: result.body.upload, body };
}
const part = (id: string, index: number, bytes: Buffer, digest = hash(bytes)) =>
  call("put", `/${id}/chunks/${index}`)
    .set("Content-Type", "application/octet-stream")
    .set("X-Chunk-SHA256", digest)
    .send(bytes);
it("resumes verified chunks, idempotently completes and keeps GridFS plus R2 recovery", async () => {
  const file = video(chunkSize + 32),
    { upload, body } = await start(file);
  expect(upload.chunkSize).toBe(chunkSize);
  expect(upload.totalChunks).toBe(2);
  expect((await call("post").send(body)).body.upload.id).toBe(upload.id);
  expect((await part(upload.id, 0, file.subarray(0, chunkSize))).status).toBe(
    200,
  );
  expect((await part(upload.id, 0, file.subarray(0, chunkSize))).status).toBe(
    200,
  );
  expect(
    (await call("get", "/" + upload.id)).body.upload.received,
  ).toHaveLength(1);
  expect(await assets().countDocuments()).toBe(0);
  expect((await call("post", `/${upload.id}/complete`).send({})).status).toBe(
    409,
  );
  expect((await part(upload.id, 1, file.subarray(chunkSize))).status).toBe(200);
  expect((await call("post", `/${upload.id}/complete`).send({})).status).toBe(202);
  await waitForUploadWork(upload.id);
  const done = await call("get", `/${upload.id}`);
  expect(done.status, done.text).toBe(200);
  expect(done.body.upload.status).toBe("complete");
  expect(
    (await call("post", `/${upload.id}/complete`).send({})).body.upload.asset
      .id,
  ).toBe(done.body.upload.asset.id);
  expect(fake.put).toHaveBeenCalledOnce();
  expect(await assets().countDocuments()).toBe(1);
  expect(await db().collection("content_upload_chunks").countDocuments()).toBe(
    0,
  );
  const h = createHash("sha256");
  for await (const c of bucket().openDownloadStream(
    new mongoose.mongo.ObjectId(done.body.upload.asset.id),
  ))
    h.update(c);
  expect(h.digest("hex")).toBe(hash(file));
  expect(
    (await db().collection("content_control").findOne({ _id: "quota" }))?.bytes,
  ).toBe(file.length);
});
it("rejects oversized video, unsupported MIME and corrupt or conflicting chunks", async () => {
  const file = video(64),
    { upload } = await start(file);
  expect(
    (
      await call("post").send({
        eventId: crypto.randomUUID(),
        mime: "video/mp4",
        size: 250 * 1024 * 1024 + 1,
        sha256: hash(file),
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await call("post").send({
        eventId: crypto.randomUUID(),
        mime: "image/png",
        size: 64,
        sha256: hash(file),
      })
    ).status,
  ).toBe(400);
  expect((await part(upload.id, 0, file, "0".repeat(64))).status).toBe(400);
  expect((await part(upload.id, 0, file)).status).toBe(200);
  const other = video(64);
  other[60] = 1;
  expect((await part(upload.id, 0, other)).status).toBe(409);
  expect((await part(upload.id, 1, file)).status).toBe(400);
});
it("reserves capacity once, cancels idempotently and never exposes partial uploads", async () => {
  vi.stubEnv("CONTENT_QUOTA_BYTES", "100");
  const file = video(64),
    { upload, body } = await start(file);
  expect((await call("post").send(body)).status).toBe(200);
  expect(
    (await call("post").send({ ...body, eventId: crypto.randomUUID() })).status,
  ).toBe(413);
  await part(upload.id, 0, file);
  expect((await call("delete", "/" + upload.id).send({})).status).toBe(200);
  expect((await call("delete", "/" + upload.id).send({})).status).toBe(200);
  expect(await assets().countDocuments()).toBe(0);
  expect(await db().collection("content_upload_chunks").countDocuments()).toBe(
    0,
  );
  expect(
    (await db().collection("content_control").findOne({ _id: "quota" }))?.bytes,
  ).toBe(0);
  expect((await part(upload.id, 0, file)).status).toBe(409);
});
it("requires current upload permission and uploader identity for every chunk", async () => {
  const file = video(64),
    { upload } = await start(file);
  const second = await AdminUser.create({
    name: "Another owner",
    email: "second@example.test",
    role: "owner",
    passwordHash: "unused",
  });
  const secondToken = signAccessToken({
    sub: second.id,
    email: second.email,
    role: "owner",
    ver: 0,
  });
  expect(
    (
      await request(app)
        .get(root + "/" + upload.id)
        .auth(secondToken, { type: "bearer" })
    ).status,
  ).toBe(404);
  await AdminUser.updateOne({ _id: actor }, { $set: { active: false } });
  expect((await part(upload.id, 0, file)).status).toBe(401);
  expect(await db().collection("content_upload_chunks").countDocuments()).toBe(
    0,
  );
});
it("verifies the entire digest and current authorization before creating an asset", async () => {
  const file = video(64),
    { upload } = await start(file, { sha256: "0".repeat(64) });
  await part(upload.id, 0, file);
  expect((await call("post", `/${upload.id}/complete`).send({})).status).toBe(
    202,
  );
  await waitForUploadWork(upload.id);
  expect((await call("get", "/"+upload.id)).body.upload.error).toMatch(/checksum/);
  expect(await assets().countDocuments()).toBe(0);
  expect(fake.put).not.toHaveBeenCalled();
  fake.remove.mockClear();
  const next = await start(file);
  await part(next.upload.id, 0, file);
  fake.put.mockImplementationOnce(async () => {
    await items().updateOne(
      { _id: new mongoose.mongo.ObjectId(itemId) },
      { $set: { archived: true } },
    );
    return {
      key: "unused",
      bucket: "private",
      endpoint: "https://example.r2.cloudflarestorage.com",
    };
  });
  expect(
    (await call("post", `/${next.upload.id}/complete`).send({})).status,
  ).toBe(202);
  await waitForUploadWork(next.upload.id);
  expect(await assets().countDocuments()).toBe(0);
  expect(fake.remove).toHaveBeenCalledOnce();
});

it("checks the active role grant at initialization, chunks and after R2 transfer", async () => {
  const role = await AccessRole.create({
    name: "Uploader",
    grants: [{ resource: "content", action: "upload", scope: "all" }],
  });
  await AdminUser.updateOne(
    { _id: actor },
    {
      $set: {
        role: "member",
        accessRoles: [{ roleId: role.id, projectIds: null }],
      },
    },
  );
  const file = video(64),
    body = {
      eventId: crypto.randomUUID(),
      mime: "video/mp4",
      size: 64,
      sha256: hash(file),
    };
  expect((await call("post").send(body)).status).toBe(403);
  const grants = [
    { resource: "content", action: "read", scope: "all" },
    { resource: "content", action: "upload", scope: "all" },
  ];
  await AccessRole.updateOne({ _id: role.id }, { $set: { grants } });
  const { upload } = await start(file);
  await AccessRole.updateOne(
    { _id: role.id },
    { $set: { grants: [grants[0]] } },
  );
  expect((await part(upload.id, 0, file)).status).toBe(403);
  await AccessRole.updateOne({ _id: role.id }, { $set: { grants } });
  await part(upload.id, 0, file);
  fake.put.mockImplementationOnce(async (key) => {
    await AccessRole.updateOne(
      { _id: role.id },
      { $set: { grants: [grants[0]] } },
    );
    return {
      key,
      bucket: "private",
      endpoint: "https://example.r2.cloudflarestorage.com",
    };
  });
  expect((await call("post", `/${upload.id}/complete`).send({})).status).toBe(
    202,
  );
  await waitForUploadWork(upload.id);
  expect((await call("get", "/"+upload.id)).status).toBe(403);
  expect(await assets().countDocuments()).toBe(0);
  expect(await db().collection("content_media.files").countDocuments()).toBe(0);
});
it("cancels a finalization in flight without publishing assets or leaking quota", async () => {
  const file = video(64),
    { upload } = await start(file);
  await part(upload.id, 0, file);
  let release!: () => void, entered!: () => void;
  const waiting = new Promise<void>((r) => (release = r)),
    ready = new Promise<void>((r) => (entered = r));
  fake.put.mockImplementationOnce(async (key) => {
    entered();
    await waiting;
    return {
      key,
      bucket: "private",
      endpoint: "https://example.r2.cloudflarestorage.com",
    };
  });
  const completing = call("post", `/${upload.id}/complete`)
    .send({})
    .then((r) => r);
  await ready;
  try {
    expect((await call("delete", "/" + upload.id).send({})).status).toBe(200);
  } finally {
    release();
  }
  expect((await completing).status).toBe(202);
  await waitForUploadWork(upload.id);
  expect(await assets().countDocuments()).toBe(0);
  expect(await db().collection("content_media.files").countDocuments()).toBe(0);
  expect(
    (await db().collection("content_control").findOne({ _id: "quota" }))?.bytes,
  ).toBe(0);
});
it("accepts the250MiB video boundary and expires abandoned sessions with capacity returned", async () => {
  const file = video(64),
    { upload } = await start(file, { size: 250 * 1024 * 1024 });
  expect(upload.totalChunks).toBe(32);
  await db()
    .collection("content_upload_sessions")
    .updateOne({ _id: upload.id }, { $set: { expiresAt: new Date(0) } });
  expect((await call("get", "/" + upload.id)).status).toBe(409);
  expect(
    (await db().collection("content_control").findOne({ _id: "quota" }))?.bytes,
  ).toBe(0);
  expect((await call("get", "/" + upload.id)).body.upload.status).toBe(
    "cancelled",
  );
});

it('returns capacity when cancellation wins before initialization reserve acknowledges',async()=>{
 const file=video(64),eventId=crypto.randomUUID(),projectId=root.split('/')[5];
 const sessionId=createHash('sha256').update(`${actor}:${projectId}:${itemId}:${eventId}`).digest('hex').slice(0,24);
 let release!:()=>void,entered!:()=>void;const wait=new Promise<void>(r=>release=r),ready=new Promise<void>(r=>entered=r);
 const original=storage.reserve;vi.spyOn(storage,'reserve').mockImplementationOnce(async(...args)=>{entered();await wait;return original(...args);});
 const starting=call('post').send({eventId,mime:'video/mp4',size:64,sha256:hash(file)}).then(r=>r);
 await ready;try{expect((await call('delete','/'+sessionId).send({})).status).toBe(200);}finally{release();}
 expect((await starting).body.upload.status).toBe('cancelled');expect((await db().collection('content_control').findOne({_id:'quota'}))?.bytes).toBe(0);
});

it('preserves verified resumable reservations and chunks through backup inspection',async()=>{
 const {inspect,reconcileOffline}=await import('../../../operations/content/media.mjs');
 const file=video(64),{upload}=await start(file);await part(upload.id,0,file);
 expect(await inspect(db())).toEqual({count:0,bytes:0});
 await db().collection('content_upload_chunks').updateOne({_id:upload.id+':0'},{$set:{sha256:'0'.repeat(64)}});
 await expect(inspect(db())).rejects.toThrow('integrity');
 await reconcileOffline(db());expect((await call('get','/'+upload.id)).body.upload.status).toBe('cancelled');expect(await inspect(db())).toEqual({count:0,bytes:0});
});
