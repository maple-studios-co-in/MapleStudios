import mongoose from "mongoose";
import { Router, type Request } from "express";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { isManager, projectFor, projectRole, projectMemberships, validateAssignments } from "../business/business.access.js";
import { db, withWrite, items } from "./storage.js";
import { channel, id, revision } from "./workflow.js";
import { assertScope, settings, ideas, jobs, settingsInput, selectIdea, formats, ensureDailyJob } from "./automation.js";
import { AdminUser } from "../auth/admin.model.js";
import { Employee } from "../team/team.model.js";
import { providerOptions } from "./automation-provider.js";
export const automationRoutes=Router();
const base="/projects/:projectId";
async function context(req:Request,lead=false) {
  const projectId=id.parse(req.params.projectId);const project=await projectFor(req,projectId);assertScope(projectId);
  if(lead&&projectRole(req,project)!=="lead")throw AppError.forbidden();
  if(lead&&["archived","completed"].includes(project.status))throw AppError.conflict("Reopen the project before changing content.");
  return {projectId,project};
}
automationRoutes.get(base+"/automation",async(req,res)=>{
  const {projectId}=await context(req);
  const config=await settings().findOne({_id:projectId});
  const month=new Date(Date.now()+330*60000).toISOString().slice(0,7);
  const budget=await db().collection<{_id:string;reservedMicros:number}>("content_ai_budget").findOne({_id:projectId+":"+month});
  const topicRows=await ideas().find({projectId}).sort({createdAt:-1,_id:1}).limit(100).toArray();
  const deliveries=await jobs().find({projectId,kind:"draft",ideaId:{$in:topicRows.map(i=>i._id)}},{projection:{_id:1,ideaId:1,channel:1,format:1,state:1,itemId:1,taskId:1,error:1}}).limit(1500).toArray();
  const manager=config?await AdminUser.findById(config.managerId).select("name setupPending"):null;
  res.json({config,manager:manager?{id:manager.id,name:manager.name,pending:manager.setupPending===true}:null,deliveries,providers:Object.entries(providerOptions).map(([id,p])=>({id,model:p.model,configured:!!process.env[p.key]})),budgetMicros:budget?.reservedMicros??0,jobs:await jobs().find({projectId},{projection:{result:0,sources:0,brief:0}}).sort({createdAt:-1}).limit(30).toArray(),ideas:topicRows});
});
automationRoutes.put(base+"/automation",async(req,res)=>withWrite(async()=>{
  const {projectId,project}=await context(req,true);if(!isManager(req))throw AppError.forbidden("Only an administrator can change API spending settings.");
  const {revision:expected,...input}=settingsInput.extend({revision}).parse(req.body);
  if(!projectMemberships(project).some(m=>m.userId===input.managerId&&m.role==="lead"))throw AppError.badRequest("Choose a project lead as content manager.");
  const manager=await AdminUser.findOne({_id:input.managerId,$or:[{active:true},{setupPending:true}]});
  if(!manager || !await Employee.exists({email:manager.email,status:{$in:["active","onboarding"]}}))throw AppError.badRequest("Choose an active or invited content manager.");
  if(input.enabled&&!process.env[providerOptions[input.provider].key])throw AppError.badRequest("Configure this provider key on the server first.");
  const existing=await settings().findOne({_id:projectId});
  if(!existing) {if(expected!==0)throw AppError.conflict("Refresh settings.");await settings().insertOne({_id:projectId,...input,revision:1});}
  else {const result=await settings().updateOne({_id:projectId,revision:expected},{$set:input,$inc:{revision:1}});if(!result.modifiedCount)throw AppError.conflict("Refresh settings.");}
  res.json({config:await settings().findOne({_id:projectId})});
}));
automationRoutes.post(base+"/automation/run",async(req,res)=>withWrite(async()=>{
  const {projectId}=await context(req,true);z.object({}).strict().parse(req.body);
  const config=await settings().findOne({_id:projectId});if(!config?.enabled)throw AppError.conflict("Enable daily generation first.");
  // Same daily key as the scheduler; repeated clicks cannot create another paid run.
  await ensureDailyJob({...config,time:"00:00"},new Date());res.status(202).json({queued:true});
}));
automationRoutes.post(base+"/ideas/:ideaId/select",async(req,res)=>withWrite(async()=>{
  const {projectId,project}=await context(req,true);
  const input=z.object({channel,format:formats,assigneeId:id}).strict().parse(req.body);
  if(input.channel==="x"&&["reel","story","carousel"].includes(input.format))throw AppError.badRequest("Choose image or text for X.");
  if(input.channel==="linkedin"&&["reel","story"].includes(input.format))throw AppError.badRequest("Choose carousel, image or text for LinkedIn.");
  if(input.channel==="instagram"&&input.format==="text")throw AppError.badRequest("Instagram needs a visual format.");
  if(!projectMemberships(project).some(m=>m.userId===input.assigneeId&&m.role!=="viewer"))throw AppError.badRequest("Add the maker as a project contributor first.");
  await validateAssignments([input.assigneeId]);
  res.json({job:await selectIdea({...input,projectId,ideaId:z.string().max(200).parse(req.params.ideaId),actor:req.admin!.id})});
}));
automationRoutes.post(base+"/ideas/:ideaId/dismiss",async(req,res)=>withWrite(async()=>{
  const {projectId}=await context(req,true);z.object({}).strict().parse(req.body);
  const result=await ideas().updateOne({_id:z.string().max(200).parse(req.params.ideaId),projectId,state:"new"},{$set:{state:"dismissed"}});
  if(!result.modifiedCount)throw AppError.conflict("Only an unselected topic can be dismissed.");res.json({dismissed:true});
}));
automationRoutes.post(base+"/automation/jobs/:jobId/retry",async(req,res)=>withWrite(async()=>{
  const {projectId,project}=await context(req,true);
  const input=z.object({assigneeId:id.optional()}).strict().parse(req.body);
  const job=await jobs().findOne({_id:z.string().max(250).parse(req.params.jobId),projectId});
  if(!job||!["failed","generated"].includes(job.state))throw AppError.conflict("This job is not available for retry.");
  if((job.attempts??0)>=10)throw AppError.conflict("This job needs operator attention after ten retries.");
  if(input.assigneeId) {
    if(job.kind!=="draft")throw AppError.badRequest("Only production drafts have a maker.");
    if(!projectMemberships(project).some(m=>m.userId===input.assigneeId&&m.role!=="viewer"))throw AppError.badRequest("Choose a project contributor.");
    await validateAssignments([input.assigneeId]);
    if(input.assigneeId!==job.assigneeId && await items().findOne({_id:new mongoose.mongo.ObjectId(job.itemId)}))throw AppError.conflict("A production item already exists. Reassign through that item.");
  }
  const result=await jobs().updateOne({_id:job._id,state:job.state,attempts:job.attempts===undefined?{$exists:false}:job.attempts},{$set:{state:job.state==="generated"?"generated":"queued",...(input.assigneeId?{assigneeId:input.assigneeId}:{}),lastApplyAt:new Date(0).toISOString()},$unset:{error:""},$inc:{attempts:1}});
  if(!result.modifiedCount)throw AppError.conflict("Job changed. Refresh first.");
  res.json({job:await jobs().findOne({_id:job._id})});
}));
