import mongoose from 'mongoose';
import {Router,type Request} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can} from '../access/policy.js';
import {Project} from '../business/business.model.js';
import {assertScope,settings,jobs,processJob,applyGenerated,type Job,type Idea} from './automation.js';
import {normalizeGeneration} from './generation-settings.js';
import {reservationMicros,resolveModel} from './model-catalog.js';
import {researchReservation} from './research.js';
import {captureEditorialContext,assertEditorialContextCurrent} from './learning.js';
import {callTotals} from './generation-budget.js';
import {db,withWrite} from './storage.js';
import {id,revision} from './workflow.js';
export const previewRoutes=Router();
const path='/projects/:projectId/automation/preview';
const inputSchema=z.object({eventId:z.string().uuid(),revision}).strict();
async function context(req:Request,projectId:string,run=false){
 id.parse(projectId);assertScope(projectId);
 await assertPermission(req,'generation','read',{projectId});
 if(run)await assertPermission(req,'generation','run',{projectId});
 const project=await Project.findById(projectId);if(!project)throw AppError.notFound();
 if(run&&['archived','completed'].includes(project.status))throw AppError.conflict('Reopen the project before previewing generation.');
 const config=await settings().findOne({_id:projectId});
 if(run&&!config?.enabled)throw AppError.conflict('Save and enable generation before previewing.');
 return config&&!run&&['archived','completed'].includes(project.status)?{...config,enabled:false}:config;
}
/** An estimate only: viewing this endpoint cannot reserve funds or call a provider. */
export async function previewEstimate(req:Request,projectId:string){
 const config=await context(req,projectId);
 if(!config)return {configured:false,enabled:false,withinCaps:false};
 const generation=normalizeGeneration(config);
 const planned=reservationMicros(resolveModel(config.provider,generation.topicModel),96000,generation.maxOutputTokens)+(generation.research.mode==='web'?researchReservation(generation.research):0);
 const day=new Date(Date.now()+330*60000).toISOString().slice(0,10),month=day.slice(0,7);
 const budget=db().collection<{_id:string;reservedMicros:number}>('content_ai_budget');
 const [monthly,daily]=await Promise.all([budget.findOne({_id:projectId+':'+month}),budget.findOne({_id:projectId+':'+day})]);
 const monthlyRemaining=Math.max(0,Math.round(config.monthlyUsd*1000000)-(monthly?.reservedMicros??0));
 const dailyRemaining=Math.max(0,Math.round(generation.dailyUsd*1000000)-(daily?.reservedMicros??0));
 return {configured:true,enabled:config.enabled,revision:config.revision,withinCaps:planned<=Math.min(monthlyRemaining,dailyRemaining,Math.round(generation.perRunUsd*1000000)),...(await can(req,'generation','costs',{projectId})?{maxReservationMicros:planned,monthlyRemainingMicros:monthlyRemaining,dailyRemainingMicros:dailyRemaining,perRunMicros:Math.round(generation.perRunUsd*1000000)}:{})};
}
export async function runPreview(req:Request,projectId:string,value:unknown,deps?:Parameters<typeof processJob>[2]){
 return withWrite(async()=>{
  const input=inputSchema.parse(value),config=(await context(req,projectId,true))!;
  if(config.revision!==input.revision)throw AppError.conflict('Settings changed. Refresh and save before previewing.');
  const key=`preview:${projectId}:${req.admin!.id}:${input.eventId}`;
  let job=await jobs().findOne({_id:key});
  if(job&&(!job.preview||job.actor!==req.admin!.id||job.settingsRevision!==input.revision))throw AppError.conflict('This preview request was already used with different settings.');
  if(!job){
   const editorialContext=await captureEditorialContext(projectId);
   if((await context(req,projectId,true))?.revision!==input.revision)throw AppError.conflict('Settings changed. Refresh before previewing.');
   const row:Job={_id:key,projectId,kind:'ideas',preview:true,state:'queued',createdAt:new Date().toISOString(),actor:req.admin!.id,provider:config.provider,generation:normalizeGeneration(config),settingsRevision:config.revision,editorialContext,count:1,brief:config.brief,managerId:config.managerId};
   try{await jobs().insertOne(row);}catch(e){if(!(e instanceof mongoose.mongo.MongoServerError)||e.code!==11000)throw e;}
   job=await jobs().findOne({_id:key});
  }
  if(!job)throw AppError.unavailable('Preview could not be saved.');
  // The worker atomically claims queued jobs. Replaying an uncertain request never starts a second call.
  await processJob(key,new Date(),deps);
  job=await jobs().findOne({_id:key});
  if(job?.state==='generated'){
   try{await applyGenerated(job);}catch(e){const latest=await jobs().findOne({_id:key});if(latest?.state!=='failed')throw e;}
  }
  job=await jobs().findOne({_id:key});if(!job)throw AppError.notFound();
  const current=await context(req,projectId,true);
  if(current?.revision!==input.revision)throw AppError.conflict('Settings changed during preview. Review the saved settings before trying again.');
  if(job.state==='complete'&&job.editorialContext)await assertEditorialContextCurrent(job.editorialContext);
  const idea=job.state==='complete'?(job.result as {ideas?:Pick<Idea,'title'|'angle'|'sources'>[]}|undefined)?.ideas?.[0]:undefined;
  const total=await can(req,'generation','costs',{projectId})?(await callTotals(projectId,[key])).get(key):undefined;
  return {preview:{id:key,state:job.state,...(idea?{idea}:{}),...(job.error?{error:job.error}:{}),...(total?{costMicros:total.generation+total.research}:{})}};
 });
}
previewRoutes.get(path,async(req,res)=>res.json(await previewEstimate(req,id.parse(req.params.projectId))));
previewRoutes.post(path,async(req,res)=>{const result=await runPreview(req,id.parse(req.params.projectId),req.body);res.status(['queued','running','generated','applying'].includes(result.preview.state)?202:200).json(result);});
