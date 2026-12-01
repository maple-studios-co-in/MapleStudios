import {Router} from 'express';
import mongoose from 'mongoose';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission} from '../access/policy.js';
import {AccessAudit} from '../access/model.js';
import {Client,Project,Deliverable} from './business.model.js';
import {BusinessDraft,BusinessTemplate} from './documents.model.js';
import {Work} from './work.routes.js';
const oid=z.string().regex(/^[a-f0-9]{24}$/i);
export const lifecycleRoutes=Router();
const configs=[
 {path:'/clients/:id',resource:'clients',collection:Client.collection.name},
 {path:'/projects/:id',resource:'projects',collection:Project.collection.name},
 {path:'/deliverables/:id',resource:'deliverables',collection:Deliverable.collection.name},
 {path:'/projects/:projectId/tasks/:id',resource:'tasks',collection:Work.collection.name,kind:'tasks'},
 {path:'/projects/:projectId/milestones/:id',resource:'milestones',collection:Work.collection.name,kind:'milestones'},
 {path:'/drafts/:id',resource:'documents',collection:BusinessDraft.collection.name},
 {path:'/templates/:id',resource:'documentTemplates',collection:BusinessTemplate.collection.name},
];
for(const cfg of configs)for(const action of ['delete','archive','restore'] as const){
 const path=cfg.path+(action==='delete'?'':'/'+action);
 lifecycleRoutes[action==='delete'?'delete':'post'](path,async(req,res)=>{
  const db=mongoose.connection.db!;const collection=db.collection(cfg.collection);const id=oid.parse(req.params.id);const revision=z.number().int().nonnegative().parse(req.body?.revision);
  const row=await collection.findOne({_id:new mongoose.mongo.ObjectId(id),...(cfg.kind?{kind:cfg.kind,projectId:oid.parse(req.params.projectId)}:{})});if(!row)throw AppError.notFound();
  const context={projectId:cfg.resource==='projects'?id:typeof row.projectId==='string'?row.projectId:undefined,ownerId:typeof row.assigneeId==='string'?row.assigneeId:undefined};
  await assertPermission(req,cfg.resource,'read',context);await assertPermission(req,cfg.resource,action,context);
  if(row.deleted&&action!=='restore')throw AppError.conflict('Deleted records require restore permission.');
  if(action==='restore'&&!row.deleted&&!row.archived&&row.status!=='archived')throw AppError.conflict('This record is not archived.');
  if(row.revision!==revision)throw AppError.conflict('Record changed. Refresh before continuing.');
  if(action==='delete'){
   if(cfg.resource==='clients' && await Project.exists({clientId:id,deleted:{$ne:true}}))throw AppError.conflict('Archive this client while projects still reference it.');
   if(cfg.resource==='projects' && (await Work.exists({projectId:id,deleted:{$ne:true}})||await Deliverable.exists({projectId:id,deleted:{$ne:true}})||await BusinessDraft.exists({projectId:id,deleted:{$ne:true}})||await db.collection('content_items').findOne({projectId:id})))throw AppError.conflict('Archive this project while work or documents still reference it.');
   if(cfg.resource==='milestones'&&await Work.exists({milestoneId:id,deleted:{$ne:true}}))throw AppError.conflict('Move the linked tasks before deleting this milestone.');
   if(row.contentItemId || ['approved','published','in-review','done'].includes(String(row.status)))throw AppError.conflict('Final, reviewed or linked evidence cannot be deleted. Archive it instead.');
   if(cfg.resource==='documentTemplates'&&await BusinessDraft.exists({'snapshot.templateId':id,deleted:{$ne:true}}))throw AppError.conflict('Documents still reference this template. Archive it instead.');
  }
  const next={deleted:action==='delete',archived:action!=='restore',...(cfg.resource==='clients'?{status:action==='restore'?'active':'archived'}:{}),...(cfg.resource==='projects'?{status:action==='restore'?'planned':'archived'}:{})};
  const audit=await AccessAudit.create({actor:req.admin!.id,operation:cfg.resource+'.'+action,target:id,before:{revision,status:row.status,deleted:row.deleted,archived:row.archived},after:{...next,revision:revision+1},status:'pending'});
  await assertPermission(req,cfg.resource,action,context);
  const saved=await collection.updateOne({_id:row._id,revision},{$set:{...next,updatedAt:new Date(),updatedBy:req.admin!.email},$inc:{revision:1}});
  if(!saved.modifiedCount){await AccessAudit.updateOne({_id:audit._id},{$set:{status:'failed',error:'Revision conflict'}});throw AppError.conflict('Record changed. Refresh before continuing.');}
  await AccessAudit.updateOne({_id:audit._id},{$set:{status:'applied'}});res.json({ok:true,revision:revision+1,...next});
 });
}
