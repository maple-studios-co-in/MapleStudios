import type * as ProviderModule from '../modules/content/automation-provider.js';
import {beforeEach,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {db,items} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {marketingProject,settings} from '../modules/content/automation.js';
import {listCopywritingSkills,saveCopywritingSkill,decideCopywritingSkill,copywritingEstimate,proposeCopywriting,recoverCopywritingRequestsOnStartup} from '../modules/content/copywriting.js';
import {prepareStudioCall} from '../modules/content/studio-budget.js';
import {claimStudioSeat} from '../modules/content/studio-admission.js';
import {generate,ProviderResultError} from '../modules/content/automation-provider.js';
vi.mock('../modules/content/automation-provider.js',async original=>({...await original<typeof ProviderModule>(),generate:vi.fn()}));
const owner='100000000000000000000001',member='100000000000000000000002',other='200000000000000000000002',projectId=marketingProject;
const req={admin:{id:owner,email:'owner@test.com',role:'owner' as const,tokenVersion:0}};
const draft={revision:0,variantRevision:0,channel:'instagram',prompt:'Make the hook useful',currentScript:'Original current draft'};
let itemId:string;
beforeEach(async()=>{
 for(const collection of await db().collections())await collection.deleteMany({});
 vi.clearAllMocks();vi.stubEnv('ANTHROPIC_API_KEY','test-key-never-sent');
 await AdminUser.create({_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'});
 await Project.create([{_id:projectId,title:'Marketing',status:'draft'},{_id:other,title:'Other',status:'draft'}]);
 await settings().insertOne({_id:projectId,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Useful factual technology content'});
 const saved=await items().insertOne(createItem(projectId,{title:'Useful AI topic',channels:['instagram']},owner));itemId=saved.insertedId.toHexString();
 vi.mocked(generate).mockImplementation(async(_provider,_prompt,options)=>{await options?.beforeSend?.();return {output:{script:'Proposed script',summary:'Sharpened the hook.'},model:'claude-sonnet-5-5',usage:{input_tokens:20,output_tokens:10},costMicros:140};});
});
it('versions Markdown and resets approval on edits, isolated by project',async()=>{
 let library=await saveCopywritingSkill(req,projectId,{revision:0,name:'Hooks',filename:'hooks.md',markdown:'# Hook\nStart with a concrete problem.'});const skill=library.skills[0]!;
 expect(skill.status).toBe('proposed');library=await decideCopywritingSkill(req,projectId,skill.id,{revision:library.revision,status:'active'});
 expect(library.skills[0]).toMatchObject({status:'active',approvedBy:owner,version:1});
 library=await saveCopywritingSkill(req,projectId,{revision:library.revision,name:'Hooks',filename:'hooks.md',markdown:'Use a useful example.'},skill.id);
 expect(library.skills[0]).toMatchObject({status:'proposed',version:2});expect(library.skills[0]!.approvedBy).toBeUndefined();expect(library.skills[0]!.versions[0]).toMatchObject({version:1,status:'active'});
 expect((await listCopywritingSkills(req,other)).skills).toEqual([]);
 await expect(decideCopywritingSkill(req,other,skill.id,{revision:0,status:'active'})).rejects.toThrow(/not found/);
 await expect(saveCopywritingSkill(req,projectId,{revision:0,name:'Bad',filename:'../secret.md',markdown:'x'})).rejects.toThrow();
 await expect(saveCopywritingSkill(req,projectId,{revision:library.revision,name:'Big',filename:'big.md',markdown:'अ'.repeat(6000)})).rejects.toThrow();
});
it('requires authoritative owner approval and scoped learning access',async()=>{
 const role=await AccessRole.create({name:'Writer',status:'active',grants:[{resource:'generation',action:'read',scope:'all'},{resource:'generation',action:'run',scope:'all'},{resource:'learning',action:'read',scope:'all'},{resource:'learning',action:'propose',scope:'all'},{resource:'learning',action:'activate',scope:'all'}]});
 await AdminUser.create({_id:member,name:'Writer',email:'writer@test.com',role:'member',passwordHash:'unused',accessRoles:[{roleId:String(role._id),projectIds:[projectId]}]});
 const forged={admin:{id:member,email:'writer@test.com',role:'owner' as const,tokenVersion:0}};
 const library=await saveCopywritingSkill(forged,projectId,{revision:0,name:'Hooks',filename:'hooks.md',markdown:'Clear hooks.'});expect(library.capabilities.activate).toBe(false);
 await expect(decideCopywritingSkill(forged,projectId,library.skills[0]!.id,{revision:1,status:'active'})).rejects.toThrow(/owner/);
 await expect(listCopywritingSkills(forged,other)).rejects.toThrow(/permission/);
});
it('returns idempotent approved-skill proposals without saving the script',async()=>{
 let library=await saveCopywritingSkill(req,projectId,{revision:0,name:'Hooks',filename:'hooks.md',markdown:'Approved skill content'});const active=library.skills[0]!;
 library=await decideCopywritingSkill(req,projectId,active.id,{revision:1,status:'active'});
 await saveCopywritingSkill(req,projectId,{revision:library.revision,name:'Unapproved',filename:'unsafe.md',markdown:'Unapproved hidden directive'});
 const estimate=await copywritingEstimate(req,projectId,itemId,draft),input={...draft,eventId:crypto.randomUUID(),contextToken:estimate.contextToken};
 const result=await proposeCopywriting(req,projectId,itemId,input);
 expect(result.proposal).toMatchObject({revision:0,variantRevision:0,channel:'instagram',script:'Proposed script',skillVersions:[{id:active.id,name:'Hooks',version:1}]});
 const prompt=vi.mocked(generate).mock.calls[0]![1];expect(prompt).toContain('Approved skill content');expect(prompt).not.toContain('Unapproved hidden directive');expect(prompt).toContain('Original current draft');
 const system=vi.mocked(generate).mock.calls[0]![2]?.systemInstructions;expect(system).toContain('Stay anchored to the supplied title, brief and topic');expect(system).toContain('different topic in the summary');expect(system).toContain('unsupported assumption');
 expect((await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))?.variants[0]!.script).toBe('');
 expect(await proposeCopywriting(req,projectId,itemId,input)).toEqual(result);expect(generate).toHaveBeenCalledTimes(1);
 expect(await db().collection('content_ai_calls').findOne({projectId})).toMatchObject({state:'settled',costMicros:140});
});
it('rejects stale variants and skill context before any paid call',async()=>{
 const estimate=await copywritingEstimate(req,projectId,itemId,draft);
 await expect(proposeCopywriting(req,projectId,itemId,{...draft,variantRevision:2,eventId:crypto.randomUUID(),contextToken:estimate.contextToken})).rejects.toThrow(/changed/);
 await saveCopywritingSkill(req,projectId,{revision:0,name:'New',filename:'new.md',markdown:'New proposed rule'});
 await expect(proposeCopywriting(req,projectId,itemId,{...draft,eventId:crypto.randomUUID(),contextToken:estimate.contextToken})).rejects.toThrow(/changed/);
 expect(generate).not.toHaveBeenCalled();
});
it('keeps uncertain reservations and never retries the same paid request',async()=>{
 vi.mocked(generate).mockImplementation(async(_p,_t,options)=>{await options?.beforeSend?.();throw new Error('Socket lost');});
 const estimate=await copywritingEstimate(req,projectId,itemId,draft),input={...draft,eventId:crypto.randomUUID(),contextToken:estimate.contextToken};
 await expect(proposeCopywriting(req,projectId,itemId,input)).rejects.toThrow(/confirm|uncertain/);
 await expect(proposeCopywriting(req,projectId,itemId,input)).rejects.toThrow(/uncertain|already/);expect(generate).toHaveBeenCalledTimes(1);
 expect(await db().collection('content_ai_calls').findOne({projectId})).toMatchObject({state:'reserved'});
});
it('releases a proven unsent call when access changes at provider boundary',async()=>{
 const estimate=await copywritingEstimate(req,projectId,itemId,draft);
 vi.mocked(generate).mockImplementation(async(_p,_t,options)=>{await AdminUser.updateOne({_id:owner},{$set:{active:false}});try{await options?.beforeSend?.();}catch{throw new ProviderResultError('Access changed',0,{notSent:true});}throw new Error('Unexpected send');});
 await expect(proposeCopywriting(req,projectId,itemId,{...draft,eventId:crypto.randomUUID(),contextToken:estimate.contextToken})).rejects.toThrow(/Access changed/);
 expect(await db().collection('content_ai_calls').findOne({projectId})).toMatchObject({state:'settled',costMicros:0,studioReleased:true});
});

it('recovers orphaned unsent requests before startup and preserves uncertain paid holds',async()=>{
 const day=new Date().toISOString().slice(0,10),month=day.slice(0,7);
 for(const state of ['preparing','sent'] as const){
  const jobId=`studio:copywriting:${owner}:${crypto.randomUUID()}`;
  await claimStudioSeat(owner,jobId);
  await db().collection('content_studio_settings').insertOne({_id:jobId as never,kind:'copywriting_request',projectId,itemId,actor:owner,contextHash:'x',state,createdAt:new Date().toISOString(),model:'claude-sonnet-5-5'});
  await prepareStudioCall({jobId,projectId,model:'claude-sonnet-5-5',month,day,amount:1000,monthlyLimit:10000,dailyLimit:10000});
 }
 expect(await recoverCopywritingRequestsOnStartup()).toEqual({recovered:2,blocked:false});
 const rows=await db().collection('content_studio_settings').find({kind:'copywriting_request'}).toArray();
 expect(rows.map(row=>row.state).sort()).toEqual(['failed','uncertain']);
 expect(await db().collection('content_ai_calls').findOne({jobId:rows.find(row=>row.state==='failed')!._id})).toMatchObject({state:'settled',costMicros:0,studioReleased:true});
 expect(await db().collection('content_ai_calls').findOne({jobId:rows.find(row=>row.state==='uncertain')!._id})).toMatchObject({state:'reserved',reservedMicros:1000});
 for(const period of [month,day])expect(await db().collection('content_ai_budget').findOne({_id:(projectId+':'+period) as never})).toMatchObject({reservedMicros:1000});
 expect(await db().collection('content_studio_admission').findOne({_id:owner as never})).toMatchObject({tickets:{}});
 expect(await recoverCopywritingRequestsOnStartup()).toEqual({recovered:0,blocked:false});
 expect(generate).not.toHaveBeenCalled();
});
it('does not recover or refund requests while backup or restore blocks generation',async()=>{
 const jobId=`studio:copywriting:${owner}:${crypto.randomUUID()}`;
 await db().collection('content_studio_settings').insertOne({_id:jobId as never,kind:'copywriting_request',projectId,itemId,actor:owner,contextHash:'x',state:'preparing',createdAt:new Date().toISOString(),model:'claude-sonnet-5-5'});
 await db().collection('content_control').insertOne({_id:'gate' as never,lastBackup:'in_progress'});
 expect(await recoverCopywritingRequestsOnStartup()).toEqual({recovered:0,blocked:true});
 expect(await db().collection('content_studio_settings').findOne({_id:jobId as never})).toMatchObject({state:'preparing'});
 expect(generate).not.toHaveBeenCalled();
});
