import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { Readable } from "node:stream";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mongoose from "mongoose";
import { db, bucket as mediaBucket } from "../modules/content/storage.js";
import { finished } from "node:stream/promises";
import { createItem } from "../modules/content/workflow.js";
import { encryptFile } from "../../../operations/content/local-backup.mjs";
import {
  validateR2AssetMetadata,
  verifyR2Asset,
  restoreR2Original,
} from "../../../operations/content/r2-media-recovery.mjs";
import {
  inspect,
  backup,
  verify,
  reconcileOffline,
} from "../../../operations/content/media.mjs";
const sha = (v: Buffer) => createHash("sha256").update(v).digest("hex");
const projectId = "111111111111111111111111",
  itemId = "222222222222222222222222",
  assetId = "333333333333333333333333";
const config = {
  bucket: "private-library",
  endpoint: "https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com",
  prefix: "maple-studios",
};
let directory: string,
  key: Buffer,
  plain: Buffer,
  encoded: Buffer,
  asset: {
    _id: mongoose.mongo.ObjectId;
    projectId: string;
    itemId: string;
    mime: string;
    size: number;
    sha256: string;
    storage: string;
    r2: { bucket: string; endpoint: string; key: string };
    r2Recovery: {
      bucket: string;
      endpoint: string;
      key: string;
      size: number;
      sha256: string;
    };
  };
const objects = new Map<string, Buffer>();
const store = {
  config,
  get: vi.fn(async (k: string) => {
    const value = objects.get(k);
    if (!value)
      throw Object.assign(Error("Missing object"), {
        name: "NoSuchKey",
        $metadata: { httpStatusCode: 404 },
      });
    return Readable.from(
      Array.from({ length: Math.ceil(value.length / 7) }, (_, i) =>
        value.subarray(i * 7, (i + 1) * 7),
      ),
    );
  }),
  head: vi.fn(async (k: string) => {
    const v = objects.get(k);
    if (!v)
      throw Object.assign(Error("Missing object"), {
        name: "NoSuchKey",
        $metadata: { httpStatusCode: 404 },
      });
    return { size: v.length, sha256: sha(v) };
  }),
  put: vi.fn(
    async (
      k: string,
      body: Readable,
      size: number,
      digest: string,
      _mime: string,
      replace = false,
    ) => {
      if (objects.has(k) && !replace) throw Error("Object already exists");
      const parts: Buffer[] = [];
      for await (const p of body) parts.push(p);
      const v = Buffer.concat(parts);
      expect(v.length).toBe(size);
      expect(sha(v)).toBe(digest);
      objects.set(k, v);
      return { k, bucket: config.bucket, endpoint: config.endpoint };
    },
  ),
  close: vi.fn(),
};
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "r2-primary-test-"));
  key = randomBytes(32);
  plain = randomBytes(90);
  await writeFile(join(directory, "plain"), plain);
  await encryptFile(
    join(directory, "plain"),
    join(directory, "encrypted"),
    key,
  );
  encoded = await readFile(join(directory, "encrypted"));
  vi.clearAllMocks();
  objects.clear();
  asset = {
    _id: new mongoose.mongo.ObjectId(assetId),
    projectId,
    itemId,
    mime: "video/mp4",
    size: plain.length,
    sha256: sha(plain),
    storage: "r2",
    r2: { ...config, key: `assets/${projectId}/${itemId}/${assetId}` },
    r2Recovery: {
      bucket: config.bucket,
      endpoint: config.endpoint,
      key: `backups/media/${projectId}/${itemId}/${assetId}.enc`,
      size: encoded.length,
      sha256: sha(encoded),
    },
  };
  objects.set(asset.r2.key, plain);
  objects.set(asset.r2Recovery.key, encoded);
  for (const name of [
    "content_items",
    "content_assets",
    "content_media.files",
    "content_media.chunks",
    "content_control",
    "content_upload_sessions",
    "content_upload_chunks",
    "businessprojects",
  ])
    await db().collection(name).deleteMany({});
  await db()
    .collection("businessprojects")
    .insertOne({ _id: new mongoose.mongo.ObjectId(projectId) });
  await db()
    .collection("content_items")
    .insertOne({
      _id: new mongoose.mongo.ObjectId(itemId),
      ...createItem(
        projectId,
        { title: "Recovery", channels: ["instagram"] },
        assetId,
      ),
    });
  await db().collection("content_assets").insertOne(asset);
  await db()
    .collection("content_control")
    .insertOne({ _id: "quota", bytes: plain.length, reservations: {} });
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
it("verifies both R2 original and AES-GCM recovery without a GridFS copy", async () => {
  expect(validateR2AssetMetadata(asset, config).size).toBe(plain.length);
  expect(
    await verifyR2Asset(asset, { store, key, temporaryRoot: directory }),
  ).toEqual({ size: plain.length, sha256: sha(plain) });
  expect(await inspect(db(), { store, key, temporaryRoot: directory })).toEqual(
    { count: 1, bytes: plain.length },
  );
  expect(store.put).not.toHaveBeenCalled();
});
it("rejects wrong scope, malformed encrypted metadata and damaged recovery authentication", async () => {
  expect(() =>
    validateR2AssetMetadata(
      { ...asset, r2Recovery: { ...asset.r2Recovery, key: asset.r2.key } },
      config,
    ),
  ).toThrow();
  expect(() =>
    validateR2AssetMetadata(
      { ...asset, r2Recovery: { ...asset.r2Recovery, size: plain.length } },
      config,
    ),
  ).toThrow();
  expect(() =>
    validateR2AssetMetadata(
      { ...asset, r2: { ...asset.r2, bucket: "another-bucket" } },
      config,
    ),
  ).toThrow();
  const damaged = Buffer.from(encoded);
  damaged[damaged.length - 1] ^= 1;
  objects.set(asset.r2Recovery.key, damaged);
  asset.r2Recovery.sha256 = sha(damaged);
  await expect(
    verifyR2Asset(asset, { store, key, temporaryRoot: directory }),
  ).rejects.toThrow();
  expect(store.put).not.toHaveBeenCalled();
});
it("restores a missing original from the encrypted copy and is idempotent without overwriting a valid original", async () => {
  objects.delete(asset.r2.key);
  expect(
    await restoreR2Original(asset, { store, key, temporaryRoot: directory }),
  ).toMatchObject({ restored: true });
  expect(objects.get(asset.r2.key)).toEqual(plain);
  expect(store.put).toHaveBeenCalledTimes(1);
  expect(
    await restoreR2Original(asset, { store, key, temporaryRoot: directory }),
  ).toMatchObject({ restored: false });
  expect(store.put).toHaveBeenCalledTimes(1);
});
it("requires explicit replacement for corrupt originals and never writes unauthenticated recovery bytes", async () => {
  objects.set(asset.r2.key, Buffer.alloc(plain.length));
  await expect(
    restoreR2Original(asset, { store, key, temporaryRoot: directory }),
  ).rejects.toThrow(/replace|existing|corrupt/i);
  expect(store.put).not.toHaveBeenCalled();
  expect(
    await restoreR2Original(asset, {
      store,
      key,
      temporaryRoot: directory,
      replaceCorrupt: true,
    }),
  ).toMatchObject({ restored: true });
  expect(objects.get(asset.r2.key)).toEqual(plain);
  objects.delete(asset.r2.key);
  store.put.mockClear();
  await expect(
    restoreR2Original(asset, {
      store,
      key: randomBytes(32),
      temporaryRoot: directory,
    }),
  ).rejects.toThrow();
  expect(store.put).not.toHaveBeenCalled();
});
it("writes a schema9 metadata-only snapshot without reading R2 and rejects metadata tampering before remote verification", async () => {
  const path = join(directory, "database.gz");
  await backup(db(), "mongodb://127.0.0.1:27017", path, {
    pauseMs: 5000,
    dump: async (args: string[]) => {
      await writeFile(
        args.find((a) => a.startsWith("--archive="))!.slice(10),
        "fixture",
      );
    },
  });
  const manifest = JSON.parse(await readFile(path + ".manifest.json", "utf8"));
  expect(manifest.schema).toBe(12);
  expect(manifest.evidence.r2_media_references.count).toBe(1);
  expect(store.get).not.toHaveBeenCalled();
  await db()
    .collection("content_assets")
    .updateOne(
      { _id: asset._id },
      { $set: { "r2Recovery.sha256": "0".repeat(64) } },
    );
  await expect(
    verify(db(), manifest, db().databaseName, undefined, {
      store,
      key,
      temporaryRoot: directory,
    }),
  ).rejects.toThrow(/inventory/);
  expect(store.get).not.toHaveBeenCalled();
});

it("cleans an interrupted local primary copy only after both remote copies verify", async () => {
  const out = mediaBucket().openUploadStreamWithId(asset._id, assetId);
  out.end(plain);
  await finished(out);
  const damaged = Buffer.from(encoded);
  damaged[damaged.length - 1] ^= 1;
  objects.set(asset.r2Recovery.key, damaged);
  await expect(
    reconcileOffline(db(), 1, { store, key, temporaryRoot: directory }),
  ).rejects.toThrow();
  expect(await db().collection("content_media.files").countDocuments()).toBe(1);
  objects.set(asset.r2Recovery.key, encoded);
  expect(
    (await reconcileOffline(db(), 1, { store, key, temporaryRoot: directory }))
      .removed,
  ).toBe(1);
  expect(await db().collection("content_media.files").countDocuments()).toBe(0);
  expect(await db().collection("content_assets").countDocuments()).toBe(1);
  expect(objects.size).toBe(2);
});
it("retains schema1 and2 verification for databases without R2-primary media", async () => {
  await db().collection("content_assets").deleteMany({});
  await db()
    .collection("content_control")
    .updateOne({ _id: "quota" }, { $set: { bytes: 0 } });
  const path = join(directory, "legacy.gz");
  await backup(db(), "mongodb://127.0.0.1:27017", path, {
    pauseMs: 5000,
    dump: async (args: string[]) => {
      await writeFile(
        args.find((a) => a.startsWith("--archive="))!.slice(10),
        "fixture",
      );
    },
  });
  const manifest = JSON.parse(await readFile(path + ".manifest.json", "utf8"));
  delete manifest.evidence.r2_media_references;
  delete manifest.evidence.content_publishing_jobs;
  delete manifest.evidence.content_publish_destinations;
  for(const name of ["content_source_imports","content_studio_jobs","content_studio_settings","content_studio_admission","content_ideas","content_idea_history"])delete manifest.evidence[name];
  delete manifest.evidence.content_studio_styles;
  delete manifest.evidence.content_studio_style_versions;
  delete manifest.evidence.sales_proposals;delete manifest.evidence.client_sales_handoffs;
  for(const name of ['content_studio_characters','content_studio_character_versions','content_studio_character_sheets'])delete manifest.evidence[name];
  for(const name of ['content_reel_stills','content_reel_still_runs','content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products'])delete manifest.evidence[name];
  manifest.schema = 2;
  expect(await verify(db(), manifest, db().databaseName)).toEqual({
    count: 0,
    bytes: 0,
  });
  manifest.schema = 1;
  delete manifest.evidence.content_upload_sessions;
  delete manifest.evidence.content_upload_chunks;
  expect(await verify(db(), manifest, db().databaseName)).toEqual({
    count: 0,
    bytes: 0,
  });
  expect(store.get).not.toHaveBeenCalled();
});
it("does not replace an original on a transient read failure even with explicit corruption repair", async () => {
  store.get.mockRejectedValueOnce(
    Object.assign(Error("Network unavailable"), { code: "ECONNRESET" }),
  );
  await expect(
    restoreR2Original(asset, {
      store,
      key,
      replaceCorrupt: true,
      temporaryRoot: directory,
    }),
  ).rejects.toThrow("Network");
  expect(store.put).not.toHaveBeenCalled();
});
it('verifies an R2 reference visual using its private source parent',async()=>{
 const actor='444444444444444444444444';await db().collection('content_items').deleteMany({});await db().collection('adminusers').insertOne({_id:new mongoose.mongo.ObjectId(actor)});
 await db().collection('content_source_imports').insertOne({_id:itemId as never,projectId,actorId:actor,kind:'visual',name:'Reference',mime:asset.mime,sha256:asset.sha256,referenceOnly:true,storedBytes:0,sections:[],revision:1,asset:{id:assetId,mime:asset.mime,size:asset.size,sha256:asset.sha256}});
 try{expect(await inspect(db(),{store,key,temporaryRoot:directory})).toEqual({count:1,bytes:asset.size});}finally{await db().collection('content_source_imports').deleteMany({});}
});
