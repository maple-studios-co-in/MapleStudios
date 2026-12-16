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
import { archivedUncharged } from "../../../operations/content/source-recovery.mjs";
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
  archivedInUse,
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
    "content_reel_renders",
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
  expect(manifest.schema).toBe(14);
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
  for(const name of ['content_reel_stills','content_reel_still_runs','content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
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

/**
 * A dropped render whose video is held in remote storage is archived: the video and its recovery copy stay, verified as
 * ever, and its bytes are not counted in the quota. Nothing else may be stored and not counted.
 */
const archivedAt='2026-12-08T00:00:00.000Z',renderId='reel-render:old',remote={store,key:undefined as unknown as Buffer,temporaryRoot:''};
type Note={phase:string;n:string;size:number;renderId:string};
const control=()=>db().collection<{_id:string;bytes:number;reservations?:Record<string,number>;archiving?:Record<string,Note>}>('content_control');
const noteN='11111111-1111-4111-8111-111111111111',noteOf=(phase:string,over:Partial<Note>={}):Note=>({phase,n:noteN,size:90,renderId,...over});
const renderRow=(over:Record<string,unknown>={})=>({_id:renderId as never,projectId,itemId,channel:'instagram',actor:assetId,editRevision:1,editHash:'a'.repeat(64),plan:{cuts:[],totalMs:4000,inputBytes:1},state:'rendered',assetId,size:90,createdAt:archivedAt,...over});
/** The fixture's one video as the video of an archived render: marked on both records, and off the quota. */
async function archived(){
 Object.assign(remote,{key,temporaryRoot:directory});
 await db().collection('content_reel_renders').insertOne(renderRow({archived:{at:archivedAt,size:90}}));
 await db().collection('content_assets').updateOne({_id:asset._id},{$set:{archivedRender:{renderId,n:noteN,at:new Date(archivedAt)}}});
 await control().updateOne({_id:'quota'},{$set:{bytes:0}});
}
it('counts an archived render\'s video as stored and not charged, and still verifies both of its remote copies',async()=>{
 expect(plain.length).toBe(90);
 await archived();
 await expect(inspect(db(),remote)).resolves.toEqual({count:1,bytes:0,archived:{count:1,bytes:90}});
 expect(store.get.mock.calls.map(call=>call[0])).toEqual([asset.r2.key,asset.r2Recovery.key]);
 // The backup still lists both remote objects, and a restore is checked against them.
 const path=join(directory,'archived.gz');
 await backup(db(),'mongodb://127.0.0.1:27017',path,{pauseMs:5000,dump:async(args:string[])=>{await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture');}});
 const manifest=JSON.parse(await readFile(path+'.manifest.json','utf8'));
 expect(manifest.schema).toBe(14);expect(manifest.evidence.r2_media_references.count).toBe(1);expect(manifest.evidence.content_reel_renders.count).toBe(1);
 await expect(verify(db(),manifest,db().databaseName,undefined,remote)).resolves.toEqual({count:1,bytes:0,archived:{count:1,bytes:90}});
 // Either remote copy missing or damaged fails verification, exactly as for a video that is in use.
 objects.delete(asset.r2Recovery.key);
 await expect(verify(db(),manifest,db().databaseName,undefined,remote)).rejects.toThrow();
 objects.set(asset.r2Recovery.key,encoded);objects.set(asset.r2.key,Buffer.concat([plain.subarray(0,89),Buffer.from([plain[89]!^1])]));
 await expect(inspect(db(),remote)).rejects.toThrow();
 objects.set(asset.r2.key,plain);
 await expect(inspect(db(),remote)).resolves.toEqual({count:1,bytes:0,archived:{count:1,bytes:90}});
 // A manifest from before this rule cannot vouch for an archived render.
 await expect(verify(db(),{...manifest,schema:12},db().databaseName,undefined,remote)).rejects.toThrow(/Legacy backup does not authenticate archived renders/);
});
it('accepts nothing else as stored and not charged',async()=>{
 await archived();
 const assets=db().collection('content_assets'),renders=db().collection('content_reel_renders'),items=db().collection('content_items'),metadata={store,remoteVerification:'metadata'};
 const mark={archivedRender:{renderId,n:noteN,at:new Date(archivedAt)}},ref={id:assetId,mime:'video/mp4',size:90,sha256:sha(plain)};
 const local=new mongoose.mongo.ObjectId(),localBytes=Buffer.from('89504e470d0a1a0a0000000d49484452','hex');
 const addLocal=async(over:Record<string,unknown>={})=>{const out=mediaBucket().openUploadStreamWithId(local,String(local));out.end(localBytes);await finished(out);await assets.insertOne({_id:local,projectId,itemId,mime:'image/png',size:16,sha256:sha(localBytes),createdAt:new Date(0),...over});};
 const dropLocal=async()=>{await assets.deleteOne({_id:local});await db().collection('content_media.files').deleteMany({_id:local});await db().collection('content_media.chunks').deleteMany({files_id:local});};
 const breaks:[string,()=>Promise<unknown>,RegExp,()=>Promise<unknown>][]=[
  ['an archived video still counted in the quota',()=>control().updateOne({_id:'quota'},{$set:{bytes:90}}),/Quota does not match stored media/,()=>control().updateOne({_id:'quota'},{$set:{bytes:0}})],
  ['a video marked archived whose render is not',()=>renders.updateOne({},{$unset:{archived:''}}),/Archived media lacks the render it was archived for/,()=>renders.updateOne({},{$set:{archived:{at:archivedAt,size:90}}})],
  ['a video marked archived for a render that does not exist',()=>assets.updateOne({_id:asset._id},{$set:{'archivedRender.renderId':'reel-render:other'}}),/Invalid archived reel render/,()=>assets.updateOne({_id:asset._id},{$set:mark})],
  ['an archived render whose video is not marked',()=>assets.updateOne({_id:asset._id},{$unset:{archivedRender:''}}),/Invalid archived reel render/,()=>assets.updateOne({_id:asset._id},{$set:mark})],
  ['an archived render that records another size',()=>renders.updateOne({},{$set:{'archived.size':89}}),/Invalid archived reel render/,()=>renders.updateOne({},{$set:{'archived.size':90}})],
  ['an archived render that is also waiting to be removed',()=>renders.updateOne({},{$set:{removal:{waiting:true,size:90,reason:'remote',since:archivedAt}}}),/Invalid archived reel render/,()=>renders.updateOne({},{$unset:{removal:''}})],
  ['an archived render that is not finished',()=>renders.updateOne({},{$set:{state:'failed'},$unset:{assetId:''}}),/Invalid archived reel render/,()=>renders.updateOne({},{$set:{state:'rendered',assetId}})],
  ['an archived video attached to a draft',()=>items.updateOne({},{$set:{'variants.0.assets':[ref]}}),/Archived media is still in use/,()=>items.updateOne({},{$set:{'variants.0.assets':[]}})],
  ['an archived video named by another render',()=>renders.insertOne(renderRow({_id:'reel-render:second'})),/Archived media is still in use/,()=>renders.deleteOne({_id:'reel-render:second' as never})],
  ['an archived video used as a take',()=>db().collection('content_reel_clips').insertOne({kind:'take',projectId,itemId,channel:'instagram',sceneId:'scene-1',assetId,storyboardRevision:1,clipHash:'a'.repeat(64),clipKind:'silent',seconds:4,totalSeconds:4,step:0,video:{durationMs:4000,width:720,height:1280,audio:false},references:{product:[]}}),/Archived media is still in use/,()=>db().collection('content_reel_clips').deleteMany({})],
  ['a file in Maple\'s own database marked as archived',()=>addLocal({...mark}),/Invalid archived media/,dropLocal],
  ['any other stored file left out of the quota',()=>addLocal(),/Quota does not match stored media/,dropLocal],
  ['an archived video on a slide of the deck',()=>items.updateOne({},{$set:{studio:{slides:[{id:'s1',type:'video',heading:'',body:'',assetId}],versions:[]}}}),/Archived media is still in use/,()=>items.updateOne({},{$unset:{studio:''}})],
  ['an archived video on a slide of a kept version of the deck',()=>items.updateOne({},{$set:{studio:{slides:[],versions:[{revision:1,slides:[{id:'s1',type:'video',heading:'',body:'',assetId}]}]}}}),/Archived media is still in use/,()=>items.updateOne({},{$unset:{studio:''}})],
  ['an archived video larger than a render may be',async()=>{const big=25*1024*1024+1;await assets.updateOne({_id:asset._id},{$set:{size:big,'r2Recovery.size':big+36}});await renders.updateOne({},{$set:{size:big,'archived.size':big}});await control().updateOne({_id:'quota'},{$set:{bytes:0}});},/Invalid archived media/,async()=>{await assets.updateOne({_id:asset._id},{$set:{size:90,'r2Recovery.size':asset.r2Recovery.size}});await renders.updateOne({},{$set:{size:90,'archived.size':90}});}],
  // A file in remote storage with no recovery copy recorded is refused before the archive rule is reached, as any such file is.
  ['an archived video with no recovery copy recorded',()=>assets.updateOne({_id:asset._id},{$unset:{r2Recovery:''}}),/Invalid R2 original or encrypted recovery reference/,()=>assets.updateOne({_id:asset._id},{$set:{r2Recovery:asset.r2Recovery}})],
  ['a mark that was made under no note',()=>assets.updateOne({_id:asset._id},{$unset:{'archivedRender.n':''}}),/Invalid archived media/,()=>assets.updateOne({_id:asset._id},{$set:mark})],
  ['a render that recorded another size for its video',()=>renders.updateOne({},{$set:{size:91}}),/Archived media lacks the render it was archived for/,()=>renders.updateOne({},{$set:{size:90}})],
  ['a note that says the bytes are off under another value than the mark\'s',()=>control().updateOne({_id:'quota'},{$set:{archiving:{[assetId]:noteOf('uncharged',{n:'22222222-2222-4222-8222-222222222222'})}}}),/Quota note lacks the archived video it was written for/,()=>control().updateOne({_id:'quota'},{$unset:{archiving:''}})],
  ['a note of archiving for a file that is not there',()=>control().updateOne({_id:'quota'},{$set:{archiving:{['f'.repeat(24)]:noteOf('claimed')}}}),/Quota note lacks the archived video it was written for/,()=>control().updateOne({_id:'quota'},{$unset:{archiving:''}})],
  ['such a note for another size',()=>control().updateOne({_id:'quota'},{$set:{archiving:{[assetId]:noteOf('claimed',{size:89})}}}),/Quota note lacks the archived video it was written for/,()=>control().updateOne({_id:'quota'},{$unset:{archiving:''}})],
  ['such a note in a phase there is not',()=>control().updateOne({_id:'quota'},{$set:{archiving:{[assetId]:noteOf('done')}}}),/Invalid quota note of an archived video/,()=>control().updateOne({_id:'quota'},{$unset:{archiving:''}})],
  ['such a note that is only a number',()=>control().updateOne({_id:'quota'},{$set:{archiving:{[assetId]:90}}} as never),/Invalid quota note of an archived video/,()=>control().updateOne({_id:'quota'},{$unset:{archiving:''}})],
  ['a note that says the bytes are off for a video marked for another render',()=>control().updateOne({_id:'quota'},{$set:{archiving:{[assetId]:noteOf('uncharged',{renderId:'reel-render:other'})}}}),/Quota note lacks the archived video it was written for/,()=>control().updateOne({_id:'quota'},{$unset:{archiving:''}})],
 ];
 // The archive rule refuses a file with no recovery copy on its own account too, whatever is checked before it.
 const quota=await control().findOne({_id:'quota'}),marked=(await assets.findOne({_id:asset._id}))!;
 await expect(archivedUncharged(db(),marked,quota)).resolves.toBe(true);
 await expect(archivedUncharged(db(),{...marked,r2Recovery:undefined},quota)).rejects.toThrow(/Invalid archived media/);
 for(const [what,change,message,undo] of breaks){
  await change();
  await expect(inspect(db(),metadata),what).rejects.toThrow(message);
  await undo();
  await expect(inspect(db(),metadata),what).resolves.toEqual({count:1,bytes:0,archived:{count:1,bytes:90}});
 }
});
it('adds up at every step of archiving, so a backup taken between two of them verifies',async()=>{
 await archived();
 const assets=db().collection('content_assets'),renders=db().collection('content_reel_renders'),metadata={store,remoteVerification:'metadata'};
 const set=async(state:{note?:'claimed'|'uncharged'|'aborting';marked:boolean;archived:boolean;bytes:number})=>{
  await renders.updateOne({},state.archived?{$set:{archived:{at:archivedAt,size:90}}}:{$unset:{archived:''}});
  await assets.updateOne({_id:asset._id},state.marked?{$set:{archivedRender:{renderId,n:noteN,at:new Date(archivedAt)}}}:{$unset:{archivedRender:''}});
  await control().updateOne({_id:'quota'},state.note?{$set:{bytes:state.bytes,archiving:{[assetId]:noteOf(state.note)}}}:{$set:{bytes:state.bytes},$unset:{archiving:''}});
 };
 const counted={count:1,bytes:90},uncounted={count:1,bytes:0,archived:{count:1,bytes:90}};
 // The steps in order: a note is written; the video is marked; the bytes come off as the note moves on; the render is archived; the note goes.
 const steps:[Parameters<typeof set>[0],typeof counted|typeof uncounted][]=[
  [{note:'claimed',marked:false,archived:false,bytes:90},counted],
  [{note:'claimed',marked:true,archived:false,bytes:90},counted],
  [{note:'uncharged',marked:true,archived:false,bytes:0},uncounted],
  [{note:'uncharged',marked:true,archived:true,bytes:0},uncounted],
  [{marked:true,archived:true,bytes:0},uncounted],
  // Given up instead: the mark comes off and the note goes, and the bytes were counted throughout.
  [{note:'aborting',marked:true,archived:false,bytes:90},counted],
  [{note:'aborting',marked:false,archived:false,bytes:90},counted],
  [{marked:false,archived:false,bytes:90},counted],
  // A note begun late, for a render that is archived already, takes nothing off a second time.
  [{note:'claimed',marked:true,archived:true,bytes:0},uncounted],
 ];
 for(const [state,result] of steps){await set(state);await expect(inspect(db(),metadata),JSON.stringify(state)).resolves.toEqual(result);}
 // At no step is the other total accepted, and a mark with neither an archived render nor a note is not accepted at all.
 const refused:[Parameters<typeof set>[0],RegExp][]=[
  [{note:'claimed',marked:false,archived:false,bytes:0},/Quota does not match stored media/],
  [{note:'claimed',marked:true,archived:false,bytes:0},/Quota does not match stored media/],
  [{note:'uncharged',marked:true,archived:false,bytes:90},/Quota does not match stored media/],
  [{note:'uncharged',marked:true,archived:true,bytes:90},/Quota does not match stored media/],
  [{note:'aborting',marked:true,archived:false,bytes:0},/Quota does not match stored media/],
  [{note:'claimed',marked:true,archived:true,bytes:90},/Quota does not match stored media/],
  [{note:'uncharged',marked:false,archived:false,bytes:0},/Quota note lacks the archived video it was written for/],
  [{marked:true,archived:false,bytes:90},/Archived media lacks the render it was archived for/],
  [{marked:true,archived:false,bytes:0},/Archived media lacks the render it was archived for/],
 ];
 for(const [state,message] of refused){await set(state);await expect(inspect(db(),metadata),JSON.stringify(state)).rejects.toThrow(message);}
 // A mark that is in progress under one note is not explained by another note for the same render.
 await set({note:'claimed',marked:true,archived:false,bytes:90});await assets.updateOne({_id:asset._id},{$set:{'archivedRender.n':'22222222-2222-4222-8222-222222222222'}});
 await expect(inspect(db(),metadata)).rejects.toThrow(/Archived media lacks the render it was archived for/);
 // Offline, archiving that was interrupted is settled as not archived, and the video is counted again.
 await set({note:'uncharged',marked:true,archived:false,bytes:0});
 await reconcileOffline(db(),100,remote);
 expect(await renders.findOne({})).not.toHaveProperty('archived');expect(await assets.findOne({_id:asset._id})).not.toHaveProperty('archivedRender');
 expect(await control().findOne({_id:'quota'})).toEqual({_id:'quota',bytes:90,reservations:{}});
 await expect(inspect(db(),metadata)).resolves.toEqual(counted);
 // A finished archive stays one, and the quota is rebuilt without its bytes.
 await set({marked:true,archived:true,bytes:12345});
 await reconcileOffline(db(),100,remote);
 expect(await control().findOne({_id:'quota'})).toEqual({_id:'quota',bytes:0,reservations:{}});
 await expect(inspect(db(),metadata)).resolves.toEqual(uncounted);
});

it('settles offline what a rolled-back application left behind, and keeps an archive of a removed item as it is',async()=>{
 await archived();
 const assets=db().collection('content_assets'),renders=db().collection('content_reel_renders'),items=db().collection('content_items'),metadata={store,remoteVerification:'metadata'};
 const uncounted={count:1,bytes:0,archived:{count:1,bytes:90}};
 // An item that was removed keeps its archived render: the item's record is still there, and so are the remote copies.
 await items.updateOne({},{$set:{deleted:true}});
 await expect(inspect(db(),metadata)).resolves.toEqual(uncounted);
 await items.updateOne({},{$unset:{deleted:''}});
 // A version of Maple from before archiving marked the archived render as waiting to be removed. The check refuses that,
 // and offline reconciliation takes the mark off before it checks: the render stays archived and uncounted.
 await renders.updateOne({},{$set:{removal:{waiting:true,size:90,reason:'remote',since:archivedAt}}});
 await expect(inspect(db(),metadata)).rejects.toThrow(/Invalid archived reel render/);
 await reconcileOffline(db(),100,remote);
 expect(await renders.findOne({})).toMatchObject({archived:{size:90}});expect(await renders.findOne({})).not.toHaveProperty('removal');
 expect(await control().findOne({_id:'quota'})).toEqual({_id:'quota',bytes:0,reservations:{}});
 await expect(inspect(db(),metadata)).resolves.toEqual(uncounted);
 // That version also let the archived video be attached to a draft. In use, it is not archived any more: it is counted again.
 await items.updateOne({},{$set:{'variants.0.assets':[{id:assetId,mime:'video/mp4',size:90,sha256:sha(plain)}]}});
 expect(await archivedInUse(db(),await assets.findOne({_id:asset._id}))).toBe(true);
 await expect(inspect(db(),metadata)).rejects.toThrow(/Archived media is still in use/);
 await reconcileOffline(db(),100,remote);
 expect(await renders.findOne({})).not.toHaveProperty('archived');expect(await assets.findOne({_id:asset._id})).not.toHaveProperty('archivedRender');
 expect(await control().findOne({_id:'quota'})).toEqual({_id:'quota',bytes:90,reservations:{}});
 await expect(inspect(db(),metadata)).resolves.toEqual({count:1,bytes:90});
 // Offline reconciliation keeps an archive only when inspection would accept it. Each of these is one it would refuse,
 // and each is counted again rather than left for inspection to stumble on.
 const again=async()=>{await items.updateOne({},{$set:{'variants.0.assets':[]}});await renders.updateOne({},{$set:{size:90,archived:{at:archivedAt,size:90}}});await assets.updateOne({_id:asset._id},{$set:{archivedRender:{renderId,n:noteN,at:new Date(archivedAt)}}});await control().updateOne({_id:'quota'},{$set:{bytes:0}});};
 const short:[string,()=>Promise<unknown>,RegExp][]=[
  ['a mark made under no note, as a build before marks had a value wrote it',()=>assets.updateOne({_id:asset._id},{$unset:{'archivedRender.n':''}}),/Invalid archived media/],
  ['a render that recorded another size',()=>renders.updateOne({},{$set:{size:91}}),/Archived media lacks the render it was archived for/],
  ['a mark with no time',()=>assets.updateOne({_id:asset._id},{$set:{'archivedRender.at':archivedAt}}),/Invalid archived media/],
 ];
 for(const [what,change,message] of short){
  await again();await expect(inspect(db(),metadata),what).resolves.toEqual(uncounted);
  await change();await expect(inspect(db(),metadata),what).rejects.toThrow(message);
  await reconcileOffline(db(),100,remote);
  expect(await renders.findOne({}),what).not.toHaveProperty('archived');expect(await assets.findOne({_id:asset._id}),what).not.toHaveProperty('archivedRender');
  expect(await control().findOne({_id:'quota'}),what).toEqual({_id:'quota',bytes:90,reservations:{}});
  await renders.updateOne({},{$set:{size:90}});
  await expect(inspect(db(),metadata),what).resolves.toEqual({count:1,bytes:90});
 }
 // The same for one that was put on a slide.
 await items.updateOne({},{$set:{'variants.0.assets':[],studio:{slides:[{id:'s1',type:'video',heading:'',body:'',assetId}],versions:[]}}});
 await renders.updateOne({},{$set:{archived:{at:archivedAt,size:90}}});await assets.updateOne({_id:asset._id},{$set:{archivedRender:{renderId,n:noteN,at:new Date(archivedAt)}}});await control().updateOne({_id:'quota'},{$set:{bytes:0}});
 await expect(inspect(db(),metadata)).rejects.toThrow(/Archived media is still in use/);
 await reconcileOffline(db(),100,remote);
 await expect(inspect(db(),metadata)).resolves.toEqual({count:1,bytes:90});
});
