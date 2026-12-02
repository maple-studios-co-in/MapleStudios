import {expect,it,beforeEach,afterEach} from 'vitest';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import mongoose from 'mongoose';
import {Project} from '../modules/business/business.model.js';
import {createItem} from '../modules/content/workflow.js';
import {db} from '../modules/content/storage.js';
import {backup,verify,reconcileOffline} from '../../../operations/content/media.mjs';
const clear=async()=>{for(const name of ['content_items','content_control','content_publishing_jobs','content_publish_destinations'])await db().collection(name).deleteMany({});};
beforeEach(clear);afterEach(clear);
it('authenticates publishing records in backup evidence and rejects their removal',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'publishing-backup-'));const target=join(directory,'db.gz');
 try{
  await db().collection('content_publishing_jobs').insertOne({_id:'job' as never,status:'scheduled'});
  await db().collection('content_publish_destinations').insertOne({_id:'project' as never,accountId:'account'});
  await backup(db(),'mongodb://127.0.0.1',target,{dump:async(args:string[])=>{await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture');}});
  const manifest=JSON.parse(await readFile(target+'.manifest.json','utf8'));
  expect(manifest.evidence.content_publishing_jobs.count).toBe(1);expect(manifest.evidence.content_publish_destinations.count).toBe(1);
  await expect(verify(db(),manifest,db().databaseName)).resolves.toMatchObject({count:0});
  await db().collection('content_publishing_jobs').deleteMany({});await expect(verify(db(),manifest,db().databaseName)).rejects.toThrow(/inventory/);
 }finally{await rm(directory,{recursive:true,force:true});}
});
it('offline restore reconciliation fences queued posts instead of resending them',async()=>{
 const itemId=new mongoose.mongo.ObjectId();
 const project=await Project.create({kind:'internal',title:'Recovery'});
 const {review}=await import('../modules/content/workflow.js');const item=createItem(project.id,{title:'Recovery',channels:['instagram']},'actor');review(item,item.variants[0],'submit','writer',false,{});review(item,item.variants[0],'approve','reviewer',false,{});
 await db().collection('content_items').insertOne({_id:itemId,...item});
 await db().collection('content_publishing_jobs').insertOne({_id:'job' as never,itemId:String(itemId),status:'scheduled',snapshot:item.variants[0].snapshot});
 await db().collection('content_control').insertOne({_id:'gate' as never,lastBackup:'in_progress',active:[],pauseUntil:new Date(0)});
 await reconcileOffline(db());
 expect((await db().collection('content_publishing_jobs').findOne({_id:'job' as never}))?.status).toBe('uncertain');
 expect((await db().collection('content_items').findOne({_id:itemId}))?.publishingLock).toBe('job');
 expect((await db().collection('content_control').findOne({_id:'gate' as never}))?.lastBackup).toBe('reconciled');
});
it('requires checking a restored cancelled version that may have published after its backup',async()=>{
 const project=await Project.create({kind:'internal',title:'Recovery'}),itemId=new mongoose.mongo.ObjectId();
 const {review}=await import('../modules/content/workflow.js');const item=createItem(project.id,{title:'Snapshot',channels:['instagram']},'writer');
 review(item,item.variants[0],'submit','writer',false,{});review(item,item.variants[0],'approve','reviewer',false,{});
 await db().collection('content_items').insertOne({_id:itemId,...item});
 await db().collection('content_publishing_jobs').insertMany([{_id:'cancelled-current' as never,itemId:String(itemId),status:'cancelled',snapshot:item.variants[0].snapshot},{_id:'cancelled-obsolete' as never,itemId:String(itemId),status:'cancelled',snapshot:{...item.variants[0].snapshot,version:0}}]);
 await reconcileOffline(db());
 expect((await db().collection('content_publishing_jobs').findOne({_id:'cancelled-current' as never}))?.status).toBe('uncertain');
 expect((await db().collection('content_publishing_jobs').findOne({_id:'cancelled-obsolete' as never}))?.status).toBe('cancelled');
 expect((await db().collection('content_items').findOne({_id:itemId}))?.publishingLock).toBe('cancelled-current');
});

it('does not let another backup erase the restore fence after its lease expires',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'publishing-fence-'));
 try{await db().collection('content_control').insertOne({_id:'gate' as never,lastBackup:'in_progress',active:[],pauseUntil:new Date(0)});
 await expect(backup(db(),'mongodb://127.0.0.1',join(directory,'db.gz'),{dump:async(args:string[])=>{await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture');}})).rejects.toThrow();
 expect((await db().collection('content_control').findOne({_id:'gate' as never}))?.lastBackup).toBe('in_progress');
 }finally{await rm(directory,{recursive:true,force:true});}
});
it('cancels stale predispatch versions and fences only the current snapshot on restore',async()=>{
 const project=await Project.create({kind:'internal',title:'Recovery'}),itemId=new mongoose.mongo.ObjectId();
 const {review}=await import('../modules/content/workflow.js');const item=createItem(project.id,{title:'Snapshot',channels:['instagram']},'writer');
 review(item,item.variants[0],'submit','writer',false,{});review(item,item.variants[0],'approve','reviewer',false,{});
 await db().collection('content_items').insertOne({_id:itemId,...item});
 await db().collection('content_publishing_jobs').insertMany([{_id:'stale' as never,itemId:String(itemId),status:'scheduled',snapshot:{...item.variants[0].snapshot,version:0}},{_id:'current' as never,itemId:String(itemId),status:'scheduled',snapshot:item.variants[0].snapshot}]);
 await reconcileOffline(db());
 expect((await db().collection('content_publishing_jobs').findOne({_id:'stale' as never}))?.status).toBe('cancelled');
 expect((await db().collection('content_publishing_jobs').findOne({_id:'current' as never}))?.status).toBe('uncertain');
 expect((await db().collection('content_items').findOne({_id:itemId}))?.publishingLock).toBe('current');
});
