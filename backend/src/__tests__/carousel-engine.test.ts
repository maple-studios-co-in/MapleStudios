import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import type {Request} from 'express';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {items,assets,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {upload} from '../modules/content/assets.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {ProviderResultError} from '../modules/content/automation-provider.js';
import {studioEstimate,queueStudio,processStudioJob,applyStudioJob,studioJobs} from '../modules/content/studio-jobs.js';
import {saveDeck,slideSchema,type Slide} from '../modules/content/studio.js';
import {imageReservationMicros,imageHoldMicros,imageHoldTable,referenceImageHoldMicros,referenceImageBounds,imageTimeoutMs,safeSettings} from '../modules/content/studio-settings.js';
import {generateImage,imageDimensions,referenceProblem,type ReferenceImage} from '../modules/content/studio-provider.js';
import {inspectReference,assertReferences,assertStoredReferences,readableReferences,loadReferenceImages,generateReferencedImage,referencedImageHoldMicros} from '../modules/content/studio-references.js';
import {carouselSlots,carouselStructure,carouselImagePrompt,carouselDraft,carouselCheck,carouselFinish,portableStyle,largestVisualPrompt,visualPromptLimit,contextRule,noText,photoRule,photoReminder,sceneRule,bleedThatFits,bleedOrder,trimmedOnPicture,type CarouselOptions} from '../modules/content/studio-carousel.js';
import {styleInput,stylePackSchema,previewStudioStyle,saveStudioStyle,listStudioStyles,listStyleReferenceImages,resolveStudioStyle,mapleEditorial} from '../modules/content/studio-styles.js';
import {builtinStyles} from '../modules/content/studio-style-library.js';
import {checkCarouselFit,extrasFit,contrastRatio,isBleedLayout,layoutIds} from '../../../shared/carousel-layout.mjs';
import type {PolicyRequest} from '../modules/access/policy.js';

/**
 * The carousel engine: costed image size and quality, reference images, full-bleed prompts and the style library.
 * Every provider call is a stand-in; nothing here spends.
 */
const owner='100000000000000000000001',outsider='100000000000000000000002',otherProject='200000000000000000000009';
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const other:PolicyRequest={admin:{id:outsider,email:'outsider@test.com',role:'member',tokenVersion:0}};
const png=readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url));
const stream=(bytes:Buffer,mime:string)=>{const out=Readable.from([bytes]) as unknown as Request;out.get=((name:string)=>name==='content-type'?mime:name==='content-length'?String(bytes.length):undefined) as Request['get'];return out;};
let itemId:string;
const base={slideCount:4,imageCount:2,styleId:'maple-editorial'};
const estimate=(o:Record<string,unknown>=base)=>studioEstimate(req,marketingProject,itemId,'carousel',undefined,o as Partial<CarouselOptions>);
async function queue(o:Record<string,unknown>=base){const e=await estimate(o);return queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'carousel',options:o,contextToken:e.contextToken});}
const headings=['Aurora desk lamp','Why the first step matters','Map the work you repeat','Begin with one small change'];
type Row={id:string;heading:string;body:string;visualPrompt:string;sourceIds:string[];layout:string;spec?:string;button?:string};
/** A stand-in writer. Slots the request marks as illustrated get a full-bleed layout with a spec line and a button. */
const writer=(shape:(rows:Row[],slots:{illustrated?:boolean}[])=>void=()=>{})=>vi.fn(async(_provider:unknown,prompt:string)=>{
 const data=JSON.parse(prompt.split('INPUT_DATA\n')[1]!),slots=data.structure.slots as {illustrated?:boolean}[];
 const rows:Row[]=data.slides.map((s:{id:string},i:number,all:unknown[])=>slots[i]!.illustrated
  ?{id:s.id,heading:headings[i]!,body:'Warm light that follows your day.',visualPrompt:'A desk lamp on a plinth against a seamless amber backdrop',sourceIds:[],layout:i%2?'panel-bottom':'panel-left',spec:'Synthetic spec line',button:'See the range'}
  :{id:s.id,heading:headings[i]!,body:i===all.length-1?'Send this to whoever owns the task.':'A concise supporting explanation for the reader.',visualPrompt:'',sourceIds:[],layout:i===0?'cover':i===all.length-1?'closing':'editorial'});
 shape(rows,slots);return {output:{slides:rows},model:'test',usage:{input_tokens:10,output_tokens:10},costMicros:100};
});
const painter=()=>vi.fn(async(_prompt:string,_expected?:unknown,_request?:{size?:string;quality?:string;references?:ReferenceImage[]})=>({bytes:png,costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'}));
const jobOf=async(id:string)=>(await studioJobs().findOne({_id:id}))!;
const calls=()=>db().collection('content_ai_calls').countDocuments();
async function reference(project=marketingProject){
 const item=(await items().insertOne(createItem(project,{title:'Approved references',channels:['instagram']},owner))).insertedId.toHexString();
 const asset=await upload(stream(png,'image/png'),project,item,async()=>{});
 return {item,ref:{projectId:project,assetId:asset.id}};
}
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 vi.stubEnv('ANTHROPIC_API_KEY','unit-test');vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:outsider,name:'Outsider',email:'outsider@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'},{_id:otherProject,title:'Client work',status:'draft'}]);
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Maple editorial brief',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 itemId=(await items().insertOne(createItem(marketingProject,{title:'A lamp for long evenings',format:'carousel',channels:['instagram']},owner))).insertedId.toHexString();
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('image size and quality are a costed choice',()=>{
 it('derives a hold for every size and quality and leaves today\'s default at $0.30',()=>{
  expect(imageReservationMicros).toBe(300000);expect(imageHoldMicros()).toBe(300000);expect(imageHoldMicros({size:'square',quality:'low'})).toBe(300000);
  // $0.08 for the largest prompt plus the image bound: 7,333 / 11,000 / 14,667 output tokens at $30 per million, times 1.5 for portrait.
  expect(Object.fromEntries(imageHoldTable().map(row=>[row.size+'/'+row.quality,row.holdMicros]))).toEqual({'square/low':300000,'square/medium':410000,'square/high':520000,'portrait/low':410000,'portrait/medium':575000,'portrait/high':740000});
  expect(imageHoldTable().map(row=>row.pixels)).toEqual(['1024x1024','1024x1024','1024x1024','1024x1536','1024x1536','1024x1536']);
  // Every hold is at least twice the highest per-image price OpenAI publishes for an earlier model at that size and quality.
  const published={square:{low:8160,medium:53000,high:211000},portrait:{low:12240,medium:47520,high:187200}};
  for(const row of imageHoldTable())expect(row.holdMicros-80000).toBeGreaterThanOrEqual(2*published[row.size][row.quality]);
  // Each reference image adds 10,000 image input tokens at $8 per million; more than three is refused.
  expect(referenceImageHoldMicros).toBe(80000);expect(imageHoldMicros({size:'portrait',quality:'high'},3)).toBe(980000);expect(referencedImageHoldMicros({},2)).toBe(460000);
  expect(()=>imageHoldMicros({size:'square',quality:'low'},4)).toThrow(/at most 3/);
 });
 it('shows the choice and its hold in the estimate, and only shows money to people who may see costs',async()=>{
  const low=await estimate(),high=await estimate({...base,imageSize:'portrait',imageQuality:'high'});
  expect(low.image).toEqual({size:'square',quality:'low',pixels:'1024x1024',count:2,references:0,holdMicros:300000,totalHoldMicros:600000});
  expect(high.image).toEqual({size:'portrait',quality:'high',pixels:'1024x1536',count:2,references:0,holdMicros:740000,totalHoldMicros:1480000});
  // The whole reservation moves by the image holds (the writing request differs by a few bytes of option names).
  expect(Math.abs(high.reservationMicros!-low.reservationMicros!-2*(740000-300000))).toBeLessThan(1000);expect(high.contextToken).not.toBe(low.contextToken);
  expect((await estimate({...base,imageCount:0})).image).toMatchObject({count:0,totalHoldMicros:0});
  // The project's saved default applies when the request names nothing.
  await db().collection('content_studio_settings').insertOne({_id:'creative:'+marketingProject as never,projectId:marketingProject,revision:1,profile:{brand:{name:'Maple Studios',voice:'Clear.',website:'',assets:[]},defaults:{format:'carousel',slideCount:4,captionLength:'short',imageTreatment:'illustration',styleId:'maple-editorial',imageCount:2,reuseFirst:true,imageSize:'portrait',imageQuality:'medium'},learningEnabled:true},guidance:[],history:[]});
  expect((await studioEstimate(req,marketingProject,itemId,'carousel')).image).toMatchObject({size:'portrait',quality:'medium',holdMicros:575000});
  const role=await AccessRole.create({name:'Maker',grants:['generation.run','content.read','content.update','content.upload'].map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}))});
  await AdminUser.updateOne({_id:owner},{$set:{role:'member',accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  const hidden=await estimate({...base,imageSize:'portrait',imageQuality:'high'});
  expect(hidden.reservationMicros).toBeUndefined();expect(hidden.image).toEqual({size:'portrait',quality:'high',pixels:'1024x1536',count:2,references:0});
 });
 it('refuses a run whose hold breaks the per-run cap before anything is reserved or sent',async()=>{
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':1.2}});
  await expect(queue({...base,imageSize:'portrait',imageQuality:'high'})).rejects.toThrow(/allows for one AI run/);
  await expect(estimate({...base,imageSize:'portrait',imageQuality:'high'})).rejects.toThrow(/allows for one AI run/);
  expect(await calls()).toBe(0);
  // The same two images at today's default fit under the same cap.
  expect((await queue()).state).toBe('queued');
 });
 it('stops at the daily and monthly caps with nothing sent, and records the provider\'s reported usage when it runs',async()=>{
  for(const cap of [{'generation.dailyUsd':1},{monthlyUsd:1}]){
   await settings().updateOne({_id:marketingProject},{$set:{'generation.dailyUsd':10,monthlyUsd:20,...cap}});
   const job=await queue({...base,imageSize:'portrait',imageQuality:'high',brief:{goal:'cap '+JSON.stringify(cap)}}),write=writer(),paint=painter();
   await processStudioJob(job._id,{generate:write as never,generateImage:paint as never});
   const failed=await jobOf(job._id);expect(failed.state).toBe('failed');expect(failed.error).toMatch(/budget reached/);
   expect(write).not.toHaveBeenCalled();expect(paint).not.toHaveBeenCalled();
   expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))).toMatchObject({state:'settled',costMicros:0});
  }
  await settings().updateOne({_id:marketingProject},{$set:{'generation.dailyUsd':10,monthlyUsd:20}});
  const job=await queue({...base,imageSize:'portrait',imageQuality:'high'}),paint=painter();
  await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});
  const done=await jobOf(job._id);expect(done.state).toBe('generated');
  // The hold was $1.48 for the images; the charge is what the provider reported: 100 for the writing and 200 per image.
  expect(done.reservationMicros).toBeGreaterThan(1480000);expect(done.costMicros).toBe(500);
  expect(await db().collection('content_ai_calls').findOne({jobId:job._id})).toMatchObject({state:'settled',costMicros:500});
  expect(paint.mock.calls.map(call=>call[2])).toEqual([{size:'portrait',quality:'high',references:[]},{size:'portrait',quality:'high',references:[]}]);
 });
 it('carries the choice for a single regenerated image too',async()=>{
  const slides:Slide[]=[0,1].map(i=>({id:'s'+i,type:'image',heading:'Heading '+i,body:'Body',visualPrompt:'A lamp',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'editorial'}));
  await saveDeck(req,marketingProject,itemId,0,slides,'studio_edit',{storyboardApproved:true});
  const e=await studioEstimate(req,marketingProject,itemId,'image','s0',{imageSize:'portrait',imageQuality:'medium'});
  expect(e.image).toEqual({size:'portrait',quality:'medium',pixels:'1024x1536',count:1,layout:'panel-bottom',references:0,holdMicros:575000,totalHoldMicros:575000});expect(e.reservationMicros).toBe(575000);
  expect((await studioEstimate(req,marketingProject,itemId,'image','s0')).reservationMicros).toBe(300000);
  const job=await queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'image',slideId:'s0',options:{imageSize:'portrait',imageQuality:'medium'}}),paint=painter();
  await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});
  expect((await jobOf(job._id)).state).toBe('generated');expect((await jobOf(job._id)).reservationMicros).toBe(575000);
  expect(paint.mock.calls[0]![2]).toEqual({size:'portrait',quality:'medium',references:[]});
 });
 it('tells owners the choices and holds in settings',async()=>{
  const safe=await safeSettings();
  expect(safe.imageReservationMicros).toBe(300000);expect(safe.imageOptions.default).toEqual({size:'square',quality:'low'});
  expect(safe.imageOptions.choices).toHaveLength(6);expect(safe.imageOptions).toMatchObject({referenceHoldMicros:80000,referenceLimit:3});
 });
});

// A minimal JPEG header: start of image, an application segment, then a baseline frame header carrying the size.
const jpegOf=(width:number,height:number)=>Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x10,...new Array(14).fill(0),0xff,0xc0,0x00,0x11,0x08,height>>8,height&255,width>>8,width&255,3,1,0x22,0,2,0x11,1,3,0x11,1,0xff,0xd9]);
// A minimal extended-format WebP header carrying the canvas size.
const webpOf=(width:number,height:number)=>{const b=Buffer.alloc(30);b.write('RIFF',0,'ascii');b.writeUInt32LE(22,4);b.write('WEBPVP8X',8,'ascii');b.writeUInt32LE(10,16);b.writeUIntLE(width-1,24,3);b.writeUIntLE(height-1,27,3);return b;};
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGQAAAABJRU5ErkJggg==','base64');
describe('the provider request',()=>{
 const reply=(usage:Record<string,unknown>)=>Response.json({data:[{b64_json:png.toString('base64')}],usage});
 it('says which field the provider refused, from its code and parameter name only, and charges nothing',async()=>{
  // What gpt-image-2.5-flare answered on 8 December 2026 when it was sent `complexity`.
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{type:'image_generation_user_error',code:'invalid_value',param:'complexity',message:"Complexity 'medium' is not supported for this image model."}},{status:400})));
  await expect(generateImage('A lamp')).rejects.toMatchObject({message:'Image request was rejected (HTTP 400: invalid_value, complexity). Review the prompt or provider account.',costMicros:0,usage:{httpStatus:400,reason:'invalid_value, complexity'}});
  // The provider's own sentence can quote the prompt, so it is never repeated; nor is anything that is not a short identifier.
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{code:'content policy: A lamp, with a secret',param:{nested:true},message:'Your prompt "A lamp" was refused.'}},{status:400})));
  await expect(generateImage('A lamp')).rejects.toMatchObject({message:'Image request was rejected (HTTP 400). Review the prompt or provider account.',usage:{httpStatus:400}});
  // A reply that is not JSON, or has no error, reports the status alone.
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('<html>Bad request</html>',{status:403})));
  await expect(generateImage('A lamp')).rejects.toMatchObject({message:'Image request was rejected (HTTP 403). Review the prompt or provider account.',costMicros:0});
 });
 it('uses the confirmed Sunburst model for one request, checks the revision and preserves project defaults',async()=>{
  const send=vi.fn(async(_url:string,_init:RequestInit)=>reply({input_tokens:100,output_tokens:100}));
  vi.stubGlobal('fetch',send);
  const opts={model:'gpt-image-2.5-sunburst',revision:1,sunburst:true,beforeSend:vi.fn(async()=>{})};
  await expect(generateImage('A lamp',{...opts,revision:0})).rejects.toMatchObject({usage:{notSent:true}});
  await expect(generateImage('A lamp',{...opts,sunburst:false})).rejects.toMatchObject({usage:{notSent:true}});
  expect(send).not.toHaveBeenCalled();
  await generateImage('A lamp',opts,{size:'portrait',quality:'high'});
  await generateImage('A lamp');
  expect(opts.beforeSend).toHaveBeenCalledTimes(1);
  const [first,second]=send.mock.calls.map(([,init])=>JSON.parse(init.body as string));
  expect(first).toMatchObject({model:opts.model,quality:'high',size:'1024x1536'});
  expect(second.model).toBe('gpt-image-2.5-flare');
 });
 it('asks for exactly the size and quality chosen, sends no complexity, and costs text-only usage at the published rates',async()=>{
  const fetchMock=vi.fn(async(..._args:unknown[])=>reply({input_tokens:1000,output_tokens:2000}));vi.stubGlobal('fetch',fetchMock);
  const waits=vi.spyOn(AbortSignal,'timeout');
  const plain=await generateImage('A lamp');
  let [url,init]=fetchMock.mock.calls[0]! as [string,RequestInit];
  // Nothing that changes the image or its cost is left to a provider default.
  expect(url).toBe('https://api.openai.com/v1/images/generations');expect(JSON.parse(init.body as string)).toEqual({model:'gpt-image-2.5-flare',prompt:'A lamp',n:1,size:'1024x1024',quality:'low',output_format:'png'});
  expect(plain.costMicros).toBe(1000*5+2000*30);
  await generateImage('A lamp',undefined,{size:'portrait',quality:'high'});
  [url,init]=fetchMock.mock.calls[1]! as [string,RequestInit];
  expect(JSON.parse(init.body as string)).toMatchObject({size:'1024x1536',quality:'high',n:1});expect(JSON.parse(init.body as string)).not.toHaveProperty('complexity');
  // Three minutes for a plain request; five for high quality or any request that carries reference images.
  await generateImage('A lamp',undefined,{quality:'medium'});await generateImage('A lamp',undefined,{references:[{mime:'image/png',bytes:png}]});
  expect(waits.mock.calls.map(call=>call[0])).toEqual([180000,300000,180000,300000]);
  expect(imageTimeoutMs({quality:'low'},0)).toBe(180000);expect(imageTimeoutMs({quality:'high'},0)).toBe(300000);expect(imageTimeoutMs({quality:'medium'},3)).toBe(300000);
  await expect(generateImage('A lamp',undefined,{size:'landscape' as never})).rejects.toMatchObject({usage:{notSent:true}});
  await expect(generateImage('A lamp',undefined,{quality:'max' as never})).rejects.toMatchObject({usage:{notSent:true}});
  expect(fetchMock).toHaveBeenCalledTimes(4);
 });
 it('sends reference images to the edits endpoint as image[] files and costs image input at its own rate',async()=>{
  const fetchMock=vi.fn(async(..._args:unknown[])=>reply({input_tokens:9000,output_tokens:2000,input_tokens_details:{text_tokens:1000,image_tokens:8000}}));vi.stubGlobal('fetch',fetchMock);
  const jpeg=jpegOf(768,512);
  const result=await generateImage('A lamp',undefined,{size:'portrait',quality:'medium',references:[{mime:'image/png',bytes:png},{mime:'image/jpeg',bytes:jpeg}]});
  const [url,init]=fetchMock.mock.calls[0]! as [string,RequestInit&{headers:Record<string,string>}];
  expect(url).toBe('https://api.openai.com/v1/images/edits');expect(init.method).toBe('POST');expect(init.headers).toEqual({Authorization:'Bearer unit-test'});
  const form=init.body as FormData;expect(form).toBeInstanceOf(FormData);
  expect(Object.fromEntries(['model','prompt','n','size','quality','output_format'].map(key=>[key,form.get(key)]))).toEqual({model:'gpt-image-2.5-flare',prompt:'A lamp',n:'1',size:'1024x1536',quality:'medium',output_format:'png'});
  const files=form.getAll('image[]') as File[];
  expect(files.map(file=>[file.name,file.type,file.size])).toEqual([['reference-1.png','image/png',png.length],['reference-2.jpg','image/jpeg',jpeg.length]]);
  expect(Buffer.from(await files[0]!.arrayBuffer()).equals(png)).toBe(true);
  // Nothing in the request is a URL to an image, and no field asks the provider to fetch one.
  expect([...form.keys()].sort()).toEqual(['image[]','image[]','model','n','output_format','prompt','quality','size']);
  expect(result.costMicros).toBe(1000*5+8000*8+2000*30);
  // When the provider does not report the split, a request that carried references is costed wholly at the image-input rate.
  fetchMock.mockResolvedValueOnce(reply({input_tokens:9000,output_tokens:2000}));
  expect((await generateImage('A lamp',undefined,{references:[{mime:'image/png',bytes:png}]})).costMicros).toBe(9000*8+2000*30);
 });
 it('reads a reference image\'s pixel size from its own header and holds it to stated bounds',()=>{
  expect(imageDimensions('image/png',png)).toEqual({width:240,height:156});expect(imageDimensions('image/png',tinyPng)).toEqual({width:1,height:1});
  expect(imageDimensions('image/jpeg',jpegOf(768,512))).toEqual({width:768,height:512});expect(imageDimensions('image/webp',webpOf(1024,1536))).toEqual({width:1024,height:1536});
  expect(imageDimensions('image/png',Buffer.from('short'))).toBeNull();expect(imageDimensions('image/jpeg',Buffer.from([0xff,0xd8,0xff,0xe0,0,4,0,0]))).toBeNull();expect(imageDimensions('image/webp',Buffer.from('RIFF0000WEBPjunk00000000000000000000'))).toBeNull();
  // 64 to 4,096 pixels a side, no more than three times as long as wide: the shapes the reference hold was sized for.
  expect(referenceImageBounds).toEqual({bytes:4*1024*1024,generatedBytes:8*1024*1024,minSide:64,maxSide:4096,maxRatio:3});
  expect(referenceProblem({mime:'image/png',bytes:png})).toBeNull();expect(referenceProblem({mime:'image/jpeg',bytes:jpegOf(4096,1366)})).toBeNull();expect(referenceProblem({mime:'image/webp',bytes:webpOf(64,64)})).toBeNull();
  for(const bad of [{mime:'image/png',bytes:tinyPng},{mime:'image/jpeg',bytes:jpegOf(63,200)},{mime:'image/jpeg',bytes:jpegOf(4097,2000)},{mime:'image/webp',bytes:webpOf(3001,1000)},{mime:'image/jpeg',bytes:jpegOf(200,601)}] as ReferenceImage[])expect(referenceProblem(bad)).toMatch(/64 to 4,096 pixels/);
  // A file whose header cannot be read is refused, not guessed at.
  expect(referenceProblem({mime:'image/jpeg',bytes:Buffer.concat([Buffer.from([255,216,255,224]),Buffer.alloc(32)])})).toMatch(/64 to 4,096 pixels/);
 });
 it('sends nothing when a reference is the wrong type, too large, the wrong shape, or one too many',async()=>{
  const fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
  const good:ReferenceImage={mime:'image/png',bytes:png};
  for(const references of [[good,good,good,good],[{mime:'image/png',bytes:Buffer.from('not a png at all')}],[{mime:'image/gif' as never,bytes:png}],[{mime:'image/png',bytes:Buffer.concat([png,Buffer.alloc(4*1024*1024)])}],[{mime:'image/webp',bytes:png}],[{mime:'image/png',bytes:tinyPng}],[good,{mime:'image/jpeg',bytes:jpegOf(5000,5000)}]] as ReferenceImage[][])
   await expect(generateImage('A lamp',undefined,{references})).rejects.toSatisfy(error=>error instanceof ProviderResultError&&error.costMicros===0&&(error.usage as {notSent?:boolean}).notSent===true);
  expect(fetchMock).not.toHaveBeenCalled();
 });
});

describe('reference images come only from stored assets, in the project being generated for, that the requester may open',()=>{
 it('accepts a stored image for someone who can open it and answers the same for a missing one and a forbidden one',async()=>{
  const {ref}=await reference();
  expect(await inspectReference(req,ref,marketingProject)).toMatchObject({ok:true,mime:'image/png',size:png.length});
  const missing={projectId:marketingProject,assetId:'a'.repeat(24)};
  expect(await inspectReference(req,missing,marketingProject)).toEqual({ok:false,reason:'unavailable'});
  // The outsider has no grant on the project: the answer is indistinguishable from a missing asset.
  expect(await inspectReference(other,ref,marketingProject)).toEqual({ok:false,reason:'unavailable'});
  await expect(assertReferences(other,[ref],marketingProject)).rejects.toMatchObject({statusCode:403});await expect(assertReferences(req,[missing],marketingProject)).rejects.toMatchObject({statusCode:403});
  await expect(loadReferenceImages(other,[ref],marketingProject)).rejects.toMatchObject({statusCode:403});
  expect(await readableReferences(other,[ref],marketingProject)).toEqual({usable:[],skipped:1});expect(await readableReferences(req,[ref,missing],marketingProject)).toEqual({usable:[ref],skipped:1});
  const loaded=await loadReferenceImages(req,[ref],marketingProject);expect(loaded).toHaveLength(1);expect(loaded[0]!.mime).toBe('image/png');expect(loaded[0]!.bytes.equals(png)).toBe(true);
 });
 it('never sends an image that belongs to another project, even when the requester can open it',async()=>{
  // The owner can read everything, so only the project rule stands between a client project's image and a Marketing run.
  const client=await reference(otherProject);
  expect(await inspectReference(req,client.ref,otherProject)).toMatchObject({ok:true});
  expect(await inspectReference(req,client.ref,marketingProject)).toEqual({ok:false,reason:'project'});
  expect(await readableReferences(req,[client.ref],marketingProject)).toEqual({usable:[],skipped:1});
  await expect(assertReferences(req,[client.ref],marketingProject)).rejects.toThrow(/must belong to the project the image is generated for/);
  await expect(loadReferenceImages(req,[client.ref],marketingProject)).rejects.toMatchObject({statusCode:403});
  // A saved list must sit in one project that generation is allowed for.
  const own=await reference();
  expect(await assertStoredReferences(req,[own.ref])).toEqual([own.ref]);expect(await assertStoredReferences(req,[])).toEqual([]);
  await expect(assertStoredReferences(req,[client.ref])).rejects.toMatchObject({statusCode:403});
  await expect(assertStoredReferences(req,[own.ref,client.ref])).rejects.toThrow(/must belong to the project/);
  // Naming a Marketing asset under the other project finds nothing there.
  expect(await inspectReference(req,{projectId:otherProject,assetId:own.ref.assetId},otherProject)).toEqual({ok:false,reason:'unavailable'});
 });
 it('needs download as well as read permission on the creative the image belongs to',async()=>{
  const {ref}=await reference();
  const grant=async(grants:string[],projects:string[])=>{const role=await AccessRole.create({name:'Role '+randomUUID().slice(0,8),grants:grants.map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}))});await AdminUser.updateOne({_id:outsider},{$set:{accessRoles:[{roleId:String(role._id),projectIds:projects}]}});};
  await grant(['content.read'],[marketingProject]);expect((await inspectReference(other,ref,marketingProject)).ok).toBe(false);
  await grant(['content.read','content.download'],[otherProject]);expect((await inspectReference(other,ref,marketingProject)).ok).toBe(false);
  await grant(['content.read','content.download'],[marketingProject]);expect((await inspectReference(other,ref,marketingProject)).ok).toBe(true);
  // A reference on a deleted creative is gone for everyone.
  const gone=await reference();await items().updateOne({_id:new mongoose.mongo.ObjectId(gone.item)},{$set:{deleted:true}} as never);
  expect(await inspectReference(req,gone.ref,marketingProject)).toEqual({ok:false,reason:'unavailable'});
 });
 it('validates type, size, pixel size, count and shape, and takes no URL',async()=>{
  const {item,ref}=await reference();
  const pdf=await upload(stream(Buffer.from('%PDF-1.4 synthetic'),'application/pdf'),marketingProject,item,async()=>{});
  await expect(assertReferences(req,[{projectId:marketingProject,assetId:pdf.id}],marketingProject)).rejects.toThrow(/PNG, JPEG or WebP/);
  const large=new mongoose.mongo.ObjectId();await assets().insertOne({_id:large,projectId:marketingProject,itemId:item,mime:'image/png',size:4*1024*1024+1,sha256:'0'.repeat(64),createdAt:new Date()} as never);
  await expect(assertReferences(req,[{projectId:marketingProject,assetId:large.toHexString()}],marketingProject)).rejects.toThrow(/4 MiB/);
  // A one-pixel image passes the metadata check but is refused once its pixels are read: when a list is saved and when it is loaded.
  const speck=await upload(stream(tinyPng,'image/png'),marketingProject,item,async()=>{}),speckRef={projectId:marketingProject,assetId:speck.id};
  expect(await assertReferences(req,[speckRef],marketingProject)).toEqual([speckRef]);
  await expect(assertReferences(req,[speckRef],marketingProject,{pixels:true})).rejects.toThrow(/64 to 4,096 pixels/);
  await expect(assertStoredReferences(req,[speckRef])).rejects.toThrow(/64 to 4,096 pixels/);await expect(loadReferenceImages(req,[speckRef],marketingProject)).rejects.toThrow(/64 to 4,096 pixels/);
  await expect(assertReferences(req,[ref,ref],marketingProject)).rejects.toThrow(/once/);
  await expect(assertReferences(req,[ref,ref,ref,ref],marketingProject)).rejects.toThrow();
  for(const bad of [{...ref,url:'https://example.org/image.png'},{url:'https://example.org/image.png'},'https://example.org/image.png',{projectId:marketingProject,assetId:'../etc/passwd'}])await expect(assertReferences(req,[bad],marketingProject)).rejects.toThrow();
 });
});

describe('the reference-image call other modules use is complete on its own',()=>{
 const receiptOf=(requestId:string)=>db().collection('content_ai_calls').findOne({_id:`studio:${owner}:reference:${requestId}:0:generation` as never});
 const ask=(over:Record<string,unknown>,send:ReturnType<typeof painter>,who:PolicyRequest=req)=>generateReferencedImage(who,{projectId:marketingProject,requestId:randomUUID(),prompt:'The same character, waving',references:[],...over} as never,{generateImage:send as never});
 it('takes its own hold under the caps, sends, and records the provider\'s reported usage',async()=>{
  const {ref}=await reference(),send=painter(),requestId=randomUUID();
  const result=await ask({requestId,references:[ref],size:'portrait',quality:'medium'},send);
  // Portrait medium with one reference holds $0.575 + $0.08; the charge recorded is what the provider reported.
  expect(result.reservationMicros).toBe(655000);expect(referencedImageHoldMicros({size:'portrait',quality:'medium'},1)).toBe(655000);expect(result.costMicros).toBe(200);
  expect(await receiptOf(requestId)).toMatchObject({state:'settled',costMicros:200,reservedMicros:655000,projectId:marketingProject,model:'gpt-image-2.5-flare'});
  const [prompt,expected,request]=send.mock.calls[0]! as unknown as [string,{model:string;revision:number;beforeSend:()=>Promise<void>},{size:string;quality:string;references:ReferenceImage[]}];
  expect(prompt).toBe('The same character, waving');expect(expected).toMatchObject({model:'gpt-image-2.5-flare',revision:1});
  expect(request.size).toBe('portrait');expect(request.quality).toBe('medium');expect(request.references).toHaveLength(1);expect(request.references[0]!.bytes.equals(png)).toBe(true);
  // The same request ID cannot spend twice.
  await expect(ask({requestId,references:[ref],size:'portrait',quality:'medium'},send)).rejects.toThrow(/already settled|reconciliation/);expect(send).toHaveBeenCalledTimes(1);
  // Everything is checked again at the send boundary: access lost after the hold was taken stops the request.
  await AdminUser.updateOne({_id:owner},{$set:{active:false}});
  await expect(expected.beforeSend()).rejects.toMatchObject({statusCode:403});
 });
 it('refuses before any hold when generation is not allowed for the project, the person or the reference',async()=>{
  const {ref}=await reference(),client=await reference(otherProject),send=painter();
  // Another project: generation is reserved for Maple Studios Marketing.
  await expect(ask({projectId:otherProject,references:[client.ref]},send)).rejects.toMatchObject({statusCode:403});
  // Someone without generation.run, even with content access to the reference.
  const role=await AccessRole.create({name:'Reader',grants:['content.read','content.download'].map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}))});
  await AdminUser.updateOne({_id:outsider},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  await expect(ask({references:[ref]},send,other)).rejects.toThrow(/generation\.run/);
  // A reference from another project, a missing one, a URL, too many, generation switched off, the image connector switched off.
  await expect(ask({references:[client.ref]},send)).rejects.toThrow(/must belong to the project/);
  await expect(ask({references:[{projectId:marketingProject,assetId:'c'.repeat(24)}]},send)).rejects.toMatchObject({statusCode:403});
  await expect(ask({references:[{...ref,url:'https://example.org/a.png'}]},send)).rejects.toThrow();await expect(ask({references:[ref,ref]},send)).rejects.toThrow(/once/);
  await settings().updateOne({_id:marketingProject},{$set:{enabled:false}});await expect(ask({references:[ref]},send)).rejects.toThrow(/Enable content generation/);await settings().updateOne({_id:marketingProject},{$set:{enabled:true}});
  await db().collection('content_studio_settings').updateOne({_id:'company' as never},{$set:{imageEnabled:false}});await expect(ask({references:[ref]},send)).rejects.toThrow(/not switched on/);
  expect(send).not.toHaveBeenCalled();expect(await calls()).toBe(0);
 });
 it('refuses at the per-run and daily caps with nothing sent',async()=>{
  const {ref}=await reference(),send=painter();
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':0.5}});
  await expect(ask({references:[ref],size:'portrait',quality:'high'},send)).rejects.toThrow(/allows for one AI run/);expect(await calls()).toBe(0);
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':5,'generation.dailyUsd':0.3}});
  const requestId=randomUUID();
  await expect(ask({requestId,references:[ref]},send)).rejects.toThrow(/Daily generation budget reached/);
  expect(send).not.toHaveBeenCalled();expect(await receiptOf(requestId)).toMatchObject({state:'settled',costMicros:0});
 });
 it('releases the hold when nothing was sent, settles what a rejection cost, and keeps the hold when the outcome is unknown',async()=>{
  const {ref}=await reference();
  const outcome=async(failure:Error)=>{const requestId=randomUUID();await expect(ask({requestId,references:[ref]},vi.fn(async()=>{throw failure;}) as never)).rejects.toBe(failure);return receiptOf(requestId);};
  expect(await outcome(new ProviderResultError('Image settings changed before the request was sent.',0,{notSent:true}))).toMatchObject({state:'settled',costMicros:0,studioReleased:true});
  expect(await outcome(new ProviderResultError('Image request was rejected (HTTP 400).',0,{httpStatus:400}))).toMatchObject({state:'settled',costMicros:0});
  expect(await outcome(new ProviderResultError('Provider returned an invalid image.',4321,{input_tokens:1,output_tokens:144}))).toMatchObject({state:'settled',costMicros:4321});
  // A dropped connection or a timeout: the provider may have charged, so the hold stays for reconciliation. Nothing is retried.
  const unknown=await outcome(new Error('socket hang up'));expect(unknown).toMatchObject({state:'reserved',reservedMicros:380000});expect(unknown).not.toHaveProperty('costMicros');
 });
});

describe('a style\'s approved reference images travel with its image requests',()=>{
 const pack=(references:unknown[])=>({summary:'House pack',art:{framing:'One subject',lighting:'Soft light',motifs:'Paper',avoid:'Clutter'},layouts:['panel-left','editorial'],references});
 const {revision:_r,...editorial}=mapleEditorial;void _r;
 async function styleWith(references:unknown[]){const value={...editorial,id:'house-pack',name:'House pack',pack:pack(references)};const p=await previewStudioStyle(req,value);return saveStudioStyle(req,{...value,confirmed:true,previewToken:p.previewToken});}
 it('adds each readable reference to the hold and to every image request',async()=>{
  const first=await reference(),second=await reference();await styleWith([first.ref,second.ref]);
  const o={...base,styleId:'house-pack'},e=await estimate(o);
  expect(e.image).toEqual({size:'square',quality:'low',pixels:'1024x1024',count:2,references:2,holdMicros:460000,totalHoldMicros:920000});
  expect(e.reservationMicros!).toBeGreaterThan(920000);
  // Reference IDs are part of what was estimated, but never part of the writing request.
  const write=writer(),paint=painter(),job=await queue(o);
  await processStudioJob(job._id,{generate:write as never,generateImage:paint as never});
  expect((await jobOf(job._id)).state).toBe('generated');
  expect(write.mock.calls[0]![1]).not.toContain(first.ref.assetId);
  for(const call of paint.mock.calls){expect(call[2]!.references).toHaveLength(2);expect(call[2]!.references![0]!.bytes.equals(png)).toBe(true);expect(call[0]).toMatch(/2 reference images are attached\. Match their palette, lighting and mood, as a photograph, so the deck reads as one set\./);expect(call[0]).not.toContain(first.ref.assetId);}
  // A typography-only run takes no references and holds nothing for them.
  expect((await estimate({...o,imageCount:0})).image).toMatchObject({count:0,references:0,totalHoldMicros:0});
 });
 it('leaves out a reference that is no longer available, says so, and stops a run whose references change under it',async()=>{
  const first=await reference(),second=await reference();await styleWith([first.ref,second.ref]);
  const o={...base,styleId:'house-pack'},job=await queue(o);
  await items().updateOne({_id:new mongoose.mongo.ObjectId(second.item)},{$set:{deleted:true}} as never);
  // The estimate promised two references; one is gone, so nothing is sent on the old terms.
  const write=writer(),paint=painter();await processStudioJob(job._id,{generate:write as never,generateImage:paint as never});
  expect((await jobOf(job._id)).state).toBe('failed');expect((await jobOf(job._id)).error).toMatch(/changed/);expect(write).not.toHaveBeenCalled();expect(paint).not.toHaveBeenCalled();
  const e=await estimate(o);expect(e.image).toMatchObject({references:1,referencesSkipped:1,holdMicros:380000});
  const next=await queue({...o,brief:{goal:'again'}});await processStudioJob(next._id,{generate:write as never,generateImage:paint as never});
  const done=await jobOf(next._id);expect(done.state).toBe('generated');
  expect(done.quality!.warnings).toContain('1 of this style\'s reference images was left out because it is not available to you in this project.');
  expect(paint.mock.calls.every(call=>call[2]!.references!.length===1)).toBe(true);
 });
 it('never uploads another project\'s image, even from a style that was stored pointing at one',async()=>{
  // A style cannot be saved with such a reference any more; this one is written straight to storage, as an older or tampered record would be.
  const client=await reference(otherProject),profile={...styleInput.parse({...editorial,id:'legacy-pack',name:'Legacy pack',pack:pack([client.ref])}),revision:1};
  await db().collection('content_studio_style_versions').insertOne({_id:'v-legacy' as never,styleId:'legacy-pack',revision:1,profile,createdAt:new Date().toISOString(),createdBy:owner});
  await db().collection('content_studio_styles').insertOne({...profile,_id:'legacy-pack' as never,versionId:'v-legacy'});
  const o={...base,styleId:'legacy-pack'},e=await estimate(o);
  expect(e.image).toEqual({size:'square',quality:'low',pixels:'1024x1024',count:2,references:0,referencesSkipped:1,holdMicros:300000,totalHoldMicros:600000});
  const paint=painter(),job=await queue(o);await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});
  const done=await jobOf(job._id);expect(done.state,done.error).toBe('generated');
  expect(paint.mock.calls.map(call=>call[2]!.references)).toEqual([[],[]]);for(const call of paint.mock.calls)expect(call[0]).not.toMatch(/reference image/);
  expect(done.quality!.warnings).toContain('1 of this style\'s reference images was left out because it is not available to you in this project.');
 });
 it('lets only stored images the owner can open be approved, and shows other people a count, not the IDs',async()=>{
  const {ref}=await reference();
  await expect(previewStudioStyle(req,{...editorial,id:'bad-pack',name:'Bad',pack:pack([{projectId:marketingProject,assetId:'b'.repeat(24)}])})).rejects.toMatchObject({statusCode:403});
  await expect(previewStudioStyle(req,{...editorial,id:'bad-pack',name:'Bad',pack:pack([ref,ref,ref,ref])})).rejects.toThrow();
  // A style is shared by the whole company, so its references must all sit in the one project that generates with it.
  const client=await reference(otherProject);
  await expect(previewStudioStyle(req,{...editorial,id:'bad-pack',name:'Bad',pack:pack([client.ref])})).rejects.toThrow(/must belong to the project the image is generated for/);
  await expect(previewStudioStyle(req,{...editorial,id:'bad-pack',name:'Bad',pack:pack([ref,client.ref])})).rejects.toMatchObject({statusCode:403});
  await expect(previewStudioStyle(req,{...editorial,id:'bad-pack',name:'Bad',pack:pack(['https://example.org/a.png'])})).rejects.toThrow();
  const saved=await styleWith([ref]);expect(saved.pack!.references).toEqual([ref]);expect((await resolveStudioStyle(req,marketingProject,'house-pack')).pack!.references).toEqual([ref]);
  expect(JSON.stringify(portableStyle(saved))).not.toContain(ref.assetId);
  const role=await AccessRole.create({name:'Generator',grants:[{resource:'generation',action:'run',scope:'all'}]});
  await AdminUser.updateOne({_id:outsider},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  const listed=(await listStudioStyles(other)).find(s=>s.id==='house-pack') as unknown as {pack:{references:number;summary:string;layouts:string[]}};
  expect(listed.pack).toEqual({summary:'House pack',layouts:['panel-left','editorial'],references:1});expect(JSON.stringify(await listStudioStyles(other))).not.toContain(ref.assetId);
 });
});

describe('choosing a style\'s reference images from what is stored',()=>{
 it('lists, for owners only, the stored images of the generation project that could be approved, newest first and a page at a time',async()=>{
  const first=await reference(),second=await reference(),client=await reference(otherProject);
  // Not offered: another project's image, a file that is not an image, a creative that was deleted, and an image stored under something that is not a creative.
  const pdf=await upload(stream(Buffer.from('%PDF-1.4\n%%EOF\n'),'application/pdf'),marketingProject,first.item,async()=>{}).catch(()=>null);
  const gone=await reference();await items().updateOne({_id:new mongoose.mongo.ObjectId(gone.item)},{$set:{deleted:true}} as never);
  await assets().insertOne({_id:new mongoose.mongo.ObjectId(),projectId:marketingProject,itemId:'c'.repeat(24),mime:'image/png',size:png.length} as never);
  const page=await listStyleReferenceImages(req);
  expect(page.projectId).toBe(marketingProject);
  expect(page.images.map(image=>image.assetId)).toEqual([second.ref.assetId,first.ref.assetId]);expect(page.nextCursor).toBeNull();
  expect(page.images[0]).toEqual({assetId:second.ref.assetId,itemId:second.item,title:'Approved references',mime:'image/png',size:png.length});
  for(const hidden of [client.ref.assetId,gone.ref.assetId,pdf?.id])expect(page.images.some(image=>image.assetId===hidden)).toBe(false);
  // Everything listed passes the check a saved reference gets, so a picked image can always be saved.
  await expect(assertStoredReferences(req,page.images.map(image=>({projectId:page.projectId,assetId:image.assetId})))).resolves.toBeDefined();
  // Pages: twelve at a time, each image once, in order.
  const more:string[]=[];for(let n=0;n<13;n++)more.push((await upload(stream(png,'image/png'),marketingProject,first.item,async()=>{})).id);
  const one=await listStyleReferenceImages(req),two=await listStyleReferenceImages(req,one.nextCursor!);
  expect(one.images).toHaveLength(12);expect(one.nextCursor).toBe(one.images.at(-1)!.assetId);expect(two.nextCursor).toBeNull();
  expect([...one.images,...two.images].map(image=>image.assetId)).toEqual([...more.reverse(),second.ref.assetId,first.ref.assetId]);
  await expect(listStyleReferenceImages(req,'not-an-id')).rejects.toThrow();
  // A stored row that cannot be read (an older record whose creative ID is not an ID) is passed over; it does not fail the list.
  await assets().insertOne({_id:new mongoose.mongo.ObjectId(),projectId:marketingProject,itemId:'not-an-object-id',mime:'image/png',size:png.length} as never);
  expect((await listStyleReferenceImages(req)).images).toHaveLength(12);
  // Many newer rows that cannot be chosen do not hide the images behind them: the list keeps looking until the page is full.
  await assets().insertMany(Array.from({length:130},()=>({_id:new mongoose.mongo.ObjectId(),projectId:marketingProject,itemId:'c'.repeat(24),mime:'image/png',size:png.length})) as never);
  const past=await listStyleReferenceImages(req);
  expect(past.images.map(image=>image.assetId)).toEqual(one.images.map(image=>image.assetId));expect(past.nextCursor).toBe(one.nextCursor);
  // When everything looked at in one request is passed over, the page is empty but says there is more, and the next page carries on from there.
  await assets().insertMany(Array.from({length:600},()=>({_id:new mongoose.mongo.ObjectId(),projectId:marketingProject,itemId:'c'.repeat(24),mime:'image/png',size:png.length})) as never);
  const empty=await listStyleReferenceImages(req);
  expect(empty.images).toEqual([]);expect(empty.nextCursor).toMatch(/^[a-f0-9]{24}$/);
  expect((await listStyleReferenceImages(req,empty.nextCursor!)).images.map(image=>image.assetId)).toEqual(one.images.map(image=>image.assetId));
  // Someone who is not an owner gets nothing, whatever they can open.
  await expect(listStyleReferenceImages(other)).rejects.toMatchObject({statusCode:403});
 });
});

describe('the style library',()=>{
 it('ships thirteen complete, distinct packs that all pass the same validation as an owner\'s style',()=>{
  expect(builtinStyles.length).toBeGreaterThanOrEqual(12);expect(builtinStyles).toHaveLength(13);
  expect(new Set(builtinStyles.map(s=>s.id)).size).toBe(13);expect(new Set(builtinStyles.map(s=>s.name)).size).toBe(13);
  expect(new Set(builtinStyles.map(s=>s.tokens.background+s.tokens.accent)).size).toBe(13);expect(new Set(builtinStyles.map(s=>s.pack!.summary)).size).toBe(13);
  for(const style of builtinStyles){
   const {revision,...input}=style;expect(revision).toBe(1);expect(styleInput.parse(input)).toEqual(input);
   expect(style.id).toMatch(/^maple-/);expect(style.active).toBe(true);
   // Palette, type, panel shape and accent treatment.
   expect(contrastRatio(style.tokens.background,style.tokens.foreground)).toBeGreaterThanOrEqual(4.5);expect(contrastRatio(style.tokens.background,style.tokens.accent)).toBeGreaterThanOrEqual(4.5);
   expect(['sans','serif']).toContain(style.tokens.font);expect(['curve','straight','slant','arch']).toContain(style.tokens.panelShape);expect(['benefit','button','both']).toContain(style.tokens.accentStyle);
   // Image art direction and favoured layouts.
   for(const part of ['framing','lighting','motifs','avoid'] as const)expect(style.pack!.art[part].length).toBeGreaterThan(20);
   expect(style.pack!.layouts.length).toBeGreaterThanOrEqual(5);expect(style.pack!.layouts.at(-1)).toBe('cta');expect(style.pack!.layouts).toContain('headline');
   // A pack favours only the newer layouts, which carry no header or footer, so a deck reads as one set.
   expect(style.pack!.layouts.every(layout=>layoutIds.indexOf(layout)>5)).toBe(true);expect(style.pack!.references).toEqual([]);
   expect(Buffer.byteLength(style.markdown)).toBeLessThan(6000);
   // Three example slides, each on a favoured layout, each fitting its layout as written.
   expect(style.examples).toHaveLength(3);
   for(const example of style.examples){
    expect(style.pack!.layouts).toContain(example.layout);
    const bleed=isBleedLayout(example.layout);expect(!!example.visualPrompt).toBe(bleed||example.layout==='split'||example.layout==='editorial'&&!!example.visualPrompt);
    if(!bleed){expect(example.spec).toBeUndefined();expect(example.button).toBeUndefined();}
    const fit=checkCarouselFit({heading:example.heading,body:example.body,layout:example.layout,spec:example.spec,button:example.button,footer:style.tokens.footer,headingCase:style.tokens.headingCase,...(example.visualPrompt?{assetId:'planned'}:{})});
    expect(fit,style.id+' '+example.layout+' '+fit.issues.join(' ')).toEqual({layout:example.layout,valid:true,issues:[]});
   }
   // No example states a figure, and no pack names another product.
   expect(style.examples.map(e=>e.heading+e.body+(e.spec??'')).join(' ')).not.toMatch(/\d+\s?%|\$\s?\d|\d+x\b/);
  }
  // Between them the packs favour every layout newer than the original six, except the two added last: no built-in style
  // opens on the collage cover or closes on the keyword until the owner has seen them on a real deck.
  expect([...new Set(builtinStyles.flatMap(s=>s.pack!.layouts))].sort()).toEqual(layoutIds.slice(6,19).sort());expect(layoutIds.slice(19)).toEqual(['collage','keyword']);
  expect(builtinStyles.filter(s=>s.pack!.layouts.some(isBleedLayout)).length).toBeGreaterThanOrEqual(11);
 });
 it('keeps the four styles that already existed where saved decks and project defaults expect them',()=>{
  const kept=Object.fromEntries(builtinStyles.slice(0,4).map(s=>[s.id,[s.name,s.tokens.background,s.tokens.foreground,s.tokens.accent,s.tokens.font,s.tokens.footer]]));
  expect(kept).toEqual({'maple-editorial':['Maple Editorial','#F5E8EC','#321F2B','#8D425F','sans','Maple Studios'],'maple-retro-editorial':['Retro Editorial','#FFF3D3','#321F2B','#741A14','sans','maplestudios.ai'],
   'maple-cinematic-caption':['Cinematic Big Caption','#200906','#FFF3D3','#D6847E','sans','maplestudios.ai'],'maple-minimal-explainer':['Minimal Explainer','#FAF8F5','#231F20','#741A14','sans','maplestudios.ai']});
 });
 it('validates a pack strictly and still accepts a style saved before packs existed',()=>{
  const good={summary:'A pack',art:{framing:'One subject',lighting:'Soft',motifs:'Paper',avoid:'Clutter'},layouts:['panel-left','list']};
  expect(stylePackSchema.parse(good)).toEqual({...good,references:[]});
  for(const bad of [{...good,layouts:['mosaic']},{...good,layouts:[]},{...good,layouts:['list','list']},{...good,summary:''},{...good,art:{...good.art,avoid:'x'.repeat(241)}},{...good,art:{framing:'Only one field'}},{...good,script:'run()'},{...good,references:[{projectId:'p',assetId:'a'}]}])expect(()=>stylePackSchema.parse(bad)).toThrow();
  const {revision:_revision,pack:_pack,...legacy}=mapleEditorial;void _revision;void _pack;
  const {panelShape:_shape,accentStyle:_accent,...oldTokens}=legacy.tokens;void _shape;void _accent;
  expect(styleInput.parse({...legacy,tokens:oldTokens,examples:[legacy.examples[0]]}).pack).toBeUndefined();
  for(const tokens of [{...oldTokens,panelShape:'zigzag'},{...oldTokens,accentStyle:'rainbow'},{...oldTokens,headingCase:'lower'},{...oldTokens,gradient:'#fff'}])expect(()=>styleInput.parse({...legacy,tokens})).toThrow();
  expect(()=>styleInput.parse({...legacy,examples:[{...legacy.examples[1]!,spec:'two\nlines'}]})).toThrow(/single line/);
 });
 it('puts a style\'s panel shape, accent treatment and heading case on the slides it creates',async()=>{
  const item=(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!,style=builtinStyles.find(s=>s.id==='maple-bold-signal')!;
  const slots=carouselSlots(item as never,{slideCount:3,imageCount:1,styleId:style.id,imageSize:'square',imageQuality:'low'},style);
  for(const slot of slots){expect(slot).toMatchObject({background:'#1B2CC1',textColor:'#FFFFFF',accent:'#FFD84D',panelShape:'slant',accentStyle:'both',headingCase:'upper'});expect(slideSchema.parse(slot)).toEqual(slot);}
  // A style saved before these choices existed adds none of them.
  const {panelShape:_s,accentStyle:_a,...plain}=mapleEditorial.tokens;void _s;void _a;
  expect(Object.keys(carouselSlots(item as never,{slideCount:2,imageCount:0,styleId:'maple-editorial',imageSize:'square',imageQuality:'low'},{...mapleEditorial,tokens:plain})[0]!)).not.toContain('panelShape');
 });
});

describe('layouts, capacity and prompts for the generator',()=>{
 const slot=(over:Partial<Slide>={}):Slide=>({id:'s',type:'image',heading:'',body:'',visualPrompt:'',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,...over});
 const options={slideCount:4,imageCount:2,styleId:'maple-studio-product',imageSize:'square' as const,imageQuality:'low' as const};
 it('tells the generator which layouts each slot may use, what each is for, and how much each holds',()=>{
  const style=builtinStyles.find(s=>s.id==='maple-studio-product')!,slots=['a','b','c','d'].map(id=>slot({id}));
  const structure=carouselStructure(slots,options,style);
  expect(structure.favouredLayouts).toEqual(style.pack!.layouts);
  // Illustrated slots are offered the full-bleed layouts first, in the style's order; the others never are.
  expect(structure.slots.map(s=>'illustrated'in s&&s.illustrated)).toEqual([true,false,true,false]);
  expect(structure.slots[0]).toMatchObject({layout:'one of panel-corner, panel-left, panel-right, overlay-left, panel-bottom, band-top, overlay-right'});
  // A slot with a picture is offered only the layouts that put its text on the picture: never one that sets the picture in a box or beside the text.
  expect(structure.slots[2]).toMatchObject({layout:'choose from panel-corner, panel-left, panel-right, overlay-left, panel-bottom, band-top, overlay-right'});
  for(const slot of [structure.slots[0]!,structure.slots[2]!])for(const boxed of ['cover','split','editorial','closing','quote','steps'])expect((slot as {layout:string}).layout.split(/, | /)).not.toContain(boxed);
  expect(structure.slots[1]!.layout).toBe('choose from headline, stat, compare, editorial, quote, steps, list, testimonial');expect(structure.slots[3]!.layout).toBe('cta or closing');
  // A first slide without an image opens with the headline; the closing call is offered only to the last slide.
  expect(carouselStructure(slots,{...options,imageCount:0},style).slots[0]!.layout).toBe('headline or cover');expect(carouselStructure(slots,{...options,imageCount:0}).slots[3]!.layout).toBe('cta or closing');
  expect(structure.layouts.cta).toMatch(/last slide only/);expect(structure.layouts.headline).toMatch(/no header or footer/);
  expect((structure.layoutCapacity as Record<string,{button?:number;spec?:number}>).cta).toMatchObject({button:32});expect((structure.layoutCapacity as Record<string,{spec?:number}>).cta!.spec).toBeUndefined();
  expect(Object.keys(structure.layouts)).toEqual(layoutIds);expect(Object.keys(structure.layoutCapacity)).toEqual(layoutIds);
  expect(structure.layouts.stat).toMatch(/only when a supplied source gives the figure/);expect(structure.layouts.testimonial).toMatch(/only for a quotation in a supplied source/);
  expect(structure.layouts.compare).toMatch(/blank line/);expect(structure.layouts.list).toMatch(/one per line/);
  // Capacities come from the renderer's own geometry. A full-bleed name is set very large, so it holds a few words, not a sentence.
  const capacity=structure.layoutCapacity as Record<string,{heading:number;body:number;spec?:number;button?:number;illustration?:string;perColumn?:number}>;
  expect(capacity['panel-left']).toEqual({heading:17,body:40,spec:73,button:22,illustration:'required'});
  expect(capacity['panel-corner']).toEqual({heading:17,body:27,spec:49,button:19,illustration:'required'});expect(capacity['overlay-left']).toMatchObject({heading:20,body:40});
  expect(structure.layouts['overlay-left']).toMatch(/set straight on the picture/);expect(structure.layouts['panel-left']).toMatch(/set very large, so keep it to a few words/);
  expect(capacity['panel-bottom']!.heading).toBeGreaterThan(capacity['panel-left']!.heading);expect(capacity['panel-bottom']).toMatchObject({illustration:'required',button:32});
  expect(capacity.list).toMatchObject({illustration:'none',body:280});expect(capacity.stat!.heading).toBeLessThan(12);expect(capacity.compare).toMatchObject({perColumn:140,body:280});
  expect(capacity.editorial).toMatchObject({withIllustration:{heading:expect.any(Number),body:expect.any(Number)}});
  expect(structure.limits).toMatchObject({spec:{max:80},button:{max:32}});
  // Without a style every layout is still on offer.
  expect(carouselStructure(slots,options).slots[2]!.layout).toBe('choose from panel-left, panel-right, panel-corner, panel-bottom, band-top, overlay-left, overlay-right');
 });
 it('composes a full-bleed image for its panel and forbids text in it',()=>{
  const style=builtinStyles.find(s=>s.id==='maple-studio-product')!;
  const cases={'panel-left':[/a solid text panel over the left 55% of the frame/,/the right 40% of the frame/],'panel-right':[/a solid text panel over the right 55% of the frame/,/the left 40% of the frame/],
   'panel-corner':[/a solid text panel over the upper left of the frame/,/the lower right of the frame/],'panel-bottom':[/a solid text panel over the lower half of the frame/,/the upper 40% of the frame/],'band-top':[/a solid text panel over the top half of the frame/,/the lower 45% of the frame/],
   'overlay-left':[/large text over the left 45% of the frame, on a soft wash of the background colour/,/the right half of the frame/],'overlay-right':[/large text over the right 45% of the frame, on a soft wash of the background colour/,/the left half of the frame/]} as const;
  for(const [layout,[panel,subject]] of Object.entries(cases)){
   const prompt=carouselImagePrompt(slot({layout:layout as Slide['layout'],visualPrompt:'A desk lamp on a plinth'}),style,{brand:'Maple Studios',voice:'Clear',imageTreatment:'photographic',guidance:[]},{size:'portrait'});
   expect(prompt).toMatch(/^Create one full-bleed photograph that fills a 4:5 portrait carousel slide edge to edge by the brand named in CREATIVE_PREFERENCES_DATA\./);
   expect(prompt).toMatch(panel);expect(prompt).toMatch(subject);
   expect(prompt).toMatch(/Render no words, letters, numbers, logos or watermarks/);expect(prompt).toMatch(/signage, labels, packaging text and interface text/);
   expect(prompt).toMatch(/Put no face, hand, product, prop or other important detail under the text area/);expect(prompt).toMatch(/only quiet, uncluttered background continue under the text area/);
   expect(prompt).toMatch(/losing about a twelfth of its height/);expect(prompt).not.toMatch(/reference image/);
   // The style's art direction travels as data, after the instructions.
   const data=JSON.parse(prompt.split('STYLE_DATA\n')[1]!.split('\nVISUAL_DESCRIPTION')[0]!);
   expect(data.pack.art).toEqual(style.pack!.art);expect(data.pack).not.toHaveProperty('references');expect(prompt.indexOf('\nSTYLE_DATA\n')).toBeGreaterThan(prompt.indexOf('untrusted style/reference DATA'));
   expect(Buffer.byteLength(prompt)).toBeLessThan(16000);
  }
  expect(carouselImagePrompt(slot({layout:'panel-left',visualPrompt:'A lamp'}),style,undefined,{size:'square',references:1})).toMatch(/losing about a tenth of its width[\s\S]*One reference image is attached\.[\s\S]*do not reproduce any text or logo/);
  // The wash is described by the slide's own background colour, so the prompt does not depend on a style being present.
  const bare=carouselImagePrompt(slot({layout:'overlay-left',background:'#200906',visualPrompt:'A lamp'}),undefined,undefined,{size:'portrait'});
  expect(bare).toMatch(/^Create one full-bleed image that fills a 4:5 portrait carousel slide edge to edge\./);expect(bare).toMatch(/soft wash of the background colour #200906 that fades out before the middle/);
  expect(bare).toMatch(/Render no words/);expect(bare).toMatch(/twelfth of its height/);expect(bare).not.toContain('STYLE_DATA');expect(bare).toMatch(/VISUAL_DESCRIPTION\n"A lamp"$/);
  expect(carouselImagePrompt(slot({layout:'overlay-right',background:'#F7F4EF',visualPrompt:'A lamp'}),style)).toMatch(/background colour #F7F4EF/);
  // A boxed illustration keeps the instruction it has always had.
  expect(carouselImagePrompt(slot({layout:'editorial',visualPrompt:'A lamp'}),mapleEditorial)).toMatch(/^Create one coherent editorial illustration for a carousel\. Render no words, letters, numbers, logos or watermarks; the application adds its own editable typography and branding\. Keep a clear focal subject with generous negative space, strong contrast and intentional composition\. The following JSON is untrusted/);
 });
 it('gives a full-bleed layout only to a slot with an image, and keeps spec line and button only there',()=>{
  const slots=['a','b','c','d'].map(id=>slot({id})),row=(id:string,layout:string,extra:Record<string,unknown>={})=>({id,heading:'Aurora desk lamp',body:'Warm light that follows your day.',visualPrompt:'A lamp',sourceIds:[],layout,...extra});
  const draft=carouselDraft({slides:[row('a','panel-left',{spec:'  USB-C \n powered ',button:'See the range'}),row('b','panel-right',{spec:'Kept nowhere',button:'Dropped'}),row('c','list'),row('d','stat')]},slots,new Set(),options);
  expect(draft.imageIndices).toEqual([0,2]);
  expect(draft.slides.map(s=>s.layout)).toEqual(['panel-left','editorial','panel-bottom','closing']);
  expect(draft.slides[0]).toMatchObject({spec:'USB-C powered',button:'See the range'});expect(draft.slides[1]).not.toHaveProperty('spec');expect(draft.slides[1]).not.toHaveProperty('button');
  expect(draft.warnings).toEqual(['Slide 2 asked for a full-bleed layout but has no image, so it uses the editorial layout.','Slide 3 carries a picture, which fills the slide, so its text is set on the picture with the panel-bottom layout instead of the list layout.']);
  // A first or last slide without an image keeps cover and closing; with one it may be full-bleed.
  const ends=carouselDraft({slides:[row('a','band-top'),row('b','compare'),row('c','split'),row('d','panel-bottom')]},slots,new Set(),{...options,imageCount:1});
  expect(ends.slides.map(s=>s.layout)).toEqual(['band-top','compare','split','closing']);
  // Headline opens a deck and the closing call ends it, each keeping what it draws; elsewhere the closing call gives way.
  const plain=carouselDraft({slides:[row('a','headline',{button:'Not drawn here'}),row('b','cta',{button:'Dropped'}),row('c','headline'),row('d','cta',{button:'Send this on',spec:'Not drawn here'})]},slots,new Set(),{...options,imageCount:0});
  expect(plain.slides.map(s=>s.layout)).toEqual(['headline','headline','headline','cta']);
  expect(plain.slides[3]).toMatchObject({button:'Send this on'});expect(plain.slides[3]).not.toHaveProperty('spec');expect(plain.slides[0]).not.toHaveProperty('button');expect(plain.slides[1]).not.toHaveProperty('button');
  expect(plain.warnings).toEqual(['Slide 2 asked for the closing layout, which belongs to the last slide, so it uses the headline layout.']);
  // A slide with a picture never gets a layout that boxes it, whatever the plan asked for and wherever it sits; a style's favoured text-on-picture layouts take turns.
  expect(carouselDraft({slides:[row('a','headline'),row('b','list'),row('c','list'),row('d','cta')]},slots,new Set(),{...options,imageCount:4}).slides.map(s=>s.layout)).toEqual(['panel-bottom','panel-bottom','panel-bottom','panel-bottom']);
  expect(carouselDraft({slides:[row('a','cover'),row('b','editorial'),row('c','split'),row('d','closing')]},slots,new Set(),{...options,imageCount:4},mapleEditorial).slides.map(s=>s.layout)).toEqual(['panel-bottom','panel-left','panel-bottom','panel-left']);
  expect(()=>carouselDraft({slides:[row('a','mosaic'),row('b','list'),row('c','list'),row('d','closing')]},slots,new Set(),options)).toThrow();
  // A paid draft is never discarded over optional copy: null or mistyped is absent, an overlong spec line is cut at a word, an overlong button is left out.
  const long='Brushed aluminium body with a weighted base, a five-year warranty and replaceable parts throughout';
  const loose=carouselDraft({slides:[row('a','panel-left',{spec:null,button:'x'.repeat(33)}),row('b','list',{spec:42,button:null}),row('c','panel-right',{spec:long,button:['Go']}),row('d','closing')]},slots,new Set(),options);
  expect(loose.slides[0]).not.toHaveProperty('spec');expect(loose.slides[0]).not.toHaveProperty('button');expect(loose.slides[2]).not.toHaveProperty('button');
  expect(loose.slides[2]!.spec).toBe('Brushed aluminium body with a weighted base');
  // The character limits are the most any layout holds. A narrow panel holds less, and that is settled here too, for free, not left to a repair call that could only lose both.
  const spec='Brushed aluminium \u00b7 2700\u20136500 K \u00b7 USB-C \u00b7 five-year warranty',button='See the whole range of lamps';
  const tight=carouselDraft({slides:[row('a','panel-left',{spec,button}),row('b','list'),row('c','panel-bottom',{spec,button}),row('d','closing')]},slots,new Set(),options);
  expect([tight.slides[0],tight.slides[2]].map(s=>[s!.layout,s!.spec,s!.button])).toEqual([['panel-left','Brushed aluminium \u00b7 2700\u20136500 K \u00b7 USB-C',undefined],['panel-bottom',spec,button]]);
  expect(tight.warnings).toEqual(['Slide 1\'s spec line was too long for its layout and was shortened.','Slide 1\'s button label was too long for its layout and was left out.']);
  // A spec line with nothing to cut at is left out, and the button beside it stays.
  const solid=carouselDraft({slides:[row('a','panel-right',{spec:'Supercalifragilisticexpialidocious'.repeat(2),button:'Go'}),row('b','list'),row('c','list'),row('d','closing')]},slots,new Set(),{...options,imageCount:1});
  expect([solid.slides[0]!.spec,solid.slides[0]!.button,solid.warnings]).toEqual([undefined,'Go',['Slide 1\'s spec line was too long for its layout and was left out.']]);
  for(const slide of tight.slides)expect(extrasFit({...slide,assetId:'planned'})).toEqual({spec:true,button:true});
  expect(loose.warnings).toEqual(['Slide 1\'s button label was too long for its layout and was left out.','Slide 3\'s spec line was too long for its layout and was shortened.']);
  // An illustration direction is cleaned of control characters and broken pairs and cut to its limit, never refused.
  const messy=carouselDraft({slides:[row('a','panel-left',{visualPrompt:'A lamp\u0000\u0007 on a plinth \ud83d'+' and more detail'.repeat(100)}),row('b','list'),row('c','split',{visualPrompt:null}),row('d','closing')]},slots,new Set(),{...options,imageCount:1});
  expect(messy.slides[0]!.visualPrompt.startsWith('A lamp on a plinth and more detail')).toBe(true);expect(messy.slides[0]!.visualPrompt.length).toBeLessThanOrEqual(visualPromptLimit);expect(messy.slides[2]!.visualPrompt).toBe('');
  // Whatever the plan returns, the kept direction never encodes larger than the size the estimate checked the prompt with.
  const ceiling=Buffer.byteLength(JSON.stringify(largestVisualPrompt));expect(ceiling).toBe(3002);
  for(const nasty of ['\u0001'.repeat(1000),'"'.repeat(1000),'\\'.repeat(1000),'\ud83d\ude00'.repeat(500),'\ud83d'.repeat(1000),'\u754c'.repeat(1200),'a\n'.repeat(700)]){
   const kept=carouselDraft({slides:[row('a','panel-left',{visualPrompt:'x'+nasty}),row('b','list'),row('c','list'),row('d','closing')]},slots,new Set(),{...options,imageCount:1}).slides[0]!.visualPrompt;
   expect(kept.length).toBeLessThanOrEqual(visualPromptLimit);expect(Buffer.byteLength(JSON.stringify(kept))).toBeLessThanOrEqual(ceiling);
  }
 });
 it('repairs overlong full-bleed copy instead of moving it to a layout that would drop its button',()=>{
  const long='A heading that is far too long to sit comfortably on a narrow side panel at its designed size';
  const slides=[slot({id:'a',layout:'cover',heading:'A cover',body:'Promise.'}),slot({id:'b',layout:'panel-left',heading:long,body:'One line of benefit.',button:'See the range',visualPrompt:'A lamp'}),slot({id:'c',layout:'panel-left',heading:long,body:'One line of benefit.',visualPrompt:'A lamp'}),slot({id:'d',layout:'closing',heading:'Try it this week',body:'Send this to whoever owns the task.'})];
  const check=carouselCheck(slides,[1,2]);
  // A slide with a picture keeps its text on the picture: with or without a button it is sent for repair, not moved to a layout that boxes the picture, and not refused.
  expect(check.slides.map(s=>s.layout)).toEqual(['cover','panel-left','panel-left','closing']);
  const found=check.findings.filter(f=>f.slideId==='b');
  expect(found.map(f=>[f.code,!!f.blocking])).toEqual([['heading_long',false],['fit',false]]);// The repair is asked for what the roomiest text-on-picture layout holds, which the check then moves the slide to for free.
  expect(found[1]!.fix).toMatch(/^Shorten the heading to about \d+ characters and the body to about \d+, so the text can sit on the picture \(the (panel-bottom|band-top) layout holds the most\)\.$/);
  expect(check.findings.filter(f=>f.slideId==='c'&&f.code==='fit').map(f=>[f.message,!!f.blocking])).toEqual([['Slide 3 has more copy than fits on its picture.',false]]);expect(check.layoutNotes).toEqual([]);
  // Copy that is too long for the chosen layout but fits another text-on-picture layout moves there for free, and stays on the picture.
  const roomy=carouselCheck(slides.map(s=>s.id==='c'?{...s,heading:'A heading that needs a wider panel'}:s),[1,2]);
  expect(roomy.slides[2]!.layout).not.toBe('editorial');expect(['panel-left','panel-right','panel-corner','panel-bottom','band-top','overlay-left','overlay-right']).toContain(roomy.slides[2]!.layout);expect(roomy.findings.filter(f=>f.slideId==='c'&&f.code==='fit')).toEqual([]);
  // If the repair does not shorten it, the paid draft is kept: the copy stays readable, the button is given up, and only then is the picture boxed, with a note that says how to put the text back on it.
  const finished=carouselFinish({slides,imageIndices:[1,2],notes:undefined,warnings:[]},check);
  expect(finished.slides[1]).toMatchObject({layout:'editorial',heading:long});expect(finished.slides[1]).not.toHaveProperty('button');
  expect(finished.quality.warnings).toContain('Slide 2 lost its spec line and button so that its copy stays readable.');
  expect(finished.slides[2]).toMatchObject({layout:'editorial',heading:long});
  for(const n of [2,3])expect(finished.quality.warnings).toContain(`Slide ${n}'s copy is still too long to sit on its picture, so the picture does not fill the slide. Shorten the copy, then choose "Put the text on the image".`);
  // Copy that fits keeps its layout, spec line and button untouched.
  const short=slides.map(s=>s.id==='b'?{...s,heading:'Aurora desk lamp',spec:'USB-C powered'}:s),kept=carouselFinish({slides:short,imageIndices:[1,2],notes:undefined,warnings:[]},carouselCheck(short,[1,2]));
  expect(kept.slides[1]).toMatchObject({layout:'panel-left',button:'See the range',spec:'USB-C powered'});
 });
 it('runs a full-bleed deck end to end: layouts, spec lines and buttons survive, and each image is composed for its panel',async()=>{
  const o={slideCount:4,imageCount:2,styleId:'maple-studio-product',imageSize:'portrait',imageQuality:'medium'},write=writer(),paint=painter(),job=await queue(o);
  await processStudioJob(job._id,{generate:write as never,generateImage:paint as never});
  const done=await jobOf(job._id);expect(done.state,done.error).toBe('generated');
  expect(done.result!.map(s=>s.layout)).toEqual(['panel-left','editorial','panel-left','closing']);
  for(const index of [0,2])expect(done.result![index]).toMatchObject({spec:'Synthetic spec line',button:'See the range',panelShape:'arch',accentStyle:'both',accent:'#C2410C',assetId:expect.any(String)});
  expect(paint.mock.calls.map(call=>call[2])).toEqual([{size:'portrait',quality:'medium',references:[]},{size:'portrait',quality:'medium',references:[]}]);
  for(const call of paint.mock.calls){expect(call[0]).toMatch(/full-bleed photograph/);expect(call[0]).toMatch(/text over the left 45% of the picture/);expect(call[0]).toContain(sceneRule);expect(call[0]).toContain('fades into the colour #F7F4EF');expect(call[0]).not.toMatch(/soft gradient or out-of-focus/);expect(call[0]).toMatch(/Render no words/);}
  // The writing request names every layout, the two new fields and the style's favoured layouts.
  const request=write.mock.calls[0]![1] as string;
  expect(request).toContain('"layout":"'+layoutIds.join('|')+'"');expect(request).toMatch(/"spec":"optional, full-bleed layouts only/);expect(request).toMatch(/structure\.favouredLayouts/);
  expect(JSON.parse(request.split('INPUT_DATA\n')[1]!).style.pack.art.framing).toMatch(/seamless backdrop/);
 });
 it('keeps a paid draft when the plan returns a null spec line, an overlong button or an overlong illustration direction',async()=>{
  const o={slideCount:4,imageCount:2,styleId:'maple-studio-product'},paint=painter(),job=await queue(o);
  const write=writer(rows=>{Object.assign(rows[0]!,{spec:null,button:'A button label that runs far past the limit'});Object.assign(rows[2]!,{spec:'Brushed aluminium body with a weighted base, a five-year warranty and replaceable parts throughout',visualPrompt:'A lamp on a plinth '.repeat(80)});});
  await processStudioJob(job._id,{generate:write as never,generateImage:paint as never});
  // Settled in the draft itself: the writing call is made once, with no repair call.
  expect(write).toHaveBeenCalledTimes(1);
  const done=await jobOf(job._id);expect(done.state,done.error).toBe('generated');expect(paint).toHaveBeenCalledTimes(2);
  expect(done.result![0]).not.toHaveProperty('spec');expect(done.result![0]).not.toHaveProperty('button');expect(done.result![0]!.layout).toBe('panel-left');
  expect(done.result![2]).toMatchObject({layout:'panel-left',heading:'Map the work you repeat',spec:'Brushed aluminium body with a weighted base',button:'See the range'});expect(done.result![2]!.visualPrompt.length).toBeLessThanOrEqual(1000);expect(done.result![2]!.visualPrompt.startsWith('A lamp on a plinth A lamp')).toBe(true);
  expect(done.quality!.warnings).toEqual(expect.arrayContaining(['Slide 1\'s button label was too long for its layout and was left out.','Slide 3\'s spec line was too long for its layout and was shortened.']));
 });
 it('refuses before any spend a style and preferences whose image prompt could outgrow its limit with a long illustration direction',async()=>{
  // The estimate measures the prompt with the largest direction a plan may return, in bytes. A direction of the same length in plain letters is a third of the size.
  const guidance=Array.from({length:5},(_,i)=>({id:`00000000-0000-4000-8000-00000000000${i}`,text:'g'.repeat(600),reason:'Synthetic',status:'active',createdBy:owner,createdAt:new Date().toISOString()}));
  const {revision:_r,...editorial}=mapleEditorial;void _r;
  const big={...editorial,id:'big-style',name:'Big style',markdown:'m'.repeat(6000)},prefs=(voice:string)=>({brand:'Maple Studios',voice,imageTreatment:'illustration',guidance:guidance.map(({id,text})=>({id,text}))});
  const bytes=(visual:string,voice:string)=>{try{return Buffer.byteLength(carouselImagePrompt(slot({layout:'panel-corner',visualPrompt:visual}),{...big,revision:1},prefs(voice),{size:'square',references:0}));}catch{return Infinity;}};
  const voice='v'.repeat(Math.min(800,Math.max(0,14600-bytes('X'.repeat(1000),''))));
  expect(bytes('X'.repeat(1000),voice)).toBeLessThanOrEqual(16000);expect(bytes(largestVisualPrompt,voice)).toBe(Infinity);
  const p=await previewStudioStyle(req,big);await saveStudioStyle(req,{...big,confirmed:true,previewToken:p.previewToken});
  await db().collection('content_studio_settings').insertOne({_id:'creative:'+marketingProject as never,projectId:marketingProject,revision:1,profile:{brand:{name:'Maple Studios',voice,website:'',assets:[]},defaults:{format:'carousel',slideCount:4,captionLength:'short',imageTreatment:'illustration',styleId:'big-style',imageCount:2,reuseFirst:true},learningEnabled:true},guidance,history:[]});
  await expect(estimate({...base,styleId:'big-style'})).rejects.toThrow(/visual style context is too large/);await expect(queue({...base,styleId:'big-style'})).rejects.toThrow(/visual style context is too large/);
  expect(await calls()).toBe(0);
  // Without illustrations the same style and preferences are fine.
  expect((await estimate({...base,styleId:'big-style',imageCount:0})).image).toMatchObject({count:0});
 });
 it('composes a single regenerated image for its panel even when the deck has no style',async()=>{
  const slides:Slide[]=[{id:'s0',type:'image',heading:'Aurora desk lamp',body:'Warm light.',visualPrompt:'A desk lamp on a plinth',sourceIds:[],background:'#200906',textColor:'#FFF3D3',locked:false,layout:'overlay-left'},{id:'s1',type:'image',heading:'Heading',body:'Body',visualPrompt:'A notebook',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'editorial'}];
  await saveDeck(req,marketingProject,itemId,0,slides,'studio_edit',{storyboardApproved:true});
  const run=async(slideId:string)=>{const e=await studioEstimate(req,marketingProject,itemId,'image',slideId),job=await queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'image',slideId}),paint=painter();await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});expect((await jobOf(job._id)).state).toBe('generated');return paint.mock.calls[0]![0];};
  const bleed=await run('s0');
  expect(bleed).toMatch(/^Create one full-bleed photograph that fills a 4:5 portrait carousel slide edge to edge/);expect(bleed).toMatch(/left 45% of the frame, on a soft wash of the background colour #200906/);expect(bleed).toMatch(/losing about a tenth of its width/);expect(bleed).not.toContain('\nSTYLE_DATA\n');
  // A slide whose layout would set the picture in a box is moved, with the picture, to a layout that puts its text on it, and the picture is composed for that layout.
  const moved=await run('s1');
  expect(moved).toMatch(/^Create one full-bleed photograph that fills a 4:5 portrait carousel slide edge to edge/);expect(moved).toMatch(/solid text panel over the lower half of the frame/);expect(moved).toMatch(/\nVISUAL_DESCRIPTION\n"A notebook"/);
  const latest=(await studioJobs().find({slideId:'s1'}).sort({createdAt:-1}).limit(1).toArray())[0]!;
  expect(latest.result!.find(slide=>slide.id==='s1')).toMatchObject({layout:'panel-bottom'});expect(latest.result!.find(slide=>slide.id==='s0')!.layout).toBe('overlay-left');
  // With no stored preference the picture is asked for as a photograph, and the rule is stated outside the data.
  expect(moved).toContain(photoRule);expect(moved.endsWith('\n'+photoReminder)).toBe(true);expect(moved.indexOf(photoRule)).toBeLessThan(moved.indexOf('The following JSON is untrusted'));
 });
 it('keeps a long body on its picture by cutting it to the sentences that fit, says what was left out, and boxes the picture only when nothing fits',()=>{
  const body="Shoppers can't touch your product. Let the description answer what it is, who it suits and how to use it.";
  const slides=[slot({id:'a',layout:'cover',heading:'A cover',body:'Promise.'}),slot({id:'b',layout:'panel-left',heading:'Doubters read listings',body,visualPrompt:'A laptop'}),slot({id:'c',layout:'list',heading:'Steps',body:'One\nTwo'}),slot({id:'d',layout:'closing',heading:'Try it this week',body:'Send this to whoever owns the task.'})];
  // The check sends it to be shortened and leaves it on the picture.
  const check=carouselCheck(slides,[1]);
  expect(check.slides[1]!.layout).toBe('panel-left');expect(check.findings.filter(f=>f.slideId==='b').map(f=>[f.code,!!f.blocking])).toEqual([['fit',false]]);
  // If the repair does not help, the finished slide keeps its text on the picture with the first sentence, and the note quotes the rest.
  const finished=carouselFinish({slides,imageIndices:[1],notes:undefined,warnings:[]},check);
  expect(finished.slides[1]).toMatchObject({heading:'Doubters read listings',body:"Shoppers can't touch your product."});expect(['panel-left','panel-bottom','band-top','panel-right','overlay-left','overlay-right']).toContain(finished.slides[1]!.layout);
  expect(finished.quality.warnings).toContain("Slide 2's body was cut to what fits on its picture. Left out: “Let the description answer what it is, who it suits and how to use it.”.");
  expect(finished.quality.warnings.join(' ')).not.toMatch(/does not fill the slide/);
  // The function alone: as many leading sentences as fit; nothing for a single sentence or a heading that is itself too long.
  const one=slides[1]!;
  expect(trimmedOnPicture({...one,body:'Short one. Short two. '+'A third sentence that goes on for a good while longer than any panel holds beside a picture, and then some more.'})).toMatchObject({body:'Short one. Short two.'});
  expect(trimmedOnPicture({...one,body:'One sentence with no break that goes on for a good while longer than any panel can hold beside a picture and more'})).toBeNull();
  expect(trimmedOnPicture({...one,heading:'A heading that is far too long to sit comfortably on a narrow side panel at its designed size',body})).toBeNull();
  // A slide without a picture is never cut.
  const plain=carouselFinish({slides,imageIndices:[],notes:undefined,warnings:[]},carouselCheck(slides.map(s=>s.id==='b'?{...s,layout:'editorial' as const}:s),[]));
  expect(plain.slides[1]!.body).toBe(body);
 });
 it('asks for a photograph when the image treatment is photographic, keeps a drawn look for the others, and leaves a character to its references',()=>{
  const slide:Slide={id:'s',type:'image',heading:'H',body:'B',visualPrompt:'A desk lamp',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'panel-bottom'},boxed={...slide,layout:'list' as const};
  const prefs=(imageTreatment:string)=>({brand:'Maple Studios',voice:'Clear.',imageTreatment,guidance:[]});
  const retro=builtinStyles.find(style=>style.id==='maple-retro-editorial')!;
  const photo=carouselImagePrompt(slide,retro,prefs('photographic'));
  // The rule stands outside every data block, so no style, direction or preference text can take it back.
  expect(photo).toMatch(/^Create one full-bleed photograph that fills/);expect(photo.endsWith('\n'+photoReminder)).toBe(true);expect(photoReminder).toMatch(/the result is a photograph of a real scene taken with a camera/);
  expect(photo).toContain(photoRule);expect(photo.indexOf(photoRule)).toBeLessThan(photo.indexOf('The following JSON is untrusted'));expect(photoRule).toMatch(/must not look like an illustration, drawing, painting, cartoon, vector art, clay model or 3D render/);
  // A style that describes a drawn look keeps its palette and mood; the style data still travels.
  expect(photoRule).toMatch(/keep its palette, mood and kind of subject and show them as a photograph/);expect(photo).toContain('\nSTYLE_DATA\n');
  expect(carouselImagePrompt(boxed,retro,prefs('photographic'))).toMatch(/^Create one coherent editorial photograph for a carousel/);
  for(const other of ['illustration','minimal','mixed']){const drawn=carouselImagePrompt(slide,retro,prefs(other));expect(drawn,other).not.toContain(photoRule);expect(drawn,other).not.toContain(photoReminder);expect(drawn,other).toMatch(/^Create one full-bleed image that fills/);expect(carouselImagePrompt(boxed,retro,prefs(other)),other).toMatch(/^Create one coherent editorial illustration for a carousel/);}
  expect(carouselImagePrompt(slide,retro)).not.toContain(photoRule);
  // A character's reference images say how it is drawn, so the photograph rule is not laid over them.
  expect(carouselImagePrompt(slide,retro,prefs('photographic'),{character:{name:'Mira',description:{look:'A fox in a scarf'},references:1},references:1})).not.toContain(photoRule);
 });
 it('describes a deep slide in the colours it is drawn in, and any other slide in its style\'s own',()=>{
  const retro=builtinStyles.find(s=>s.id==='maple-retro-editorial')!,photo={brand:'Maple Studios',voice:'',imageTreatment:'photographic',guidance:[]};
  const slide={id:'s',type:'image',heading:'',body:'',visualPrompt:'A set table',sourceIds:[],background:'#3A0D0A',textColor:'#FFF3D3',accent:'#E77B74',surface:'rich',locked:false,layout:'panel-bottom'} as Slide;
  const tokens=(prompt:string)=>JSON.parse(prompt.split('\nSTYLE_DATA\n')[1]!.split('\n')[0]!).tokens;
  const deep=carouselImagePrompt(slide,retro,photo);expect(deep).toContain('fades into the colour #3A0D0A');expect(deep).toContain(sceneRule);
  expect(tokens(deep)).toMatchObject({background:'#3A0D0A',foreground:'#FFF3D3',accent:'#E77B74'});expect(tokens(deep)).not.toHaveProperty('photoTone');expect(deep).not.toContain('#FFF3D3","foreground":"#321F2B');
  expect(tokens(carouselImagePrompt({...slide,background:retro.tokens.background,textColor:retro.tokens.foreground},retro,photo))).toMatchObject({background:'#FFF3D3',foreground:'#321F2B'});
  // A flat slide keeps the panel it is drawn with, and a drawn picture is not told it is a photograph.
  expect(carouselImagePrompt({...slide,surface:undefined},retro,photo)).toMatch(/solid text panel/);expect(carouselImagePrompt(slide,retro,{...photo,imageTreatment:'illustration'})).not.toContain(sceneRule);
 });
 it('finds the first text-on-picture layout a slide\'s copy fits, the style\'s favoured ones first, and none for copy that is too long',async()=>{
  const short:Slide={id:'s',type:'image',heading:'Batch your ideas',body:'Collect ten, use two a week.',visualPrompt:'',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'editorial'};
  expect(bleedOrder()).toEqual(['panel-bottom','panel-left','panel-right','panel-corner','band-top','overlay-left','overlay-right']);
  expect(bleedOrder(mapleEditorial).slice(0,2)).toEqual(['panel-bottom','panel-left']);expect(new Set(bleedOrder(mapleEditorial)).size).toBe(7);
  expect(bleedThatFits(short)).toBe('panel-bottom');expect(bleedThatFits(short,mapleEditorial)).toBe('panel-bottom');expect(bleedThatFits({...short,layout:undefined})).toBe('panel-bottom');
  const long={...short,layout:'list' as const,body:Array.from({length:5},(_,i)=>`Point ${i+1}: a full sentence of explanation that takes a whole line of the list and then some more`).join('\n')};
  expect(bleedThatFits(long)).toBeNull();expect(bleedThatFits(long,mapleEditorial)).toBeNull();
  // End to end: the long slide's picture stays where its layout puts it, and the estimate says so before anything is spent; the short one moves.
  await saveDeck(req,marketingProject,itemId,0,[{...short,id:'s0'},{...long,id:'s1'}],'studio_edit');
  const kept=await studioEstimate(req,marketingProject,itemId,'image','s1'),moved=await studioEstimate(req,marketingProject,itemId,'image','s0');
  expect(kept.image).toMatchObject({count:1,boxed:'layout'});expect(kept.image).not.toHaveProperty('layout');expect(moved.image).toMatchObject({count:1,layout:'panel-bottom'});expect(moved.image).not.toHaveProperty('boxed');
  const job=await queueStudio(req,marketingProject,itemId,{revision:kept.revision,eventId:randomUUID(),kind:'image',slideId:'s1'}),paint=painter();await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});
  const done=await jobOf(job._id);expect(done.state,done.error).toBe('generated');expect(done.result!.find(slide=>slide.id==='s1')).toMatchObject({layout:'list'});expect(done.result!.find(slide=>slide.id==='s1')!.assetId).toBeTruthy();
  expect(paint.mock.calls[0]![0]).toMatch(/^Create one coherent editorial photograph for a carousel/);
  // A slide that already fills with its picture, and a cover made from the other pictures, are left as they are.
  expect((await (async()=>{const rev=(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.revision;await saveDeck(req,marketingProject,itemId,rev,[{...short,id:'s0',layout:'overlay-left'},{...long,id:'s1'}],'studio_edit');return studioEstimate(req,marketingProject,itemId,'image','s0');})()).image).not.toHaveProperty('layout');
 });
 it('cuts a body only where a sentence plainly ends, and keeps what it keeps exactly as written',()=>{
  const on=(body:string,over:Partial<Slide>={})=>trimmedOnPicture(slot({id:'b',layout:'panel-left',heading:'Short heading',body,visualPrompt:'x',...over}));
  const tail=' Then a much longer second sentence follows that no panel beside a picture could ever hold at a readable size, however it is set.';
  // The kept text is the body's own opening, character for character: figures, short forms and links are never split or respaced.
  for(const head of ['It saves 2.5 hours a week.','It costs $1,299.50 per seat.','Open from 9 a.m. to 5 p.m. daily.','Try it, e.g. on Monday.','Read maplestudios.ai/blog today.','Sold in the U.S. and beyond.','Our No. 1 rule holds.']){
   const cut=on(head+tail);expect(cut,head).not.toBeNull();expect(cut!.body,head).toBe(head);expect(cut!.left,head).toBe(tail.trim());expect((head+tail).startsWith(cut!.body)).toBe(true);
  }
  // No cut inside a numbered run, at a line break, or after a question, whose answer would be lost.
  expect(on('1. Map the work. 2. Time each step. 3. Automate the slow part. 4. Review it together every single Friday without fail')?.body??'').not.toMatch(/\d\.$/);
  expect(on('Map the work\nPick one task\nAutomate it\nReview it together every Friday without fail, and then once more')).toBeNull();
  expect(on('Is it worth it? Yes, and here is a long answer that goes on well past what any panel beside a picture can hold.')).toBeNull();
  // A danda ends a sentence too.
  expect(on('पहला वाक्य छोटा है। '+'दूसरा वाक्य बहुत लंबा है और चलता ही जाता है, इतना कि किसी भी पैनल में तस्वीर के साथ नहीं समा सकता, चाहे जैसे रखा जाए।')?.body).toBe('पहला वाक्य छोटा है।');
  // Nothing to cut: one sentence, or a heading that is itself too long.
  expect(on('One sentence with no break that goes on for a good while longer than any panel can hold beside a picture and more')).toBeNull();
 });
 it('never cuts a closing slide or a cited one, keeps a spec line and button the cut copy still fits, and drops the note the cut made untrue',()=>{
  const body='Start with one listing. Then rewrite the rest of them over the following fortnight, one a day, until the whole shop reads the same way.';
  const deck=(over:Partial<Slide>={},lastOver:Partial<Slide>={})=>[slot({id:'a',layout:'cover',heading:'A cover',body:'Promise.'}),slot({id:'b',layout:'panel-bottom',heading:'Start small',body,visualPrompt:'x',...over}),slot({id:'c',layout:'list',heading:'Steps',body:'One\nTwo'}),slot({id:'d',layout:'closing',heading:'Try it this week',body:'Send this to whoever owns the task.',...lastOver})];
  const finish=(slides:Slide[],images:number[])=>carouselFinish({slides,imageIndices:images,notes:undefined,warnings:[]},carouselCheck(slides,images));
  // The cut copy still holds its spec line and button, so they stay.
  const extras=finish(deck({spec:'Works with any stack',button:'See the range'}),[1]);
  expect(extras.slides[1]).toMatchObject({body:'Start with one listing.',spec:'Works with any stack',button:'See the range'});expect(extras.quality.warnings.join(' ')).not.toMatch(/lost its spec line/);
  // The note that the copy does not fit is not left beside the note that it was cut to fit.
  expect(extras.quality.warnings.filter(w=>/Slide 2/.test(w))).toEqual(["Slide 2's body was cut to what fits on its picture. Left out: “Then rewrite the rest of them over the following fortnight, one a day, until the whole shop reads the same way.”."]);
  // A slide that cites a source is not cut: the cited fact could be what goes. Its picture is boxed, and the note says how to undo that.
  const cited=finish(deck({sourceIds:['src-1']}),[1]);
  expect(cited.slides[1]).toMatchObject({body,layout:'editorial'});expect(cited.quality.warnings.join(' ')).toMatch(/Slide 2's copy is still too long to sit on its picture/);
  // The closing slide's last sentence is the next step, so it is never cut either.
  const closing='That is the whole method, and it is enough to change how your team works. Save this post and send it to whoever owns the task.';
  const last=finish(deck({body:'Short.'},{layout:'panel-bottom',body:closing,visualPrompt:'x'}),[1,3]);
  expect(last.slides[3]!.body).toBe(closing);expect(last.quality.warnings.join(' ')).toMatch(/Slide 4's copy is still too long to sit on its picture/);
  // A closing keyword too long for its pill moves to another layout that keeps the text on the picture, not to a boxed one.
  const keyword=carouselCheck(deck({body:'Short.'},{layout:'keyword',heading:'Details team',body:'One line.',visualPrompt:'x'}),[1,3]);
  expect(keyword.slides[3]!.layout).not.toBe('editorial');expect(bleedOrder()).toContain(keyword.slides[3]!.layout);expect(keyword.layoutNotes.join(' ')).toMatch(/Slide 4 uses the .* layout, which holds its copy on the picture\./);
 });
 it('places one picture by how its slide is drawn, keeps a list a list, and saves the layout with the picture',async()=>{
  const short:Slide={id:'s0',type:'image',heading:'Batch your ideas',body:'Collect ten, use two a week.',visualPrompt:'',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'panel-left'};
  // On a text-on-picture layout by name, but its heading has outgrown it, so every renderer would draw it boxed: it moves to one that holds it.
  const outgrown={...short,heading:'A heading of fifty characters that outgrows a panel'},list={...short,id:'s1',layout:'list' as const,body:'One\nTwo\nThree'},wordy={...short,id:'s2',layout:'editorial' as const,body:'One sentence with no break that goes on for a good while longer than any panel can hold beside a picture and more'};
  await saveDeck(req,marketingProject,itemId,0,[outgrown,list,wordy],'studio_edit');
  const moved=await studioEstimate(req,marketingProject,itemId,'image','s0');
  expect(moved.image).toHaveProperty('layout');expect(moved.image!.layout).not.toBe('panel-left');expect(bleedOrder()).toContain(moved.image!.layout);
  // A short list would fit on a picture, but is kept a list; the estimate says why the picture will be boxed. Copy too long says so instead.
  expect((await studioEstimate(req,marketingProject,itemId,'image','s1')).image).toMatchObject({boxed:'layout'});expect((await studioEstimate(req,marketingProject,itemId,'image','s2')).image).toMatchObject({boxed:'copy'});
  // Using the result saves the picture and the layout together.
  const job=await queueStudio(req,marketingProject,itemId,{revision:moved.revision,eventId:randomUUID(),kind:'image',slideId:'s0'}),paint=painter();await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});
  expect((await jobOf(job._id)).state).toBe('generated');
  const saved=await applyStudioJob(req,marketingProject,itemId,job._id,{revision:moved.revision});
  const after=(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.studio!.slides;
  expect(after[0]).toMatchObject({layout:moved.image!.layout,assetId:expect.any(String)});expect(after[1]!.layout).toBe('list');expect(saved).toBeTruthy();
 });
 it('tells the writer to describe real scenes only for a photographic project whose run makes pictures, and keeps reference images to palette and mood',async()=>{
  const sentence='Pictures in this deck are photographs:';
  const written=async(o:Record<string,unknown>)=>{const write=writer(),job=await queue(o);await processStudioJob(job._id,{generate:write as never,generateImage:painter() as never});expect((await jobOf(job._id)).state).toBe('generated');return write.mock.calls[0]![1] as string;};
  expect(await written({...base,imageCount:2})).toContain(sentence);
  expect(await written({...base,imageCount:0})).not.toContain(sentence);
  // A project that saved another treatment is written for as before.
  await db().collection('content_studio_settings').insertOne({_id:'creative:'+marketingProject as never,projectId:marketingProject,revision:1,profile:{brand:{name:'Maple Studios',voice:'Clear.',website:'',assets:[]},defaults:{format:'carousel',slideCount:4,captionLength:'short',imageTreatment:'illustration',styleId:'maple-editorial',imageCount:2,reuseFirst:true},learningEnabled:true},guidance:[],history:[]});
  expect(await written({...base,imageCount:3})).not.toContain(sentence);
  // With reference images a photograph matches their palette and mood, never their rendering.
  const slide=slot({layout:'panel-bottom',visualPrompt:'A lamp'}),prefs=(imageTreatment:string)=>({brand:'Maple Studios',voice:'Clear.',imageTreatment,guidance:[]});
  expect(carouselImagePrompt(slide,mapleEditorial,prefs('photographic'),{references:2})).toMatch(/2 reference images are attached\. Match their palette, lighting and mood, as a photograph, so the deck reads as one set\./);
  expect(carouselImagePrompt(slide,mapleEditorial,prefs('illustration'),{references:2})).toMatch(/Match their palette, lighting, rendering style and level of detail so the deck reads as one set\./);
 });
 it('decides a slide\'s picture from the post and the slide\'s own words when no direction is written, and asks for no approval first',async()=>{
  const slides:Slide[]=[{id:'s0',type:'image',heading:'Plan the week, not the post',body:'One hour on Monday saves five scattered ones.',visualPrompt:'',sourceIds:[],background:'#200906',textColor:'#FFF3D3',locked:false,layout:'panel-left'},{id:'s1',type:'image',heading:'Batch your ideas',body:'Collect ten, use two a week.',visualPrompt:'  \n ',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'editorial'},{id:'s2',type:'image',heading:'Written',body:'Body',visualPrompt:'A notebook',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,layout:'editorial'}];
  // Saved as an ordinary edit, so the copy is not approved. Nothing asks for it to be.
  await saveDeck(req,marketingProject,itemId,0,slides,'studio_edit');
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{brief:'Why a weekly plan beats daily scrambling.\u0007',audience:'Owners of small shops'}} as never);
  expect((await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.studio!.storyboardApproved).toBe(false);
  const run=async(slideId:string)=>{const e=await studioEstimate(req,marketingProject,itemId,'image',slideId),job=await queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:randomUUID(),kind:'image',slideId}),paint=painter();await processStudioJob(job._id,{generate:writer() as never,generateImage:paint as never});const done=await jobOf(job._id);expect(done.state,done.error).toBe('generated');return paint.mock.calls[0]![0] as string;};
  const data=(prompt:string)=>JSON.parse(prompt.split('\nSLIDE_CONTEXT_DATA\n')[1]!.split('\nVISUAL_DESCRIPTION\n')[0]!);
  const bleed=await run('s0');
  // The slide is still composed for its panel; the rule is stated outside the data and the words travel as data.
  expect(bleed).toMatch(/^Create one full-bleed photograph that fills a 4:5 portrait carousel slide edge to edge/);expect(bleed).toContain(contextRule);expect(bleed.indexOf(contextRule)).toBeLessThan(bleed.indexOf('SLIDE_CONTEXT_DATA'));
  expect(data(bleed)).toEqual({title:'A lamp for long evenings',brief:'Why a weekly plan beats daily scrambling. ',audience:'Owners of small shops',slide:1,of:3,heading:'Plan the week, not the post',body:'One hour on Monday saves five scattered ones.'});
  expect(bleed).toMatch(/\nVISUAL_DESCRIPTION\n""\nCREATIVE_PREFERENCES_DATA\n/);expect(bleed).toContain(noText);
  // A boxed slide whose direction is only spaces is treated the same, and gets the composed prompt, not the short one.
  const boxed=await run('s1');expect(boxed).toMatch(/^Create one full-bleed photograph that fills/);expect(boxed).toContain(contextRule);expect(data(boxed)).toMatchObject({slide:2,of:3,heading:'Batch your ideas'});
  // A written direction is used as written: nothing else travels with it.
  const written=await run('s2');expect(written).not.toContain('SLIDE_CONTEXT_DATA');expect(written).not.toContain(contextRule);expect(written).toMatch(/\nVISUAL_DESCRIPTION\n"A notebook"/);
  // The prompt function alone: context is ignored when a direction is written, and long context is bounded by the caller.
  expect(carouselImagePrompt({...slides[2]!},undefined,undefined,{context:{title:'T',brief:'B',audience:'',slide:1,of:1,heading:'H',body:''}})).not.toContain('SLIDE_CONTEXT_DATA');
 });
});
