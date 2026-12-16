import {beforeEach,afterEach,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {backup,verify,inspect,reconcileOffline} from '../../../operations/content/media.mjs';
import {reelEditCollections,verifyReelEdits,renderTicket} from '../../../operations/content/source-recovery.mjs';
import {renderTicket as appTicket} from '../modules/content/reel-edit.js';
import {mp4} from './mp4-fixture.js';

/**
 * Backup, verification, restore and offline cleanup know about a reel's saved edit and its renders: both are
 * authenticated, a finished video is a video of its creative, the files an edit uses are never reclaimed as orphans, and
 * a restored render is closed, to be made again.
 */
const database=()=>mongoose.connection.getClient().db('reel_edit_recovery_isolated');
const projectId='111111111111111111111111',itemId='333333333333333333333333',owner='222222222222222222222222',channel='instagram';
let directory:string;
const fresh=async()=>{
 await database().dropDatabase();
 await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});
 await database().collection('content_items').insertOne({_id:new mongoose.mongo.ObjectId(itemId),projectId,title:'Reel',format:'reel',variants:[],history:[],revision:1});
};
beforeEach(async()=>{await fresh();directory=await mkdtemp(join(tmpdir(),'reel-edit-backup-'));});
afterEach(async()=>{await database().dropDatabase();await rm(directory,{recursive:true,force:true});});
async function file(mime:'video/mp4'|'image/png'|'audio/mp4',seed:number,createdAt=new Date(0)){
 const bytes=mime==='audio/mp4'?mp4({seconds:30,video:false,brand:'M4A ',fill:32+seed}):mime==='video/mp4'?mp4({seconds:4,fill:32+seed}):Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452','hex'),Buffer.from([seed])]),assetId=new mongoose.mongo.ObjectId();
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 await database().collection('content_assets').insertOne({_id:assetId,projectId,itemId,mime,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt});
 await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:bytes.length}},{upsert:true});
 return {id:String(assetId),size:bytes.length};
}
const now='2026-12-08T00:00:00.000Z',takeId='4'.repeat(24);
const edit=(cuts:unknown[],sound:unknown={kind:'none'})=>({_id:itemId+':'+channel as never,projectId,itemId,channel,revision:2,cuts,sound,updatedBy:owner,updatedAt:now});
const render=(id:string,state:string,over:Record<string,unknown>={})=>({_id:id as never,projectId,itemId,channel,actor:owner,editRevision:2,editHash:'a'.repeat(64),plan:{cuts:[],totalMs:4000,inputBytes:1},state,createdAt:now,...over});
/** A reel with a saved edit that uses a card, an overlay and a sound file, and one finished render of it. */
async function seed(){
 const card=await file('image/png',1),overlay=await file('image/png',2),sound=await file('audio/mp4',3),video=await file('video/mp4',4);
 await database().collection('content_reel_tracks').insertOne({_id:sound.id as never,projectId,itemId,mime:'audio/mp4',size:sound.size,name:'theme.m4a',durationMs:30000,approximate:false,uploadedBy:owner,uploadedAt:now,rights:{by:owner,at:now}});
 await database().collection('content_reel_edits').insertOne(edit([{id:'c1',source:{kind:'take',takeId},inMs:0,outMs:2000,speed:1,join:'cut',overlay:{assetId:overlay.id,fadeMs:300}},{id:'c2',source:{kind:'image',assetId:card.id},inMs:0,outMs:1500,speed:1,join:'cut'}],{kind:'asset',assetId:sound.id,startMs:0}));
 await database().collection('content_reel_renders').insertOne(render('render:one','rendered',{assetId:video.id,size:video.size}));
 return {card,overlay,sound,video,bytes:card.size+overlay.size+sound.size+video.size};
}
let snapshots=0;
async function snapshot(){
 const path=join(directory,`database-${++snapshots}.gz`);
 await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture')});
 return JSON.parse(await readFile(path+'.manifest.json','utf8'));
}

it('authenticates the edit and its renders in a backup, and detects tampering and loss',async()=>{
 const {bytes}=await seed();
 const manifest=await snapshot();
 expect(manifest.schema).toBe(14);expect(manifest.evidence.content_reel_edits.count).toBe(1);expect(manifest.evidence.content_reel_renders.count).toBe(1);expect(manifest.evidence.content_reel_tracks.count).toBe(1);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:4,bytes});
 await database().collection('content_reel_edits').updateOne({},{$set:{'cuts.0.outMs':2500}});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
 for(const name of reelEditCollections){
  await fresh();await seed();
  const again=await snapshot();await database().collection(name).deleteMany({});
  await expect(verify(database(),again,database().databaseName),name).rejects.toThrow(/inventory/);
 }
});
it('holds an edit to an existing creative and well-formed names, and a render to a video of its creative',async()=>{
 const {video,card,sound}=await seed(),edits=database().collection('content_reel_edits'),renders=database().collection('content_reel_renders'),tracks=database().collection('content_reel_tracks');
 const track=(id:string,over:Record<string,unknown>={})=>({_id:id as never,projectId,itemId,mime:'audio/mp4',size:10,name:'x.m4a',durationMs:30000,approximate:false,uploadedBy:owner,uploadedAt:now,...over});
 await expect(verifyReelEdits(database())).resolves.toBeUndefined();
 const other='5'.repeat(24);await database().collection('content_items').insertOne({_id:new mongoose.mongo.ObjectId(other),projectId,title:'Other',format:'reel',variants:[],history:[],revision:1});
 const breaks:[string,()=>Promise<unknown>,RegExp,()=>Promise<unknown>][]=[
  ['an edit of a creative that does not exist',()=>edits.insertOne({...edit([{id:'c',source:{kind:'take',takeId},inMs:0,outMs:1000}]),_id:'9'.repeat(24)+':'+channel as never,itemId:'9'.repeat(24)}),/Missing parent creative for reel edit/,()=>edits.deleteOne({itemId:'9'.repeat(24)})],
  ['an edit filed under the wrong key',()=>edits.insertOne({...edit([{id:'c',source:{kind:'take',takeId},inMs:0,outMs:1000}]),_id:'somewhere-else' as never,itemId:other}),/Invalid reel edit identity/,()=>edits.deleteOne({itemId:other})],
  ['a cut whose source is not an ID',()=>edits.insertOne({...edit([{id:'c',source:{kind:'image',assetId:'../../etc/passwd'},inMs:0,outMs:1000}]),_id:other+':'+channel as never,itemId:other}),/Invalid reel edit cut/,()=>edits.deleteOne({itemId:other})],
  ['a cut that ends before it begins',()=>edits.insertOne({...edit([{id:'c',source:{kind:'take',takeId},inMs:2000,outMs:1000}]),_id:other+':'+channel as never,itemId:other}),/Invalid reel edit cut/,()=>edits.deleteOne({itemId:other})],
  ['a sound that is not a file',()=>edits.insertOne({...edit([{id:'c',source:{kind:'take',takeId},inMs:0,outMs:1000}],{kind:'url',href:'https://example.com/a.mp3'}),_id:other+':'+channel as never,itemId:other}),/Invalid reel edit sound/,()=>edits.deleteOne({itemId:other})],
  ['a render of a creative that does not exist',()=>renders.insertOne({...render('render:x','queued'),itemId:'9'.repeat(24)}),/Missing parent creative for reel render/,()=>renders.deleteOne({_id:'render:x' as never})],
  ['a finished render with no video',()=>renders.insertOne(render('render:x','rendered')),/Invalid reel render identity/,()=>renders.deleteOne({_id:'render:x' as never})],
  ['a failed render that names a video',()=>renders.insertOne(render('render:x','failed',{assetId:video.id})),/Invalid reel render identity/,()=>renders.deleteOne({_id:'render:x' as never})],
  ['a finished render whose file is not a video',()=>renders.insertOne(render('render:x','rendered',{assetId:card.id})),/Invalid reel render video/,()=>renders.deleteOne({_id:'render:x' as never})],
  ['a render in an unknown state',()=>renders.insertOne(render('render:x','paused')),/Invalid reel render identity/,()=>renders.deleteOne({_id:'render:x' as never})],
  ['a track whose file is not sound',()=>tracks.insertOne(track(card.id)),/Invalid reel track file/,()=>tracks.deleteOne({_id:card.id as never})],
  ['a track whose file is not stored',()=>tracks.insertOne(track('7'.repeat(24))),/Invalid reel track file/,()=>tracks.deleteOne({_id:'7'.repeat(24) as never})],
  ['a track with no name',()=>tracks.updateOne({_id:sound.id as never},{$set:{name:''}}),/Invalid reel track identity/,()=>tracks.updateOne({_id:sound.id as never},{$set:{name:'theme.m4a'}})],
  ['a rights record that names no person',()=>tracks.updateOne({_id:sound.id as never},{$set:{rights:{by:'someone',at:now}}}),/Invalid reel track identity/,()=>tracks.updateOne({_id:sound.id as never},{$set:{rights:{by:owner,at:now}}})],
 ];
 for(const [what,insert,message,remove] of breaks){
  await insert();
  await expect(verifyReelEdits(database()),what).rejects.toThrow(message);await expect(inspect(database()),what).rejects.toThrow(message);
  await remove();
 }
 await expect(verifyReelEdits(database())).resolves.toBeUndefined();
});
it('never reclaims a finished video or a file a saved edit uses, and still reclaims a file nothing uses',async()=>{
 const {card,overlay,sound,video}=await seed(),stray=await file('image/png',9),unused=await file('audio/mp4',8);
 // A track a person added is kept even before any edit uses it.
 await database().collection('content_reel_tracks').insertOne({_id:unused.id as never,projectId,itemId,mime:'audio/mp4',size:unused.size,name:'spare.m4a',durationMs:30000,approximate:false,uploadedBy:owner,uploadedAt:now});
 // Two removals: the stray image's record and its stored file.
 expect((await reconcileOffline(database())).removed).toBe(2);
 const kept=(await database().collection('content_assets').find().toArray()).map(asset=>String(asset._id)).sort();
 expect(kept).toEqual([card.id,overlay.id,sound.id,video.id,unused.id].sort());expect(kept).not.toContain(stray.id);
});
it('closes waiting and running renders on restore, to be made again, and keeps finished ones',async()=>{
 await seed();const renders=database().collection('content_reel_renders');
 await renders.insertMany([render('render:queued','queued'),render('render:running','running',{startedAt:now})]);
 await expect(reconcileOffline(database())).rejects.toThrow(/offline/i);
 expect((await reconcileOffline(database(),100,{offlineConfirmed:true})).removed).toBe(0);
 const after=Object.fromEntries((await renders.find().toArray()).map(row=>[String(row._id),row]));
 expect(after['render:queued']).toMatchObject({state:'failed',error:'Restored or interrupted render. Render again.'});expect(after['render:running']!.state).toBe('failed');
 expect(after['render:one']!.state).toBe('rendered');expect(after['render:one']!.error).toBeUndefined();
 await expect(inspect(database())).resolves.toMatchObject({count:4});
});
const hold=(ticket:string,amount:number)=>database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:amount},$set:{['reservations.'+ticket]:amount}},{upsert:true});
const MiB=1024*1024;
it('backs up and verifies while a render is running, with the room set aside for its video, and only then',async()=>{
 const {bytes}=await seed(),renders=database().collection('content_reel_renders');
 await renders.insertOne(render('reel-render:'+owner+':running','running',{startedAt:now}));await hold(renderTicket('reel-render:'+owner+':running'),25*MiB);
 // The application and the backup tooling name the ticket the same way.
 expect(renderTicket('reel-render:'+owner+':running')).toBe(appTicket('reel-render:'+owner+':running'));expect(renderTicket('a')).toMatch(/^render-[a-f0-9]{32}$/);
 await expect(inspect(database())).resolves.toMatchObject({count:4,bytes});
 const manifest=await snapshot();
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:4,bytes});
 await reconcileOffline(database(),100,{offlineConfirmed:true});
 expect((await renders.findOne({_id:'reel-render:'+owner+':running' as never}))!.state).toBe('failed');
 expect(await database().collection('content_control').findOne({_id:'quota' as never})).toMatchObject({bytes,reservations:{}});
 // Room held under a render's name is refused when no running render explains it, or when it is not the size of one finished video.
 await hold(renderTicket('reel-render:'+owner+':running'),25*MiB);
 await expect(inspect(database())).rejects.toThrow(/Quota reservation lacks the still, clip or render it is held for/);
 await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:-25*MiB},$set:{reservations:{}}});
 await renders.insertOne(render('reel-render:'+owner+':second','running',{startedAt:now}));await hold(renderTicket('reel-render:'+owner+':second'),24*MiB);
 await expect(inspect(database())).rejects.toThrow(/Quota reservation lacks/);
});
it('does not accept edit records under a manifest that cannot authenticate them',async()=>{
 const manifest=await snapshot();manifest.schema=11;for(const name of [...reelEditCollections,'content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 for(const name of reelEditCollections){
  await database().collection(name).insertOne({_id:'untrusted' as never});
  await expect(verify(database(),manifest,database().databaseName),name).rejects.toThrow(/Legacy backup does not authenticate reel edit records/);
  await database().collection(name).deleteMany({});
 }
});

it('authenticates director runs and reviews and closes interrupted work without replay',async()=>{
 const db=database(),team=db.collection('content_reel_team_runs'),reviews=db.collection('content_reel_reviews');
 const base={projectId,itemId,channel,actor:owner};
 const manifest13=await snapshot();
 manifest13.schema=13;
 delete manifest13.evidence.content_reel_team_runs;
 delete manifest13.evidence.content_reel_reviews;
 await verify(db,manifest13,db.databaseName);
 await team.insertMany(['queued','running','running','ready'].map((state,i)=>({
  ...base,_id:('run'+i) as never,state,brain:{id:i===1?'company':'local'},asked:i?[{state:i===3?'answered':'sent'}]:[]
 })));
 await reviews.insertMany(['running','done'].map((state,i)=>({
  ...base,_id:('render'+i) as never,renderId:'render'+i,state,findings:[]
 })));
 await expect(verify(db,manifest13,db.databaseName)).rejects.toThrow(/Legacy.*director/);
 const manifest=await snapshot();
 await verify(db,manifest,db.databaseName);
 for(const collection of [team,reviews]){
  const record=(await collection.findOne({}))!;
  await collection.updateOne({_id:record._id},{$set:{actor:'changed'}});
  await expect(verify(db,manifest,db.databaseName)).rejects.toThrow(/inventory/);
  await collection.updateOne({_id:record._id},{$set:{actor:owner}});
 }
 await expect(reconcileOffline(db)).rejects.toThrow(/offline/i);
 await reconcileOffline(db,100,{offlineConfirmed:true});
 expect((await team.find().sort({_id:1}).toArray()).map(r=>r.state)).toEqual(['failed','uncertain','failed','ready']);
 expect((await reviews.find().sort({_id:1}).toArray()).map(r=>r.state)).toEqual(['failed','done']);
 const closed=await team.find().toArray();
 await reconcileOffline(db,100,{offlineConfirmed:true});
 expect(await team.find().toArray()).toEqual(closed);
});
it('requires offline confirmation before revoking restored connector grants and pending pairings',async()=>{
 const db=database(),names=['content_connector_pairs','content_connector_connections'];
 for(const name of names)await db.collection(name).insertOne({device:'fixture'});
 await expect(reconcileOffline(db)).rejects.toThrow(/offline/i);
 for(const name of names)expect(await db.collection(name).countDocuments()).toBe(1);
 await reconcileOffline(db,100,{offlineConfirmed:true});
 for(const name of names)expect(await db.collection(name).countDocuments()).toBe(0);
});
it('preserves caption strips, narration and effects referenced only by an edit',async()=>{
 const caption=await file('image/png',7),voice=await file('audio/mp4',8),effect=await file('audio/mp4',9);
 await database().collection('content_reel_edits').insertOne({
  ...edit([{id:'c',source:{kind:'take',takeId},inMs:0,outMs:4000}]),
  captions:{items:[{assetId:caption.id}]},voice:[{assetId:voice.id}],effects:[{assetId:effect.id}]
 });
 expect((await reconcileOffline(database())).removed).toBe(0);
 expect(await database().collection('content_assets').countDocuments()).toBe(3);
});
