import mongoose from 'mongoose';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {decrypt,hmac,safeEqual} from '../../lib/crypto.js';
import {registerTick} from '../../lib/scheduler.js';
import {getPublisher,registerPublisher,type PublisherPost} from '../../lib/social/types.js';
import {instagramPublisher} from '../../lib/social/instagram.js';
import {assertPermission,type PolicyRequest} from '../access/policy.js';
import {Project} from '../business/business.model.js';
import {SocialAccount} from '../social/account.model.js';
import {assets,db,items,withWrite} from './storage.js';
import {id,revision,type Item,type Variant} from './workflow.js';
import {syncProductionTask} from './production.js';

registerPublisher('instagram',instagramPublisher);
type Snapshot=NonNullable<Variant['snapshot']>;
export type PublishingJob={
 _id:string;projectId:string;itemId:string;accountId:string;actor:string;
 snapshot:Snapshot;approvedBy:string;variantRevision:number;scheduledAt:Date;createdAt:Date;
 status:'scheduled'|'preparing'|'publishing'|'published'|'cancelled'|'failed'|'uncertain';
 claimedAt?:Date;containerId?:string;externalId?:string;url?:string;error?:string;finishedAt?:Date;
};
export const publishingJobs=()=>db().collection<PublishingJob>('content_publishing_jobs');
export const publishingDestinations=()=>db().collection<{_id:string;accountId:string}>('content_publish_destinations');
const indexPromises=new WeakMap<object,Promise<void>>();
export async function ensurePublishingIndexes(){
 const database=db();let promise=indexPromises.get(database);
 if(!promise){promise=(async()=>{await publishingJobs().createIndexes([{key:{status:1,scheduledAt:1},name:'due_jobs'},{key:{itemId:1,createdAt:-1},name:'item_history'}]);await items().createIndex({publishingLock:1},{sparse:true,name:'publishing_recovery'});})();indexPromises.set(database,promise);promise.catch(()=>indexPromises.delete(database));}
 await promise;
}
async function restoredBackup(){return (await db().collection('content_control').findOne({_id:'gate' as never}))?.lastBackup==='in_progress';}
const oid=(value:string)=>new mongoose.mongo.ObjectId(id.parse(value));
export const scheduleInput=z.object({revision,variantRevision:revision,accountId:id,scheduledAt:z.string().datetime({offset:true})}).strict();
export const contentPublishingEnabled=()=>process.env.CONTENT_WORKSPACE_ENABLED!=='false'&&(process.env.CONTENT_PUBLISHING_ENABLED??String(process.env.NODE_ENV!=='production'))==='true';
const identity=(actor:string):PolicyRequest=>({admin:{id:actor,email:'',role:'member'}});
const permissionContext=(item:Item,actor:string)=>({projectId:item.projectId,ownerId:item.contributorIds.includes(actor)?actor:item.ownerId||undefined});
export async function publishingContext(req:PolicyRequest,projectId:string,itemId:string,action='read'){
 id.parse(projectId);const item=await items().findOne({_id:oid(itemId),projectId,deleted:{$ne:true}} as mongoose.mongo.Filter<Item>);
 if(!item)throw AppError.notFound();
 await assertPermission(req,'content','read',permissionContext(item,req.admin!.id));
 await assertPermission(req,'content',action,permissionContext(item,req.admin!.id));
 const project=await Project.findOne({_id:projectId,deleted:{$ne:true}});
 if(!project)throw AppError.notFound();
 if(action!=='read'&&(item.archived||['archived','completed'].includes(project.status)))throw AppError.conflict('Reopen this item and project before publishing.');
 return item;
}
export async function boundAccount(projectId:string,accountId?:string,secret=false){
 const binding=await publishingDestinations().findOne({_id:projectId});
 if(!binding||accountId&&binding.accountId!==accountId)throw AppError.conflict('Choose the Instagram account connected to this project.');
 const query=SocialAccount.findOne({_id:binding.accountId,platform:'instagram',status:'connected'});
 if(secret)query.select('+accessTokenEnc');
 const account=await query;
 if(!account||!account.meta?.igUserId||account.expiresAt&&account.expiresAt<=new Date())throw AppError.conflict('Reconnect this project’s Instagram account before publishing.');
 return account;
}
function origin(){
 let url:URL;try{url=new URL(process.env.CONTENT_PUBLISH_BASE_URL||'');}catch{throw AppError.unavailable('Instagram asset delivery is not configured.');}
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw AppError.unavailable('Instagram asset delivery requires a public HTTPS origin.');
 return url.origin;
}
export function publishingMedia(snapshot:Snapshot):Pick<PublisherPost,'format'|'mediaTypes'>{
 const types=snapshot.assets.map(a=>a.mime==='image/jpeg'?'image':a.mime==='video/mp4'?'video':null);
 const format=snapshot.format.trim().toLowerCase();
 const valid=format==='image'?types.length===1&&types[0]==='image':format==='reel'?types.length===1&&types[0]==='video':format==='carousel'?types.length>=2&&types.length<=10:format==='story'?types.length===1:false;
 if(!valid||types.some(t=>t===null)||Array.from(snapshot.caption).length>2200)throw AppError.badRequest('Instagram requires a JPEG image, one MP4 reel, 2–10 JPEG/MP4 carousel assets, or one JPEG/MP4 story, and a caption within 2,200 characters.');
 return {format:format as PublisherPost['format'],mediaTypes:types as ('image'|'video')[]};
}
async function verifyAssets(job:Pick<PublishingJob,'snapshot'|'projectId'|'itemId'>){
 for(const asset of job.snapshot.assets){
  // An archived file is kept for recovery only: it is not served, so it cannot be delivered.
  const stored=await assets().findOne({_id:oid(asset.id),projectId:job.projectId,itemId:job.itemId,archivedRender:{$exists:false}});
  if(!stored||stored.sha256!==asset.sha256||stored.mime!==asset.mime||stored.size!==asset.size)throw AppError.conflict('An approved media asset is unavailable or has changed.');
 }
}
export async function scheduleContent(req:PolicyRequest,projectId:string,itemId:string,body:unknown,now=new Date()){
 if(!contentPublishingEnabled())throw AppError.conflict('Instagram publishing is not yet available.');
 const input=scheduleInput.parse(body);const scheduledAt=new Date(input.scheduledAt);
 if(scheduledAt<=now||scheduledAt.getTime()>now.getTime()+90*86400000)throw AppError.badRequest('Choose a future publishing time within 90 days.');
 origin();
 await ensurePublishingIndexes();
 return withWrite(async()=>{
 if(await restoredBackup())throw AppError.conflict('Publishing requires offline backup reconciliation.');
 const item=await publishingContext(req,projectId,itemId,'publish');
 const v=item.variants.find(v=>v.channel==='instagram');
 if(item.revision!==input.revision||v?.revision!==input.variantRevision)throw AppError.conflict('Reload the latest approved version.');
 if(v.status!=='approved'||!v.snapshot||!v.approvedBy)throw AppError.conflict('Approve the Instagram snapshot before scheduling.');
 if((item as Item&{publishingLock?:string}).publishingLock)throw AppError.conflict('Publishing is in progress.');
 await boundAccount(projectId,input.accountId);publishingMedia(v.snapshot);
 // Deterministic key permanently prevents a second send of the same reviewed version.
 const job:PublishingJob={_id:`${itemId}:instagram:${v.snapshot.version}`,projectId,itemId,accountId:input.accountId,actor:req.admin!.id,snapshot:structuredClone(v.snapshot),approvedBy:v.approvedBy,variantRevision:v.revision,scheduledAt,createdAt:now,status:'scheduled'};
 await verifyAssets(job);
 try{await publishingJobs().insertOne(job);}catch(error){
  if(!(error instanceof mongoose.mongo.MongoServerError)||error.code!==11000)throw error;
  const reused=await publishingJobs().findOneAndUpdate({_id:job._id,status:{$in:['cancelled','failed']},containerId:{$exists:false},snapshot:job.snapshot,variantRevision:job.variantRevision,approvedBy:job.approvedBy},{$set:{status:'scheduled',actor:job.actor,accountId:job.accountId,scheduledAt,createdAt:now},$unset:{finishedAt:'',claimedAt:'',error:''}},{returnDocument:'after'});
  if(reused)return reused;
  throw AppError.conflict('This approved version already has an active or attempted publishing record.');
 }
 return job;
 });
}
export function jobWire(job:PublishingJob){const {_id,accountId,scheduledAt,status,createdAt,finishedAt,externalId,url,error}=job;return {id:_id,accountId,scheduledAt,status,createdAt,finishedAt,externalId,url,error,version:job.snapshot.version,canReschedule:['cancelled','failed'].includes(status)&&!job.containerId};}
async function cancelContentJobInner(req:PolicyRequest,projectId:string,itemId:string,jobId:string){
 await publishingContext(req,projectId,itemId,'publish');
 const result=await publishingJobs().findOneAndUpdate({_id:jobId,projectId,itemId,status:'scheduled'},{$set:{status:'cancelled',finishedAt:new Date(),error:'Cancelled by a publisher.'}},{returnDocument:'after'});
 if(!result)throw AppError.conflict('Only a scheduled job can be cancelled. Publishing may already have started.');return result;
}
export async function invalidateContentJobs(item:Item&{_id:mongoose.mongo.ObjectId}){
 const v=item.variants.find(v=>v.channel==='instagram');
 await publishingJobs().updateMany({itemId:String(item._id),status:'scheduled',...(!item.archived&&v?.status==='approved'&&v.snapshot?{$or:[{variantRevision:{$ne:v.revision}},{'snapshot.version':{$ne:v.snapshot.version}}]}:{})},{$set:{status:'cancelled',finishedAt:new Date(),error:'The approved content changed or was archived.'}});
}
async function validateJob(job:PublishingJob){
 if(!contentPublishingEnabled())throw AppError.conflict('Instagram publishing is paused.');
 const item=await publishingContext(identity(job.actor),job.projectId,job.itemId,'publish');
 const v=item.variants.find(v=>v.channel==='instagram');
 if(!v||v.status!=='approved'||v.revision!==job.variantRevision||v.approvedBy!==job.approvedBy||JSON.stringify(v.snapshot)!==JSON.stringify(job.snapshot))throw AppError.conflict('The approved content has changed.');
 await boundAccount(job.projectId,job.accountId);await verifyAssets(job);return item;
}
export function deliveryUrl(job:PublishingJob,assetId:string,now=new Date()){
 const expires=String(now.getTime()+3600000);const token=hmac(`content-delivery:${job._id}:${assetId}:${expires}`,64);
 return `${origin()}/api/content-delivery/${encodeURIComponent(job._id)}/${assetId}?expires=${expires}&token=${token}`;
}
export async function authorizeDelivery(jobId:string,assetId:string,query:unknown,now=new Date()){
 const parsed=z.object({expires:z.string().regex(/^\d{13}$/),token:z.string().regex(/^[a-f0-9]{64}$/)}).strict().safeParse(query);
 if(!parsed.success)throw AppError.notFound();
 const {expires,token}=parsed.data;
 if(Number(expires)<=now.getTime()||Number(expires)>now.getTime()+3600000||!safeEqual(token,hmac(`content-delivery:${jobId}:${assetId}:${expires}`,64)))throw AppError.notFound();
 const job=await publishingJobs().findOne({_id:jobId,status:{$in:['preparing','publishing']}});
 if(!job||!job.snapshot.assets.some(a=>a.id===assetId))throw AppError.notFound();
 try{await validateJob(job);}catch{throw AppError.notFound();}return job;
}
async function finishPublication(job:PublishingJob,result:{externalId:string;url?:string},now:Date){
 // Provider receipt is durable before the content projection changes. A crash here
 // cannot re-dispatch, and the job remains the authoritative publication record.
 const recorded=await publishingJobs().updateOne({_id:job._id,status:{$in:['preparing','publishing','published']}},{$set:{status:'published',externalId:result.externalId,...(result.url?{url:result.url}:{}),finishedAt:now}});
 if(!recorded.matchedCount)return;
 const item=await items().findOne({_id:oid(job.itemId),publishingLock:job._id} as mongoose.mongo.Filter<Item>);
 if(!item)return;
 const v=item.variants.find(v=>v.channel==='instagram')!;
 v.publications.push({channel:'instagram',snapshot:job.snapshot,approvedBy:job.approvedBy,publishedBy:job.actor,publishedAt:now.toISOString(),publishedUrl:result.url||''});
 v.status='published';v.revision++;item.revision++;item.history.push({action:'publish',actor:job.actor,at:now.toISOString(),channel:'instagram',version:job.snapshot.version});
 delete (item as Item&{publishingLock?:string}).publishingLock;
 await items().replaceOne({_id:item._id,publishingLock:job._id} as mongoose.mongo.Filter<Item>,item);await syncProductionTask(item);
}
async function reconcileContentJobInner(req:PolicyRequest,projectId:string,itemId:string,jobId:string,body:unknown){
 await publishingContext(req,projectId,itemId,'publish');
 const input=z.discriminatedUnion('outcome',[
  z.object({outcome:z.literal('published'),externalId:z.string().regex(/^[a-zA-Z0-9_-]{1,200}$/),url:z.string().url().refine(value=>{const u=new URL(value);return u.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(u.hostname)&&!u.username&&!u.password;}),reason:z.string().trim().min(10).max(1000)}).strict(),
  z.object({outcome:z.literal('not_published'),reason:z.string().trim().min(10).max(1000)}).strict(),
 ]).parse(body);
 const job=await publishingJobs().findOneAndUpdate({_id:jobId,projectId,itemId,status:'uncertain'},{$set:{status:input.outcome==='published'?'preparing':'failed',claimedAt:new Date(),error:'Manually reconciled: '+input.reason,reconciledBy:req.admin!.id}},{returnDocument:'after'});
 if(!job)throw AppError.conflict('Only an uncertain publication can be reconciled.');
 if(input.outcome==='published')await finishPublication(job,{externalId:input.externalId,url:input.url},new Date());
 else await items().updateOne({_id:oid(itemId),publishingLock:jobId} as mongoose.mongo.Filter<Item>,{$unset:{publishingLock:''}} as mongoose.mongo.UpdateFilter<Item>);
 return (await publishingJobs().findOne({_id:jobId}))!;
}
async function runContentPublishingTickInner(now=new Date()){
 if(!contentPublishingEnabled())return;
 // Recover only the local projection of a durable success; never send again.
 const projections=await items().find({publishingLock:{$exists:true}} as mongoose.mongo.Filter<Item>).limit(100).toArray();
 for(const item of projections){
  const job=await publishingJobs().findOne({_id:item.publishingLock!});
  if(job?.status==='published'&&job.externalId)await finishPublication(job,{externalId:job.externalId,url:job.url},job.finishedAt||now);
  else if(job&&['failed','cancelled'].includes(job.status))await items().updateOne({_id:item._id,publishingLock:job._id},{$unset:{publishingLock:''}});
 }

 // A process may have died after a provider accepted its request. Never reclaim.
 await publishingJobs().updateMany({status:{$in:['preparing','publishing']},claimedAt:{$lt:new Date(now.getTime()-30*60000)}},{$set:{status:'uncertain',finishedAt:now,error:'Publishing was interrupted. Check Instagram before recording or scheduling another version.'}});
 const due=await publishingJobs().find({status:'scheduled',scheduledAt:{$lte:now}}).sort({scheduledAt:1}).limit(10).toArray();
 for(const pending of due){
  const job=await publishingJobs().findOneAndUpdate({_id:pending._id,status:'scheduled',scheduledAt:{$lte:now}},{$set:{status:'preparing',claimedAt:new Date()}},{returnDocument:'after'});if(!job)continue;
  let locked=false;let attempted=false;
  try{
   const item=await validateJob(job);
   const lock=await items().updateOne({_id:item._id,revision:item.revision,publishingLock:{$exists:false}} as mongoose.mongo.Filter<Item>,{$set:{publishingLock:job._id}} as mongoose.mongo.UpdateFilter<Item>);
   if(!lock.modifiedCount)throw AppError.conflict('The content changed before publishing.');locked=true;
   const account=await boundAccount(job.projectId,job.accountId,true);
   if(!account.accessTokenEnc)throw AppError.conflict('Reconnect the Instagram account.');
   const result=await getPublisher('instagram').publish({platform:'instagram',externalId:account.externalId,handle:account.handle,accessToken:decrypt(account.accessTokenEnc),meta:account.meta},{text:job.snapshot.caption,mediaUrls:job.snapshot.assets.map(a=>deliveryUrl(job,a.id)),...publishingMedia(job.snapshot),onPublishAttempt:async(containerId)=>{
    await validateJob(job);
    const checkpoint=await publishingJobs().updateOne({_id:job._id,status:'preparing'},{$set:{status:'publishing',containerId}});
    if(!checkpoint.modifiedCount)throw AppError.conflict('Publishing has stopped.');attempted=true;
   }});
   await finishPublication(job,result,new Date());
  }catch{
   // Never persist provider exceptions: they may contain access tokens or signed media URLs.
   await publishingJobs().updateOne({_id:job._id,status:{$in:['preparing','publishing']}},{$set:{status:attempted?'uncertain':locked?'failed':'cancelled',finishedAt:new Date(),error:attempted?'Instagram may have published this version. Check the account before taking further action.':locked?'Instagram could not prepare this post. Check the connection and approved media.':'The content, destination or publishing permission changed.'}});
  }finally{
   // Uncertain jobs retain the item lock: edits cannot create a duplicate version
   // until an operator reconciles the real provider outcome.
   const latest=await publishingJobs().findOne({_id:job._id});
   if(latest&&['failed','cancelled'].includes(latest.status))await items().updateOne({_id:oid(job.itemId),publishingLock:job._id} as mongoose.mongo.Filter<Item>,{$unset:{publishingLock:''}} as mongoose.mongo.UpdateFilter<Item>);
  }
 }
}
export const cancelContentJob=(...args:Parameters<typeof cancelContentJobInner>)=>withWrite(()=>cancelContentJobInner(...args));
export const reconcileContentJob=(...args:Parameters<typeof reconcileContentJobInner>)=>withWrite(()=>reconcileContentJobInner(...args));
export async function runContentPublishingTick(now=new Date()){
 if(!contentPublishingEnabled()||await restoredBackup())return;
 await ensurePublishingIndexes();
 // Keep provider preparation and every durable transition inside the drain gate.
 // A backup can wait or fail safely; it cannot snapshot a half-finished dispatch.
 return withWrite(()=>runContentPublishingTickInner(now));
}
registerTick('content-instagram',runContentPublishingTick);
