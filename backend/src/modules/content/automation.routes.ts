import {ideaCrudRoutes} from "./idea-crud.routes.js";
import mongoose from "mongoose";
import { Router, type Request } from "express";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { projectMemberships, validateAssignments } from "../business/business.access.js";
import { db, withWrite, items } from "./storage.js";
import { channel, id, revision } from "./workflow.js";
import { assertScope, settings, ideas, jobs, settingsInput, selectIdea, formats, ensureDailyJob } from "./automation.js";
import { AdminUser } from "../auth/admin.model.js";
import { Employee } from "../team/team.model.js";
import {can,assertPermission} from '../access/policy.js';
import {Project} from '../business/business.model.js';
import {availableModels,type modelOptions} from './model-catalog.js';
import {normalizeGeneration} from './generation-settings.js';
import { providerOptions } from "./automation-provider.js";
import {editorialRoutes} from './editorial.routes.js';
import {captureEditorialContext} from './learning.js';
import {editorialState,withEditorialContextLock,withEditorialMutation} from './references.js';
import {callTotals} from './generation-budget.js';
import {previewRoutes} from './preview.routes.js';
export const automationRoutes=Router();
automationRoutes.use(editorialRoutes);
automationRoutes.use(previewRoutes);
automationRoutes.use(ideaCrudRoutes);
const base="/projects/:projectId";
async function context(req:Request,resource:string,action:string,write=false) {
 const projectId=id.parse(req.params.projectId);assertScope(projectId);
 await assertPermission(req,resource,action,{projectId});
 const project=await Project.findById(projectId);if(!project)throw AppError.notFound();
 if(write&&["archived","completed"].includes(project.status))throw AppError.conflict("Reopen the project before changing content.");
 return {projectId,project};
}
automationRoutes.get(base+"/ideas",async(req,res)=>{
 const {projectId}=await context(req,'ideas','read');
 const topicRows=await ideas().find({projectId,archived:{$ne:true},deleted:{$ne:true}}).sort({createdAt:-1,_id:1}).limit(100).toArray();
 const retry=await can(req,'generation','run',{projectId});
 // Why a draft stopped is a sentence the worker wrote. It goes to the people who may retry it or read generation, the same people the settings page shows it to.
 const reasons=retry||await can(req,'generation','read',{projectId});
 const deliveries=(await jobs().find({projectId,kind:'draft',ideaId:{$in:topicRows.map(i=>i._id)}},{projection:{_id:1,ideaId:1,channel:1,format:1,state:1,itemId:1,taskId:1,error:1}}).limit(1500).toArray()).map(({error,...job})=>reasons&&error&&['failed','generated'].includes(job.state)?{...job,error}:job);
 res.json({ideas:topicRows,deliveries,capabilities:{select:await can(req,'ideas','select',{projectId})&&retry,dismiss:await can(req,'ideas','update',{projectId}),retry,feedback:await can(req,'content','review',{projectId})}});
});
automationRoutes.get(base+"/automation",async(req,res)=>{
 const {projectId,project}=await context(req,'generation','read');
 const config=await settings().findOne({_id:projectId});
 const costs=await can(req,'generation','costs',{projectId});
 const month=new Date(Date.now()+330*60000).toISOString().slice(0,7);
 const budget=costs?await db().collection<{_id:string;reservedMicros:number}>("content_ai_budget").findOne({_id:projectId+":"+month}):null;
 const members=projectMemberships(project).filter(m=>m.role!=='viewer').map(m=>m.userId);
 const managers=await AdminUser.find({_id:{$in:members},$or:[{active:true},{setupPending:true}]}).select('name');
 const providers=await Promise.all(Object.entries(providerOptions).map(async([id,p])=>{
  let models:typeof modelOptions=[];let error:string|undefined;
  try{models=await availableModels(id as 'anthropic'|'openai');}catch{error='Model availability could not be verified.';}
  return {id,configured:!!process.env[p.key],models:models.map(m=>({id:m.id,name:m.name,efforts:m.efforts})),error};
 }));
 const safeConfig=config?{...config,generation:normalizeGeneration(config)}:null;
 if(safeConfig&&!costs){delete (safeConfig as Partial<typeof safeConfig>).monthlyUsd;delete (safeConfig.generation as Partial<typeof safeConfig.generation>).perRunUsd;delete (safeConfig.generation as Partial<typeof safeConfig.generation>).dailyUsd;}
 const jobRows=await jobs().find({projectId},{projection:{result:0,sources:0,ideaSnapshot:0,applyToken:0,brief:0,generation:0,editorialContext:0,...(!costs?{costMicros:0,reservationMicros:0,researchCostMicros:0,researchReservationMicros:0,usage:0,researchUsage:0}:{})}}).sort({createdAt:-1}).limit(30).toArray();
 if(costs){const totals=await callTotals(projectId,jobRows.map(job=>job._id));for(const job of jobRows){const total=totals.get(job._id);if(total){job.costMicros=total.generation;job.researchCostMicros=total.research;}}}
 res.json({config:safeConfig,managers:managers.map(m=>({id:m.id,name:m.name})),providers,jobs:jobRows,...(costs?{budgetMicros:budget?.reservedMicros??0}:{}),capabilities:{update:await can(req,'generation','update',{projectId}),run:await can(req,'generation','run',{projectId}),costs}});
});
automationRoutes.put(base+"/automation",async(req,res)=>withWrite(async()=>{
  const {projectId,project}=await context(req,'generation','update',true);
  const existing=await settings().findOne({_id:projectId});
  const previousGeneration=normalizeGeneration(existing??{provider:'anthropic'});
  const {revision:expected,...input}=settingsInput.extend({revision}).parse({...req.body,dailySuggestions:req.body.dailySuggestions??existing?.dailySuggestions??existing?.enabled??false,monthlyUsd:req.body.monthlyUsd??existing?.monthlyUsd??10,generation:{...(req.body.generation??existing?.generation??{}),perRunUsd:req.body.generation?.perRunUsd??previousGeneration.perRunUsd,dailyUsd:req.body.generation?.dailyUsd??previousGeneration.dailyUsd}});
  const changingCosts=input.monthlyUsd!==(existing?.monthlyUsd??10)||input.generation!.perRunUsd!==previousGeneration.perRunUsd||input.generation!.dailyUsd!==previousGeneration.dailyUsd;
  if(!projectMemberships(project).some(m=>m.userId===input.managerId&&m.role!=="viewer"))throw AppError.badRequest("Choose a project member as content manager.");
  const manager=await AdminUser.findOne({_id:input.managerId,$or:[{active:true},{setupPending:true}]});
  if(!manager || !await Employee.exists({email:manager.email,status:{$in:["active","onboarding"]}}))throw AppError.badRequest("Choose an active or invited content manager.");
  if(input.enabled)await assertPermission(req,'generation','run',{projectId});
  if(input.enabled&&!process.env[providerOptions[input.provider].key])throw AppError.badRequest("Configure this provider key on the server first.");
  if(changingCosts)await assertPermission(req,'generation','costs',{projectId});
  input.generation=normalizeGeneration(input);
  if(input.enabled){const available=await availableModels(input.provider);if(![input.generation.topicModel,input.generation.scriptModel].every(model=>available.some(m=>m.id===model)))throw AppError.badRequest('Choose models available to this API account.');if(input.generation.research.mode==='web'&&!(await availableModels('anthropic')).some(m=>m.id===input.generation!.research.model))throw AppError.badRequest('Choose an available research model.');}
  await assertPermission(req,'generation','update',{projectId});
  if(changingCosts)await assertPermission(req,'generation','costs',{projectId});
  await withEditorialMutation(projectId,async()=>{
   await assertPermission(req,'generation','update',{projectId});
   if(input.enabled)await assertPermission(req,'generation','run',{projectId});
   if(changingCosts)await assertPermission(req,'generation','costs',{projectId});
   const authorizedBy=input.enabled?req.admin!.id:existing?.authorizedBy;
   if(!existing) {if(expected!==0)throw AppError.conflict("Refresh settings.");await settings().insertOne({_id:projectId,...input,authorizedBy,revision:1});}
   else {const result=await settings().updateOne({_id:projectId,revision:expected},{$set:{...input,authorizedBy},$inc:{revision:1}});if(!result.modifiedCount)throw AppError.conflict("Refresh settings.");}
  });
  const saved=await settings().findOne({_id:projectId});if(saved&&!await can(req,'generation','costs',{projectId})){delete (saved as Partial<typeof saved>).monthlyUsd;if(saved.generation){delete (saved.generation as Partial<typeof saved.generation>).perRunUsd;delete (saved.generation as Partial<typeof saved.generation>).dailyUsd;}}res.json({config:saved});
}));
automationRoutes.post(base+"/automation/run",async(req,res)=>withWrite(async()=>{
  const {projectId}=await context(req,'generation','run',true);z.object({}).strict().parse(req.body);
  const config=await settings().findOne({_id:projectId});if(!config?.enabled)throw AppError.conflict("Enable generation first.");
  // Same daily key as the scheduler; repeated clicks cannot create another paid run.
  const result=await ensureDailyJob({...config,time:"00:00"},new Date(),req.admin!.id);
  res.status(result.queued?202:200).json(result);
}));
automationRoutes.post(base+"/ideas/:ideaId/select",async(req,res)=>withWrite(async()=>{
  const {projectId,project}=await context(req,'ideas','select',true);
  const input=z.object({channel,format:formats,assigneeId:id,ideaRevision:revision.optional()}).strict().parse(req.body);
  if(input.channel==="x"&&["reel","story","carousel"].includes(input.format))throw AppError.badRequest("Choose image or text for X.");
  if(input.channel==="linkedin"&&["reel","story"].includes(input.format))throw AppError.badRequest("Choose carousel, image or text for LinkedIn.");
  if(input.channel==="instagram"&&input.format==="text")throw AppError.badRequest("Instagram needs a visual format.");
  if(!projectMemberships(project).some(m=>m.userId===input.assigneeId&&m.role!=="viewer"))throw AppError.badRequest("Add the maker as a project contributor first.");
  await validateAssignments([input.assigneeId]);
  await assertPermission(req,'ideas','select',{projectId});
  await assertPermission(req,'generation','run',{projectId});
  const job=await selectIdea({...input,projectId,ideaId:z.string().max(200).parse(req.params.ideaId),actor:req.admin!.id});res.json({job:{_id:job._id,state:job.state,itemId:job.itemId,taskId:job.taskId}});
}));
automationRoutes.post(base+"/automation/jobs/:jobId/retry",async(req,res)=>withWrite(async()=>{
  const {projectId,project}=await context(req,'generation','run',true);
  const input=z.object({assigneeId:id.optional()}).strict().parse(req.body);
  const job=await jobs().findOne({_id:z.string().max(250).parse(req.params.jobId),projectId});
  if(!job||!["failed","generated"].includes(job.state))throw AppError.conflict("This job is not available for retry.");
  if(job.preview)throw AppError.conflict('Preview requests cannot be retried as production jobs. Start a new preview from saved settings.');
  if((job.attempts??0)>=10)throw AppError.conflict("This job needs operator attention after ten retries.");
  if(input.assigneeId) {
    if(job.kind!=="draft")throw AppError.badRequest("Only production drafts have a maker.");
    if(!projectMemberships(project).some(m=>m.userId===input.assigneeId&&m.role!=="viewer"))throw AppError.badRequest("Choose a project contributor.");
    await validateAssignments([input.assigneeId]);
    if(input.assigneeId!==job.assigneeId && await items().findOne({_id:new mongoose.mongo.ObjectId(job.itemId)}))throw AppError.conflict("A production item already exists. Reassign through that item.");
  }
  await assertPermission(req,'generation','run',{projectId});
  if(job.kind==='draft')await assertPermission(req,'ideas','select',{projectId});
  const config=await settings().findOne({_id:projectId});if(!config?.enabled)throw AppError.conflict('Enable generation before retrying.');
  const fresh=job.state==='failed'?{editorialContext:await captureEditorialContext(projectId,job.format,job.channel),generation:normalizeGeneration(config),settingsRevision:config.revision,provider:config.provider,brief:config.brief}:{};
  await withEditorialContextLock(projectId,fresh.editorialContext?.revision??(await editorialState(projectId)).revision,async()=>{
  if(job.kind==='draft'&&!await ideas().findOne({_id:job.ideaId,projectId,state:{$ne:'dismissed'},archived:{$ne:true},deleted:{$ne:true}}))throw AppError.conflict('Restore the topic before retrying its draft.');
  await assertPermission(req,'generation','run',{projectId});
  if(job.kind==='draft')await assertPermission(req,'ideas','select',{projectId});
  const result=await jobs().updateOne({_id:job._id,state:job.state,attempts:job.attempts===undefined?{$exists:false}:job.attempts},{$set:{actor:req.admin!.id,state:job.state==="generated"?"generated":"queued",...fresh,...(input.assigneeId?{assigneeId:input.assigneeId}:{}),lastApplyAt:new Date(0).toISOString()},$unset:{error:""},$inc:{attempts:1}});
  if(!result.modifiedCount)throw AppError.conflict("Job changed. Refresh first.");
  });
  const latest=await jobs().findOne({_id:job._id});res.json({job:latest?{_id:latest._id,state:latest.state,itemId:latest.itemId,taskId:latest.taskId}:null});
}));
