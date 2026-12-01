import { it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { mkdtemp, rm, access, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { finished } from "node:stream/promises";
import mongoose from "mongoose";
import { db, bucket, assets, withWrite } from "../modules/content/storage.js";
import { createItem, review } from "../modules/content/workflow.js";
import {
  backup,
  verify,
  inspect,
  reconcileOffline,
} from "../../../operations/content/media.mjs";
import {
  validSignature,
  maxBytes,
  uploadsEnabled,
} from "../modules/content/assets.js";
import { vi } from "vitest";
afterEach(() => vi.unstubAllEnvs());
it("accepts supported signature prefixes and keeps production uploads behind both switches", () => {
  for (const [mime, prefix] of [
    ["image/jpeg", "ffd8ff"],
    ["image/png", "89504e470d0a1a0a"],
    ["image/webp", "524946460000000057454250"],
    ["application/pdf", "255044462d"],
    ["video/mp4", "000000186674797069736f6d00000000"],
  ]) {
    expect(validSignature(mime!, Buffer.from(prefix!, "hex"))).toBe(true);
    expect(validSignature(mime!, Buffer.from("<html>"))).toBe(false);
  }
  expect(maxBytes).toBe(26214400);
  try {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONTENT_MEDIA_RECOVERY_VERIFIED", "false");
    vi.stubEnv("CONTENT_PRIVATE_UPLOADS_ENABLED", "true");
    expect(uploadsEnabled()).toBe(false);
    vi.stubEnv("CONTENT_MEDIA_RECOVERY_VERIFIED", "true");
    expect(uploadsEnabled()).toBe(true);
  } finally {
    vi.unstubAllEnvs();
  }
});
it("fails a bounded backup when a writer cannot drain and safely reopens writes", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "content-failed-backup-"));
  try {
    await withWrite(async () => {
      await expect(
        backup(db(), "mongodb://127.0.0.1", join(tmp, "artifact"), {
          pauseMs: 100,
        }),
      ).rejects.toThrow("drain");
    });
    await expect(access(join(tmp, "artifact"))).rejects.toThrow();
    expect(
      (
        await db()
          .collection("content_control")
          .findOne({ _id: "gate" as never })
      )?.lastBackup,
    ).toBe("failed");
    expect(await withWrite(async () => true)).toBe(true);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
const hasMongoTools = () => {
  try {
    execFileSync("mongodump", ["--version"], { stdio: "ignore" });
    execFileSync("mongorestore", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
it.skipIf(!hasMongoTools())(
  "restores a real guarded dump with approved media and detects interrupted uploads",
  async () => {
    const original = db(),
      tmp = await mkdtemp(join(tmpdir(), "content-drill-"));
    const restored = mongoose.connection
      .getClient()
      .db("isolated_content_drill");
    const uri = "mongodb://127.0.0.1:" + mongoose.connection.port;
    try {
      const file = new mongoose.mongo.ObjectId(),
        projectId = new mongoose.mongo.ObjectId().toHexString(),
        itemId = new mongoose.mongo.ObjectId();
      await original.collection("businessprojects").insertOne({
        _id: new mongoose.mongo.ObjectId(projectId),
        title: "Drill project",
      });
      const bytes = Buffer.from("%PDF-1.4\nsynthetic fixture"),
        sha256 = createHash("sha256").update(bytes).digest("hex");
      const stream = bucket().openUploadStreamWithId(file, String(file));
      stream.end(bytes);
      await finished(stream);
      const ref = {
        id: String(file),
        mime: "application/pdf",
        sha256,
        size: bytes.length,
      };
      await assets().insertOne({
        _id: file,
        projectId,
        itemId: String(itemId),
        createdAt: new Date(0),
        mime: ref.mime,
        size: ref.size,
        sha256,
      });
      const item = createItem(
        projectId,
        { title: "Recovery sample", channels: ["x"] },
        "a",
      );
      const v = item.variants[0]!;
      v.assets = [ref];
      review(item, v, "submit", "a", false, {});
      review(item, v, "approve", "b", false, {});
      review(item, v, "publish", "b", false, {
        publishedUrl: "https://example.test/p",
      });
      await original
        .collection("content_items")
        .insertOne({ _id: itemId, ...item });
      await original
        .collection("content_control")
        .updateOne(
          { _id: "quota" as never },
          { $set: { bytes: bytes.length } },
          { upsert: true },
        );
      const archive = join(tmp, "archive.gz");
      await backup(original, uri, archive);
      const manifest = JSON.parse(
        await readFile(archive + ".manifest.json", "utf8"),
      );
      const check = () =>
        verify(restored, manifest, original.databaseName, String(itemId));
      await expect(check()).rejects.toThrow("identity");
      await promisify(execFile)(
        "mongorestore",
        [
          "--uri",
          uri,
          "--archive=" + archive,
          "--gzip",
          "--nsFrom=" + original.databaseName + ".*",
          "--nsTo=" + restored.databaseName + ".*",
        ],
        { timeout: 20000 },
      );
      expect(await check()).toEqual({ count: 1, bytes: bytes.length });
      await expect(
        verify(restored, manifest, "wrong", String(itemId)),
      ).rejects.toThrow("source database");
      await expect(
        verify(
          restored,
          manifest,
          original.databaseName,
          new mongoose.mongo.ObjectId().toHexString(),
        ),
      ).rejects.toThrow("known item");
      const copy = await restored
        .collection("content_items")
        .findOne({ _id: itemId });
      expect(copy?.variants[0].publications).toEqual(v.publications);
      await restored.collection("content_media.chunks").insertOne({
        files_id: new mongoose.mongo.ObjectId(),
        n: 0,
        data: Buffer.from("interrupted"),
      });
      await expect(check()).rejects.toThrow("orphan chunks");
      expect((await reconcileOffline(restored)).removed).toBe(1);
      expect(await check()).toEqual({ count: 1, bytes: bytes.length });
      await restored
        .collection("content_items")
        .updateOne({ _id: itemId }, { $set: { title: "Different metadata" } });
      await expect(check()).rejects.toThrow("inventory");
      await restored
        .collection("content_items")
        .updateOne({ _id: itemId }, { $set: { title: item.title } });
      const extra = new mongoose.mongo.ObjectId();
      await restored.collection("content_assets").insertOne({
        _id: extra,
        projectId,
        itemId: new mongoose.mongo.ObjectId().toHexString(),
      });
      await expect(check()).rejects.toThrow("parent item");
      await restored.collection("content_assets").deleteOne({ _id: extra });
      await restored
        .collection("businessprojects")
        .deleteOne({ _id: new mongoose.mongo.ObjectId(projectId) });
      await expect(check()).rejects.toThrow("parent project");
      await restored
        .collection("businessprojects")
        .insertOne({ _id: new mongoose.mongo.ObjectId(projectId) });
      await restored
        .collection("content_assets")
        .updateOne({ _id: file }, { $set: { sha256: "invalid" } });
      await expect(check()).rejects.toThrow("reference");
      // Self-consistent empty namespaces still carry the gate identity from this exact dump.
      for (const name of [
        "content_items",
        "content_assets",
        "content_media.chunks",
        "content_media.files",
      ])
        await restored.collection(name).deleteMany({});
      await restored
        .collection("content_control")
        .updateOne({ _id: "quota" as never }, { $set: { bytes: 0 } });
      expect(await inspect(restored)).toEqual({ count: 0, bytes: 0 });
      await expect(check()).rejects.toThrow("inventory");
    } finally {
      await restored.dropDatabase();
      await rm(tmp, { recursive: true, force: true });
    }
  },
);

it("rejects inconsistent approved unpublished snapshots, actors, events and self-review reasons", async () => {
  const database = mongoose.connection
      .getClient()
      .db("isolated_content_approval_drill"),
    projectId = new mongoose.mongo.ObjectId(),
    itemId = new mongoose.mongo.ObjectId();
  await database
    .collection("businessprojects")
    .insertOne({ _id: projectId, title: "Review" });
  const item = createItem(
    projectId.toHexString(),
    { title: "Approval sample", channels: ["x"] },
    "a",
  );
  review(item, item.variants[0]!, "submit", "a", true, {});
  review(item, item.variants[0]!, "approve", "a", true, {
    reason: "Single editor",
  });
  await database
    .collection("content_items")
    .insertOne({ _id: itemId, ...item });
  expect(await inspect(database)).toEqual({ count: 0, bytes: 0 });
  for (const [field, patch, message] of [
    ["variants.0.snapshot", null, "review state"],
    ["variants.0.caption", "unexpected working copy", "Working variant"],
    ["brief", "unexpected brief", "Working brief"],
    ["variants.0.approvedBy", "other", "valid approval"],
    [
      "history",
      item.history.filter((e) => e.action !== "approve"),
      "valid approval",
    ],
    [
      "history",
      item.history.map((e) =>
        e.action === "approve" ? { ...e, reason: " " } : e,
      ),
      "valid approval",
    ],
  ] as const) {
    await database
      .collection("content_items")
      .updateOne({ _id: itemId }, { $set: { [field]: patch } });
    await expect(inspect(database)).rejects.toThrow(message);
    await database
      .collection("content_items")
      .replaceOne({ _id: itemId }, { _id: itemId, ...item });
  }
});

it('requires an explicit verified local-backup mode for local-only media storage',()=>{
 vi.stubEnv('NODE_ENV','production');vi.stubEnv('CONTENT_PRIVATE_UPLOADS_ENABLED','true');vi.stubEnv('CONTENT_MEDIA_RECOVERY_VERIFIED','false');
 vi.stubEnv('CONTENT_MEDIA_LOCAL_RECOVERY_VERIFIED','true');vi.stubEnv('CONTENT_MEDIA_BACKUP_MODE','');expect(uploadsEnabled()).toBe(false);
 vi.stubEnv('CONTENT_MEDIA_BACKUP_MODE','local');expect(uploadsEnabled()).toBe(true);
});
