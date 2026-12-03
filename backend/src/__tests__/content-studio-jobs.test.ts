import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {saveDeck} from '../modules/content/studio.js';
import {queueStudio,processStudioJob,studioJobs,applyStudioJob,storyboardResult,recoverStudioJobs,cancelStudioJob} from '../modules/content/studio-jobs.js';
import {prepareStudioCall} from '../modules/content/studio-budget.js';
import type {PolicyRequest} from '../modules/access/policy.js';
const actor='100000000000000000000001';const req:PolicyRequest={admin:{id:actor,email:'owner@test.com',role:'owner',tokenVersion:0}};
let itemId:string;
const slides=[{id:'one',type:'image' as const,heading:'Manual lock',body:'Preserve me',visualPrompt:'Reference',background:'#faf8f9',textColor:'#202024',locked:true,sourceIds:[]},{id:'two',type:'image' as const,heading:'Edit me',body:'Second',visualPrompt:'Reference',background:'#faf8f9',textColor:'#202024',locked:false,sourceIds:[]}];
const input=()=>({revision:1,eventId:crypto.randomUUID(),kind:'storyboard' as const});
const generate=async()=>({output:{slides:slides.map(s=>({id:s.id,heading:'Generated',body:'New copy',visualPrompt:'Editorial image',sourceIds:[]}))},model:'claude-sonnet-5-5',usage:{input_tokens:10,output_tokens:10},costMicros:120});
beforeEach(async()=>{for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});vi.stubEnv('ANTHROPIC_API_KEY','unit-test-only');await AdminUser.create({_id:actor,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'});await Project.create({_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'});await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:10,managerId:actor,brief:'Editorial test brief'});const created=await items().insertOne(createItem(marketingProject,{title:'Carousel',format:'carousel',channels:['instagram']},actor));itemId=created.insertedId.toHexString();await saveDeck(req,marketingProject,itemId,0,slides);});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
it('deduplicates paid job identity and settles one receipt, preserving locked slides',async()=>{const value=input(),a=await queueStudio(req,marketingProject,itemId,value),b=await queueStudio(req,marketingProject,itemId,value);expect(a._id).toBe(b._id);await processStudioJob(a._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});await processStudioJob(a._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});const job=await studioJobs().findOne({_id:a._id});expect(job?.state).toBe('generated');expect(job?.result?.[0]).toEqual(slides[0]);expect(job?.result?.[1].heading).toBe('Generated');expect(await db().collection('content_ai_calls').countDocuments()).toBe(1);expect((await db().collection('content_ai_budget').findOne({_id:marketingProject+':'+new Date(Date.now()+330*60000).toISOString().slice(0,7)}))?.reservedMicros).toBe(120);});
it('rechecks revoked accounts before spending',async()=>{const job=await queueStudio(req,marketingProject,itemId,input());await AdminUser.updateOne({_id:actor},{$set:{active:false}});await processStudioJob(job._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('failed');expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);});
it('refuses generated results after manual edits',async()=>{const job=await queueStudio(req,marketingProject,itemId,input());await processStudioJob(job._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});await saveDeck(req,marketingProject,itemId,1,slides.map(s=>({...s,body:'Manual change'})));await expect(applyStudioJob(req,marketingProject,itemId,job._id,{revision:2})).rejects.toThrow('changed');expect((await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))?.revision).toBe(2);});
it('keeps uncertain provider calls charged and never silently retries them',async()=>{const job=await queueStudio(req,marketingProject,itemId,input());await processStudioJob(job._id,{generate:async()=>{throw Error('timeout');},generateImage:async()=>{throw Error('unexpected image call');}});expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('uncertain');expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.state).toBe('reserved');await processStudioJob(job._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});expect(await db().collection('content_ai_calls').countDocuments()).toBe(1);});
it('rejects invented sources and missing slide identities',()=>{expect(()=>storyboardResult({slides:slides.map(s=>({id:s.id,heading:s.heading,body:s.body,visualPrompt:s.visualPrompt,sourceIds:['invented']}))},slides,new Set())).toThrow('unknown');});
it('does not expose cached generation output when generation is disabled',async()=>{const job=await queueStudio(req,marketingProject,itemId,input());await processStudioJob(job._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});await settings().updateOne({_id:marketingProject},{$set:{enabled:false},$inc:{revision:1}});const {listStudioJobs}=await import('../modules/content/studio-jobs.js');const rows=await listStudioJobs(req,marketingProject,itemId);expect(rows[0]?.result).toBeUndefined();});
it('rechecks access after reserving budget and before contacting the provider',async()=>{const budget=await import('../modules/content/studio-budget.js');const prepare=budget.prepareStudioCall;vi.spyOn(budget,'prepareStudioCall').mockImplementation(async value=>{const receipt=await prepare(value);await AdminUser.updateOne({_id:actor},{$set:{active:false}});return receipt;});const job=await queueStudio(req,marketingProject,itemId,input()),provider=vi.fn(generate);await processStudioJob(job._id,{generate:provider,generateImage:async()=>{throw Error('unexpected image call');}});expect(provider).not.toHaveBeenCalled();expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('failed');expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(0);});
it('admits at most two simultaneous distinct item contexts per actor',async()=>{const ids=[];for(let i=0;i<6;i++){const created=await items().insertOne(createItem(marketingProject,{title:'Carousel '+i,format:'carousel',channels:['instagram']},actor));const id=created.insertedId.toHexString();await saveDeck(req,marketingProject,id,0,slides);ids.push(id);}const outcomes=await Promise.allSettled(ids.map(id=>queueStudio(req,marketingProject,id,input())));expect(outcomes.filter(r=>r.status==='fulfilled')).toHaveLength(2);expect(await studioJobs().countDocuments({state:'queued'})).toBe(2);});

it('suppresses concurrent same-context requests before paying for duplicate output',async()=>{
 const requests=await Promise.allSettled(Array.from({length:6},()=>queueStudio(req,marketingProject,itemId,input())));
 const accepted=requests.filter((r):r is PromiseFulfilledResult<Awaited<ReturnType<typeof queueStudio>>>=>r.status==='fulfilled').map(r=>r.value);
 expect(accepted.length).toBeGreaterThan(0);expect(new Set(accepted.map(j=>j._id)).size).toBe(1);
 expect(await studioJobs().countDocuments({state:'queued'})).toBe(1);
 const provider=vi.fn(generate);await Promise.all(accepted.map(j=>processStudioJob(j._id,{generate:provider,generateImage:async()=>{throw Error('unexpected image call');}})));
 expect(provider).toHaveBeenCalledTimes(1);expect(await db().collection('content_ai_calls').countDocuments()).toBe(1);
});

it('persists preparing before reserving and sent before calling the provider',async()=>{
 const budget=await import('../modules/content/studio-budget.js'),prepare=budget.prepareStudioCall;
 vi.spyOn(budget,'prepareStudioCall').mockImplementation(async value=>{expect((await studioJobs().findOne({_id:value.jobId}))?.phase).toBe('preparing');return prepare(value);});
 const job=await queueStudio(req,marketingProject,itemId,input());
 await processStudioJob(job._id,{generate:async()=>{expect((await studioJobs().findOne({_id:job._id}))?.phase).toBe('sent');return generate();},generateImage:async()=>{throw Error('unexpected image call');}});
 expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('generated');
});

it('recovers stale preparing holds but retains stale sent holds without calling providers',async()=>{
 const unsent=await queueStudio(req,marketingProject,itemId,input());
 await studioJobs().updateOne({_id:unsent._id},{$set:{state:'running',phase:'preparing',startedAt:'2000-01-01T00:00:00.000Z'}});
 await prepareStudioCall({jobId:unsent._id,projectId:marketingProject,model:'test',month:'2026-12',day:'2026-12-03',amount:60,monthlyLimit:100,dailyLimit:100});
 await recoverStudioJobs();
 expect((await studioJobs().findOne({_id:unsent._id}))?.state).toBe('failed');
 expect((await db().collection('content_ai_calls').findOne({jobId:unsent._id}))?.costMicros).toBe(0);
 const sent=await queueStudio(req,marketingProject,itemId,input());
 await studioJobs().updateOne({_id:sent._id},{$set:{state:'running',phase:'sent',startedAt:'2000-01-01T00:00:00.000Z'}});
 await prepareStudioCall({jobId:sent._id,projectId:marketingProject,model:'test',month:'2026-12',day:'2026-12-03',amount:60,monthlyLimit:100,dailyLimit:100});
 await recoverStudioJobs();
 expect((await studioJobs().findOne({_id:sent._id}))?.state).toBe('uncertain');
 expect((await db().collection('content_ai_calls').findOne({jobId:sent._id}))?.state).toBe('reserved');
 expect((await db().collection('content_ai_budget').findOne({_id:marketingProject+':2026-12'}))?.reservedMicros).toBe(60);
});

it('blocks restored queued jobs and new requests until the backup fence is cleared',async()=>{
 const job=await queueStudio(req,marketingProject,itemId,input());
 await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'in_progress'}});
 await expect(queueStudio(req,marketingProject,itemId,input())).rejects.toThrow(/restore|backup/i);
 const provider=vi.fn(generate);await processStudioJob(job._id,{generate:provider,generateImage:async()=>{throw Error('unexpected image call');}});
 await recoverStudioJobs();expect(provider).not.toHaveBeenCalled();expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('queued');
 expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
 expect((await db().collection('content_control').findOne({_id:'gate' as never}))?.active).toEqual([]);
});

it('cancels during preparation, releases the unsent hold and leaves the write gate clear',async()=>{
 const budget=await import('../modules/content/studio-budget.js'),prepare=budget.prepareStudioCall;
 vi.spyOn(budget,'prepareStudioCall').mockImplementation(async value=>{const receipt=await prepare(value);await cancelStudioJob(req,marketingProject,itemId,value.jobId);return receipt;});
 const job=await queueStudio(req,marketingProject,itemId,input()),provider=vi.fn(generate);
 await processStudioJob(job._id,{generate:provider,generateImage:async()=>{throw Error('unexpected image call');}});
 expect(provider).not.toHaveBeenCalled();expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('cancelled');
 expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(0);
 expect((await db().collection('content_control').findOne({_id:'gate' as never}))?.active).toEqual([]);
});

it('honors cancellation that arrives immediately before the generated result is persisted',async()=>{
 const job=await queueStudio(req,marketingProject,itemId,input());
 const original=mongoose.mongo.Collection.prototype.updateOne;
 vi.spyOn(mongoose.mongo.Collection.prototype,'updateOne').mockImplementation(async function(this:mongoose.mongo.Collection,...args:Parameters<typeof original>){
  if(this.collectionName==='content_studio_jobs'&&(args[1] as {$set?:{state?:string}}).$set?.state==='generated')await cancelStudioJob(req,marketingProject,itemId,job._id);
  return original.apply(this,args);
 });
 await processStudioJob(job._id,{generate,generateImage:async()=>{throw Error('unexpected image call');}});
 const saved=await studioJobs().findOne({_id:job._id});expect(saved?.state).toBe('cancelled');expect(saved?.result).toBeUndefined();
 expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(120);
});

it('requires an approved creative to be reopened before reserving a replacement generation',async()=>{
 await db().collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.status':'approved','variants.0.snapshot':{version:1}}});
 await expect(queueStudio(req,marketingProject,itemId,input())).rejects.toThrow('Save an edited draft');
 expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
 expect(await studioJobs().countDocuments()).toBe(0);
 await saveDeck(req,marketingProject,itemId,1,slides);
 const job=await queueStudio(req,marketingProject,itemId,{...input(),revision:2});
 expect(job.state).toBe('queued');
});
