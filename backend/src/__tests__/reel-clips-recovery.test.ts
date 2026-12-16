import {beforeEach,afterEach,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {backup,verify,inspect,reconcileOffline} from '../../../operations/content/media.mjs';
import {reelClipCollections,verifyReelClips} from '../../../operations/content/source-recovery.mjs';
import {mp4} from './mp4-fixture.js';

/**
 * Backup, verification, restore and offline cleanup know about a reel's generated clips: the takes, the chosen take and
 * the runs are authenticated, each clip is a video of its creative, a clip someone paid for is never reclaimed as an
 * orphan, and a restored run never sends anything again.
 */
const database=()=>mongoose.connection.getClient().db('reel_clips_recovery_isolated');
const projectId='111111111111111111111111',itemId='333333333333333333333333',owner='222222222222222222222222',channel='instagram';
let directory:string;
const fresh=async()=>{
 await database().dropDatabase();
 await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});
 await database().collection('content_items').insertOne({_id:new mongoose.mongo.ObjectId(itemId),projectId,title:'Reel',format:'reel',variants:[],history:[],revision:1});
};
beforeEach(async()=>{await fresh();directory=await mkdtemp(join(tmpdir(),'reel-clips-backup-'));});
afterEach(async()=>{await database().dropDatabase();await rm(directory,{recursive:true,force:true});});
async function file(mime:'video/mp4'|'image/png',seed:number,createdAt=new Date(0),parent=itemId){
 const bytes=mime==='video/mp4'?mp4({seconds:4,fill:32+seed}):Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452','hex'),Buffer.from([seed])]),assetId=new mongoose.mongo.ObjectId();
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 await database().collection('content_assets').insertOne({_id:assetId,projectId,itemId:parent,mime,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt});
 await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:bytes.length}},{upsert:true});
 return {id:String(assetId),size:bytes.length};
}
const now='2026-12-08T00:00:00.000Z';
const take=(sceneId:string,assetId:string,over:Record<string,unknown>={})=>({_id:new mongoose.mongo.ObjectId(),kind:'take',projectId,itemId,channel,sceneId,assetId,storyboardRevision:1,clipHash:'a'.repeat(64),runId:'run:one',requestId:'r',provider:'gemini-omni-flash',model:'gemini-omni-1.2-flash',clipKind:'silent',seconds:4,totalSeconds:4,step:0,
 video:{durationMs:4000,width:720,height:1280,audio:true},checks:{shape:true,length:true},references:{product:[]},createdBy:owner,createdAt:now,...over});
const run=(id:string,state:string,entries:Record<string,unknown>[])=>({_id:id as never,projectId,itemId,channel,storyboardRevision:1,actor:owner,tokenVersion:0,provider:'gemini-omni-flash',model:'gemini-omni-1.2-flash',state,useStills:true,transcript:true,entries,contextHash:'a'.repeat(64),estimateMicros:556032,createdAt:now});
const entry=(sceneId:string,state:string,over:Record<string,unknown>={})=>({sceneId,step:0,steps:1,kind:'silent',seconds:4,totalSeconds:4,images:0,requestId:'r-'+sceneId,state,estimateMicros:278016,...over});
/** A reel with two takes, one of them chosen, and the finished run that made them. */
async function seed(){
 const one=await file('video/mp4',1),two=await file('video/mp4',2),first=take('scene-1',one.id),second=take('scene-2',two.id);
 await database().collection('content_reel_clips').insertMany([first,second,{_id:new mongoose.mongo.ObjectId(),kind:'choice',projectId,itemId,channel,sceneId:'scene-1',takeId:String(first._id),chosenBy:owner,chosenAt:now}] as never[]);
 await database().collection('content_reel_clip_runs').insertOne(run('run:one','generated',[entry('scene-1','stored',{assetId:one.id,takeId:String(first._id)}),entry('scene-2','stored',{assetId:two.id,takeId:String(second._id)})]));
 return {one,two,first,second,bytes:one.size+two.size};
}
let snapshots=0;
async function snapshot(){
 const path=join(directory,`database-${++snapshots}.gz`);
 await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture')});
 return JSON.parse(await readFile(path+'.manifest.json','utf8'));
}

it('authenticates the takes, the chosen take and the runs in a backup, and detects tampering and loss',async()=>{
 const {bytes}=await seed();
 await expect(inspect(database())).resolves.toEqual({count:2,bytes});
 const manifest=await snapshot();
 expect(manifest.schema).toBe(14);expect(manifest.evidence.content_reel_clips.count).toBe(3);expect(manifest.evidence.content_reel_clip_runs.count).toBe(1);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:2,bytes});
 // A different chosen take, or a run whose recorded cost was changed, is a different inventory.
 await database().collection('content_reel_clip_runs').updateOne({_id:'run:one' as never},{$set:{costMicros:1}});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
 for(const name of reelClipCollections){
  await fresh();await seed();
  const again=await snapshot();await database().collection(name).deleteMany({});
  await expect(verify(database(),again,database().databaseName),name).rejects.toThrow(/inventory/);
 }
});
it('holds every take to an existing creative and a video filed under it, and every choice to a take of its scene',async()=>{
 const {one,first}=await seed(),records=database().collection('content_reel_clips'),runs=database().collection('content_reel_clip_runs'),picture=await file('image/png',9);
 await expect(verifyReelClips(database())).resolves.toBeUndefined();
 const breaks:[string,()=>Promise<unknown>,RegExp][]=[
  ['a take of a creative that does not exist',()=>records.insertOne(take('scene-3',one.id,{itemId:'9'.repeat(24)}) as never),/Missing parent creative for reel clip/],
  ['a take in another project',()=>records.insertOne(take('scene-3',one.id,{projectId:'8'.repeat(24)}) as never),/Missing parent creative for reel clip/],
  ['a take whose video is not stored',()=>records.insertOne(take('scene-3','7'.repeat(24)) as never),/Invalid reel clip video/],
  ['a take whose file is not a video',()=>records.insertOne(take('scene-3',picture.id) as never),/Invalid reel clip video/],
  ['a take with no scene',()=>records.insertOne(take('',one.id) as never),/Invalid reel clip record identity/],
  ['a record of an unknown kind',()=>records.insertOne(take('scene-3',one.id,{kind:'still'}) as never),/Invalid reel clip record identity/],
  ['a take made with something that is not an image ID',()=>records.insertOne(take('scene-3',one.id,{references:{product:['not-an-id']}}) as never),/Invalid reel clip references/],
  ['a choice of a take of another scene',()=>records.insertOne({_id:new mongoose.mongo.ObjectId(),kind:'choice',projectId,itemId,channel,sceneId:'scene-2',takeId:String(first._id)} as never),/Invalid reel clip choice/],
  ['a choice of a take that does not exist',()=>records.insertOne({_id:new mongoose.mongo.ObjectId(),kind:'choice',projectId,itemId,channel,sceneId:'scene-2',takeId:'6'.repeat(24)} as never),/Invalid reel clip choice/],
  ['a run of a creative that does not exist',()=>runs.insertOne({...run('run:x','generated',[entry('scene-1','pending')]),itemId:'9'.repeat(24)}),/Missing parent creative for reel clip run/],
  ['a run entry stored without a clip',()=>runs.insertOne(run('run:x','generated',[entry('scene-1','stored')])),/Invalid reel clip run entry/],
  ['a run entry with a clip it did not store',()=>runs.insertOne(run('run:x','failed',[entry('scene-1','lost',{assetId:one.id})])),/Invalid reel clip run entry/],
  ['a run in an unknown state',()=>runs.insertOne(run('run:x','paused',[entry('scene-1','pending')])),/Invalid reel clip run identity/],
  ['a run with no person',()=>runs.insertOne({...run('run:x','queued',[entry('scene-1','pending')]),actor:'someone'}),/Invalid reel clip run identity/],
 ];
 for(const [what,insert,message] of breaks){
  const added=await insert() as {insertedId:unknown};
  await expect(verifyReelClips(database()),what).rejects.toThrow(message);await expect(inspect(database()),what).rejects.toThrow(message);
  await records.deleteOne({_id:added.insertedId as never});await runs.deleteOne({_id:'run:x' as never});
 }
 await expect(verifyReelClips(database())).resolves.toBeUndefined();
});
it('never reclaims a clip someone paid for, or a picture a take was made with, and still reclaims a file nothing uses',async()=>{
 const {one,two}=await seed(),older=await file('video/mp4',3),stray=await file('video/mp4',4),product=await file('image/png',5),queued=await file('image/png',6);
 // An earlier take of scene 1 stays on record however old it is. An old video no record names goes.
 await database().collection('content_reel_clips').insertOne(take('scene-1',older.id,{references:{product:[product.id]}}) as never);
 await database().collection('content_reel_clip_runs').updateOne({_id:'run:one' as never},{$set:{productAssetIds:[queued.id]}});
 // Two removals: the stray video's record and its stored file.
 expect((await reconcileOffline(database())).removed).toBe(2);
 const kept=(await database().collection('content_assets').find().toArray()).map(asset=>String(asset._id)).sort();
 expect(kept).toEqual([one.id,two.id,older.id,product.id,queued.id].sort());expect(kept).not.toContain(stray.id);
 // A clip a run stored is kept even when its take record is gone.
 await database().collection('content_reel_clips').deleteMany({kind:'take',sceneId:'scene-2'});
 expect((await reconcileOffline(database())).removed).toBe(0);expect(await database().collection('content_assets').countDocuments({_id:new mongoose.mongo.ObjectId(two.id)})).toBe(1);
});
it('treats a take that came from the product library as any take: authenticated, held to its video, never reclaimed',async()=>{
 const {bytes}=await seed(),copied=await file('video/mp4',6),records=database().collection('content_reel_clips');
 // No run made it: it was copied in from a product's library when a template was started, with no provider and no cost.
 await records.insertOne({...take('scene-3',copied.id),runId:'library:'+'5'.repeat(24),requestId:'clip-id:'+'6'.repeat(8),provider:'library',model:''} as never);
 await expect(verifyReelClips(database())).resolves.toBeUndefined();
 const manifest=await snapshot();expect(manifest.evidence.content_reel_clips.count).toBe(4);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:3,bytes:bytes+copied.size});
 expect((await reconcileOffline(database())).removed).toBe(0);expect(await database().collection('content_assets').countDocuments({_id:new mongoose.mongo.ObjectId(copied.id)})).toBe(1);
 // Its video is held to the same rule: a take without its file is refused.
 await database().collection('content_assets').deleteOne({_id:new mongoose.mongo.ObjectId(copied.id)});
 await expect(verifyReelClips(database())).rejects.toThrow(/Invalid reel clip video/);
});
it('closes queued and running runs on restore so that nothing is sent again, and keeps finished ones and their takes',async()=>{
 await seed();const runs=database().collection('content_reel_clip_runs');
 await runs.insertMany([run('run:queued','queued',[entry('scene-3','pending'),entry('scene-4','pending')]),run('run:running','running',[entry('scene-5','sent'),entry('scene-6','pending')]),run('run:between','running',[entry('scene-7','stored',{assetId:(await file('video/mp4',7)).id}),entry('scene-8','pending')])]);
 // Without the operator's confirmation that every writer is stopped, nothing is touched.
 await expect(reconcileOffline(database())).rejects.toThrow(/offline/i);
 expect((await runs.findOne({_id:'run:queued' as never}))?.state).toBe('queued');
 expect((await reconcileOffline(database(),100,{offlineConfirmed:true})).removed).toBe(0);
 const after=Object.fromEntries((await runs.find().toArray()).map(row=>[String(row._id),row]));
 // A run with nothing out has nothing to close: failed when it stored nothing, generated when it did. Only a request that was out is uncertain.
 expect(after['run:queued']).toMatchObject({state:'failed',error:expect.stringMatching(/Restored or interrupted clip generation\. Nothing more was sent\. Check your usage with the video provider/)});
 expect(after['run:queued']!.entries.map((e:{state:string})=>e.state)).toEqual(['pending','pending']);
 expect(after['run:running']).toMatchObject({state:'uncertain'});expect(after['run:running']!.entries.map((e:{state:string})=>e.state)).toEqual(['uncertain','pending']);expect(after['run:between']!.state).toBe('generated');
 expect(after['run:one']!.state).toBe('generated');expect(after['run:one']!.error).toBeUndefined();
 // The application's worker only steps a queued or running run, so none of these can be sent again; the takes are all still there.
 expect(await runs.countDocuments({state:{$in:['queued','running']}})).toBe(0);expect(await database().collection('content_reel_clips').countDocuments()).toBe(3);
 await expect(inspect(database())).resolves.toMatchObject({count:3});
});
const hold=(ticket:string,amount:number)=>database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:amount},$set:{['reservations.'+ticket]:amount}},{upsert:true});
const MiB=1024*1024;
it('backs up and verifies while a clip request is out, with the room set aside for it, and only then',async()=>{
 const {bytes}=await seed(),runs=database().collection('content_reel_clip_runs');
 // A request is out: its entry is sent, and room for a 4-second clip (5 MiB) is held under the request's ticket.
 await runs.insertOne(run('run:out','running',[entry('scene-5','sent'),entry('scene-6','pending')]));await hold('clip-r-scene-5',5*MiB);
 await expect(inspect(database())).resolves.toMatchObject({count:2,bytes});
 const manifest=await snapshot();
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:2,bytes});
 // Restored offline, the run is closed and the room is given back, so the quota is again exactly what is stored.
 await reconcileOffline(database(),100,{offlineConfirmed:true});
 expect((await runs.findOne({_id:'run:out' as never}))!.state).toBe('uncertain');
 expect(await database().collection('content_control').findOne({_id:'quota' as never})).toMatchObject({bytes,reservations:{}});
 await expect(inspect(database())).resolves.toMatchObject({count:2});
 // Room that no sent request explains is refused: the wrong amount, a request that is not out, a run that is not running, an unknown ticket.
 const refused:[string,number,Record<string,unknown>][]=[['clip-r-scene-7',6*MiB,run('run:a','running',[entry('scene-7','sent')])],['clip-r-scene-7',5*MiB,run('run:a','running',[entry('scene-7','pending')])],['clip-r-scene-7',5*MiB,run('run:a','uncertain',[entry('scene-7','sent')])],['clip-r-nobody',5*MiB,run('run:a','running',[entry('scene-7','sent')])]];
 for(const [ticket,amount,row] of refused){
  await runs.insertOne(row as never);await hold(ticket,amount);
  await expect(inspect(database()),ticket+' '+amount).rejects.toThrow(/Quota reservation lacks the still, clip or render it is held for/);
  await runs.deleteOne({_id:'run:a' as never});await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:-amount},$set:{reservations:{}}});
 }
 await expect(inspect(database())).resolves.toMatchObject({count:2});
});
it('does not accept clip records under a manifest that cannot authenticate them',async()=>{
 const manifest=await snapshot();manifest.schema=10;for(const name of [...reelClipCollections,'content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 for(const name of reelClipCollections){
  await database().collection(name).insertOne({_id:'untrusted' as never});
  await expect(verify(database(),manifest,database().databaseName),name).rejects.toThrow(/Legacy backup does not authenticate reel clip records/);
  await database().collection(name).deleteMany({});
 }
});
