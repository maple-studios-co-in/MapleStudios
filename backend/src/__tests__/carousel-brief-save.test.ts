import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {studioEstimate,queueStudio,processStudioJob,applyStudioJob,studioJobs} from '../modules/content/studio-jobs.js';
import {saveDeck,keepStatedBrief,type StudioItem} from '../modules/content/studio.js';
import {resolveCarouselBrief,type CarouselOptions} from '../modules/content/studio-carousel.js';
import type {PolicyRequest} from '../modules/access/policy.js';

/**
 * What a person tells the generator in the Generate dialog (the audience and the takeaway) is kept when the result is used,
 * so they are not asked for it again. Every provider call is a stand-in.
 */
const owner='100000000000000000000001';
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const base={slideCount:3,imageCount:0,styleId:'maple-editorial'};
type Row={id:string;heading:string;body:string;visualPrompt:string;sourceIds:string[];layout:string};
const writer=()=>vi.fn(async(_provider:unknown,prompt:string)=>{
 const data=JSON.parse(prompt.split('INPUT_DATA\n')[1]!);
 const rows:Row[]=data.slides.map((s:{id:string},i:number,all:unknown[])=>({id:s.id,heading:['Start with one hand-off','Write the steps down','Give it one owner'][i]!,body:i===all.length-1?'Send this to whoever owns the task.':'A concise supporting explanation.',visualPrompt:'',sourceIds:[],layout:i===0?'headline':i===all.length-1?'cta':'editorial'}));
 return {output:{slides:rows,notes:{takeaway:'A takeaway the generator chose for itself'}},model:'test',usage:{input_tokens:10,output_tokens:10},costMicros:100};
});
const newItem=async(input:Record<string,unknown>={})=>(await items().insertOne(createItem(marketingProject,{title:'Hand-offs that hold up',format:'carousel',channels:['instagram'],...input} as never,owner))).insertedId.toHexString();
const stored=async(id:string)=>(await items().findOne({_id:new mongoose.mongo.ObjectId(id)})) as unknown as StudioItem;
const estimate=(id:string,o:Record<string,unknown>=base)=>studioEstimate(req,marketingProject,id,'carousel',undefined,o as Partial<CarouselOptions>);
/** Estimate, queue and generate. The result is not used until `use` is called. */
async function generate(id:string,brief?:Record<string,string>){
 const o={...base,...(brief?{brief}:{})},quote=await estimate(id,o);
 const job=await queueStudio(req,marketingProject,id,{revision:quote.revision,eventId:randomUUID(),kind:'carousel',options:o,contextToken:quote.contextToken});
 await processStudioJob(job._id,{generate:writer() as never,generateImage:vi.fn() as never});
 const done=(await studioJobs().findOne({_id:job._id}))!;expect(done.state,done.error).toBe('generated');
 return {jobId:job._id,revision:quote.revision,use:()=>applyStudioJob(req,marketingProject,id,job._id,{revision:quote.revision})};
}
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 vi.stubEnv('ANTHROPIC_API_KEY','unit-test');vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'}]);
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Maple editorial brief',generation:{perRunUsd:5,editorial:{audience:''}}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('the audience and takeaway stated for a run are kept when its result is used',()=>{
 const stated={audience:'Operations leads at small studios',takeaway:'One owner per hand-off stops work being dropped'};
 it('writes the audience into an empty brief and keeps the takeaway with the deck, so the next run does not ask',async()=>{
  const id=await newItem(),first=await estimate(id);
  // Before: nothing is known, so the dialog asks who it is for.
  expect(first.brief.fields.audience.source).not.toBe('item');expect(first.brief.fields.takeaway).toEqual({value:'',source:'missing'});
  const run=await generate(id,stated);
  // Generating alone saves nothing: the item is exactly as it was until the result is used.
  expect(await stored(id)).toMatchObject({audience:'',briefRevision:0,revision:0});expect((await stored(id)).studio).toBeUndefined();
  await run.use();
  const item=await stored(id);
  expect(item.audience).toBe(stated.audience);expect(item.briefRevision).toBe(1);expect(item.studio!.brief).toEqual({takeaway:stated.takeaway});expect(item.revision).toBe(1);
  // It is visible in the item's history, after the line for using the result, by the same person.
  expect(item.history.slice(-2).map(event=>[event.action,event.actor])).toEqual([['studio_apply_carousel',owner],['studio_brief_saved',owner]]);
  // The next run starts from them without being told, and has nothing left to ask.
  const next=await estimate(id);
  expect(next.brief.fields.audience).toEqual({value:stated.audience,source:'item'});expect(next.brief.fields.takeaway).toEqual({value:stated.takeaway,source:'item'});
  expect(next.brief.questions).toEqual([]);expect(next.ready).toBe(true);
 });
 it('never replaces an audience a person wrote in the brief, and saves only what was typed for the run that is used',async()=>{
  const id=await newItem({audience:'Founders of design studios'});
  await (await generate(id,stated)).use();
  let item=await stored(id);
  expect(item.audience).toBe('Founders of design studios');expect(item.briefRevision).toBe(0);expect(item.studio!.brief).toEqual({takeaway:stated.takeaway});
  expect(item.history.at(-1)!.action).toBe('studio_brief_saved');
  // A run that states nothing saves nothing: not the audience it took from the item, and not the takeaway the generator chose for itself.
  const plain=await newItem({audience:'Founders of design studios'});
  await (await generate(plain)).use();
  item=await stored(plain);
  expect(item.studio!.brief).toBeUndefined();expect(item.briefRevision).toBe(0);expect(item.history.map(event=>event.action)).not.toContain('studio_brief_saved');
  // An audience longer than the brief's field holds is left out, not cut; the takeaway is still kept.
  const long=await newItem(),wordy='Operations leads '.repeat(16).trim();expect(wordy.length).toBeGreaterThan(240);
  await (await generate(long,{audience:wordy,takeaway:stated.takeaway})).use();
  item=await stored(long);expect(item.audience).toBe('');expect(item.briefRevision).toBe(0);expect(item.studio!.brief).toEqual({takeaway:stated.takeaway});
 });
 it('lets the takeaway follow the deck in use: a later run with a different one replaces it, the same one adds nothing',async()=>{
  const id=await newItem();
  await (await generate(id,stated)).use();
  // The same takeaway again, taken from the deck this time: nothing new to save.
  await (await generate(id)).use();
  let item=await stored(id);
  expect(item.studio!.brief).toEqual({takeaway:stated.takeaway});expect(item.history.filter(event=>event.action==='studio_brief_saved')).toHaveLength(1);
  // A different takeaway typed for a run that is then used.
  await (await generate(id,{takeaway:'Write the hand-off down before you automate it'})).use();
  item=await stored(id);
  expect(item.studio!.brief).toEqual({takeaway:'Write the hand-off down before you automate it'});expect(item.audience).toBe(stated.audience);expect(item.briefRevision).toBe(1);
  expect(item.history.filter(event=>event.action==='studio_brief_saved')).toHaveLength(2);
  // It stays with the deck through an ordinary edit.
  await saveDeck(req,marketingProject,id,item.revision,item.studio!.slides.map(slide=>({...slide,heading:slide.heading+'.'})));
  expect((await stored(id)).studio!.brief).toEqual({takeaway:'Write the hand-off down before you automate it'});
 });
 it('answers the one question that stops a run, once, and changes nothing else that applying does not already change',async()=>{
  // A one-word topic has to be told its takeaway before anything is reserved.
  const thin=await newItem({title:'Automation'}),blocked=await estimate(thin);
  expect(blocked.ready).toBe(false);expect(blocked.brief.questions.find(q=>q.required)).toMatchObject({field:'takeaway'});
  await (await generate(thin,{takeaway:stated.takeaway})).use();
  expect((await estimate(thin)).ready).toBe(true);
  // Review state and revisions end up exactly as they do for a result used without a stated brief, apart from the brief's own revision.
  const withBrief=await newItem(),without=await newItem(),other=await newItem(),before=await estimate(other);
  await (await generate(withBrief,stated)).use();await (await generate(without)).use();
  const a=await stored(withBrief),b=await stored(without);
  expect(a.variants.map(v=>[v.status,v.revision,v.snapshot,v.approvedBy])).toEqual(b.variants.map(v=>[v.status,v.revision,v.snapshot,v.approvedBy]));
  expect(a.revision).toBe(b.revision);expect(a.studio!.storyboardApproved).toBe(b.studio!.storyboardApproved);expect(a.studio!.slides.map(s=>s.locked)).toEqual(b.studio!.slides.map(s=>s.locked));
  expect([a.briefRevision,b.briefRevision]).toEqual([1,0]);
  // Another item's estimate is still good.
  expect((await estimate(other)).contextToken).toBe(before.contextToken);
  // A protected slide is the person's own: it is neither rewritten nor counted as stated brief.
  const locked=await stored(withBrief),kept={...locked.studio!.slides[1]!,locked:true,heading:'Written by a person'};
  await saveDeck(req,marketingProject,withBrief,locked.revision,locked.studio!.slides.map((slide,i)=>i===1?kept:slide));
  await (await generate(withBrief,{takeaway:'A new direction for the deck'})).use();
  expect((await stored(withBrief)).studio!.slides[1]).toEqual(kept);
 });
 it('keeps only non-empty statements, and resolves a kept takeaway below what is typed for the run',()=>{
  const item={audience:'',briefRevision:0,studio:{slides:[],updatedAt:'',updatedBy:'',storyboardApproved:false}} as unknown as StudioItem;
  expect(keepStatedBrief(item,undefined)).toEqual([]);expect(keepStatedBrief(item,{audience:'  ',takeaway:''})).toEqual([]);expect(item.briefRevision).toBe(0);
  expect(keepStatedBrief(item,{audience:' Studio owners ',takeaway:' One owner '})).toEqual(['audience','takeaway']);
  expect([item.audience,item.briefRevision,item.studio!.brief]).toEqual(['Studio owners',1,{takeaway:'One owner'}]);
  expect(keepStatedBrief(item,{audience:'Someone else',takeaway:'One owner'})).toEqual([]);expect(item.audience).toBe('Studio owners');
  const resolve=(request?:{takeaway:string})=>resolveCarouselBrief({title:'Hand-offs that hold up',brief:'',audience:'',channels:[],factualSources:0,saved:{takeaway:'One owner'},request}).fields.takeaway;
  expect(resolve()).toEqual({value:'One owner',source:'item'});expect(resolve({takeaway:'Typed now'})).toEqual({value:'Typed now',source:'request'});
 });
});
