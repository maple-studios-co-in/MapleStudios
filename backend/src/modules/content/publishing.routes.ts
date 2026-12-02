import {Router} from 'express';
import {z} from 'zod';
import {assertPermission,can,scopeFilter} from '../access/policy.js';
import {items,withWrite} from './storage.js';
import {download} from './assets.js';
import {id} from './workflow.js';
import {authorizeDelivery,boundAccount,cancelContentJob,jobWire,publishingContext,publishingDestinations,publishingJobs,scheduleContent,reconcileContentJob,contentPublishingEnabled} from './publishing.js';
import {SocialAccount} from '../social/account.model.js';
import {Project} from '../business/business.model.js';
import {AppError} from '../../lib/AppError.js';
export const publishingRoutes=Router();
publishingRoutes.get('/projects/:projectId/publishing',async(req,res)=>{
 const projectId=id.parse(req.params.projectId);
 const {page}=z.object({page:z.coerce.number().int().min(1).max(10000).default(1)}).strict().parse(req.query);
 await assertPermission(req,'content','read',{projectId,ownerId:req.admin!.id});
 if(!await Project.exists({_id:projectId,deleted:{$ne:true}}))throw AppError.notFound();
 // Apply the same own/project visibility as the planner before paging receipts.
 const visible=await items().find({$and:[{projectId,deleted:{$ne:true}},await scopeFilter(req,'content','read',{project:'projectId',owner:['ownerId','contributorIds']})]},{projection:{_id:1,title:1}}).toArray();
 if(!visible.length&&!await can(req,'content','read',{projectId}))throw AppError.forbidden('No visible content in this project.');
 const titles=new Map(visible.map(item=>[String(item._id),item.title]));
 const jobs=await publishingJobs().find({projectId,itemId:{$in:[...titles.keys()]}}).sort({createdAt:-1,_id:-1}).skip((page-1)*50).limit(51).toArray();
 const account=await boundAccount(projectId).catch(()=>null);
 res.json({enabled:contentPublishingEnabled(),account:account?{id:String(account._id),handle:account.handle,displayName:account.displayName}:null,page,hasMore:jobs.length>50,jobs:jobs.slice(0,50).map(job=>({...jobWire(job),itemId:job.itemId,title:titles.get(job.itemId)}))});
});
const base='/projects/:projectId/items/:id/publishing';
publishingRoutes.get(base,async(req,res)=>{
 const projectId=id.parse(req.params.projectId),itemId=id.parse(req.params.id);
 await publishingContext(req,projectId,itemId);
 const account=await boundAccount(projectId).catch(()=>null);
 const jobs=await publishingJobs().find({projectId,itemId}).sort({createdAt:-1}).limit(50).toArray();
 const canBindDestination=await can(req,'socialAccounts','connect');
 const accounts=canBindDestination?await SocialAccount.find({platform:'instagram',status:'connected'}).select('handle displayName'):[];
 res.json({enabled:contentPublishingEnabled(),canBindDestination,accounts:accounts.map(a=>({id:String(a._id),handle:a.handle,displayName:a.displayName})),account:account?{id:String(account._id),handle:account.handle,displayName:account.displayName}:null,jobs:jobs.map(jobWire)});
});
publishingRoutes.post(base,async(req,res)=>{res.status(201).json({job:jobWire(await scheduleContent(req,id.parse(req.params.projectId),id.parse(req.params.id),req.body))});});
publishingRoutes.post(base+'/:jobId/cancel',async(req,res)=>{z.object({}).strict().parse(req.body);res.json({job:jobWire(await cancelContentJob(req,id.parse(req.params.projectId),id.parse(req.params.id),String(req.params.jobId)))});});
publishingRoutes.post(base+'/:jobId/reconcile',async(req,res)=>{res.json({job:jobWire(await reconcileContentJob(req,id.parse(req.params.projectId),id.parse(req.params.id),String(req.params.jobId),req.body))});});
publishingRoutes.put('/projects/:projectId/publishing-destination',async(req,res)=>{
 const projectId=id.parse(req.params.projectId),{accountId}=z.object({accountId:id}).strict().parse(req.body);
 await assertPermission(req,'socialAccounts','connect');await assertPermission(req,'content','read',{projectId});
 if(!await Project.exists({_id:projectId,deleted:{$ne:true}}))throw AppError.notFound();
 if(!await SocialAccount.exists({_id:accountId,platform:'instagram',status:'connected'}))throw AppError.badRequest('Choose a connected Instagram account.');
 await withWrite(async()=>{
 await publishingDestinations().updateOne({_id:projectId},{$set:{accountId}},{upsert:true});
 await publishingJobs().updateMany({projectId,accountId:{$ne:accountId},status:'scheduled'},{$set:{status:'cancelled',finishedAt:new Date(),error:'The project destination changed.'}});
 });
 res.json({projectId,accountId});
});
// Mount outside authentication; every read instead requires a short-lived, job-
// and asset-scoped capability and revalidates the live approval and actor.
export const contentDeliveryRoutes=Router();
contentDeliveryRoutes.get('/:jobId/:assetId',async(req,res)=>{
 const jobId=String(req.params.jobId),assetId=id.parse(req.params.assetId);
 const job=await authorizeDelivery(jobId,assetId,req.query);
 await download(res,job.projectId,assetId,async()=>{await authorizeDelivery(jobId,assetId,req.query);});
});
