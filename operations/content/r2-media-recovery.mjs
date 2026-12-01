import { createHash, createDecipheriv } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, mkdtemp, open, rm, statfs } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const objectId = /^[a-f0-9]{24}$/,
  sha = /^[a-f0-9]{64}$/;
const endpoint =
  /^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/;
const bucket = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const formats = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "video/mp4",
]);
const magic = Buffer.from("MSBKP001");
export function validateR2AssetMetadata(asset, config) {
  const assetId = String(asset._id);
  if (
    asset.storage !== "r2" ||
    ![assetId, asset.projectId, asset.itemId].every(
      (v) => typeof v === "string" && objectId.test(v),
    ) ||
    !formats.has(asset.mime) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > (asset.mime === "video/mp4" ? 250 : 25) * 1024 * 1024 ||
    !sha.test(asset.sha256 ?? "")
  )
    throw Error("Invalid R2 media metadata");
  const original = asset.r2,
    recovery = asset.r2Recovery;
  if (
    !original ||
    !recovery ||
    !endpoint.test(original.endpoint ?? "") ||
    !bucket.test(original.bucket ?? "") ||
    original.key !== `assets/${asset.projectId}/${asset.itemId}/${assetId}` ||
    recovery.key !==
      `backups/media/${asset.projectId}/${asset.itemId}/${assetId}.enc` ||
    recovery.endpoint !== original.endpoint ||
    recovery.bucket !== original.bucket ||
    recovery.size !== asset.size + 36 ||
    !sha.test(recovery.sha256 ?? "")
  )
    throw Error("Invalid R2 original or encrypted recovery reference");
  if (
    config &&
    (original.bucket !== config.bucket || original.endpoint !== config.endpoint)
  )
    throw Error(
      "R2 media destination differs from the configured private store",
    );
  return {
    assetId,
    projectId: asset.projectId,
    itemId: asset.itemId,
    mime: asset.mime,
    size: asset.size,
    sha256: asset.sha256,
    r2: {
      key: original.key,
      bucket: original.bucket,
      endpoint: original.endpoint,
    },
    r2Recovery: {
      key: recovery.key,
      bucket: recovery.bucket,
      endpoint: recovery.endpoint,
      size: recovery.size,
      sha256: recovery.sha256,
    },
  };
}
export async function openRecoveryStore() {
  const { R2Store, r2Config } = await import("../../backend/dist/lib/r2.js");
  const config = r2Config();
  if (!config) throw Error("Private R2 recovery configuration is required");
  return new R2Store(config);
}
async function recoveryKey(options) {
  const value =
    options.key ??
    (await readFile(
      options.keyFile ?? process.env.CONTENT_BACKUP_KEY_FILE ?? "",
    ).catch(() => {
      throw Error(
        "Set CONTENT_BACKUP_KEY_FILE to the existing media backup key",
      );
    }));
  if (!Buffer.isBuffer(value) || value.length !== 32)
    throw Error("The existing media recovery key must contain32 bytes");
  return value;
}
async function spaceFor(asset, options) {
  const space = await statfs(options.temporaryRoot ?? tmpdir());
  if (space.bavail * space.bsize < asset.size * 2 + 512 * 1024 * 1024)
    throw Error("Not enough temporary space for bounded media recovery");
}
async function verifyOriginal(asset, store) {
  const stream = await store.get(asset.r2.key, asset.size, asset.sha256),
    hash = createHash("sha256");
  let bytes = 0;
  try {
    for await (const part of stream) {
      bytes += part.length;
      if (bytes > asset.size)
        throw Error("Original media exceeds declared length");
      hash.update(part);
    }
    if (bytes !== asset.size || hash.digest("hex") !== asset.sha256)
      throw Error("Original media digest mismatch");
  } finally {
    stream.destroy();
  }
}
/** Authenticate the whole envelope before any recovered file is published. */
async function decryptRecovery(asset, store, key, output) {
  const stream = await store.get(
    asset.r2Recovery.key,
    asset.r2Recovery.size,
    asset.r2Recovery.sha256,
  );
  let header = Buffer.alloc(0),
    tail = Buffer.alloc(0),
    decipher,
    encodedBytes = 0,
    decodedBytes = 0;
  const encodedHash = createHash("sha256"),
    decodedHash = createHash("sha256");
  const consume = async (bytes) => {
    decodedBytes += bytes.length;
    if (decodedBytes > asset.size)
      throw Error("Recovered media exceeds its declared length");
    decodedHash.update(bytes);
    if (output) await output.writeFile(bytes);
  };
  try {
    for await (const value of stream) {
      let part = Buffer.isBuffer(value) ? value : Buffer.from(value);
      encodedBytes += part.length;
      if (encodedBytes > asset.r2Recovery.size)
        throw Error("Encrypted media exceeds its declared length");
      encodedHash.update(part);
      if (header.length < 20) {
        const count = Math.min(20 - header.length, part.length);
        header = Buffer.concat([header, part.subarray(0, count)]);
        part = part.subarray(count);
        if (header.length < 20) continue;
        if (!header.subarray(0, 8).equals(magic))
          throw Error("Unknown encrypted media format");
        decipher = createDecipheriv("aes-256-gcm", key, header.subarray(8));
        decipher.setAAD(header);
      }
      const pending = Buffer.concat([tail, part]);
      if (pending.length > 16) {
        await consume(decipher.update(pending.subarray(0, -16)));
        tail = Buffer.from(pending.subarray(-16));
      } else tail = pending;
    }
    if (
      !decipher ||
      tail.length !== 16 ||
      encodedBytes !== asset.r2Recovery.size ||
      encodedHash.digest("hex") !== asset.r2Recovery.sha256
    )
      throw Error("Encrypted media is truncated or corrupt");
    decipher.setAuthTag(tail);
    await consume(decipher.final());
    if (
      decodedBytes !== asset.size ||
      decodedHash.digest("hex") !== asset.sha256
    )
      throw Error("Recovered media digest mismatch");
    return { size: decodedBytes, sha256: asset.sha256 };
  } finally {
    stream.destroy();
  }
}
export async function verifyR2Asset(input, options = {}) {
  const own = !options.store,
    store = options.store ?? (await openRecoveryStore());
  try {
    const asset = validateR2AssetMetadata(input, store.config);
    await spaceFor(asset, options);
    const key = await recoveryKey(options);
    await verifyOriginal(asset, store);
    return await decryptRecovery(asset, store, key);
  } finally {
    if (own) store.close();
  }
}
const missing = (error) =>
  error?.$metadata?.httpStatusCode === 404 ||
  ["NoSuchKey", "NotFound"].includes(error?.name);
const integrityFailure = (error) =>
  /^(?:Remote object (?:metadata|size|digest) mismatch|Original media (?:digest mismatch|exceeds declared length))$/.test(
    error?.message ?? "",
  );
export async function restoreR2Original(input, options = {}) {
  const own = !options.store,
    store = options.store ?? (await openRecoveryStore());
  let directory;
  try {
    const asset = validateR2AssetMetadata(input, store.config);
    await spaceFor(asset, options);
    const key = await recoveryKey(options);
    let exists = true;
    try {
      await store.head(asset.r2.key);
    } catch (error) {
      if (!missing(error)) throw error;
      exists = false;
    }
    if (exists) {
      try {
        await verifyOriginal(asset, store);
        return { restored: false, size: asset.size, sha256: asset.sha256 };
      } catch (error) {
        if (missing(error)) exists = false;
        else {
          if (!integrityFailure(error)) throw error;
          if (!options.replaceCorrupt)
            throw Error(
              "Existing original is corrupt; explicit --replace-corrupt is required",
            );
        }
      }
    }
    directory = await mkdtemp(
      join(options.temporaryRoot ?? tmpdir(), "maple-r2-recover-"),
    );
    const path = join(directory, "authenticated-original"),
      file = await open(path, "wx", 0o600);
    try {
      await decryptRecovery(asset, store, key, file);
      await file.sync();
    } finally {
      await file.close();
    }
    await store.put(
      asset.r2.key,
      createReadStream(path),
      asset.size,
      asset.sha256,
      asset.mime,
      exists && options.replaceCorrupt === true,
    );
    await verifyOriginal(asset, store);
    return { restored: true, size: asset.size, sha256: asset.sha256 };
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
    if (own) store.close();
  }
}
async function main() {
  const [command, assetId, flag] = process.argv.slice(2);
  if (
    !["verify", "restore"].includes(command) ||
    !objectId.test(assetId ?? "") ||
    (flag && !(command === "restore" && flag === "--replace-corrupt"))
  )
    throw Error("Use verify ASSET_ID or restore ASSET_ID [--replace-corrupt]");
  const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  );
  const { MongoClient, ObjectId } = require("mongoose").mongo;
  if (!process.env.MONGODB_URI || !process.env.MONGODB_DB)
    throw Error("Set the intended database connection and name");
  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    await client.connect();
    const asset = await client
      .db(process.env.MONGODB_DB)
      .collection("content_assets")
      .findOne({ _id: new ObjectId(assetId) });
    if (!asset) throw Error("Asset not found");
    const result = await (command === "verify"
      ? verifyR2Asset(asset)
      : restoreR2Original(asset, {
          replaceCorrupt: flag === "--replace-corrupt",
        }));
    console.log(JSON.stringify({ assetId, command, ...result }));
  } finally {
    await client.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch(() => {
    console.error(
      "R2 media recovery failed. No recovery copy was deleted; check the selected asset, storage configuration and existing backup key.",
    );
    process.exitCode = 1;
  });
