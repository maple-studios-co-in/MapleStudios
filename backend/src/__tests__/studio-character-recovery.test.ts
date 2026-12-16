import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {backup,verify,inspect,reconcileOffline} from '../../../operations/content/media.mjs';
import {studioCharacterCollections,verifyStudioCharacters} from '../../../operations/content/source-recovery.mjs';

/**
 * Backup, verification, restore and offline cleanup know about characters: their records, immutable revisions and
 * reference sheets are authenticated, their images are valid assets without a creative as parent, paid images are
 * never reclaimed as orphans, and a restored sheet never spends again.
 */
const database=()=>mongoose.connection.getClient().db('studio_character_recovery_isolated');
const projectId='111111111111111111111111',characterId='555555555555555555555555',owner='222222222222222222222222';
let directory:string;
beforeEach(async()=>{await database().dropDatabase();directory=await mkdtemp(join(tmpdir(),'character-backup-'));await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});});
afterEach(async()=>{await database().dropDatabase();await rm(directory,{recursive:true,force:true});});
const description={ageRange:'an adult',build:'tall',hair:'short',clothing:'a raincoat',palette:'mustard',personality:'curious',drawingStyle:'flat shapes'};
async function image(itemId=characterId,createdAt=new Date(0),seed='a'){
 const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452','hex'),Buffer.from(seed)]),assetId=new mongoose.mongo.ObjectId();
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 await database().collection('content_assets').insertOne({_id:assetId,projectId,itemId,mime:'image/png',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt});
 await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:bytes.length}},{upsert:true});
 return {id:String(assetId),size:bytes.length};
}
/** An approved character with one reference chosen from a finished sheet of two stored candidates. */
async function seed(){
 const chosen=await image(characterId,new Date(0),'a'),spare=await image(characterId,new Date(0),'b'),now='2026-12-07T00:00:00.000Z';
 await database().collection('content_studio_character_sheets').insertOne({_id:'sheet:'+owner+':one' as never,projectId,characterId,revision:1,actor:owner,tokenVersion:0,state:'generated',imageSize:'square',imageQuality:'low',count:2,candidates:[{requestId:'r1',state:'stored',assetId:chosen.id,costMicros:200},{requestId:'r2',state:'stored',assetId:spare.id,costMicros:200}],contextHash:'a'.repeat(64),holdMicros:300000,reservationMicros:600000,model:'gpt-image-2.5-flare',costMicros:400,createdAt:now,finishedAt:now});
 const profile={id:characterId,projectId,name:'Mira',description,status:'approved',revision:3,references:[{assetId:chosen.id,sheetId:'sheet:'+owner+':one'}],invented:{confirmedBy:owner,confirmedAt:now},createdAt:now,updatedAt:now,updatedBy:owner};
 await database().collection('content_studio_character_versions').insertOne({_id:'version-3' as never,characterId,projectId,revision:3,profile,createdAt:now,createdBy:owner});
 await database().collection('content_studio_characters').insertOne({...profile,_id:characterId as never,versionId:'version-3'});
 return {chosen,spare,bytes:chosen.size+spare.size};
}
let snapshots=0;
async function snapshot(){
 const path=join(directory,`database-${++snapshots}.gz`);
 await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture')});
 return JSON.parse(await readFile(path+'.manifest.json','utf8'));
}

it('accepts a character\'s images as assets without a creative as parent, in inspect and in backup verification',async()=>{
 const {bytes}=await seed();
 await expect(inspect(database())).resolves.toEqual({count:2,bytes});
 const manifest=await snapshot();
 expect(manifest.schema).toBe(14);for(const name of studioCharacterCollections)expect(manifest.evidence[name].count).toBe(1);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:2,bytes});
 // An asset filed under an id that is no creative, source or character is still refused.
 const stray=await image('666666666666666666666666');
 await expect(inspect(database())).rejects.toThrow(/Missing parent item or conflicting project for asset/);
 await database().collection('content_assets').deleteOne({_id:new mongoose.mongo.ObjectId(stray.id)});
 // A character of another project is not a parent either.
 await database().collection('content_assets').updateMany({itemId:characterId},{$set:{projectId:'999999999999999999999999'}});
 await expect(inspect(database())).rejects.toThrow(/studio character|Missing parent item/);
});
it('authenticates the three character namespaces and detects consistent paired tampering and loss',async()=>{
 await seed();const manifest=await snapshot();
 await database().collection('content_studio_characters').updateOne({_id:characterId as never},{$set:{'description.hair':'Changed'}});
 await database().collection('content_studio_character_versions').updateOne({_id:'version-3' as never},{$set:{'profile.description.hair':'Changed'}});
 await expect(inspect(database())).resolves.toMatchObject({count:2});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
 for(const name of studioCharacterCollections){
  await database().dropDatabase();await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});await seed();
  const fresh=await snapshot();await database().collection(name).deleteMany({});
  await expect(verify(database(),fresh,database().databaseName),name).rejects.toThrow(/inventory|studio character|reference sheet|Missing parent/);
 }
});
it('refuses a broken revision pointer, a reference that is not a stored candidate, and a sheet without its character or image',async()=>{
 const {chosen,spare}=await seed(),characters=database().collection('content_studio_characters'),sheets=database().collection('content_studio_character_sheets');
 await expect(verifyStudioCharacters(database())).resolves.toBeUndefined();
 await characters.updateOne({_id:characterId as never},{$set:{versionId:'missing'}});
 await expect(inspect(database())).rejects.toThrow(/immutable studio character revision/);
 await characters.updateOne({_id:characterId as never},{$set:{versionId:'version-3'}});
 // An unactivated immutable candidate is legitimate.
 await database().collection('content_studio_character_versions').insertOne({_id:'candidate-4' as never,characterId,projectId,revision:4,profile:{id:characterId,projectId,revision:4}});
 await expect(verifyStudioCharacters(database())).resolves.toBeUndefined();
 // A reference must be an image a sheet recorded as generated for this character.
 await sheets.updateOne({_id:('sheet:'+owner+':one') as never},{$set:{'candidates.0.state':'failed'},$unset:{'candidates.0.assetId':''}});
 await expect(inspect(database())).rejects.toThrow(/Invalid studio character reference image/);
 await sheets.updateOne({_id:('sheet:'+owner+':one') as never},{$set:{'candidates.0.state':'stored','candidates.0.assetId':chosen.id}});
 await database().collection('content_assets').updateOne({_id:new mongoose.mongo.ObjectId(spare.id)},{$set:{mime:'application/pdf'}});
 await expect(inspect(database())).rejects.toThrow(/Invalid studio character candidate image/);
 await database().collection('content_assets').updateOne({_id:new mongoose.mongo.ObjectId(spare.id)},{$set:{mime:'image/png'}});
 await sheets.insertOne({_id:'sheet:orphan' as never,projectId,characterId:'777777777777777777777777',state:'failed',candidates:[{requestId:'r',state:'unsent'}]});
 await expect(inspect(database())).rejects.toThrow(/Missing parent character for reference sheet/);
 await sheets.deleteOne({_id:'sheet:orphan' as never});
 await database().collection('businessprojects').deleteMany({});
 await expect(inspect(database())).rejects.toThrow(/Missing parent project for studio character/);
});
it('never reclaims a paid candidate or an approved reference as an orphan, and still reclaims an unrecorded leftover',async()=>{
 const {chosen,spare,bytes}=await seed();
 // An image stored for the character but never recorded on a sheet (an interrupted worker), older than seven days.
 const leftover=await image(characterId,new Date(0),'c'),recent=await image(characterId,new Date(),'d');
 expect((await reconcileOffline(database())).removed).toBe(2);
 const kept=(await database().collection('content_assets').find().toArray()).map(a=>String(a._id)).sort();
 expect(kept).toEqual([chosen.id,spare.id,recent.id].sort());expect(kept).not.toContain(leftover.id);
 expect((await database().collection('content_control').findOne({_id:'quota' as never}))?.bytes).toBe(bytes+recent.size);
 await expect(inspect(database())).resolves.toEqual({count:3,bytes:bytes+recent.size});
 // A candidate of a sheet that stopped is kept too: it was paid for and can still be chosen.
 await database().collection('content_studio_characters').updateOne({_id:characterId as never},{$set:{references:[]}});
 await database().collection('content_studio_character_versions').updateOne({_id:'version-3' as never},{$set:{'profile.references':[]}});
 expect((await reconcileOffline(database())).removed).toBe(0);expect(await database().collection('content_assets').countDocuments({_id:{$in:[chosen.id,spare.id].map(id=>new mongoose.mongo.ObjectId(id))}})).toBe(2);
});
it('quarantines queued and running sheets on restore so that nothing is sent again, and keeps finished ones',async()=>{
 await seed();const sheets=database().collection('content_studio_character_sheets'),base={projectId,characterId,revision:3,actor:owner,tokenVersion:0,imageSize:'square',imageQuality:'low',count:2,contextHash:'a'.repeat(64),holdMicros:300000,reservationMicros:600000,model:'m',createdAt:'2026-12-07T00:00:00.000Z'};
 await sheets.insertMany([{...base,_id:'sheet:queued' as never,state:'queued',candidates:[{requestId:'q1',state:'pending'},{requestId:'q2',state:'pending'}]},{...base,_id:'sheet:running' as never,state:'running',candidates:[{requestId:'s1',state:'sent'},{requestId:'s2',state:'pending'}]}]);
 // Without the operator's confirmation that every writer is stopped, nothing is touched.
 await expect(reconcileOffline(database())).rejects.toThrow(/offline/i);
 expect((await sheets.findOne({_id:'sheet:queued' as never}))?.state).toBe('queued');
 expect((await reconcileOffline(database(),100,{offlineConfirmed:true})).removed).toBe(0);
 const after=Object.fromEntries((await sheets.find().toArray()).map(s=>[String(s._id),s]));
 // A sheet with nothing out has nothing to close: it ends as failed. Only one with a request out stays uncertain.
 expect(after['sheet:queued']).toMatchObject({state:'failed',error:expect.stringMatching(/Restored or interrupted reference-image generation/)});expect(after['sheet:queued']!.candidates.map((c:{state:string})=>c.state)).toEqual(['pending','pending']);
 expect(after['sheet:running']!.state).toBe('uncertain');expect(after['sheet:running']!.candidates.map((c:{state:string})=>c.state)).toEqual(['uncertain','pending']);
 expect(after['sheet:'+owner+':one']!.state).toBe('generated');expect(after['sheet:'+owner+':one']!.error).toBeUndefined();
 expect((await database().collection('content_control').findOne({_id:'gate' as never}))?.lastBackup).toBe('reconciled');
 await expect(inspect(database())).resolves.toMatchObject({count:2});
 // The application's worker only ever claims a queued sheet, so none of these can be picked up again.
 expect(await sheets.countDocuments({state:{$in:['queued','running']}})).toBe(0);
});
it('keeps the offline fence and the sheets untouched when verification fails first',async()=>{
 await seed();const sheets=database().collection('content_studio_character_sheets');
 await sheets.insertOne({_id:'sheet:queued' as never,projectId,characterId,state:'queued',candidates:[{requestId:'q1',state:'pending'}]});
 await database().collection('content_studio_characters').updateOne({_id:characterId as never},{$set:{versionId:'missing'}});
 await expect(reconcileOffline(database(),100,{offlineConfirmed:true})).rejects.toThrow(/immutable studio character revision/);
 expect((await sheets.findOne({_id:'sheet:queued' as never}))?.state).toBe('queued');
 const gate=await database().collection('content_control').findOne({_id:'gate' as never});expect(gate?.lastBackup).toBe('in_progress');expect(gate?.pauseUntil.getUTCFullYear()).toBe(9999);
});
it('does not accept character records under a manifest that cannot authenticate them',async()=>{
 const manifest=await snapshot();manifest.schema=8;for(const name of studioCharacterCollections)delete manifest.evidence[name];for(const name of ['content_reel_stills','content_reel_still_runs','content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 for(const name of studioCharacterCollections){
  await database().collection(name).insertOne({_id:'untrusted' as never});
  await expect(verify(database(),manifest,database().databaseName),name).rejects.toThrow(/Legacy backup does not authenticate studio character records/);
  await database().collection(name).deleteMany({});
 }
 vi.restoreAllMocks();
});
