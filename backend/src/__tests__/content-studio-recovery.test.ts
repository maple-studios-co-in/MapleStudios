import {beforeEach,afterEach,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspect,backup,verify,reconcileOffline} from '../../../operations/content/media.mjs';
import {createItem} from '../modules/content/workflow.js';
const database=()=>mongoose.connection.getClient().db('studio_recovery_isolated');
const projectId='111111111111111111111111',actorId='222222222222222222222222',sourceId='333333333333333333333333';
beforeEach(async()=>{await database().dropDatabase();await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});await database().collection('adminusers').insertOne({_id:new mongoose.mongo.ObjectId(actorId)});});
afterEach(async()=>{await database().dropDatabase();});
async function sourceVisual(){
 const bytes=Buffer.from('89504e470d0a1a0a0000000d49484452','hex'),assetId=new mongoose.mongo.ObjectId(),sha256=createHash('sha256').update(bytes).digest('hex');
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 const asset={_id:assetId,projectId,itemId:sourceId,mime:'image/png',size:bytes.length,sha256,createdAt:new Date(0)};
 await database().collection('content_assets').insertOne(asset);
 await database().collection('content_source_imports').insertOne({_id:sourceId as never,projectId,actorId,kind:'visual',name:'Reference',mime:asset.mime,sha256,referenceOnly:true,storedBytes:0,sections:[],revision:1,asset:{id:String(assetId),mime:asset.mime,size:asset.size,sha256}});
 await database().collection('content_control').updateOne({_id:'quota' as never},{$set:{bytes:bytes.length}},{upsert:true});return asset;
}
it('backs up valid private reference visuals while rejecting a forged or missing source parent',async()=>{
 const asset=await sourceVisual();expect(await inspect(database())).toEqual({count:1,bytes:asset.size});
 await database().collection('content_source_imports').updateOne({_id:sourceId as never},{$set:{actorId:'444444444444444444444444'}});
 await expect(inspect(database())).rejects.toThrow(/source|uploader/);
});
it('preserves reference visuals during offline orphan cleanup',async()=>{
 const asset=await sourceVisual();expect((await reconcileOffline(database())).removed).toBe(0);expect(await database().collection('content_assets').findOne({_id:asset._id})).toBeTruthy();
});
it('counts stored document extraction bytes in shared quota and checks their exact size',async()=>{
 const value={purpose:'factual_evidence',owner:'Client',rightsDeclaration:'Reference only',name:'brief.txt',mime:'text/plain',kind:'document',sha256:'a'.repeat(64),parserVersion:'source-v1',sections:[{id:'section-1',locator:'Paragraph 1',text:'Facts'}]};const storedBytes=Buffer.byteLength(JSON.stringify(value));
 await database().collection('content_source_imports').insertOne({...value,_id:sourceId as never,projectId,actorId,revision:1,createdAt:new Date().toISOString(),referenceOnly:true,storedBytes});await database().collection('content_control').insertOne({_id:'quota' as never,bytes:storedBytes});
 expect(await inspect(database())).toEqual({count:0,bytes:storedBytes});await database().collection('content_source_imports').updateOne({_id:sourceId as never},{$set:{storedBytes:1}});await expect(inspect(database())).rejects.toThrow(/source|extraction/);
});
it('authenticates new source and studio namespaces in schema9 inventory',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-backup-')),path=join(dir,'db.gz');
 try{await database().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:false});await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>{await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture');}});const manifest=JSON.parse(await readFile(path+'.manifest.json','utf8'));
 expect(manifest.schema).toBe(14);for(const name of ['content_source_imports','content_studio_jobs','content_studio_settings','content_studio_admission','content_ideas'])expect(manifest.evidence[name]).toBeDefined();await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});await database().collection('content_studio_settings').deleteMany({});await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
it('requires offline confirmation before quarantining recovered jobs and clearing admission',async()=>{
 await database().collection('content_studio_jobs').insertMany(['queued','running','generated','applied'].map(state=>({_id:state as never,state,result:[{heading:'retained draft'}]})));await database().collection('content_studio_admission').insertOne({_id:actorId as never,tickets:{one:{jobId:'running'}}});
 await expect(reconcileOffline(database())).rejects.toThrow(/offline/i);expect((await database().collection('content_studio_jobs').findOne({_id:'queued' as never}))?.state).toBe('queued');
 await reconcileOffline(database(),100,{offlineConfirmed:true});const jobs=await database().collection('content_studio_jobs').find().toArray();expect(jobs.filter(j=>j.state==='uncertain')).toHaveLength(3);expect(jobs.find(j=>j._id==='applied')?.state).toBe('applied');expect(await database().collection('content_studio_admission').countDocuments()).toBe(0);expect((await database().collection('content_control').findOne({_id:'gate' as never}))?.lastBackup).toBe('reconciled');
});
it('validates and retains media referenced only by the studio deck',async()=>{
 const asset=await sourceVisual(),itemId=new mongoose.mongo.ObjectId();await database().collection('content_source_imports').deleteMany({});await database().collection('content_assets').updateOne({_id:asset._id},{$set:{itemId:String(itemId)}});const item=createItem(projectId,{title:'Deck',channels:['x']},actorId);await database().collection('content_items').insertOne({_id:itemId,...item,studio:{slides:[{id:'s1',type:'image',assetId:String(asset._id)}]}});
 expect(await inspect(database())).toEqual({count:1,bytes:asset.size});expect((await reconcileOffline(database())).removed).toBe(0);
 await database().collection('content_items').updateOne({_id:itemId},{$set:{'studio.slides.0.assetId':'999999999999999999999999'}});await expect(inspect(database())).rejects.toThrow(/studio/i);
});
it('keeps the offline fence and admission intact when source verification fails',async()=>{
 await sourceVisual();await database().collection('adminusers').deleteMany({});await database().collection('content_studio_jobs').insertOne({_id:'queued' as never,state:'queued'});await database().collection('content_studio_admission').insertOne({_id:actorId as never,tickets:{one:{jobId:'queued'}}});
 await expect(reconcileOffline(database(),100,{offlineConfirmed:true})).rejects.toThrow(/uploader/);
 expect(await database().collection('content_studio_admission').countDocuments()).toBe(1);expect((await database().collection('content_studio_jobs').findOne({_id:'queued' as never}))?.state).toBe('queued');const gate=await database().collection('content_control').findOne({_id:'gate' as never});expect(gate?.lastBackup).toBe('in_progress');expect(gate?.pauseUntil.getUTCFullYear()).toBe(9999);
});
it('does not accept new studio namespaces under a legacy manifest',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-legacy-')),path=join(dir,'db.gz');try{await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>{await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture');}});const manifest=JSON.parse(await readFile(path+'.manifest.json','utf8'));manifest.schema=4;for(const name of ['content_studio_characters','content_studio_character_versions','content_studio_character_sheets'])delete manifest.evidence[name];for(const name of ['content_reel_stills','content_reel_still_runs','content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];delete manifest.evidence.sales_proposals;delete manifest.evidence.client_sales_handoffs;for(const name of ['content_source_imports','content_studio_jobs','content_studio_settings','content_studio_admission','content_ideas','content_idea_history','content_studio_styles','content_studio_style_versions'])delete manifest.evidence[name];await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});await database().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1});await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/Legacy/);}finally{await rm(dir,{recursive:true,force:true});}
});
it('retains historical studio slide and generated-result assets through recovery',async()=>{
 const asset=await sourceVisual(),itemId=new mongoose.mongo.ObjectId();await database().collection('content_source_imports').deleteMany({});await database().collection('content_assets').updateOne({_id:asset._id},{$set:{itemId:String(itemId)}});const item=createItem(projectId,{title:'Deck history',channels:['x']},actorId);await database().collection('content_items').insertOne({_id:itemId,...item,studio:{slides:[],versions:[{revision:1,updatedAt:new Date().toISOString(),updatedBy:actorId,slides:[{id:'history-slide',type:'image',assetId:String(asset._id)}]}]}});
 expect((await reconcileOffline(database())).removed).toBe(0);expect(await inspect(database())).toEqual({count:1,bytes:asset.size});
 await database().collection('content_items').updateOne({_id:itemId},{$set:{'studio.versions.0.slides.0.assetId':'999999999999999999999999'}});await expect(inspect(database())).rejects.toThrow(/studio/);
 await database().collection('content_items').updateOne({_id:itemId},{$set:{'studio.versions':[]}});await database().collection('content_studio_jobs').insertOne({_id:'generated' as never,state:'generated',projectId,itemId:String(itemId),result:[{id:'generated-slide',type:'image',assetId:String(asset._id)}]});
 expect((await reconcileOffline(database(),100,{offlineConfirmed:true})).removed).toBe(0);expect((await database().collection('content_studio_jobs').findOne({_id:'generated' as never}))?.state).toBe('uncertain');expect(await inspect(database())).toEqual({count:1,bytes:asset.size});
});
