import {beforeEach,afterEach,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {backup,verify,inspect,reconcileOffline} from '../../../operations/content/media.mjs';
import {studioCollections,studioStyleCollections,verifyStudioStyles} from '../../../operations/content/source-recovery.mjs';
import {createItem} from '../modules/content/workflow.js';

const database=()=>mongoose.connection.getClient().db('carousel_style_recovery_isolated');
let directory:string;
const profile={id:'maple-custom',revision:1,name:'Maple custom',markdown:'Use clear editorial copy.',active:true,tokens:{background:'#F5E8EC',foreground:'#321F2B',accent:'#8D425F',font:'sans',footer:'Maple Studios'},examples:[]};
beforeEach(async()=>{await database().dropDatabase();directory=await mkdtemp(join(tmpdir(),'carousel-style-backup-'));});
afterEach(async()=>{await database().dropDatabase();await rm(directory,{recursive:true,force:true});});
async function seedStyle(){
 await database().collection('content_studio_style_versions').insertOne({_id:'version-1' as never,styleId:profile.id,revision:1,profile,createdAt:new Date().toISOString(),createdBy:'owner'});
 await database().collection('content_studio_styles').insertOne({...profile,_id:profile.id as never,versionId:'version-1'});
}
async function snapshot(){
 const path=join(directory,'database.gz');
 await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture')});
 return JSON.parse(await readFile(path+'.manifest.json','utf8'));
}
function legacy(manifest:Awaited<ReturnType<typeof snapshot>>,schema:number){
 manifest.schema=schema;
 delete manifest.evidence.sales_proposals;delete manifest.evidence.client_sales_handoffs;
 for(const name of ['content_studio_characters','content_studio_character_versions','content_studio_character_sheets'])delete manifest.evidence[name];
 for(const name of ['content_reel_stills','content_reel_still_runs','content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
 for(const name of studioStyleCollections)delete manifest.evidence[name];
 if(schema<5)for(const name of studioCollections)delete manifest.evidence[name];
 if(schema<4){delete manifest.evidence.content_publishing_jobs;delete manifest.evidence.content_publish_destinations;}
 if(schema<3)delete manifest.evidence.r2_media_references;
 if(schema<2){delete manifest.evidence.content_upload_sessions;delete manifest.evidence.content_upload_chunks;}
 return manifest;
}

it('authenticates both style namespaces in schema9 and detects consistent paired tampering',async()=>{
 await seedStyle();const manifest=await snapshot();
 expect(manifest.schema).toBe(14);
 for(const name of studioStyleCollections)expect(manifest.evidence[name].count).toBe(1);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 await database().collection('content_studio_styles').updateOne({_id:profile.id as never},{$set:{markdown:'Changed guidance'}});
 await database().collection('content_studio_style_versions').updateOne({_id:'version-1' as never},{$set:{'profile.markdown':'Changed guidance'}});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
});
it.each(studioStyleCollections)('detects complete loss of %s',async(name:string)=>{
 await seedStyle();const manifest=await snapshot();await database().collection(name).deleteMany({});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory|immutable/);
});
it('rejects an incomplete immutable pointer before considering restored styles usable',async()=>{
 await seedStyle();await database().collection('content_studio_styles').updateOne({_id:profile.id as never},{$set:{versionId:'missing'}});
 await expect(inspect(database())).rejects.toThrow(/immutable studio style revision/);
});
it('keeps inactive revisions and unactivated immutable candidates valid',async()=>{
 await seedStyle();const candidate={...profile,revision:2,active:false};
 await database().collection('content_studio_style_versions').insertOne({_id:'candidate-2' as never,styleId:profile.id,revision:2,profile:candidate});
 await expect(verifyStudioStyles(database())).resolves.toBeUndefined();
 await database().collection('content_studio_styles').replaceOne({_id:profile.id as never},{...candidate,_id:profile.id as never,versionId:'candidate-2'});
 const manifest=await snapshot();await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
});
it.each([1,2,3,4,5])('accepts schema%s without styles and refuses unauthenticated new style data',async(schema:number)=>{
 const manifest=legacy(await snapshot(),schema);
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 for(const name of studioStyleCollections){
  await database().collection(name).insertOne({_id:'untrusted' as never});
  await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/Legacy backup does not authenticate studio style/);
  await database().collection(name).deleteMany({});
 }
});
it.each(studioCollections.slice(0,4))('retains schema4 refusal for unauthenticated %s',async(name:string)=>{
 const manifest=legacy(await snapshot(),4);await database().collection(name).insertOne({_id:'untrusted' as never});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/Legacy backup does not authenticate source and studio/);
});
it('retains assets stored only in a running parent job partial result during quarantine',async()=>{
 const projectId=new mongoose.mongo.ObjectId(),itemId=new mongoose.mongo.ObjectId(),assetId=new mongoose.mongo.ObjectId();
 const bytes=Buffer.from('89504e470d0a1a0a0000000d49484452','hex');
 await database().collection('businessprojects').insertOne({_id:projectId});
 await database().collection('content_items').insertOne({_id:itemId,...createItem(String(projectId),{title:'Partial carousel',channels:['instagram']},String(projectId))});
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 await database().collection('content_assets').insertOne({_id:assetId,projectId:String(projectId),itemId:String(itemId),mime:'image/png',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt:new Date(0)});
 await database().collection('content_control').insertOne({_id:'quota' as never,bytes:bytes.length});
 await database().collection('content_studio_jobs').insertOne({_id:'partial-parent' as never,kind:'carousel',state:'running',projectId:String(projectId),itemId:String(itemId),progress:{stage:'images',completedImages:1,totalImages:2},result:[{id:'slide1',type:'image',assetId:String(assetId)}]});
 const manifest=await snapshot();await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:1,bytes:bytes.length});
 expect((await reconcileOffline(database(),100,{offlineConfirmed:true})).removed).toBe(0);
 expect((await database().collection('content_studio_jobs').findOne({_id:'partial-parent' as never}))?.state).toBe('uncertain');
 expect(await database().collection('content_assets').findOne({_id:assetId})).toBeTruthy();
 await expect(inspect(database())).resolves.toEqual({count:1,bytes:bytes.length});
});
