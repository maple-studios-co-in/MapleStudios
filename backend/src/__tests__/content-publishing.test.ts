import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
import {createItem,review} from '../modules/content/workflow.js';
import {items,assets,db} from '../modules/content/storage.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {SocialAccount} from '../modules/social/account.model.js';
import {encrypt} from '../lib/crypto.js';
import {setPublisher} from '../lib/social/types.js';
import {scheduleContent,runContentPublishingTick,publishingJobs,authorizeDelivery,deliveryUrl,cancelContentJob,reconcileContentJob} from '../modules/content/publishing.js';
const oid=()=>new mongoose.mongo.ObjectId().toHexString();
let actor:string,projectId:string,itemId:string,accountId:string;
const now=new Date();
const req=()=>({admin:{id:actor,email:'owner@example.test',role:'owner' as const}});
const schedule=()=>scheduleContent(req(),projectId,itemId,{revision:0,variantRevision:2,accountId,scheduledAt:new Date(now.getTime()+60000).toISOString()},now);
async function publicationList(project=projectId,page=1){
 const {default:request}=await import('supertest');const {createApp}=await import('../app.js');const {signAccessToken}=await import('../middleware/auth.js');
 return request(createApp()).get(`/api/v1/content/projects/${project}/publishing?page=${page}`).auth(signAccessToken({sub:actor,email:'owner@example.test',role:'owner',ver:0}),{type:'bearer'});
}
beforeEach(async()=>{
 for(const name of ['content_items','content_assets','content_control','content_publishing_jobs','content_publish_destinations','content_media.files','content_media.chunks'])await db().collection(name).deleteMany({});
 setPublisher('instagram',{publish:async()=>{throw Error('No test provider configured');}});
 process.env.CONTENT_PUBLISH_BASE_URL='https://api.example.test';
 actor=oid();await AdminUser.create({_id:actor,name:'Owner',email:'owner@example.test',role:'owner',passwordHash:'unused'});
 projectId=(await Project.create({kind:'internal',title:'Test',status:'active'})).id;
 accountId=(await SocialAccount.create({platform:'instagram',externalId:'ig',handle:'studio',displayName:'Studio',scopes:[],accessTokenEnc:encrypt('secret'),meta:{igUserId:'ig'},connectedAt:now})).id;
 await db().collection('content_publish_destinations').insertOne({_id:projectId,accountId} as never);
 const item=createItem(projectId,{title:'Approved',format:'image',channels:['instagram']},actor);
 const assetId=oid();itemId=oid();
 item.variants[0].assets=[{id:assetId,mime:'image/jpeg',size:100,sha256:'a'.repeat(64)}];
 await assets().insertOne({_id:new mongoose.mongo.ObjectId(assetId),projectId,itemId,mime:'image/jpeg',size:100,sha256:'a'.repeat(64),createdAt:now});
 review(item,item.variants[0],'submit',oid(),false,{});review(item,item.variants[0],'approve',actor,true,{});
 await items().insertOne({_id:new mongoose.mongo.ObjectId(itemId),...item});
});
afterEach(async()=>{for(const name of ['content_items','content_assets','content_control','content_publishing_jobs','content_publish_destinations','content_media.files','content_media.chunks'])await db().collection(name).deleteMany({});setPublisher('instagram',null);delete process.env.CONTENT_PUBLISH_BASE_URL;});
it('lists project publishing receipts without exposing snapshots or provider credentials',async()=>{
 const job=await schedule();
 const response=await publicationList();expect(response.status,JSON.stringify(response.body)).toBe(200);
 expect(response.body.jobs).toHaveLength(1);
 expect(response.body.jobs[0]).toMatchObject({id:job._id,itemId,title:'Approved',status:'scheduled'});
 expect(response.body.jobs[0]).not.toHaveProperty('snapshot');
 expect(response.body.account).toMatchObject({id:accountId,handle:'studio'});
 expect(JSON.stringify(response.body)).not.toContain('secret');
 expect(response.body.hasMore).toBe(false);
});
it('filters publishing receipts by own-record access and project binding',async()=>{
 await schedule();
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{ownerId:actor}});
 const foreign=createItem(projectId,{title:'Private other item',format:'image',channels:['instagram'],ownerId:oid()},actor);
 const foreignId=oid();await items().insertOne({_id:new mongoose.mongo.ObjectId(foreignId),...foreign});
 const job=(await publishingJobs().findOne({itemId}))!;
 await publishingJobs().insertOne({...job,_id:'foreign-job',itemId:foreignId});
 const {AccessRole}=await import('../modules/access/model.js');
 const role=await AccessRole.create({name:'Own content reader',status:'active',grants:[{resource:'content',action:'read',scope:'own'}]});
 await AdminUser.updateOne({_id:actor},{$set:{role:'member',accessRoles:[{roleId:String(role._id),projectIds:[projectId]}]}});
 const response=await publicationList();expect(response.status,JSON.stringify(response.body)).toBe(200);
 expect(response.body.jobs.map((j:{itemId:string})=>j.itemId)).toEqual([itemId]);
 const other=(await Project.create({kind:'internal',title:'Other',status:'active'})).id;
 expect((await publicationList(other)).status).toBe(403);
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{deleted:true}});
 expect((await publicationList()).status).toBe(403);
});
it('does not disclose a project destination to an unbound own-only reader with no visible items',async()=>{
 const {AccessRole}=await import('../modules/access/model.js');
 const role=await AccessRole.create({name:'Own content only',status:'active',grants:[{resource:'content',action:'read',scope:'own'}]});
 await AdminUser.updateOne({_id:actor},{$set:{role:'member',accessRoles:[{roleId:String(role._id),projectIds:null}]}});
 const response=await publicationList();expect(response.status).toBe(403);expect(response.body.account).toBeUndefined();
});
it('paginates publishing history without losing records',async()=>{
 const job=await schedule();
 await publishingJobs().insertMany(Array.from({length:51},(_,i)=>({...job,_id:`history-${i}`,createdAt:new Date(now.getTime()+i+1)})));
 const first=await publicationList();expect(first.status,JSON.stringify(first.body)).toBe(200);expect(first.body.jobs).toHaveLength(50);expect(first.body.hasMore).toBe(true);
 const second=await publicationList(projectId,2);expect(second.body.jobs).toHaveLength(2);expect(second.body.hasMore).toBe(false);
 expect(new Set([...first.body.jobs,...second.body.jobs].map(j=>j.id)).size).toBe(52);
});
it('rejects unapproved snapshots, unsupported media and a foreign destination',async()=>{
 await db().collection('content_publish_destinations').deleteMany({});await expect(schedule()).rejects.toThrow();
 await db().collection('content_publish_destinations').insertOne({_id:projectId,accountId} as never);
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.status':'in_review'}});await expect(schedule()).rejects.toThrow();
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.status':'approved','variants.0.snapshot.assets.0.mime':'image/png'}});await expect(schedule()).rejects.toThrow();
});
it('requires current content publish permission even for known item ids',async()=>{
 await AdminUser.updateOne({_id:actor},{$set:{role:'member'}});await expect(schedule()).rejects.toThrow();
});
it('atomically deduplicates an approved snapshot and publishes once across concurrent ticks',async()=>{
 const job=await schedule();await expect(schedule()).rejects.toThrow();
 let sends=0;setPublisher('instagram',{publish:async(_a,p)=>{sends++;await p.onPublishAttempt?.('container');return {externalId:'media',url:'https://instagram.com/p/live'};}});
 await Promise.all([runContentPublishingTick(new Date(now.getTime()+120000)),runContentPublishingTick(new Date(now.getTime()+120000))]);
 expect(sends).toBe(1);expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('published');
 const item=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});expect(item?.variants[0].publications[0].snapshot.caption).toBe('');expect(item?.variants[0].status).toBe('published');
});
it('cancels revised snapshots and revoked identities before dispatch',async()=>{
 const job=await schedule();await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$inc:{'variants.0.revision':1}});
 await runContentPublishingTick(new Date(now.getTime()+120000));expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('cancelled');
});
it('leaves ambiguous provider outcomes uncertain and never retries them',async()=>{
 const job=await schedule();let sends=0;setPublisher('instagram',{publish:async(_a,p)=>{sends++;await p.onPublishAttempt?.('container');throw Error('connection lost secret');}});
 await runContentPublishingTick(new Date(now.getTime()+120000));await runContentPublishingTick(new Date(now.getTime()+180000));
 const saved=await publishingJobs().findOne({_id:job._id});expect(sends).toBe(1);expect(saved?.status).toBe('uncertain');expect(saved?.error).not.toContain('secret');await expect(schedule()).rejects.toThrow();
});
it('delivery links are asset scoped, expiring and revoked on cancellation',async()=>{
 const job=await schedule();await publishingJobs().updateOne({_id:job._id},{$set:{status:'preparing'}});
 const assetId=job.snapshot.assets[0].id;const url=new URL(deliveryUrl(job,assetId,now));const query=Object.fromEntries(url.searchParams);
 await expect(authorizeDelivery(String(job._id),assetId,query,now)).resolves.toBeDefined();
 await expect(authorizeDelivery(String(job._id),oid(),query,now)).rejects.toThrow();
 await expect(authorizeDelivery(String(job._id),assetId,query,new Date(now.getTime()+3600001))).rejects.toThrow();
 await publishingJobs().updateOne({_id:job._id},{$set:{status:'scheduled'}});await cancelContentJob(req(),projectId,itemId,String(job._id));
 await expect(authorizeDelivery(String(job._id),assetId,query,now)).rejects.toThrow();
});
it('revokes queued work and delivery after publisher permission is removed',async()=>{
 const job=await schedule();await AdminUser.updateOne({_id:actor},{$set:{active:false}});
 await runContentPublishingTick(new Date(now.getTime()+120000));expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('cancelled');
});
it('locks the item before provider dispatch and rejects concurrent editing',async()=>{
 const {default:request}=await import('supertest');const {createApp}=await import('../app.js');const {signAccessToken}=await import('../middleware/auth.js');
 const job=await schedule();let status=0;
 setPublisher('instagram',{publish:async(_a,p)=>{
  const response=await request(createApp()).patch(`/api/v1/content/projects/${projectId}/items/${itemId}`).auth(signAccessToken({sub:actor,email:'owner@example.test',role:'owner',ver:0}),{type:'bearer'}).send({revision:0,title:'Changed during send'});status=response.status;
  await p.onPublishAttempt?.('container');return {externalId:'published'};
 }});
 await runContentPublishingTick(new Date(now.getTime()+120000));expect(status).toBe(409);expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('published');
});

it('reconciles an uncertain outcome without dispatching again and releases the edit lock',async()=>{
 const job=await schedule();setPublisher('instagram',{publish:async(_a,p)=>{await p.onPublishAttempt?.('container');throw Error('timeout');}});
 await runContentPublishingTick(new Date(now.getTime()+120000));
 await reconcileContentJob(req(),projectId,itemId,job._id,{outcome:'published',externalId:'confirmed-media',url:'https://www.instagram.com/p/confirmed/',reason:'Checked the Instagram account and confirmed the post.'});
 expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('published');
 const item=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});expect(item?.variants[0].status).toBe('published');expect(item).not.toHaveProperty('publishingLock');
});
it('keeps scheduling and provider dispatch closed when publishing is disabled',async()=>{
 const job=await schedule();process.env.CONTENT_PUBLISHING_ENABLED='false';
 try{await expect(schedule()).rejects.toThrow();await runContentPublishingTick(new Date(now.getTime()+120000));expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('scheduled');}finally{delete process.env.CONTENT_PUBLISHING_ENABLED;}
});
it('does not allow a project-bound publisher to schedule another project',async()=>{
 const {AccessRole}=await import('../modules/access/model.js');
 const role=await AccessRole.create({name:'Publisher',grants:[{resource:'content',action:'read',scope:'all'},{resource:'content',action:'publish',scope:'all'}]});
 await AdminUser.updateOne({_id:actor},{$set:{role:'member',accessRoles:[{roleId:role.id,projectIds:[oid()]}]}});
 await expect(schedule()).rejects.toThrow();
 await AdminUser.updateOne({_id:actor},{$set:{accessRoles:[{roleId:role.id,projectIds:[projectId]}]}});
 await expect(schedule()).resolves.toMatchObject({status:'scheduled'});
});

it('repairs the item after a durable provider receipt survives a failed local projection',async()=>{
 const job=await schedule();let sends=0;setPublisher('instagram',{publish:async(_a,p)=>{sends++;await p.onPublishAttempt?.('container');return {externalId:'media',url:'https://instagram.com/p/recovered'};}});
 const replace=vi.spyOn(mongoose.mongo.Collection.prototype,'replaceOne').mockRejectedValueOnce(Error('database write interrupted'));
 try{await runContentPublishingTick(new Date(now.getTime()+120000));}finally{replace.mockRestore();}
 expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('published');
 await runContentPublishingTick(new Date(now.getTime()+180000));
 const item=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});expect(item?.variants[0].status).toBe('published');expect(item?.variants[0].publications).toHaveLength(1);expect(sends).toBe(1);
});
it('streams only authorized signed media through the public Next delivery proxy',async()=>{
 const {createApp}=await import('../app.js');const {bucket}=await import('../modules/content/storage.js');const {GET}=await import('../../../src/app/api/content-delivery/[jobId]/[assetId]/route');
 const job=await schedule();const assetId=job.snapshot.assets[0].id;
 const out=bucket().openUploadStreamWithId(new mongoose.mongo.ObjectId(assetId),'approved.jpg');
 await new Promise<void>((resolve,reject)=>{out.on('finish',resolve);out.on('error',reject);out.end(Buffer.alloc(100,7));});
 await publishingJobs().updateOne({_id:job._id},{$set:{status:'preparing'}});
 const server=createApp().listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
 const previous=process.env.GROWTH_API_ORIGIN;process.env.GROWTH_API_ORIGIN=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
 try{
  const url=deliveryUrl(job,assetId);const params=Promise.resolve({jobId:job._id,assetId});
  const response=await GET(new Request(url),{params});expect(response.status,JSON.stringify(response.body)).toBe(200);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(100).fill(7));
  const tampered=new URL(url);tampered.searchParams.set('token','0'.repeat(64));expect((await GET(new Request(tampered),{params})).status).toBe(404);
  await publishingJobs().updateOne({_id:job._id},{$set:{status:'cancelled'}});expect((await GET(new Request(url),{params})).status).toBe(404);
 }finally{if(previous===undefined)delete process.env.GROWTH_API_ORIGIN;else process.env.GROWTH_API_ORIGIN=previous;await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
it('recovers the edit lock if clearing a manually reconciled failure is interrupted',async()=>{
 const job=await schedule();setPublisher('instagram',{publish:async(_a,p)=>{await p.onPublishAttempt?.('container');throw Error('timeout');}});
 await runContentPublishingTick(new Date(now.getTime()+120000));
 const originalUpdate=mongoose.mongo.Collection.prototype.updateOne;
 const update=vi.spyOn(mongoose.mongo.Collection.prototype,'updateOne').mockImplementationOnce(originalUpdate).mockImplementationOnce(originalUpdate).mockRejectedValueOnce(Error('unlock interrupted'));
 try{await expect(reconcileContentJob(req(),projectId,itemId,job._id,{outcome:'not_published',reason:'Checked account and confirmed no publication.'})).rejects.toThrow('unlock interrupted');}finally{update.mockRestore();}
 await runContentPublishingTick(new Date(now.getTime()+180000));expect(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)})).not.toHaveProperty('publishingLock');
});
it('blocks dispatch while a backup holds the write gate or restored backup awaits reconciliation',async()=>{
 const job=await schedule();
 await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{pauseUntil:new Date(Date.now()+60000)}});
 await expect(runContentPublishingTick(new Date(now.getTime()+120000))).rejects.toThrow();
 await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{pauseUntil:new Date(0),lastBackup:'in_progress'}});
 await runContentPublishingTick(new Date(now.getTime()+120000));expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('scheduled');
});
it('reschedules a cancelled approved version using the same job without replaying an attempted publish',async()=>{
 const job=await schedule();await cancelContentJob(req(),projectId,itemId,job._id);
 const rescheduled=await schedule();expect(rescheduled._id).toBe(job._id);expect(rescheduled.status).toBe('scheduled');
 await cancelContentJob(req(),projectId,itemId,job._id);await publishingJobs().updateOne({_id:job._id},{$set:{containerId:'dispatch-record'}});
 await expect(schedule()).rejects.toThrow();
});
it('does not claim a job rescheduled into the future after the due list was read',async()=>{
 const job=await schedule();const original=mongoose.mongo.Collection.prototype.findOneAndUpdate;
 const claim=vi.spyOn(mongoose.mongo.Collection.prototype,'findOneAndUpdate').mockImplementationOnce(async function(this:mongoose.mongo.Collection,...args:Parameters<typeof original>){
  await publishingJobs().updateOne({_id:job._id},{$set:{scheduledAt:new Date(now.getTime()+3600000)}});
  return original.apply(this,args);
 });
 try{await runContentPublishingTick(new Date(now.getTime()+120000));}finally{claim.mockRestore();}
 expect((await publishingJobs().findOne({_id:job._id}))?.status).toBe('scheduled');
});
