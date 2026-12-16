import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {backup,verify,inspect,reconcileOffline} from '../../../operations/content/media.mjs';
import {reelStillCollections,verifyReelStills} from '../../../operations/content/source-recovery.mjs';

/**
 * Backup, verification, restore and offline cleanup know about a reel's generated stills: the records and runs are
 * authenticated, each image is an image of its creative, paid images are never reclaimed as orphans, and a restored
 * run never spends again.
 */
const database=()=>mongoose.connection.getClient().db('reel_stills_recovery_isolated');
const projectId='111111111111111111111111',itemId='333333333333333333333333',owner='222222222222222222222222',channel='instagram';
let directory:string;
beforeEach(async()=>{
 await database().dropDatabase();directory=await mkdtemp(join(tmpdir(),'reel-stills-backup-'));
 await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});
 await database().collection('content_items').insertOne({_id:new mongoose.mongo.ObjectId(itemId),projectId,title:'Reel',format:'reel',variants:[],history:[],revision:1});
});
afterEach(async()=>{await database().dropDatabase();await rm(directory,{recursive:true,force:true});});
async function image(createdAt=new Date(0),seed='a',parent=itemId){
 const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452','hex'),Buffer.from(seed)]),assetId=new mongoose.mongo.ObjectId();
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 await database().collection('content_assets').insertOne({_id:assetId,projectId,itemId:parent,mime:'image/png',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt});
 await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:bytes.length}},{upsert:true});
 return {id:String(assetId),size:bytes.length};
}
const now='2026-12-08T00:00:00.000Z';
const still=(sceneId:string,assetId:string,runId='run:one')=>({kind:'still',projectId,itemId,channel,sceneId,assetId,storyboardRevision:1,sceneHash:'a'.repeat(64),runId,model:'m',imageQuality:'low',frame:{width:864,height:1536,cropped:true},createdBy:owner,createdAt:now});
/** A reel with two generated stills, one finished run and the strip composed from them. */
async function seed(){
 const one=await image(new Date(0),'a'),two=await image(new Date(0),'b'),strip=await image(new Date(0),'c');
 await database().collection('content_reel_stills').insertMany([still('scene-1',one.id),still('scene-2',two.id),{kind:'strip',projectId,itemId,channel,assetId:strip.id,storyboardRevision:1,stills:[{sceneId:'scene-1',assetId:one.id},{sceneId:'scene-2',assetId:two.id}],createdBy:owner,createdAt:now}]);
 await database().collection('content_reel_still_runs').insertOne({_id:'run:one' as never,projectId,itemId,channel,storyboardRevision:1,actor:owner,tokenVersion:0,state:'generated',imageQuality:'low',anchor:true,acknowledgeStrip:false,stills:[{sceneId:'scene-1',requestId:'r1',state:'stored',holdMicros:410000,assetId:one.id,costMicros:200},{sceneId:'scene-2',requestId:'r2',state:'stored',holdMicros:490000,assetId:two.id,costMicros:200}],contextHash:'a'.repeat(64),reservationMicros:900000,model:'m',costMicros:400,createdAt:now,finishedAt:now});
 return {one,two,strip,bytes:one.size+two.size+strip.size};
}
let snapshots=0;
async function snapshot(){
 const path=join(directory,`database-${++snapshots}.gz`);
 await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture')});
 return JSON.parse(await readFile(path+'.manifest.json','utf8'));
}

it('authenticates the stills and their runs in a backup, and detects tampering and loss',async()=>{
 const {bytes}=await seed();
 await expect(inspect(database())).resolves.toEqual({count:3,bytes});
 const manifest=await snapshot();
 expect(manifest.schema).toBe(14);expect(manifest.evidence.content_reel_stills.count).toBe(3);expect(manifest.evidence.content_reel_still_runs.count).toBe(1);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:3,bytes});
 // A still pointed at another scene, or a run whose cost was changed, is a different inventory.
 await database().collection('content_reel_stills').updateOne({kind:'still',sceneId:'scene-2'},{$set:{sceneId:'scene-9'}});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
 for(const name of reelStillCollections){
  await database().dropDatabase();await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});await database().collection('content_items').insertOne({_id:new mongoose.mongo.ObjectId(itemId),projectId,variants:[],history:[],revision:1});await seed();
  const fresh=await snapshot();await database().collection(name).deleteMany({});
  await expect(verify(database(),fresh,database().databaseName),name).rejects.toThrow(/inventory/);
 }
});
it('holds every record to an existing creative and an image filed under it',async()=>{
 const {one}=await seed(),records=database().collection('content_reel_stills'),runs=database().collection('content_reel_still_runs');
 await expect(verifyReelStills(database())).resolves.toBeUndefined();
 const breaks:[string,()=>Promise<unknown>,RegExp][]=[
  ['a still of a creative that does not exist',()=>records.insertOne({...still('scene-3',one.id),itemId:'9'.repeat(24)}),/Missing parent creative for reel still/],
  ['a still in another project',()=>records.insertOne({...still('scene-3',one.id),projectId:'8'.repeat(24)}),/Missing parent creative for reel still/],
  ['a still whose image is not stored',()=>records.insertOne(still('scene-3','7'.repeat(24))),/Invalid reel still image/],
  ['a still with no scene',()=>records.insertOne({...still('',one.id)}),/Invalid reel still record identity/],
  ['a record of an unknown kind',()=>records.insertOne({...still('scene-3',one.id),kind:'clip'}),/Invalid reel still record identity/],
  ['a strip naming an image that is not the creative\'s',()=>records.insertOne({kind:'strip',projectId,itemId,channel,assetId:one.id,storyboardRevision:1,stills:[{sceneId:'scene-1',assetId:'7'.repeat(24)}]}),/Invalid reel still strip/],
  ['a run of a creative that does not exist',()=>runs.insertOne({_id:'run:x' as never,projectId,itemId:'9'.repeat(24),channel,state:'generated',stills:[{sceneId:'scene-1',state:'pending'}]}),/Missing parent creative for reel still run/],
  ['a run entry stored without an image',()=>runs.insertOne({_id:'run:x' as never,projectId,itemId,channel,state:'generated',stills:[{sceneId:'scene-1',state:'stored'}]}),/Invalid reel still run entry/],
  ['a run entry with an image it did not store',()=>runs.insertOne({_id:'run:x' as never,projectId,itemId,channel,state:'failed',stills:[{sceneId:'scene-1',state:'failed',assetId:one.id}]}),/Invalid reel still run entry/],
  ['a run in an unknown state',()=>runs.insertOne({_id:'run:x' as never,projectId,itemId,channel,state:'paused',stills:[{sceneId:'scene-1',state:'pending'}]}),/Invalid reel still run identity/],
 ];
 for(const [what,insert,message] of breaks){
  const added=await insert() as {insertedId:unknown};
  await expect(verifyReelStills(database()),what).rejects.toThrow(message);await expect(inspect(database()),what).rejects.toThrow(message);
  await records.deleteOne({_id:added.insertedId as never});await runs.deleteOne({_id:'run:x' as never});
 }
 await expect(verifyReelStills(database())).resolves.toBeUndefined();
});
it('never reclaims a paid still as an orphan, whatever its age, and still reclaims an image nothing uses',async()=>{
 const {one,two,strip,bytes}=await seed(),replaced=await image(new Date(0),'d'),stray=await image(new Date(0),'e');
 // An earlier still of scene 1, since replaced, is still on record: it stays. An old image no record names goes.
 await database().collection('content_reel_stills').insertOne({...still('scene-1',replaced.id,'run:zero'),createdAt:'2026-12-01T00:00:00.000Z'});
 // Two removals: the stray image's record and its stored file.
 expect((await reconcileOffline(database())).removed).toBe(2);
 const kept=await database().collection('content_assets').find().toArray();
 expect(kept.map(asset=>String(asset._id)).sort()).toEqual([one.id,two.id,strip.id,replaced.id].sort());expect(kept.some(asset=>String(asset._id)===stray.id)).toBe(false);
 expect((await database().collection('content_control').findOne({_id:'quota' as never}))?.bytes).toBe(bytes+replaced.size);
 // An image a run stored is kept even when its still record is gone.
 await database().collection('content_reel_stills').deleteMany({kind:'still',sceneId:'scene-2'});await database().collection('content_reel_stills').updateOne({kind:'strip'},{$set:{stills:[{sceneId:'scene-1',assetId:one.id}]}});
 expect((await reconcileOffline(database())).removed).toBe(0);expect(await database().collection('content_assets').countDocuments({_id:new mongoose.mongo.ObjectId(two.id)})).toBe(1);
 // An uploaded picture of the product that a still was made with, or that a run names, is kept however old it is.
 const product=await image(new Date(0),'f'),queued=await image(new Date(0),'g');
 await database().collection('content_reel_stills').updateOne({kind:'still',sceneId:'scene-1',assetId:one.id},{$set:{references:{product:[product.id],style:{id:'maple-editorial',revision:1,assetIds:[]}}}});
 await database().collection('content_reel_still_runs').updateOne({_id:'run:one' as never},{$set:{productAssetIds:[queued.id]}});
 expect((await reconcileOffline(database())).removed).toBe(0);expect(await database().collection('content_assets').countDocuments({_id:{$in:[product.id,queued.id].map(id=>new mongoose.mongo.ObjectId(id))}})).toBe(2);
 await verifyReelStills(database());
 // What a still was made with must have the right shape.
 await database().collection('content_reel_stills').updateOne({kind:'still',sceneId:'scene-1',assetId:one.id},{$set:{'references.product':['not-an-id']}});
 await expect(verifyReelStills(database())).rejects.toThrow('Invalid reel still references');
});
it('closes queued and running runs on restore so that nothing is sent again, and keeps finished ones and their stills',async()=>{
 await seed();const runs=database().collection('content_reel_still_runs'),base={projectId,itemId,channel,storyboardRevision:1,actor:owner,tokenVersion:0,imageQuality:'low',anchor:true,acknowledgeStrip:false,contextHash:'a'.repeat(64),reservationMicros:900000,model:'m',createdAt:now};
 await runs.insertMany([{...base,_id:'run:queued' as never,state:'queued',stills:[{sceneId:'scene-3',requestId:'q1',state:'pending',holdMicros:410000},{sceneId:'scene-4',requestId:'q2',state:'pending',holdMicros:490000}]},{...base,_id:'run:running' as never,state:'running',stills:[{sceneId:'scene-5',requestId:'s1',state:'sent',holdMicros:410000},{sceneId:'scene-6',requestId:'s2',state:'pending',holdMicros:490000}]},
  {...base,_id:'run:between' as never,state:'running',stills:[{sceneId:'scene-7',requestId:'b1',state:'stored',holdMicros:410000,assetId:(await image(new Date(0),'h')).id,costMicros:200},{sceneId:'scene-8',requestId:'b2',state:'pending',holdMicros:490000}]}]);
 // Without the operator's confirmation that every writer is stopped, nothing is touched.
 await expect(reconcileOffline(database())).rejects.toThrow(/offline/i);
 expect((await runs.findOne({_id:'run:queued' as never}))?.state).toBe('queued');
 expect((await reconcileOffline(database(),100,{offlineConfirmed:true})).removed).toBe(0);
 const after=Object.fromEntries((await runs.find().toArray()).map(run=>[String(run._id),run]));
 // A run with nothing out has nothing to close: failed when it stored nothing, generated when it did. Only a request that was out is uncertain.
 expect(after['run:queued']).toMatchObject({state:'failed',error:expect.stringMatching(/Restored or interrupted stills generation/)});expect(after['run:between']).toMatchObject({state:'generated'});expect(after['run:between']!.stills.map((s:{state:string})=>s.state)).toEqual(['stored','pending']);expect(after['run:queued']!.stills.map((s:{state:string})=>s.state)).toEqual(['pending','pending']);
 expect(after['run:running']!.state).toBe('uncertain');expect(after['run:running']!.stills.map((s:{state:string})=>s.state)).toEqual(['uncertain','pending']);
 expect(after['run:one']!.state).toBe('generated');expect(after['run:one']!.error).toBeUndefined();
 // The application's worker only ever claims a queued run, so none of these can be picked up again; the stills are all still there.
 expect(await runs.countDocuments({state:{$in:['queued','running']}})).toBe(0);expect(await database().collection('content_reel_stills').countDocuments()).toBe(3);
 await expect(inspect(database())).resolves.toMatchObject({count:4});
});
it('verifies a backup taken while room is held for a still whose request was sent, and refuses room nothing explains',async()=>{
 await seed();const runs=database().collection('content_reel_still_runs'),base={projectId,itemId,channel,storyboardRevision:1,actor:owner,tokenVersion:0,imageQuality:'low',anchor:true,acknowledgeStrip:false,contextHash:'a'.repeat(64),reservationMicros:900000,model:'m',createdAt:now};
 const hold=(ticket:string,amount:number)=>database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:amount},$set:{['reservations.'+ticket]:amount}},{upsert:true}),MiB=1024*1024;
 const before=await inspect(database());
 // A worker that stopped after sending leaves its run running and 8 MiB held under the request's ticket until the run is closed.
 await runs.insertOne({...base,_id:'run:out' as never,state:'running',stills:[{sceneId:'scene-5',requestId:'s1',state:'sent',holdMicros:410000}]});await hold('still-s1',8*MiB);
 await expect(inspect(database())).resolves.toEqual(before);
 await hold('still-nobody',8*MiB);
 await expect(inspect(database())).rejects.toThrow(/Quota reservation lacks the still, clip or render it is held for/);
});
it('does not accept still records under a manifest that cannot authenticate them',async()=>{
 const manifest=await snapshot();manifest.schema=9;for(const name of [...reelStillCollections,'content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 for(const name of reelStillCollections){
  await database().collection(name).insertOne({_id:'untrusted' as never});
  await expect(verify(database(),manifest,database().databaseName),name).rejects.toThrow(/Legacy backup does not authenticate reel still records/);
  await database().collection(name).deleteMany({});
 }
 vi.restoreAllMocks();
});
