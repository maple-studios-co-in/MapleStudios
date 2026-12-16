import { verifyClientHandoffs } from './client-handoff-recovery.mjs';
import { verifyProposalParents } from './proposal-recovery.mjs';
import {studioCollections,studioStyleCollections,studioCharacterCollections,reelStillCollections,reelClipCollections,directorCollections,reelEditCollections,productCollections,workReservation,verifyProducts,productAssetParent,productAssetReferenced,reelTemplateReferenced,verifyStudioStyles,verifyStudioCharacters,verifyReelStills,verifyReelClips,verifyReelEdits,reelStillReferenced,reelClipReferenced,reelEditReferenced,archivedUncharged,verifyArchivingNotes,archivedNamedByEdit,sourceExtractionBytes,sourceAssetParent,characterAssetParent,characterAssetReferenced,verifyStudioReferences,studioAssetReferenced} from './source-recovery.mjs';
// Run with the repository's installed backend dependencies.
import { isDeepStrictEqual } from "node:util";
import {
  validateR2AssetMetadata,
  verifyR2Asset,
  openRecoveryStore,
} from "./r2-media-recovery.mjs";
import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import {
  mkdtemp,
  writeFile,
  readFile,
  rm,
  link,
  chmod,
} from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { MongoClient, GridFSBucket, ObjectId, BSON } = require("mongoose").mongo;
const refs = (item) => [
  ...item.variants.flatMap((v) => [
    ...v.assets,
    ...(v.snapshot?.assets ?? []),
    ...v.publications.flatMap((p) => p.snapshot.assets),
  ]),
  ...item.history.flatMap((event) => event.snapshot?.assets ?? []),
];
/**
 * Whether anything names an archived video besides the render it was archived for. An archived video is not counted in
 * the quota, so it may not be in use anywhere: not on a draft, a version or a publication, and not in any record of its creative.
 *
 * The application holds the same rule when it decides whether a render may be archived (`assetInUse` in
 * backend/src/modules/content/reel-edit.ts). The two look in the same places, and a test checks them one by one.
 */
export async function archivedInUse(db, asset) {
  if (asset.library?.retain) return true;
  const item = ObjectId.isValid(asset.itemId)
    ? await db.collection("content_items").findOne({ _id: new ObjectId(asset.itemId), projectId: asset.projectId })
    : null;
  return (
    !item ||
    refs(item).some((r) => r.id === String(asset._id)) ||
    (await studioAssetReferenced(db, asset, item)) ||
    (await reelStillReferenced(db, asset)) ||
    (await reelClipReferenced(db, asset)) ||
    (await archivedNamedByEdit(db, asset)) ||
    reelTemplateReferenced(item, asset)
  );
}
async function verifyReferences(db) {
  await verifyStudioStyles(db);
  await verifyStudioCharacters(db);
  await verifyReelStills(db);
  await verifyReelClips(db);
  await verifyReelEdits(db);
  await verifyProducts(db);
  await verifyStudioReferences(db);
  for await (const item of db.collection("content_items").find()) {
    if (
      !(await db
        .collection("businessprojects")
        .findOne(
          { _id: new ObjectId(item.projectId) },
          { projection: { _id: 1 } },
        ))
    )
      throw Error("Missing parent project for item " + item._id);
    for (const variant of item.variants) {
      const verifySnapshot = (snapshot) => {
        const saved = item.history.find(
          (e) =>
            e.action === "submit" &&
            e.channel === variant.channel &&
            e.snapshot?.version === snapshot.version,
        );
        if (
          !saved ||
          saved.actor !== snapshot.submittedBy ||
          saved.version !== snapshot.version ||
          !isDeepStrictEqual(saved.snapshot, snapshot)
        )
          throw Error("Submission snapshot mismatch on item " + item._id);
      };
      const validateApproval = (snapshot, approvedBy) => {
        const approval = item.history.find(
          (e) =>
            e.action === "approve" &&
            e.channel === variant.channel &&
            e.version === snapshot.version &&
            e.actor === approvedBy,
        );
        if (
          !approvedBy ||
          !approval ||
          (approvedBy === snapshot.submittedBy && !approval.reason?.trim())
        )
          throw Error("Missing valid approval on item " + item._id);
      };
      const approved = ["approved", "published"].includes(variant.status);
      const submitted =
        approved || ["in_review", "changes_requested"].includes(variant.status);
      if (
        submitted !== Boolean(variant.snapshot) ||
        approved !== Boolean(variant.approvedBy)
      )
        throw Error("Inconsistent review state on item " + item._id);
      if (variant.snapshot) {
        verifySnapshot(variant.snapshot);
        if (variant.snapshot.channel !== variant.channel)
          throw Error("Wrong review channel on item " + item._id);
        if (
          ["caption", "intendedAt", "assets", "sourceUrl"].some(
            (key) => !isDeepStrictEqual(variant[key], variant.snapshot[key]),
          )
        )
          throw Error(
            "Working variant differs from its submission on item " + item._id,
          );
        if (
          variant.status !== "published" &&
          [
            "briefRevision",
            "title",
            "brief",
            "campaign",
            "audience",
            "format",
          ].some((key) => item[key] !== variant.snapshot[key])
        )
          throw Error(
            "Working brief differs from its submission on item " + item._id,
          );
        if (approved) validateApproval(variant.snapshot, variant.approvedBy);
      }
      for (const publication of variant.publications) {
        verifySnapshot(publication.snapshot);
        if (
          publication.channel !== variant.channel ||
          publication.snapshot.channel !== variant.channel
        )
          throw Error("Wrong publication channel on item " + item._id);
        validateApproval(publication.snapshot, publication.approvedBy);
      }
      if (
        variant.status === "published" &&
        !variant.publications.some(
          (p) =>
            isDeepStrictEqual(p.snapshot, variant.snapshot) &&
            p.approvedBy === variant.approvedBy,
        )
      )
        throw Error("Missing live publication record on item " + item._id);
    }
    for (const ref of refs(item)) {
      const match = await db.collection("content_assets").findOne({
        _id: new ObjectId(ref.id),
        itemId: String(item._id),
        projectId: item.projectId,
        mime: ref.mime,
        size: ref.size,
        sha256: ref.sha256,
      });
      if (!match)
        throw Error("Invalid review asset reference on item " + item._id);
    }
  }
}
export async function inspect(db, options = {}) {
  await verifyReferences(db);
  const bucket = new GridFSBucket(db, { bucketName: "content_media" });
  let bytes = await sourceExtractionBytes(db),
    count = 0;
  // Stored and verified like any other file, but not counted in the quota: the videos of archived renders, and nothing else.
  const archived = { count: 0, bytes: 0 };
  const quota = await db.collection("content_control").findOne({ _id: "quota" });
  await verifyArchivingNotes(db, quota);
  let remoteStore = options.store;
  try {
    for await (const asset of db.collection("content_assets").find()) {
      if (
        !(ObjectId.isValid(asset.itemId) && await db
          .collection("content_items")
          .findOne(
            { _id: new ObjectId(asset.itemId), projectId: asset.projectId },
            { projection: { _id: 1 } },
          )) && !(await sourceAssetParent(db,asset)) && !(await characterAssetParent(db,asset)) && !(await productAssetParent(db,asset))
      )
        throw Error(
          "Missing parent item or conflicting project for asset " + asset._id,
        );
      if (asset.storage === "r2") {
        validateR2AssetMetadata(asset, remoteStore?.config);
        if (options.remoteVerification !== "metadata") {
          remoteStore ??= await openRecoveryStore();
          await verifyR2Asset(asset, { ...options, store: remoteStore });
        }
        if (await archivedUncharged(db, asset, quota)) {
          if (await archivedInUse(db, asset))
            throw Error("Archived media is still in use " + asset._id);
          archived.bytes += asset.size;
          archived.count++;
        } else bytes += asset.size;
        count++;
        continue;
      }
      if (asset.archivedRender !== undefined)
        throw Error("Invalid archived media " + asset._id);
      const file = await db
        .collection("content_media.files")
        .findOne({ _id: asset._id });
      if (!file || file.length !== asset.size)
        throw Error("Missing or truncated GridFS file " + asset._id);
      const hash = createHash("sha256");
      let size = 0;
      for await (const chunk of bucket.openDownloadStream(asset._id)) {
        hash.update(chunk);
        size += chunk.length;
      }
      if (size !== asset.size || hash.digest("hex") !== asset.sha256)
        throw Error("Media digest mismatch " + asset._id);
      bytes += size;
      count++;
    }
    for await (const file of db
      .collection("content_media.files")
      .find({}, { projection: { _id: 1 } })) {
      if (!(await db.collection("content_assets").findOne({ _id: file._id })))
        throw Error("Untracked GridFS file " + file._id);
    }
    const orphan = await db
      .collection("content_media.chunks")
      .aggregate([
        {
          $lookup: {
            from: "content_media.files",
            localField: "files_id",
            foreignField: "_id",
            as: "file",
          },
        },
        { $match: { "file.0": { $exists: false } } },
        { $limit: 1 },
        { $project: { _id: 1 } },
      ])
      .next();
    if (orphan) throw Error("Interrupted upload left orphan chunks");
    const reservations = quota?.reservations ?? {};
    let reserved = 0;
    for (const [ticket, amount] of Object.entries(reservations)) {
      // Room set aside for a still or a clip whose request is out, or for a render that is running, is held while
      // a backup can be taken. Each is accepted only against the record that explains it, for exactly its amount.
      const held = await workReservation(db, ticket);
      if (held !== undefined) {
        if (held === null || amount !== held) throw Error("Quota reservation lacks the still, clip or render it is held for");
        reserved += amount;
        continue;
      }
      const session = await db
        .collection("content_upload_sessions")
        .findOne({
          _id: ticket,
          state: { $in: ["initializing", "open", "completing"] },
        });
      if (
        !session ||
        !Number.isSafeInteger(amount) ||
        amount < 16 ||
        amount > 250 * 1024 * 1024 ||
        amount !== session.size ||
        session.mime !== "video/mp4" ||
        !/^[a-f0-9]{64}$/.test(session.sha256) ||
        !ObjectId.isValid(session.actor) ||
        !(await db
          .collection("content_items")
          .findOne({
            _id: new ObjectId(session.itemId),
            projectId: session.projectId,
          }))
      )
        throw Error("Quota reservation lacks a valid resumable upload");
      reserved += amount;
    }
    for await (const session of db
      .collection("content_upload_sessions")
      .find({ state: { $in: ["open", "completing"] } })) {
      if (reservations[session._id] !== session.size)
        throw Error("Resumable upload lost its quota reservation");
    }
    for await (const chunk of db.collection("content_upload_chunks").find()) {
      const session = await db
        .collection("content_upload_sessions")
        .findOne({
          _id: chunk.sessionId,
          state: { $in: ["open", "completing", "complete"] },
        });
      if (
        !session ||
        !Number.isInteger(chunk.index) ||
        chunk.index < 0 ||
        chunk.index >= Math.ceil(session.size / (8 * 1024 * 1024)) ||
        chunk._id !== session._id + ":" + chunk.index
      )
        throw Error("Untracked resumable upload chunk");
      const data = Buffer.from(chunk.data.buffer),
        expected = Math.min(
          8 * 1024 * 1024,
          session.size - chunk.index * 8 * 1024 * 1024,
        );
      if (
        data.length !== expected ||
        chunk.size !== expected ||
        createHash("sha256").update(data).digest("hex") !== chunk.sha256
      )
        throw Error("Resumable upload chunk integrity mismatch");
    }
    if ((quota?.bytes ?? 0) !== bytes + reserved)
      throw Error("Quota does not match stored media");
    const gate = await db
      .collection("content_control")
      .findOne({ _id: "gate" });
    if (gate?.active?.length)
      throw Error("Unfinished content writes require offline reconciliation");
    return { count, bytes, ...(archived.count ? { archived } : {}) };
  } finally {
    if (remoteStore && !options.store) remoteStore.close();
  }
}
// BSON documents include their own length. Stable _id ordering makes deletions,
// substitutions and complete namespace loss detectable across a logical restore.
async function inventory(
  db,
  signal,
  uploadEvidence = true,
  remoteEvidence = true,
  publishingEvidence = true,
  studioEvidence = true,
  styleEvidence = true,
  proposalEvidence = true,
  handoffEvidence = true,
  characterEvidence = true,
  reelStillEvidence = true,
  reelClipEvidence = true,
  reelEditEvidence = true,
  directorEvidence = true,
) {
  const evidence = {};
  for (const name of [
    "content_items",
    ...(proposalEvidence ? ["sales_proposals"] : []),
    ...(handoffEvidence ? ["client_sales_handoffs"] : []),
    "content_assets",
    "content_media.files",
    ...(studioEvidence ? studioCollections : []),
    ...(styleEvidence ? studioStyleCollections : []),
    ...(characterEvidence ? studioCharacterCollections : []),
    ...(reelStillEvidence ? reelStillCollections : []),
    ...(reelClipEvidence ? reelClipCollections : []),
    ...(directorEvidence ? directorCollections : []),
    ...(reelEditEvidence ? [...reelEditCollections, ...productCollections] : []),
    ...(publishingEvidence ? ["content_publishing_jobs", "content_publish_destinations"] : []),
    ...(uploadEvidence
      ? ["content_upload_sessions", "content_upload_chunks"]
      : []),
  ]) {
    const hash = createHash("sha256");
    let count = 0;
    for await (const document of db
      .collection(name)
      .find({})
      .sort({ _id: 1 })) {
      signal?.throwIfAborted();
      hash.update(BSON.serialize(document));
      count++;
    }
    evidence[name] = { count, sha256: hash.digest("hex") };
  }
  if (remoteEvidence) {
    const hash = createHash("sha256");
    let count = 0,
      bytes = 0;
    for await (const asset of db
      .collection("content_assets")
      .find({ storage: "r2" })
      .sort({ _id: 1 })) {
      signal?.throwIfAborted();
      const reference = validateR2AssetMetadata(asset);
      hash.update(BSON.serialize(reference));
      count++;
      bytes += reference.size;
    }
    evidence.r2_media_references = { count, bytes, sha256: hash.digest("hex") };
  }
  return evidence;
}
export async function verify(
  db,
  manifest,
  expectedSource,
  mediaItemId,
  options = {},
) {
  if (
    !manifest ||
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(manifest.schema) ||
    !manifest.backupId ||
    !expectedSource ||
    manifest.sourceDatabase !== expectedSource
  )
    throw Error("Expected source database and backup manifest are required");
  const snapshot = await db
    .collection("content_control")
    .findOne({ _id: "gate" });
  if (
    snapshot?.backupId !== manifest.backupId ||
    snapshot?.sourceDatabase !== expectedSource
  )
    throw Error("Restored backup identity differs from the source manifest");
  if (
    manifest.schema === 1 &&
    ((await db.collection("content_upload_sessions").countDocuments()) ||
      (await db.collection("content_upload_chunks").countDocuments()))
  )
    throw Error("Legacy backup does not authenticate upload sessions");
  if (
    manifest.schema < 3 &&
    (await db.collection("content_assets").countDocuments({ storage: "r2" }))
  )
    throw Error("Legacy backup does not authenticate R2-primary media");
  if(manifest.schema < 4 && ((await db.collection("content_publishing_jobs").countDocuments()) || (await db.collection("content_publish_destinations").countDocuments()))) throw Error("Legacy backup does not authenticate publishing records");
  if(manifest.schema < 5)for(const name of studioCollections.slice(0,4))if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate source and studio records");
  if(manifest.schema < 6)for(const name of studioStyleCollections)if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate studio style records");
  if (manifest.schema < 7 && await db.collection("sales_proposals").countDocuments()) throw Error("Legacy backup does not authenticate proposal records");
  if (manifest.schema >= 7) await verifyProposalParents(db);
  if (manifest.schema < 8 && await db.collection("client_sales_handoffs").countDocuments()) throw Error("Legacy backup does not authenticate client handoff records");
  if (manifest.schema >= 8) await verifyClientHandoffs(db);
  if(manifest.schema < 9)for(const name of studioCharacterCollections)if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate studio character records");
  if(manifest.schema < 10)for(const name of reelStillCollections)if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate reel still records");
  if(manifest.schema < 11)for(const name of reelClipCollections)if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate reel clip records");
  if(manifest.schema < 12)for(const name of reelEditCollections)if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate reel edit records");
  if(manifest.schema < 12)for(const name of productCollections)if(await db.collection(name).countDocuments())throw Error("Legacy backup does not authenticate product library records");
  if (manifest.schema < 14) for (const name of directorCollections) {
    if (await db.collection(name).findOne({}, {projection:{_id:1}})) throw Error("Legacy backup does not authenticate reel director records");
  }
  // Schema 13 adds no collection. It is the first whose tooling knows that an archived render's video is stored and not counted.
  if(manifest.schema < 13 && ((await db.collection("content_assets").countDocuments({archivedRender:{$exists:true}})) || (await db.collection("content_reel_renders").countDocuments({archived:{$exists:true}})) || Object.keys((await db.collection("content_control").findOne({_id:"quota"}))?.archiving ?? {}).length))throw Error("Legacy backup does not authenticate archived renders");
  const result = await inspect(db, {
    ...options,
    remoteVerification: "metadata",
  });
  if (
    !isDeepStrictEqual(
      await inventory(
        db,
        undefined,
        manifest.schema >= 2,
        manifest.schema >= 3,
        manifest.schema >= 4,
        manifest.schema >= 5,
        manifest.schema >= 6,
        manifest.schema >= 7,
        manifest.schema >= 8,
        manifest.schema >= 9,
        manifest.schema >= 10,
        manifest.schema >= 11,
        manifest.schema >= 12,
        manifest.schema >= 14,
      ),
      manifest.evidence,
    )
  )
    throw Error("Restored inventory differs from the drained source manifest");
  // Check local structure and manifest custody before touching remote media.
  // Legacy GridFS hashes were already checked by the metadata-mode inspection.
  let remoteStore = options.store;
  try {
    for await (const asset of db
      .collection("content_assets")
      .find({ storage: "r2" })) {
      remoteStore ??= await openRecoveryStore();
      await verifyR2Asset(asset, { ...options, store: remoteStore });
    }
  } finally {
    if (remoteStore && !options.store) remoteStore.close();
  }
  if (mediaItemId !== undefined) {
    if (!ObjectId.isValid(mediaItemId))
      throw Error("Supply the known media-bearing item ID");
    const item = await db
      .collection("content_items")
      .findOne({ _id: new ObjectId(mediaItemId) });
    if (
      !item ||
      !item.variants.some(
        (v) =>
          (["approved", "published"].includes(v.status) &&
            v.snapshot?.assets.length) ||
          v.publications.some((p) => p.snapshot.assets.length),
      )
    )
      throw Error("The known item lacks approved or published uploaded media");
  }
  return result;
}
async function runDump(args, signal) {
  await new Promise((resolve, reject) => {
    const proc = spawn("mongodump", args, { signal, stdio: "ignore" });
    proc.on("error", reject);
    proc.on("exit", (code) =>
      code === 0 ? resolve() : reject(Error("mongodump failed (" + code + ")")),
    );
  });
}
export async function backup(
  db,
  uri,
  target,
  { pauseMs = 120000, dump = runDump } = {},
) {
  const control = db.collection("content_control"),
    token = randomUUID(),
    epoch = new Date(0);
  await control.updateOne(
    { _id: "gate" },
    { $setOnInsert: { active: [], pauseUntil: epoch } },
    { upsert: true },
  );
  const lock = await control.updateOne(
    { _id: "gate", lastBackup:{$ne:"in_progress"}, $expr: { $lte: ["$pauseUntil", "$$NOW"] } },
    [
      {
        $set: {
          holder: token,
          backupId: token,
          sourceDatabase: db.databaseName,
          pauseUntil: { $add: ["$$NOW", pauseMs] },
          lastBackup: "in_progress",
        },
      },
    ],
  );
  if (!lock.modifiedCount) throw Error("Another maintenance window or unreconciled restored backup is active");
  const lease = {
    _id: "gate",
    holder: token,
    $expr: { $gt: ["$pauseUntil", "$$NOW"] },
  };
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), pauseMs);
  let temp,
    ok = false;
  try {
    while (!(await control.findOne({ ...lease, active: { $size: 0 } }))) {
      if (controller.signal.aborted || !(await control.findOne(lease)))
        throw Error("Content write drain timed out");
      await delay(50);
    }
    temp = await mkdtemp(join(dirname(resolve(target)), ".content-backup-"));
    const config = join(temp, "dump.yml"),
      archive = join(temp, "backup.gz");
    await writeFile(config, JSON.stringify({ uri }), { mode: 0o600 });
    const manifest = {
      schema: 14,
      backupId: token,
      sourceDatabase: db.databaseName,
      createdAt: new Date().toISOString(),
      evidence: await inventory(db, controller.signal),
    };
    await dump(
      [
        "--config",
        config,
        "--db",
        db.databaseName,
        "--archive=" + archive,
        "--gzip",
      ],
      controller.signal,
    );
    if (
      controller.signal.aborted ||
      !(await control.findOne({ ...lease, active: { $size: 0 } }))
    )
      throw Error("Content backup window expired");
    await chmod(archive, 0o600);
    const sidecar = target + ".manifest.json";
    const manifestFile = join(temp, "manifest.json");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n", {
      mode: 0o600,
    });
    await link(manifestFile, sidecar);
    try {
      await link(archive, target);
    } catch (error) {
      await rm(sidecar);
      throw error;
    } // Archive appears only after its manifest is durable in the output directory.
    ok = true;
  } finally {
    clearTimeout(timer);
    try {
      await control.updateOne(
        { _id: "gate", holder: token },
        {
          $set: {
            pauseUntil: epoch,
            lastBackup: ok ? "completed" : "failed",
            lastBackupAt: new Date(),
          },
          $unset: { holder: "" },
        },
      );
    } finally {
      if (temp) await rm(temp, { recursive: true, force: true });
    }
  }
}
// Requires every writer process stopped. No online caller can safely discard abandoned write markers.
export async function reconcileOffline(db, limit = 100, options = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw Error("Choose an offline reconciliation limit between1 and100");
  // A reference sheet that was queued or running at the snapshot would otherwise be picked up again after a restore and spend with fresh holds.
  const openWork = {state:{$in:["queued","running"]}};
  const team = db.collection("content_reel_team_runs"), reviews = db.collection("content_reel_reviews");
  // Pairings and credentials are transient. Never reopen access with a restored connection.
  const credentials = ["content_connector_pairs","content_connector_connections"];
  const invalidate = (await Promise.all(credentials.map(name => db.collection(name).findOne({}, {projection:{_id:1}})))).some(Boolean);
  const hasStudioRecovery = invalidate || !!await team.findOne(openWork) || !!await reviews.findOne(openWork) ||
    !!(await db.collection("content_studio_jobs").findOne({state:{$in:["queued","running","generated"]}}))||!!(await db.collection("content_studio_admission").findOne({}))||!!(await db.collection("content_studio_character_sheets").findOne({state:{$in:["queued","running"]}}))||!!(await db.collection("content_reel_still_runs").findOne({state:{$in:["queued","running"]}}))||!!(await db.collection("content_reel_clip_runs").findOne({state:{$in:["queued","running"]}}))||!!(await db.collection("content_reel_renders").findOne({state:{$in:["queued","running"]}}));
  if(hasStudioRecovery&&!options.offlineConfirmed)throw Error("Explicit offline confirmation is required before reconciling studio jobs. Stop every writer first.");
  if(hasStudioRecovery)await db.collection("content_control").updateOne({_id:"gate"},{$set:{pauseUntil:new Date('9999-12-31T00:00:00Z'),lastBackup:"in_progress"},$setOnInsert:{active:[]}},{upsert:true});
  const renders = db.collection("content_reel_renders"), archivedAssets = db.collection("content_assets");
  // Archiving that was interrupted is settled as not archived: the video is an ordinary stored file again and is counted.
  // A video stays archived only when inspection would accept it as one, by the very rule inspection uses
  // (`archivedUncharged`, with no note open), and nothing else names it. Anything short of that, a mark made under no
  // note or a size the render did not record included, is counted again, so reconciliation never leaves an archive that
  // inspection then refuses. The live application archives a dropped render again when the next one is stored.
  for await (const asset of archivedAssets.find({ archivedRender: { $exists: true } })) {
    let kept = false;
    try { kept = (await archivedUncharged(db, asset, undefined)) && !(await archivedInUse(db, asset)); } catch { kept = false; }
    if (!kept) {
      await archivedAssets.updateOne({ _id: asset._id }, { $unset: { archivedRender: "" } });
      await renders.updateMany({ projectId: asset.projectId, itemId: asset.itemId, assetId: String(asset._id), archived: { $exists: true } }, { $unset: { archived: "" } });
    }
  }
  for await (const render of renders.find({ archived: { $exists: true } })) {
    if (!ObjectId.isValid(render.assetId) || !(await archivedAssets.findOne({ _id: new ObjectId(render.assetId), "archivedRender.renderId": render._id }, { projection: { _id: 1 } })))
      await renders.updateOne({ _id: render._id }, { $unset: { archived: "" } });
  }
  // An archived render waits for nothing. A version of Maple from before archiving, run for a while after a rollback,
  // marks one as waiting to be removed; that mark comes off here, before the records are checked, because the check refuses it.
  await renders.updateMany({ archived: { $exists: true }, removal: { $exists: true } }, { $unset: { removal: "" } });
  await verifyReferences(db);
  const sourceBytes=await sourceExtractionBytes(db);
  const assets = db.collection("content_assets"),
    files = db.collection("content_media.files"),
    chunks = db.collection("content_media.chunks");
  let removed = 0;
  const cutoff = new Date(Date.now() - 7 * 86400000);
  for await (const a of assets.find({
    createdAt: { $lt: cutoff },
    storage: { $ne: "r2" },
  })) {
    if (removed >= limit) break;
    const item = await db
      .collection("content_items")
      .findOne({ _id: ObjectId.isValid(a.itemId)?new ObjectId(a.itemId):null });
    // Curated files can precede a post. Keep them while the owning brief exists.
    if (a.library?.retain && item && item.projectId === a.projectId && !item.deleted) continue;
    if ((item && refs(item).some((r) => r.id === String(a._id))) || await sourceAssetParent(db,a) || await studioAssetReferenced(db,a,item) || await characterAssetReferenced(db,a) || await reelStillReferenced(db,a) || await reelClipReferenced(db,a) || await reelEditReferenced(db,a) || await productAssetReferenced(db,a) || reelTemplateReferenced(item,a)) continue;
    await assets.deleteOne({ _id: a._id });
    removed++;
  }
  // Bound actual removals. Re-running finishes a larger interruption in batches.
  for await (const f of files.find({}, { projection: { _id: 1 } })) {
    if (removed >= limit) break;
    const asset = await assets.findOne({ _id: f._id });
    if (!asset || asset.storage === "r2") {
      if (asset) await verifyR2Asset(asset, options);
      await chunks.deleteMany({ files_id: f._id });
      await files.deleteOne({ _id: f._id });
      removed++;
    }
  }
  for await (const chunk of chunks.find({}, { projection: { files_id: 1 } })) {
    if (removed >= limit) break;
    if (!(await files.findOne({ _id: chunk.files_id }))) {
      await chunks.deleteOne({ _id: chunk._id });
      removed++;
    }
  }
  // Offline recovery deliberately ends incomplete sessions before resetting
  // reservations. Completed, fully validated assets remain unchanged.
  for await (const session of db
    .collection("content_upload_sessions")
    .find({ state: { $ne: "complete" } })) {
    const asset = session.attemptId
      ? await assets.findOne({ _id: new ObjectId(session.attemptId) })
      : null;
    if (asset)
      await db
        .collection("content_upload_sessions")
        .updateOne(
          { _id: session._id },
          {
            $set: {
              state: "complete",
              asset: {
                id: String(asset._id),
                mime: asset.mime,
                size: asset.size,
                sha256: asset.sha256,
              },
            },
            $unset: { prepared: "", token: "", error: "" },
          },
        );
    else
      await db
        .collection("content_upload_sessions")
        .updateOne(
          { _id: session._id },
          {
            $set: { state: "cancelled", cleaned: false },
            $unset: { prepared: "", token: "" },
          },
        );
  }
  // Restored scheduling times are not authorization to resend: a newer live
  // database may already have dispatched them after this archive was captured.
  for await (const job of db.collection("content_publishing_jobs").find({$or:[{status:{$in:["scheduled","preparing","publishing","uncertain"]}},{status:{$in:["cancelled","failed"]},containerId:{$exists:false}}]})) {
    const item=ObjectId.isValid(job.itemId)?await db.collection("content_items").findOne({_id:new ObjectId(job.itemId)}):null;
    const variant=item?.variants?.find(v=>v.channel==="instagram");
    const current=variant?.status==="approved"&&job.snapshot&&isDeepStrictEqual(variant.snapshot,job.snapshot);
    // A stale job without a dispatch checkpoint could never pass the online
    // publish gate. Cancel it rather than letting it lock a newer approval.
    if(!job.containerId&&!current) {
      if(!["cancelled","failed"].includes(job.status))await db.collection("content_publishing_jobs").updateOne({_id:job._id},{$set:{status:"cancelled",finishedAt:new Date(),error:"Stale unattempted snapshot cancelled during recovery."}});
      if(item?.publishingLock===job._id)await db.collection("content_items").updateOne({_id:item._id,publishingLock:job._id},{$unset:{publishingLock:""}});
      continue;
    }
    await db.collection("content_publishing_jobs").updateOne({_id:job._id},{$set:{status:"uncertain",finishedAt:new Date(),error:"Restored or interrupted publication. Check Instagram and record the outcome before continuing."}});
    if(ObjectId.isValid(job.itemId))await db.collection("content_items").updateOne({_id:new ObjectId(job.itemId),publishingLock:{$exists:false}},{$set:{publishingLock:job._id}});
  }
  if(hasStudioRecovery){
    if (invalidate) for (const name of credentials) await db.collection(name).deleteMany({});
    const stoppedAt = new Date().toISOString();
    for await (const run of team.find(openWork)) {
      // Never replay a request. Preserve the original answers, receipts and any outstanding budget hold.
      const pending = run.brain?.id !== "local" && run.asked.some(a => ["sent","uncertain"].includes(a?.state));
      await team.updateOne({_id:run._id,state:run.state},{$set:{
        state:pending?"uncertain":"failed",doing:"Stopped",finishedAt:stoppedAt,
        error:pending?"Interrupted during restore. Check provider usage before retrying.":"Interrupted during restore. Start the step again."
      }});
    }
    await reviews.updateMany(openWork,{$set:{state:"failed",finishedAt:stoppedAt,error:"Interrupted during restore. Start the review again."}});
    await db.collection("content_studio_jobs").updateMany({state:{$in:["queued","running","generated"]}},{$set:{state:"uncertain",finishedAt:new Date().toISOString(),error:"Restored or interrupted generation. Reconcile provider usage before creating a new request."}});
    await db.collection("content_studio_admission").deleteMany({});
    // Nothing more is sent for a restored or interrupted sheet, run of stills or run of clips. A request that was out has no
    // known outcome, so the run stays uncertain until someone closes that request. A run with nothing out has nothing to
    // close: it ends as generated when it stored something and as failed when it did not, and what it stored stays usable.
    const finishedAt=new Date().toISOString();
    const closed=(entries,note)=>{const list=entries??[],out=list.some(e=>e.state==="sent");return {state:out?"uncertain":list.some(e=>e.state==="stored")?"generated":"failed",entries:list.map(e=>e.state==="sent"?{...e,state:"uncertain",error:note}:e)};};
    const note="Restored or interrupted reference-image generation. Reconcile provider usage before generating again.";
    for await(const sheet of db.collection("content_studio_character_sheets").find({state:{$in:["queued","running"]}})){
      const end=closed(sheet.candidates,note);
      await db.collection("content_studio_character_sheets").updateOne({_id:sheet._id},{$set:{state:end.state,finishedAt,error:note,candidates:end.entries}});
    }
    const stillsNote="Restored or interrupted stills generation. Reconcile provider usage before generating again.";
    for await(const run of db.collection("content_reel_still_runs").find({state:{$in:["queued","running"]}})){
      const end=closed(run.stills,stillsNote);
      await db.collection("content_reel_still_runs").updateOne({_id:run._id},{$set:{state:end.state,finishedAt,error:stillsNote,stills:end.entries}});
    }
    // A run of reel clips spends a person's own money, so the same holds: a restored run is closed and never sent again.
    const clipsNote="Restored or interrupted clip generation. Nothing more was sent. Check your usage with the video provider before generating again.";
    for await(const run of db.collection("content_reel_clip_runs").find({state:{$in:["queued","running"]}})){
      const end=closed(run.entries,clipsNote);
      await db.collection("content_reel_clip_runs").updateOne({_id:run._id},{$set:{state:end.state,finishedAt,error:clipsNote,entries:end.entries}});
    }
    // A render that was waiting or running is closed. It sent nothing anywhere and cost nothing: it can simply be made again.
    await db.collection("content_reel_renders").updateMany({state:{$in:["queued","running"]}},{$set:{state:"failed",finishedAt,error:"Restored or interrupted render. Render again."}});
  }
  await db.collection("content_upload_chunks").deleteMany({});
  // The quota is every stored byte except the videos of archived renders, which are kept for recovery and not counted.
  const total = await assets
    .aggregate([{ $match: { archivedRender: { $exists: false } } }, { $group: { _id: null, bytes: { $sum: "$size" } } }])
    .next();
  await db
    .collection("content_control")
    .updateOne(
      { _id: "quota" },
      { $set: { bytes: (total?.bytes ?? 0)+sourceBytes, reservations: {} }, $unset: { archiving: "" } },
      { upsert: true },
    );
  await db
    .collection("content_control")
    .updateOne(
      { _id: "gate" },
      { $set: { active: [], pauseUntil: new Date(0), lastBackup:"reconciled" }, $unset: { holder: "" } },
      { upsert: true },
    );
  return { removed };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, arg, sourceDatabase, mediaItemId] = process.argv.slice(2);
  const uri = process.env.MONGODB_URI,
    name = process.env.MONGODB_DB;
  if (!uri || !name) throw Error("Set MONGODB_URI and MONGODB_DB");
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(name);
    if (command === "backup" && arg) await backup(db, uri, arg);
    else if (command === "inspect") console.log(await inspect(db));
    else if (
      (command === "verify" && mediaItemId) ||
      (command === "verify-planning" && !mediaItemId)
    ) {
      const manifest = JSON.parse(await readFile(arg, "utf8"));
      console.log(await verify(db, manifest, sourceDatabase, mediaItemId));
    } else if (command === "reconcile-offline" && arg === name)
      console.log(await reconcileOffline(db,100,{offlineConfirmed:true}));
    else
      throw Error(
        "Use backup ARCHIVE, verify MANIFEST SOURCE_DATABASE MEDIA_ITEM_ID, verify-planning MANIFEST SOURCE_DATABASE, inspect, or reconcile-offline DATABASE",
      );
  } catch (error) {
    console.error(
      "Content media operation failed:",
      error.name === "MongoParseError"
        ? "Invalid connection configuration"
        : error.message,
    );
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
