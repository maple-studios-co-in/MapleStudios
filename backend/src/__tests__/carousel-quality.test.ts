import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {ProviderResultError} from '../modules/content/automation-provider.js';
import {studioEstimate,queueStudio,processStudioJob,studioJobs,listStudioJobs} from '../modules/content/studio-jobs.js';
import {saveCopywritingSkill,decideCopywritingSkill,listCopywritingSkills} from '../modules/content/copywriting.js';
import {saveDeck,type Slide} from '../modules/content/studio.js';
import {resolveCarouselBrief,briefWire,carouselCheck,carouselRepairPrompt,applyCarouselRepair,carouselStructure,carouselSystemInstructions,carouselImagePrompt,repairPromptLimit,type CarouselOptions} from '../modules/content/studio-carousel.js';
import {mapleEditorial} from '../modules/content/studio-styles.js';
import type {PolicyRequest} from '../modules/access/policy.js';

/**
 * Carousel quality: brand voice per project, the brief resolved before any spend, explicit structure,
 * and the self-check with one repair pass held inside the reservation. Every provider call is a stand-in.
 */
const actor='100000000000000000000001';const req:PolicyRequest={admin:{id:actor,email:'owner@test.com',role:'owner',tokenVersion:0}};
let itemId:string;
const options={slideCount:4,imageCount:0,styleId:'maple-editorial'};
type Row={id:string;heading:string;body:string;visualPrompt:string;sourceIds:string[];layout:string};
type Call={prompt:string;options:{maxOutputTokens?:number;effort?:string;systemInstructions?:string}};
const headings=['Where automation saves a small team time','Start with the task you repeat most','Keep a person on the decisions','Try one workflow this week'];
const inputOf=(prompt:string)=>JSON.parse(prompt.split('INPUT_DATA\n')[1]!);
const repairOf=(prompt:string)=>JSON.parse(prompt.split('REPAIR_DATA\n')[1]!);
const rows=(prompt:string):Row[]=>inputOf(prompt).slides.map((s:{id:string},i:number,all:unknown[])=>({id:s.id,heading:headings[i]??'A further point number '+i,body:'A concise supporting explanation for the reader.',visualPrompt:'An abstract editorial illustration',sourceIds:[],layout:i===0?'cover':i===all.length-1?'closing':'editorial'}));
const reply=(output:unknown,costMicros=100)=>({output,model:'test',usage:{input_tokens:10,output_tokens:10},costMicros});
const image=async()=>{throw Error('No illustration expected in these tests');};
/** A stand-in provider: `write` shapes the first draft, `repair` answers the repair request. Records every call. */
function provider(write:(slides:Row[])=>void=()=>{},repair?:(data:ReturnType<typeof repairOf>)=>unknown,repairCost=70){
 const calls:Call[]=[];
 const generate=vi.fn(async(_p:unknown,prompt:string,o:Call['options']={})=>{
  calls.push({prompt,options:o});
  if(prompt.includes('REPAIR_DATA\n')){if(!repair)throw Error('No repair expected');return reply(repair(repairOf(prompt)),repairCost);}
  const slides=rows(prompt);write(slides);return reply({slides});
 });
 return {generate,calls};
}
const estimate=(o:Record<string,unknown>=options,project=marketingProject)=>studioEstimate(req,project,itemId,'carousel',undefined,o as Partial<CarouselOptions>);
async function queue(o:Record<string,unknown>=options){const e=await estimate(o);return queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'carousel',options:o,contextToken:e.contextToken});}
async function run(o:Record<string,unknown>,p:ReturnType<typeof provider>){const job=await queue(o);await processStudioJob(job._id,{generate:p.generate as never,generateImage:image as never});return (await studioJobs().findOne({_id:job._id}))!;}
const receipt=(jobId:string)=>db().collection<{_id:string;state:string;costMicros?:number;reservedMicros:number}>('content_ai_calls').findOne({_id:jobId+':0:generation'});
async function skill(name:string,filename:string,markdown:string,activate=true){
 let library=await saveCopywritingSkill(req,marketingProject,{revision:(await listCopywritingSkills(req,marketingProject)).revision,name,filename,markdown});
 const saved=library.skills.find(s=>s.filename===filename)!;
 if(activate)library=await decideCopywritingSkill(req,marketingProject,saved.id,{revision:library.revision,status:'active'});
 return saved.id;
}
/** Demote the actor to a custom role holding exactly these grants on the marketing project. */
async function restrictTo(grants:string[]){
 const role=await AccessRole.create({name:'Maker '+randomUUID().slice(0,8),grants:grants.map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}))});
 await AdminUser.updateOne({_id:actor},{$set:{role:'member',accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
}
const maker=['generation.run','generation.costs','content.read','content.update'];
const setItem=(patch:Record<string,unknown>)=>items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:patch});
const slide=(over:Partial<Slide>):Slide=>({id:'s',type:'image',heading:'A heading',body:'Body',visualPrompt:'',sourceIds:[],background:'#ffffff',textColor:'#000000',locked:false,layout:'editorial',...over} as Slide);

beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 vi.stubEnv('ANTHROPIC_API_KEY','unit-test');vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create({_id:actor,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'});
 await Project.create({_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'});
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:10,managerId:actor,brief:'Maple editorial brief',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 const i=await items().insertOne(createItem(marketingProject,{title:'Automation for small teams',format:'carousel',channels:['instagram']},actor));itemId=i.insertedId.toHexString();
});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});

describe('brand voice: skill selection and permissions',()=>{
 it('sends only the skills chosen explicitly, and none when the requester chooses none',async()=>{
  const voice=await skill('Brand voice','brand-voice.md','# Voice\nVOICE-MARKER plain and measured.');
  await skill('Hooks','hooks.md','# Hooks\nHOOK-MARKER open with the problem.');
  const automatic=provider();await run(options,automatic);
  expect(automatic.calls[0]!.prompt).toContain('VOICE-MARKER');expect(automatic.calls[0]!.prompt).toContain('HOOK-MARKER');
  const chosen=await estimate({...options,skillIds:[voice]});
  expect(chosen.skills).toEqual([{id:voice,name:'Brand voice',version:1}]);
  const one=provider();await run({...options,skillIds:[voice]},one);
  expect(one.calls[0]!.prompt).toContain('VOICE-MARKER');expect(one.calls[0]!.prompt).not.toContain('HOOK-MARKER');
  const none=await estimate({...options,skillIds:[]});
  expect(none.skills).toEqual([]);expect(none.contextToken).not.toBe(chosen.contextToken);
  expect(none.reservationMicros!).toBeLessThan(chosen.reservationMicros!);
 });

 it('gives no skill text, skill names or learned rules to someone without learning access',async()=>{
  const voice=await skill('Brand voice','brand-voice.md','# Voice\nVOICE-MARKER plain and measured.');
  await db().collection('content_learning_rules').insertOne({_id:'rule' as never,projectId:marketingProject,status:'active',text:'RULE-MARKER use plain English',revision:1,referenceRevisions:[],exampleKeys:[]});
  await restrictTo(maker);
  const e=await estimate();
  expect(e.skills).toEqual([]);expect(e.guidance).toMatchObject({skillsReadable:false,learnedRules:0});
  const p=provider(),job=await run(options,p);
  expect(job.state).toBe('generated');expect(job.skills).toEqual([]);
  expect(p.calls[0]!.prompt).not.toContain('VOICE-MARKER');expect(p.calls[0]!.prompt).not.toContain('RULE-MARKER');
  // Naming a skill does not get around the permission, and nothing is reserved for the attempt.
  await expect(estimate({...options,skillIds:[voice]})).rejects.toThrow(/learning\.read/);
  expect(await db().collection('content_ai_calls').countDocuments({state:'reserved'})).toBe(0);
 });

 it('refuses a skill that belongs to another project',async()=>{
  const other='7c1fedcc63642319d8242c9c',foreign=randomUUID(),now=new Date().toISOString();
  await db().collection('content_studio_settings').insertOne({_id:'copywriting:'+other as never,kind:'copywriting_library',projectId:other,revision:1,skills:[{id:foreign,name:'Client voice',filename:'client.md',markdown:'# Client\nCLIENT-MARKER',version:1,status:'active',approvedBy:actor,approvedAt:now,createdBy:actor,createdAt:now,updatedBy:actor,updatedAt:now,versions:[]}]});
  await expect(estimate({...options,skillIds:[foreign]})).rejects.toThrow(/no longer approved or is from another project/);
  const p=provider();await run(options,p);
  expect(p.calls[0]!.prompt).not.toContain('CLIENT-MARKER');
 });

 it('keeps the Script assistant size bounds and says which skill was shortened',async()=>{
  const body=(marker:string,bytes:number)=>`# ${marker}\n`+'Write plainly for a busy reader. '.repeat(Math.ceil(bytes/33)).slice(0,bytes);
  for(const n of [1,2,3,4])await skill('Guide '+n,`guide-${n}.md`,body('GUIDE-'+n,7000));
  const e=await estimate();
  expect(e.skills).toHaveLength(4);
  // Four 7 KB skills exceed the 24,000-byte request bound, so the last one chosen is cut and reported as such.
  expect(e.skills!.filter(s=>s.shortened)).toHaveLength(1);
  const p=provider();await run(options,p);
  const sent=inputOf(p.calls[0]!.prompt).skills as {markdown:string}[];
  expect(sent.reduce((n,s)=>n+Buffer.byteLength(s.markdown),0)).toBeLessThanOrEqual(24000);
  expect(Math.max(...sent.map(s=>Buffer.byteLength(s.markdown)))).toBeLessThanOrEqual(8000);
  expect(JSON.stringify(e)).not.toContain('Write plainly for a busy reader');
 });

 it('takes the brand, voice and editorial direction from the project rather than a fixed name',async()=>{
  await db().collection('content_studio_settings').insertOne({_id:'creative:'+marketingProject as never,projectId:marketingProject,revision:1,profile:{brand:{name:'Northwind Bakery',voice:'Warm, direct, a little dry.',website:'',assets:[]},defaults:{format:'carousel',slideCount:4,captionLength:'short',imageTreatment:'illustration',styleId:'maple-editorial',imageCount:0,reuseFirst:true},learningEnabled:true},guidance:[],history:[]});
  await settings().updateOne({_id:marketingProject},{$set:{'generation.editorial':{audience:'Neighbourhood cafe owners',tone:'Warm and practical',cta:'Ask for the wholesale list'}}});
  const p=provider();await run(options,p);
  const prompt=p.calls[0]!.prompt,data=inputOf(prompt);
  expect(prompt.split('INPUT_DATA\n')[0]).not.toMatch(/Maple/);expect(carouselSystemInstructions).not.toMatch(/Maple/);
  expect(data.creative.profile.brand).toMatchObject({name:'Northwind Bakery',voice:'Warm, direct, a little dry.'});
  expect(data.project.editorial).toMatchObject({audience:'Neighbourhood cafe owners',tone:'Warm and practical',callToAction:'Ask for the wholesale list'});
  const picture=carouselImagePrompt(slide({visualPrompt:'A loaf on a counter'}),mapleEditorial,{brand:'Northwind Bakery',voice:'Warm',imageTreatment:'illustration',guidance:[]});
  expect(picture.split('STYLE_DATA')[0]).not.toMatch(/Maple/);expect(picture).toContain('Northwind Bakery');
 });

 it('names no brand in the storyboard instructions either',async()=>{
  const deck=[0,1].map(i=>({id:'manual'+i,type:'image' as const,heading:'Handmade '+i,body:'Body',visualPrompt:'A desk',sourceIds:[],background:'#ffffff',textColor:'#000000',locked:false}));
  await saveDeck(req,marketingProject,itemId,0,deck);
  const e=await studioEstimate(req,marketingProject,itemId,'storyboard');
  const job=await queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'storyboard'});
  let seen='';
  await processStudioJob(job._id,{generate:(async(_p:unknown,prompt:string)=>{seen=prompt;return reply({slides:deck.map(({id,heading,body,visualPrompt})=>({id,heading,body,visualPrompt,sourceIds:[]}))});}) as never,generateImage:image as never});
  expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('generated');
  expect(seen.split('INPUT_DATA\n')[0]).not.toMatch(/Maple/);
  expect(seen).toMatch(/brand named in INPUT_DATA\.creative\.profile\.brand/);
 });

 it('still refuses generation for any project other than the one the provider connection is reserved for',async()=>{
  const other='7c1fedcc63642319d8242c9c';
  await Project.create({_id:other,title:'Client brand',kind:'client',status:'active'});
  await expect(estimate(options,other)).rejects.toThrow(/reserved for Maple Studios Marketing/);
  expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
 });
});

describe('brief: gaps, assumptions and questions before any spend',()=>{
 it('fills each input from the request, then the item, then the project, and only then assumes',()=>{
  const project={audience:'Founders in India',callToAction:'Invite a useful discussion'};
  const base={title:'Checkout fixes for stores',brief:'',audience:'',channels:[] as string[],factualSources:0,project};
  const inherited=resolveCarouselBrief(base);
  expect(inherited.fields.audience).toEqual({value:'Founders in India',source:'project'});
  expect(inherited.fields.callToAction).toEqual({value:'Invite a useful discussion',source:'project'});
  expect(inherited.fields.goal.source).toBe('assumed');expect(inherited.fields.takeaway.source).toBe('missing');
  expect(inherited.questions).toEqual([]);
  expect(resolveCarouselBrief({...base,audience:'Store owners'}).fields.audience).toEqual({value:'Store owners',source:'item'});
  expect(resolveCarouselBrief({...base,audience:'Store owners',request:{audience:'D2C founders',callToAction:'Book a call'}}).fields).toMatchObject({audience:{value:'D2C founders',source:'request'},callToAction:{value:'Book a call',source:'request'}});
  // With nothing saved anywhere, the default is a stated assumption, never a blank the generator fills silently.
  const bare=resolveCarouselBrief({...base,project:{}});
  expect(bare.fields.callToAction.source).toBe('assumed');expect(bare.fields.audience.source).toBe('missing');
  expect(bare.questions).toEqual([{field:'audience',question:'Who is this carousel for?',required:false}]);
 });

 it('asks for the takeaway only when the topic is too thin to infer one',()=>{
  const thin={title:'AI',brief:'',audience:'',channels:['instagram'],factualSources:0};
  expect(resolveCarouselBrief(thin).questions.find(q=>q.field==='takeaway')).toMatchObject({required:true});
  // Any of these gives the generator something to derive a takeaway from.
  expect(resolveCarouselBrief({...thin,title:'AI for restaurant bookings'}).questions.some(q=>q.required)).toBe(false);
  expect(resolveCarouselBrief({...thin,brief:'How a neighbourhood restaurant can use AI to answer booking questions after hours.'}).questions.some(q=>q.required)).toBe(false);
  expect(resolveCarouselBrief({...thin,topicAngle:'Restaurants lose bookings after hours; an assistant can answer the common questions.'}).questions.some(q=>q.required)).toBe(false);
  expect(resolveCarouselBrief({...thin,request:{takeaway:'Start with one repeated question'}}).questions.some(q=>q.required)).toBe(false);
 });

 it('will not reserve or send anything until a required question is answered',async()=>{
  await setItem({title:'AI'});
  const e=await estimate();
  expect(e.ready).toBe(false);expect(e.brief!.questions.find(q=>q.required)?.field).toBe('takeaway');
  await expect(queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'carousel',options,contextToken:e.contextToken})).rejects.toThrow(/one thing the reader should take away/);
  expect(await studioJobs().countDocuments()).toBe(0);expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
  const answered={...options,brief:{takeaway:'Automate one repeated task before buying a platform'}};
  expect((await estimate(answered)).ready).toBe(true);
  const p=provider(),job=await run(answered,p);
  expect(job.state).toBe('generated');
  expect(inputOf(p.calls[0]!.prompt).resolvedBrief.fields.takeaway).toEqual({value:'Automate one repeated task before buying a platform',source:'request'});
 });

 it('shows the estimate what came from the project and hides those values from someone who cannot read the settings',async()=>{
  await settings().updateOne({_id:marketingProject},{$set:{'generation.editorial':{audience:'Neighbourhood cafe owners',cta:'Ask for the wholesale list'}}});
  const owner=await estimate();
  expect(owner.brief!.fields.audience).toEqual({value:'Neighbourhood cafe owners',source:'project'});
  expect(owner.brief!.fields.callToAction).toEqual({value:'Ask for the wholesale list',source:'project'});
  const p=provider(),job=await run(options,p);
  // The generator always works from the saved values; the stored run records them for people who may see them.
  expect(inputOf(p.calls[0]!.prompt).resolvedBrief.fields.audience.value).toBe('Neighbourhood cafe owners');
  expect(job.notes?.assumptions).toEqual(expect.arrayContaining(['Audience taken from the project settings.','Call to action taken from the project settings.','Goal assumed: teach the reader something useful about the topic.']));
  expect(JSON.stringify(job.notes)).not.toContain('Neighbourhood cafe owners');
  await restrictTo(maker);
  const limited=await estimate();
  expect(limited.brief!.fields.audience).toEqual({value:'Set in the project settings',source:'project'});
  expect(JSON.stringify(limited)).not.toContain('Neighbourhood cafe owners');
  expect(JSON.stringify(await listStudioJobs(req,marketingProject,itemId))).not.toContain('Neighbourhood cafe owners');
  expect(briefWire(owner.brief!,true)).toEqual(owner.brief);
 });

 it('hands the generator an explicit shape: a role per slot, illustrated slots and what each layout holds',async()=>{
  const p=provider();await run({...options,slideCount:5},p);
  const structure=inputOf(p.calls[0]!.prompt).structure;
  expect(structure.slots.map((s:{role:string})=>s.role)).toEqual(['cover','context','point','point','closing']);
  expect(structure.slots[0].task).toMatch(/one specific promise/);expect(structure.slots[4].task).toMatch(/exactly one next step/);
  expect(structure.limits).toEqual({heading:{aim:60,max:100},body:{aim:180,max:280},spec:{max:80},button:{max:32}});
  expect(structure.layoutCapacity.editorial.body).toBeGreaterThan(structure.layoutCapacity.split.withIllustration.body);
  expect(p.calls[0]!.prompt).toMatch(/Follow INPUT_DATA\.structure/);
  // A protected slide keeps its place and is marked so the generator writes around it; illustrations are announced per slot.
  const locked=slide({id:'kept',heading:'Written by hand',locked:true}),open=(id:string)=>slide({id,heading:'',body:''});
  const withProtected=carouselStructure([open('a'),locked,open('c'),open('d')],{slideCount:4,imageCount:2,styleId:'maple-editorial'});
  expect(withProtected.slots.map(s=>s.role)).toEqual(['cover','protected','point','closing']);
  expect(withProtected.slots.map(s=>'illustrated'in s&&s.illustrated)).toEqual([true,false,true,false]);
 });
});

describe('no fabrication',()=>{
 it('has an unsourced figure removed by the repair pass and reports what was fixed',async()=>{
  const p=provider(s=>{s[1]!.body='Teams that automate save 40% of their week.';},data=>({slides:data.problems.map((x:{slideId:string})=>({id:x.slideId,heading:headings[1],body:'Teams that automate the repeated task get hours back each week.'}))}));
  const job=await run(options,p);
  expect(job.state).toBe('generated');expect(p.generate).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(job.result)).not.toContain('40%');
  expect(job.quality?.repairs).toEqual(['Slide 2 states a figure without a cited source. Add the source or remove the figure.']);
  expect(job.quality?.warnings.join(' ')).not.toMatch(/figure/);
  // The repair request tells the model what to remove and forbids replacing it; it carries no skills, sources or evidence to draw new claims from.
  const repair=p.calls[1]!,data=repairOf(repair.prompt);
  expect(data.problems).toEqual([expect.objectContaining({slideId:job.result![1]!.id,instruction:expect.stringMatching(/Remove the figure "40%".*Do not soften it or replace it with another number/)})]);
  expect(repair.prompt).toMatch(/Never add a fact, figure, name, quotation or source/);
  expect(Object.keys(data).sort()).toEqual(['brand','deck','limits','problems','resolvedBrief']);
  expect(repair.options.systemInstructions).toBe(carouselSystemInstructions);
 });

 it('keeps the flag and asks for the source when the repair leaves the figure in',async()=>{
  const p=provider(s=>{s[2]!.heading='Cut handling time by 3x';},data=>({slides:data.problems.map((x:{slideId:string})=>({id:x.slideId,heading:'Cut handling time by 3x',body:'Still unsupported.'}))}));
  const job=await run(options,p);
  expect(job.state).toBe('generated');
  expect(job.quality?.warnings).toContain('Slide 3 states a figure without a cited source. Add the source or remove the figure.');
  expect(job.quality?.repairs).toBeUndefined();
  expect(job.notes?.proofWanted).toContainEqual({slideId:job.result![2]!.id,need:'A source for the figure on this slide.'});
 });

 it('leaves a figure the requester wrote in the brief, without a repair, and asks for its source',async()=>{
  await setItem({brief:'Our pilot customers cut invoice handling by 40%. Explain how a small team can start.'});
  const p=provider(s=>{s[1]!.body='Pilot customers cut invoice handling by 40%.';});
  const job=await run(options,p);
  expect(job.state).toBe('generated');expect(p.generate).toHaveBeenCalledTimes(1);
  expect(job.result![1]!.body).toContain('40%');
  expect(job.quality?.warnings).toContain('Slide 2 repeats a figure from the brief (40%). Attach its source before review.');
  expect(job.notes?.proofWanted).toContainEqual({slideId:job.result![1]!.id,need:'A source for the figure on this slide.'});
 });

 it('treats an attributed quotation without a source as unsupported',()=>{
  const deck=[slide({id:'a',layout:'cover',heading:'What clients say'}),slide({id:'b',heading:'A happy client',body:'“They doubled our enquiries in a month” — Priya, founder'}),slide({id:'c',layout:'closing',heading:'Start here',body:'Send this to your team.'})];
  const found=carouselCheck(deck,[]).findings;
  expect(found).toEqual([expect.objectContaining({code:'quotation',slideId:'b',fix:expect.stringMatching(/Rewrite without the quotation/)})]);
  // Plain emphasis in quotation marks is not a testimonial.
  expect(carouselCheck([deck[0]!,slide({id:'b',heading:'The “we will fix it later” plan costs more'}),deck[2]!],[]).findings).toEqual([]);
 });

 it('accepts only the slides it asked for from a repair, and never copy that breaks a limit or adds a source',()=>{
  const deck=[slide({id:'a',layout:'cover',heading:'Cover'}),slide({id:'b',heading:'Old heading',body:'Old body',sourceIds:[]}),slide({id:'c',layout:'closing',heading:'Close',body:'Send this on.'})];
  const applied=applyCarouselRepair({slides:[{id:'b',heading:'New heading',body:'New body',sourceIds:['invented'],layout:'quote'},{id:'a',heading:'Hijacked cover',body:''},{id:'zzz',heading:'Unknown',body:''}]},deck,['b']);
  expect(applied.changed).toEqual(['b']);
  expect(applied.slides[0]!.heading).toBe('Cover');
  expect(applied.slides[1]).toMatchObject({heading:'New heading',body:'New body',sourceIds:[],layout:'quote'});
  expect(applyCarouselRepair({slides:[{id:'b',heading:'x'.repeat(101),body:'New body'}]},deck,['b'])).toEqual({slides:deck,changed:[]});
  expect(applyCarouselRepair('not json',deck,['b'])).toEqual({slides:deck,changed:[]});
 });

 it('still rejects a draft that cites a source that was never supplied',async()=>{
  const p=provider(s=>{s[1]!.sourceIds=['made-up-source'];});
  const job=await run(options,p);
  expect(job.state).toBe('failed');expect(job.error).toMatch(/unknown sources/);expect(job.result).toBeUndefined();
 });
});

describe('self-check and repair inside the reservation',()=>{
 it('reserves one bounded repair pass in the estimate and shows it only with cost access',async()=>{
  const e=await estimate();
  expect(e.repairReserveMicros).toBeGreaterThan(0);expect(e.reservationMicros!).toBeGreaterThan(e.repairReserveMicros!);
  // Sonnet at 2 and 10 USD per million: the 12,000-byte request bound plus slack, and 2,048 output tokens.
  expect(e.repairReserveMicros).toBe((repairPromptLimit+4096)*2+2048*10);
  expect(e.stages).toContain('Checking the draft');
  await restrictTo(['generation.run','content.read','content.update']);
  const hidden=await estimate();
  expect(hidden.reservationMicros).toBeUndefined();expect(hidden).not.toHaveProperty('repairReserveMicros');
 });

 it('rejects the request before any spend when the repair allowance would break the per-run cap',async()=>{
  const e=await estimate();
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':(e.reservationMicros!-e.repairReserveMicros!/2)/1e6}});
  await expect(estimate()).rejects.toThrow(/allows for one AI run/);
  expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
 });

 it('spends nothing extra on a clean draft and releases the unused repair allowance',async()=>{
  const p=provider(),job=await run(options,p);
  expect(job.state).toBe('generated');expect(p.generate).toHaveBeenCalledTimes(1);
  expect(job.steps?.map(s=>s.stage)).toEqual(['storyboard']);expect(job.costMicros).toBe(100);
  expect(job.quality?.warnings).toEqual([]);expect(job.quality?.repairs).toBeUndefined();
  expect(await receipt(job._id)).toMatchObject({state:'settled',costMicros:100});
 });

 it('repairs once, records both calls against the one reservation and keeps the request small',async()=>{
  const p=provider(s=>{s[0]!.heading='Where automation genuinely saves a small team a surprising amount of time';s[3]!.body='';},
   data=>({slides:data.problems.map((x:{slideId:string})=>data.deck.find((d:{id:string})=>d.id===x.slideId).position===1?{id:x.slideId,heading:'Where automation saves a small team time',body:'A concise supporting explanation for the reader.'}:{id:x.slideId,heading:'Try one workflow this week',body:'Send this to whoever owns the task.'})}));
  const job=await run(options,p);
  expect(job.state).toBe('generated');expect(p.generate).toHaveBeenCalledTimes(2);
  expect(job.steps).toEqual([{stage:'storyboard',model:expect.any(String),state:'complete',costMicros:100},{stage:'repair',model:expect.any(String),state:'complete',costMicros:70}]);
  expect(job.costMicros).toBe(170);expect(job.costMicros!).toBeLessThanOrEqual(job.reservationMicros!);
  expect(await receipt(job._id)).toMatchObject({state:'settled',costMicros:170,reservedMicros:job.reservationMicros});
  expect(job.result![0]!.heading.length).toBeLessThanOrEqual(60);expect(job.result![3]!.body).toBe('Send this to whoever owns the task.');
  expect(job.quality?.repairs).toHaveLength(2);expect(job.quality?.warnings).toEqual([]);
  const repair=p.calls[1]!;
  expect(repair.options.maxOutputTokens).toBe(2048);expect(repair.options.effort).toBe('low');
  expect(Buffer.byteLength(carouselSystemInstructions+'\n'+repair.prompt)).toBeLessThanOrEqual(repairPromptLimit);
  // Slides without a problem are sent as headings only, so the model can avoid repeating them without rewriting them.
  expect(repairOf(repair.prompt).deck.filter((d:{body?:string})=>d.body!==undefined)).toHaveLength(2);
 });

 it('rescues copy over the hard limits instead of discarding a paid draft, and fails if it is still too long',async()=>{
  const long='This heading runs far past what a phone screen can show and would never be accepted as slide copy by any reviewer at all today';
  const fixed=provider(s=>{s[1]!.heading=long;},data=>({slides:data.problems.map((x:{slideId:string})=>({id:x.slideId,heading:'Start with the task you repeat most',body:'A concise supporting explanation for the reader.'}))}));
  const saved=await run(options,fixed);
  expect(long.length).toBeGreaterThan(100);expect(saved.state).toBe('generated');expect(saved.result![1]!.heading).toBe('Start with the task you repeat most');
  await setItem({title:'Automation for small teams, again'});
  const stubborn=provider(s=>{s[1]!.heading=long;},()=>({slides:[]}));
  const lost=await run(options,stubborn);
  expect(lost.state).toBe('failed');expect(lost.result).toBeUndefined();expect(lost.error).toMatch(/does not fit a readable slide/);
  // Both calls were made and are recorded; the unused remainder of the hold is released.
  expect(lost.costMicros).toBe(170);expect(await receipt(lost._id)).toMatchObject({state:'settled',costMicros:170});
 });

 it('skips the repair when what is left of the reservation cannot cover it',async()=>{
  const e=await estimate();
  const generate=vi.fn(async(_p:unknown,prompt:string)=>{const slides=rows(prompt);slides[3]!.body='';return reply({slides},e.reservationMicros!-1000);});
  const job=await queue();await processStudioJob(job._id,{generate:generate as never,generateImage:image as never});
  const stored=(await studioJobs().findOne({_id:job._id}))!;
  expect(stored.state).toBe('generated');expect(generate).toHaveBeenCalledTimes(1);
  expect(stored.quality?.warnings).toEqual(expect.arrayContaining(['The closing slide has no next step for the reader.',expect.stringMatching(/remaining reservation could not cover a repair pass/)]));
  expect(stored.costMicros!).toBeLessThanOrEqual(stored.reservationMicros!);
 });

 it('keeps the first draft when a charged repair comes back unusable',async()=>{
  const generate=vi.fn(async(_p:unknown,prompt:string)=>{
   if(prompt.includes('REPAIR_DATA\n'))throw new ProviderResultError('Generation did not finish. Review the job before retrying.',55,{input_tokens:10,output_tokens:10});
   const slides=rows(prompt);slides[3]!.body='';return reply({slides});});
  const job=await queue();await processStudioJob(job._id,{generate:generate as never,generateImage:image as never});
  const stored=(await studioJobs().findOne({_id:job._id}))!;
  expect(stored.state).toBe('generated');expect(stored.result).toHaveLength(4);expect(stored.costMicros).toBe(155);
  expect(stored.quality?.warnings).toEqual(expect.arrayContaining(['The closing slide has no next step for the reader.','The repair pass did not finish, so the draft is shown as first written.']));
  expect(await receipt(job._id)).toMatchObject({state:'settled',costMicros:155});
 });

 it('holds the whole reservation and never retries when a repair call ends ambiguously',async()=>{
  const generate=vi.fn(async(_p:unknown,prompt:string)=>{
   if(prompt.includes('REPAIR_DATA\n'))throw Error('socket hang up');
   const slides=rows(prompt);slides[3]!.body='';return reply({slides});});
  const job=await queue();await processStudioJob(job._id,{generate:generate as never,generateImage:image as never});
  const stored=(await studioJobs().findOne({_id:job._id}))!;
  expect(stored.state).toBe('uncertain');expect(generate).toHaveBeenCalledTimes(2);
  expect(await receipt(job._id)).toMatchObject({state:'reserved',reservedMicros:stored.reservationMicros});
 });

 it('does not send the repair when the deck changed after the first draft',async()=>{
  const generate=vi.fn(async(_p:unknown,prompt:string,o:{beforeSend?:()=>Promise<void>}={})=>{
   if(prompt.includes('REPAIR_DATA\n')){await o.beforeSend?.();return reply({slides:[]});}
   const slides=rows(prompt);slides[3]!.body='';
   await setItem({title:'A different topic entirely'});
   return reply({slides});});
  const job=await queue();await processStudioJob(job._id,{generate:generate as never,generateImage:image as never});
  const stored=(await studioJobs().findOne({_id:job._id}))!;
  expect(stored.state).toBe('failed');expect(generate).toHaveBeenCalledTimes(1);expect(stored.costMicros).toBe(100);
  expect(await receipt(job._id)).toMatchObject({state:'settled',costMicros:100});
 });

 it('tells a closing slide with a next step from one that only summarises',()=>{
  const deck=(heading:string,body:string,over:Partial<Slide>={})=>[slide({id:'a',layout:'cover',heading:'A short cover'}),slide({id:'b',heading:'One idea'}),slide({id:'c',layout:'closing',heading,body,...over})];
  const found=(heading:string,body:string,callToAction?:string)=>carouselCheck(deck(heading,body),[],'',callToAction).findings;
  expect(found('Automation is a habit','It is not a purchase.')).toEqual([expect.objectContaining({code:'next_step',slideId:'c',message:'The closing slide does not ask the reader to do anything.',fix:expect.stringMatching(/exactly one next step/)})]);
  expect(found('Automation is a habit','')).toEqual([expect.objectContaining({code:'next_step',message:'The closing slide has no next step for the reader.'})]);
  // An ask verb, a direct address, a contact detail or the stated call to action in other words all count.
  expect(found('Automation is a habit','Send this to whoever owns the task.')).toEqual([]);
  expect(found('Measure before you scale','One number is enough.')).toEqual([]);
  expect(found('Automation is a habit','More at hello@example.com')).toEqual([]);
  expect(found('Automation is a habit','Wholesale pricing is available.','Ask for wholesale pricing')).toEqual([]);
  expect(found('Automation is a habit','Wholesale pricing is available.')).toHaveLength(1);
  expect(found('Start small','Save this, share it, follow along and book a call.')).toEqual([expect.objectContaining({code:'next_step',message:'The closing slide asks the reader to do several things. One next step works better.'})]);
  // A closing slide a person wrote is theirs to judge.
  expect(carouselCheck(deck('Automation is a habit','It is not a purchase.',{locked:true}),[]).findings).toEqual([]);
 });

 it('repairs a closing slide that ignores the call to action the requester stated',async()=>{
  const stated={...options,brief:{callToAction:'Ask for the wholesale list'}};
  const p=provider(s=>{s[3]!.heading='Automation is a habit';s[3]!.body='It is not a purchase.';},data=>({slides:data.problems.map((x:{slideId:string})=>({id:x.slideId,heading:'Automation is a habit',body:'Ask for the wholesale list.'}))}));
  const job=await run(stated,p);
  expect(job.state).toBe('generated');expect(p.generate).toHaveBeenCalledTimes(2);
  expect(repairOf(p.calls[1]!.prompt).resolvedBrief.fields.callToAction).toEqual({value:'Ask for the wholesale list',source:'request'});
  expect(job.result![3]!.body).toBe('Ask for the wholesale list.');
  expect(job.quality?.repairs).toEqual(['The closing slide does not ask the reader to do anything.']);expect(job.quality?.warnings).toEqual([]);
 });

 it('moves copy to a roomier layout for free, and flags copy that only fits in small type',()=>{
  const lines=['1. Write down the task.','2. Time it once.','3. List what it needs.','4. Name who decides.','5. Draft the trigger.','6. Run it by hand.','7. Compare the result.','8. Fix one thing.','9. Run it again.','10. Hand it over.','11. Check it weekly.'];
  const deck=(body:string)=>[slide({id:'a',layout:'cover',heading:'A short cover'}),slide({id:'b',layout:'quote',heading:'The steps',body}),slide({id:'c',layout:'closing',heading:'Close',body:'Send this on.'})];
  const moved=carouselCheck(deck(lines.join('\n')),[]);
  expect(moved.slides[1]!.layout).toBe('editorial');expect(moved.layoutNotes).toEqual(['Slide 2 uses a roomier layout to keep its copy readable.']);
  expect(moved.findings).toEqual([]);
  // With an illustration on the same slide there is no roomier layout to move to, so it is reported with what to change.
  const tight=carouselCheck(deck(lines.slice(0,9).join('\n')),[1]);
  expect(tight.findings).toEqual([expect.objectContaining({code:'tight',slideId:'b',message:'Slide 2 body is long for its layout and will be set in small type.',fix:expect.stringMatching(/Use fewer lines in the body/)})]);
  expect(carouselRepairPrompt(tight.slides,tight.findings,{brand:{name:'Maple Studios',voice:'Plain'},imageIndices:[1]})?.targets).toEqual(['b']);
 });
});
