import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {studioEstimate,queueStudio,processStudioJob,studioJobs} from '../modules/content/studio-jobs.js';
import {slidesSchema,slideSchema,type Slide,type StudioItem} from '../modules/content/studio.js';
import {carouselSlots,collageCover,illustrationSlots,carouselStructure,carouselDraft,carouselCheck,carouselFinish,carouselImagePrompt,carouselRepairPrompt,applyCarouselRepair,promptCheckLayouts,type CarouselOptions,type Finding} from '../modules/content/studio-carousel.js';
import {previewStudioStyle,saveStudioStyle,styleInput,mapleEditorial,type StyleProfile} from '../modules/content/studio-styles.js';
import {builtinStyles} from '../modules/content/studio-style-library.js';
import {carouselDeckPdf} from '../modules/content/carousel-deck-pdf.js';
import {mapCanvaReturn} from '../modules/content/canva-return.js';
import {readPptx} from '../modules/content/pptx-read.js';
import {collageSources,collageState,deepTone,layoutIds,panelShade} from '../../../shared/carousel-layout.mjs';
import type {PolicyRequest} from '../modules/access/policy.js';
import {pptxFile,boxesFrom} from './pptx-fixture.js';

/**
 * The collage cover and the closing keyword: what a run decides before it spends, what the deck file carries,
 * and that text brought back from a design tool still finds its field. Every provider call is a stand-in.
 */
const owner='100000000000000000000001';
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const png=readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url));
const {revision:_revision,...editorial}=mapleEditorial;void _revision;
// A style that opens on the collage cover. No built-in style favours it yet; an owner's style can.
const house={...editorial,id:'house-collage',name:'House collage',pack:{summary:'Opens on a collage of the deck',art:{framing:'One subject',lighting:'Soft light',motifs:'Paper',avoid:'Clutter'},layouts:['collage','panel-left','list','keyword','cta'],references:[]}};
const favours={...mapleEditorial,...house,revision:1} as StyleProfile;
const slot=(over:Partial<Slide>={}):Slide=>({id:'s',type:'image',heading:'',body:'',visualPrompt:'',sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:false,...over});
const options=(over:Partial<CarouselOptions>={}):CarouselOptions=>({slideCount:5,imageCount:2,styleId:'house-collage',imageSize:'square',imageQuality:'low',...over});
const asset=(n:number)=>'a0000000000000000000000'+n;
let itemId:string;
const stored=async()=>(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)})) as unknown as StudioItem;
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 vi.stubEnv('ANTHROPIC_API_KEY','unit-test');vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'}]);
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Maple editorial brief',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 itemId=(await items().insertOne(createItem(marketingProject,{title:'Small rooms that feel bigger',format:'carousel',channels:['instagram']},owner))).insertedId.toHexString();
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('a run decides on a collage cover before it writes or spends',()=>{
 it('opens on a collage only when the style favours it, the first slot is free and the other slides will hold two pictures',()=>{
  const five=Array.from({length:5},(_,i)=>slot({id:'s'+i}));
  expect(collageCover(five,2,favours)).toBe(true);
  // One illustration is not a collage, and neither is a style that does not favour the layout, or no style at all.
  expect(collageCover(five,1,favours)).toBe(false);expect(collageCover(five,0,favours)).toBe(false);
  expect(collageCover(five,4,mapleEditorial)).toBe(false);expect(collageCover(five,4)).toBe(false);
  for(const style of builtinStyles)expect(collageCover(five,4,style),style.id).toBe(false);
  // Pictures the other slides already carry count, each image once; a video does not.
  const kept=[slot({id:'s0'}),slot({id:'s1',assetId:asset(1)}),slot({id:'s2',assetId:asset(2),locked:true}),slot({id:'s3'})];
  expect(collageCover(kept,0,favours)).toBe(true);
  expect(collageCover([slot({id:'s0'}),slot({id:'s1',assetId:asset(1)}),slot({id:'s2',assetId:asset(1)}),slot({id:'s3',locked:true})],0,favours)).toBe(false);
  expect(collageCover([slot({id:'s0'}),slot({id:'s1',assetId:asset(1)}),slot({id:'s2',type:'video',assetId:asset(2)}),slot({id:'s3',locked:true})],0,favours)).toBe(false);
  // One kept picture and one new illustration make two.
  expect(collageCover([slot({id:'s0'}),slot({id:'s1',assetId:asset(1)}),slot({id:'s2'})],1,favours)).toBe(true);
  // A cover that is protected, or keeps an image of its own, stays what it is.
  expect(collageCover([slot({id:'s0',locked:true}),...five.slice(1)],3,favours)).toBe(false);
  expect(collageCover([slot({id:'s0',assetId:asset(9)}),...five.slice(1)],3,favours)).toBe(false);
  // New illustrations only count where there is a free slide to put them.
  expect(collageCover([slot({id:'s0'}),slot({id:'s1',locked:true}),slot({id:'s2'})],3,favours)).toBe(false);
 });
 it('does not count the collage cover as an empty slide: illustrations go to the other slides, and the count is refused when they do not fit',async()=>{
  const item=await stored();
  const slots=carouselSlots(item,options(),favours);
  expect(slots[0]).toMatchObject({layout:'collage'});expect(slots[0]!.assetId).toBeUndefined();expect(slots.slice(1).every(s=>s.layout===undefined)).toBe(true);
  expect(slidesSchema.parse(slots.map(s=>({...s,heading:'x'})))).toHaveLength(5);
  // The first illustration used to land on the cover. Now none does.
  expect(illustrationSlots(slots,2)).toEqual([1,3]);expect(illustrationSlots(slots,4)).toEqual([1,2,3,4]);
  expect(illustrationSlots(carouselSlots(item,options({styleId:'maple-editorial'}),mapleEditorial),2)).toEqual([0,2]);
  // Four other slides hold four illustrations; a fifth has nowhere to go, and the refusal says why, before anything is reserved.
  expect(illustrationSlots(carouselSlots(item,options({imageCount:4}),favours),4)).toEqual([1,2,3,4]);
  expect(()=>carouselSlots(item,options({imageCount:5}),favours)).toThrow(/opens on a collage cover, which is made from the other slides' pictures and takes no illustration of its own, so this deck has room for 4 new illustrations/);
  // The same request with a style that does not favour the collage is what it always was: five slides, five illustrations.
  expect(illustrationSlots(carouselSlots(item,options({imageCount:5,styleId:'maple-editorial'}),mapleEditorial),5)).toEqual([0,1,2,3,4]);
  expect(()=>carouselSlots(item,options({imageCount:6,styleId:'maple-editorial'}),mapleEditorial)).toThrow('There are not enough empty, unprotected slides for new illustrations. Reduce the image count or remove an existing image.');
  // With one illustration there is no collage, so the cover takes it as before.
  const one=carouselSlots(item,options({imageCount:1}),favours);expect(one[0]!.layout).toBeUndefined();expect(illustrationSlots(one,1)).toEqual([0]);
 });
 it('tells the generator the cover is a collage with no illustration, and offers the keyword only where the style favours it',async()=>{
  const item=await stored(),slots=carouselSlots(item,options({imageCount:4}),favours),structure=carouselStructure(slots,options({imageCount:4}),favours);
  expect(structure.slots[0]).toMatchObject({role:'cover',layout:'collage',illustrated:false});
  expect(structure.slots[4]).toMatchObject({role:'closing',illustrated:true});expect(structure.slots[4]!.layout).toMatch(/^keyword, or one of /);expect(structure.slots[4]!.layout).not.toMatch(/closing/);for(const id of ['panel-left','panel-right','panel-corner','panel-bottom','band-top','overlay-left','overlay-right'])expect(structure.slots[4]!.layout).toContain(id);
  // A style that does not favour the keyword is not offered it: an illustrated last slot is offered the text-on-picture layouts and nothing else, for every built-in style and with no style.
  const three=Array.from({length:3},(_,i)=>slot({id:'s'+i})),before=/^one of (?:(?:panel-left|panel-right|panel-corner|panel-bottom|band-top|overlay-left|overlay-right)(?:, )?){7}$/;
  for(const style of [...builtinStyles,undefined])expect(carouselStructure(three,options({slideCount:3,imageCount:3,styleId:style?.id??'maple-editorial'}),style).slots[2]!.layout,style?.id).toMatch(before);
  expect(structure.layouts.collage).toMatch(/builds from the pictures on the other slides/);expect(structure.layouts.collage).toMatch(/leave its visualPrompt empty/);
  expect(structure.layouts.keyword).toMatch(/one keyword set very large in a pill/);expect(structure.layouts.keyword).toMatch(/must fit on one line/);
  expect(Object.keys(structure.layouts)).toEqual(layoutIds);
  const capacity=structure.layoutCapacity as Record<string,{heading:number;body:number;illustration?:string}>;
  // The keyword is one word; the collage headline holds a short line.
  expect(capacity.keyword).toMatchObject({heading:6,illustration:'required'});expect(capacity.collage!.heading).toBeGreaterThan(30);expect(capacity.collage).not.toHaveProperty('illustration');
 });
 const plan=(slots:Slide[],layouts:string[],extra:Record<number,Partial<{heading:string;body:string;visualPrompt:string}>>={})=>({slides:slots.map((s,i)=>({id:s.id,heading:'Heading '+(i+1),body:i===slots.length-1?'Send this to whoever owns the task.':'A short supporting line.',visualPrompt:'A lamp on a plinth',sourceIds:[],layout:layouts[i]!,...extra[i]}))});
 it('keeps the cover a collage whatever the plan asks for, and gives the keyword only to an illustrated last slide of a style that favours it',async()=>{
  const item=await stored(),four=options({imageCount:4}),slots=carouselSlots(item,four,favours),asked=plan(slots,['cover','panel-left','panel-right','panel-left','keyword'],{4:{heading:'GUIDE',body:'Comment the word and we will send the checklist.'}});
  const draft=carouselDraft(asked,slots,new Set(),four,favours);
  expect(draft.slides.map(s=>s.layout)).toEqual(['collage','panel-left','panel-right','panel-left','keyword']);expect(draft.imageIndices).toEqual([1,2,3,4]);expect(draft.warnings).toEqual([]);
  // The cover has no image of its own, so it keeps no illustration direction, whatever the plan wrote for it; the others keep theirs.
  expect(draft.slides.map(s=>s.visualPrompt)).toEqual(['','A lamp on a plinth','A lamp on a plinth','A lamp on a plinth','A lamp on a plinth']);
  // The same plan for a style that does not favour the keyword: an illustrated last slide keeps its picture full-bleed, on one of the style's text-on-picture layouts.
  const every=options({imageCount:5,styleId:'maple-editorial'}),plainSlots=carouselSlots(item,every,mapleEditorial);
  for(const [style,layout] of [[mapleEditorial,'panel-bottom'],[undefined,'panel-bottom']] as const)expect(carouselDraft(plan(plainSlots,['cover','panel-left','panel-right','panel-left','keyword']),plainSlots,new Set(),every,style).slides[4]!.layout).toBe(layout);
  const finished=carouselFinish(draft,carouselCheck(draft.slides,draft.imageIndices));
  expect(finished.slides[0]).toMatchObject({layout:'collage',heading:'Heading 1'});expect(finished.slides[0]!.assetId).toBeUndefined();expect(finished.slides[4]).toMatchObject({layout:'keyword',heading:'GUIDE'});
  // A keyword asked for a last slide without an image is the closing call; one asked for in the middle is moved, with a note.
  const two=options(),some=carouselSlots(item,two,favours),moved=carouselDraft(plan(some,['collage','keyword','collage','list','keyword']),some,new Set(),two,favours);
  expect(moved.imageIndices).toEqual([1,3]);expect(moved.slides.map(s=>s.layout)).toEqual(['collage','panel-left','headline','panel-left','cta']);
  expect(moved.warnings).toEqual(['Slide 2 carries a picture, which fills the slide, so its text is set on the picture with the panel-left layout instead of the keyword layout.','Slide 3 asked for the collage cover, which opens a deck, so it uses the headline layout.','Slide 4 carries a picture, which fills the slide, so its text is set on the picture with the panel-left layout instead of the list layout.']);
  // A collage asked for where the run did not decide on one is an opening headline; an illustrated cover stays a cover.
  const plain=options({styleId:'maple-editorial',imageCount:0}),none=carouselSlots(item,plain,mapleEditorial);
  expect(carouselDraft(plan(none,['collage','list','list','list','cta']),none,new Set(),plain).slides[0]!.layout).toBe('headline');
  const lit=options({styleId:'maple-editorial',imageCount:1}),first=carouselSlots(item,lit,mapleEditorial);
  // An illustrated cover that asked for a collage the run cannot give keeps its picture full-bleed.
  expect(carouselDraft(plan(first,['collage','list','list','list','cta']),first,new Set(),lit).slides[0]!.layout).toBe('panel-bottom');
 });
 it('does not let the repair pass move a slide onto the collage cover, the closing keyword or the closing call',async()=>{
  const item=await stored(),four=options({imageCount:4}),slots=carouselSlots(item,four,favours);
  const draft=carouselDraft(plan(slots,['cover','panel-left','panel-right','panel-left','keyword'],{4:{heading:'GUIDE'}}),slots,new Set(),four,favours);
  const problem=(n:number):Finding=>({code:'heading_long',slideId:draft.slides[n]!.id,position:n+1,message:'Too long.',fix:'Shorten it.'});
  // The repair request does not offer the three layouts that belong to one position.
  const repair=carouselRepairPrompt(draft.slides,[problem(1),problem(2)],{brand:{name:'Maple',voice:''},imageIndices:draft.imageIndices})!,offered=/"layout":"([^"]+)"/.exec(repair.prompt)![1]!.split('|');
  expect(offered).toEqual(layoutIds.filter(layout=>!['collage','keyword','cta'].includes(layout)));expect(offered).toContain('panel-bottom');
  // And a reply that asks for one anyway changes the copy but not the layout, so an illustrated slide keeps showing its picture.
  for(const layout of ['collage','keyword','cta']){
   const applied=applyCarouselRepair({slides:[{id:draft.slides[1]!.id,heading:'Shorter',body:'Fixed.',layout},{id:draft.slides[2]!.id,heading:'Also shorter',body:'Fixed.',layout:'panel-bottom'}]},draft.slides,repair.targets);
   expect(applied.changed).toEqual([draft.slides[1]!.id,draft.slides[2]!.id]);
   expect(applied.slides[1]).toMatchObject({heading:'Shorter',layout:'panel-left'});expect(applied.slides[2]).toMatchObject({heading:'Also shorter',layout:'panel-bottom'});
   expect(applied.slides.map(s=>s.layout)).toEqual(['collage','panel-left','panel-bottom','panel-left','keyword']);
  }
 });
 it('composes the closing keyword\'s image for its pill and panel, and checks that prompt\'s size before any spend',()=>{
  const prompt=carouselImagePrompt(slot({layout:'keyword',visualPrompt:'A reading chair by a window'}),favours,undefined,{size:'portrait'});
  expect(prompt).toMatch(/full-bleed image/);expect(prompt).toMatch(/one very large keyword pill across the frame a little below its middle/);expect(prompt).toMatch(/place the whole subject inside the upper half of the frame/);expect(prompt).toMatch(/Render no words/);
  expect(promptCheckLayouts).toContain('keyword');
  // A collage cover never has an image prompt of its own to compose.
  expect(carouselImagePrompt(slot({layout:'collage',visualPrompt:'x'}),favours)).toMatch(/^Create one coherent editorial illustration/);
 });
});

describe('a run that opens on a collage cover, end to end',()=>{
 type Row={id:string;heading:string;body:string;visualPrompt:string;sourceIds:string[];layout:string};
 const writer=()=>vi.fn(async(_provider:unknown,prompt:string)=>{
  const data=JSON.parse(prompt.split('INPUT_DATA\n')[1]!),slots=data.structure.slots as {illustrated?:boolean;layout?:string}[];
  // The stand-in ignores the layout it was told to use for the cover, as a model may: the run still decides.
  const rows:Row[]=data.slides.map((s:{id:string},i:number,all:unknown[])=>({id:s.id,heading:['Small rooms, bigger','Start with light','Clear the floor','One large rug','SAVE'][i]!,body:i===all.length-1?'Save this for your next weekend.':'A short supporting line.',visualPrompt:slots[i]!.illustrated?'A bright small living room':'',sourceIds:[],layout:i===0?'cover':i===all.length-1?(slots[i]!.illustrated?'keyword':'cta'):slots[i]!.illustrated?'panel-left':'list'}));
  return {output:{slides:rows},model:'test',usage:{input_tokens:10,output_tokens:10},costMicros:100};
 });
 const painter=()=>vi.fn(async()=>({bytes:png,costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'}));
 async function style(){const preview=await previewStudioStyle(req,house);await saveStudioStyle(req,{...house,confirmed:true,previewToken:preview.previewToken});}
 const estimate=(o:Record<string,unknown>)=>studioEstimate(req,marketingProject,itemId,'carousel',undefined,o as Partial<CarouselOptions>);
 it('estimates, holds and generates only the illustrations the other slides take, and leaves the cover without one',async()=>{
  await style();
  const o={slideCount:5,imageCount:4,styleId:'house-collage'},quote=await estimate(o);
  // The estimate says the cover is a collage, and counts and holds exactly the four illustrations asked for.
  expect(quote).toMatchObject({collageCover:true,imageCount:4,image:{count:4,holdMicros:300000,totalHoldMicros:1200000}});
  const plain=await estimate({slideCount:5,imageCount:4,styleId:'maple-editorial'});
  expect(plain).not.toHaveProperty('collageCover');expect(quote.reservationMicros!-plain.reservationMicros!).toBeLessThan(50000);
  // One more illustration than the other slides hold is refused at the estimate, with nothing reserved or sent.
  await expect(estimate({slideCount:5,imageCount:5,styleId:'house-collage'})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/room for 4 new illustrations/)});
  expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
  const write=writer(),paint=painter(),job=await queueStudio(req,marketingProject,itemId,{revision:quote.revision,eventId:randomUUID(),kind:'carousel',options:o,contextToken:quote.contextToken});
  await processStudioJob(job._id,{generate:write as never,generateImage:paint as never});
  const done=(await studioJobs().findOne({_id:job._id}))!;expect(done.state,done.error).toBe('generated');
  expect(done.result!.map(s=>s.layout)).toEqual(['collage','panel-left','panel-left','panel-left','keyword']);
  // Four images were asked for and paid for, none for the cover, and the cover stores nothing about its pictures.
  expect(paint).toHaveBeenCalledTimes(4);expect(done.result![0]!.assetId).toBeUndefined();expect(done.result!.slice(1).every(s=>!!s.assetId)).toBe(true);
  expect(Object.keys(done.result![0]!).sort()).toEqual(Object.keys(done.result![1]!).filter(key=>key!=='assetId').sort());
  expect(collageState(done.result!,0)).toMatchObject({mode:'collage',sources:done.result!.slice(1).map((s,i)=>({slide:i+1,assetId:s.assetId}))});
  // The writing request was told: the first slot is a collage with no illustration, and the last may close on the keyword.
  const sentSlots=JSON.parse((write.mock.calls[0]![1] as string).split('INPUT_DATA\n')[1]!).structure.slots;
  expect(sentSlots[0]).toMatchObject({layout:'collage',illustrated:false});expect(sentSlots[4].layout).toMatch(/^keyword, or one of/);
  // The closing image was composed for the pill.
  expect((paint.mock.calls as unknown as [string][]).at(-1)![0]).toMatch(/text over the lower half of the picture/);
 });
});

describe('no image is sold for a slide that would not show it',()=>{
 const tokens={type:'image' as const,visualPrompt:'A bright small living room',background:'#F5E8EC',textColor:'#321F2B',locked:false,sourceIds:[] as string[]};
 const deck=(pictures:number):Slide[]=>[
  {...tokens,id:'cover',layout:'collage',heading:'Small rooms that feel bigger',body:'Five changes.'},
  {...tokens,id:'one',layout:'panel-left',heading:'Start with light',body:'Open up.',...(pictures>0?{assetId:asset(1)}:{})},
  {...tokens,id:'two',layout:'panel-left',heading:'One large rug',body:'It joins the room.',...(pictures>1?{assetId:asset(2)}:{})},
  {...tokens,id:'three',layout:'list',heading:'Three checks',body:'Measure\nClear\nChoose'},
 ];
 const save=(slides:Slide[])=>items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{studio:{slides,updatedAt:new Date().toISOString(),updatedBy:owner,storyboardApproved:true}}} as never);
 const refusal=/This cover is made from the pictures on the other slides, so an image of its own would not be shown\. Generate an image for another slide, or choose a different layout for this one first\./;
 it('refuses a single image for a collage cover that has its pictures, at the estimate and at the queue, with nothing reserved',async()=>{
  await save(deck(2));
  await expect(studioEstimate(req,marketingProject,itemId,'image','cover')).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(refusal)});
  await expect(queueStudio(req,marketingProject,itemId,{revision:0,eventId:randomUUID(),kind:'image',slideId:'cover'})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(refusal)});
  expect(await studioJobs().countDocuments()).toBe(0);expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
  // Another slide of the same deck is not affected by the rule.
  await expect(studioEstimate(req,marketingProject,itemId,'image','three')).resolves.toMatchObject({image:{count:1}});
  // With fewer than two other pictures the cover shows its own image, so one may be made for it.
  await save(deck(1));
  await expect(studioEstimate(req,marketingProject,itemId,'image','cover')).resolves.toMatchObject({image:{count:1}});
  // A slide that is not a collage cover is never refused for this, however many pictures the deck has.
  await save(deck(2).map((slide,i)=>i?slide:{...slide,layout:'headline' as const}));
  await expect(studioEstimate(req,marketingProject,itemId,'image','cover')).resolves.toMatchObject({image:{count:1}});
 });
 it('says the run opens on a collage cover only when the run decided so, not for a protected slide that happens to use the layout',async()=>{
  const preview=await previewStudioStyle(req,house);await saveStudioStyle(req,{...house,confirmed:true,previewToken:preview.previewToken});
  const o={slideCount:4,imageCount:2,styleId:'house-collage'} as Partial<CarouselOptions>;
  expect(await studioEstimate(req,marketingProject,itemId,'carousel',undefined,o)).toMatchObject({collageCover:true});
  // A video in first place is protected, locked or not: the run leaves it alone, so it is not a collage cover of this run.
  await save([{...tokens,id:'clip',type:'video',layout:'collage',heading:'A walk through',body:'',assetId:asset(4)},...deck(0).slice(1)]);
  const quote=await studioEstimate(req,marketingProject,itemId,'carousel',undefined,o);
  expect(quote).not.toHaveProperty('collageCover');expect(quote.imageCount).toBe(2);
 });
});

describe('the deck file and text brought back from a design tool',()=>{
 const base={type:'image' as const,visualPrompt:'',background:'#FFFAF0',textColor:'#28211C',accent:'#741A14',font:'sans' as const,locked:false,sourceIds:[] as string[]};
 const deck=():Slide[]=>[
  {...base,id:'s1',layout:'collage',heading:'Small rooms that feel bigger',body:'Five changes that cost less than a weekend.',footer:'maplestudios.ai'},
  {...base,id:'s2',layout:'panel-left',heading:'Start with light',body:'Open the window wall.',assetId:asset(1)},
  {...base,id:'s3',layout:'list',heading:'Three checks first',body:'Measure the room\nClear the floor\nChoose one rug'},
  {...base,id:'s4',layout:'panel-bottom',heading:'One large rug',body:'It joins the room.',assetId:asset(2)},
  {...base,id:'s5',layout:'overlay-left',heading:'Mirrors',body:'Opposite the window.',assetId:asset(3)},
  {...base,id:'s6',layout:'keyword',heading:'SAVE',body:'Keep this for your next free weekend.',footer:'maplestudios.ai',assetId:asset(2)},
 ];
 const images=()=>new Map([[asset(1),{mime:'image/png',bytes:png}],[asset(2),{mime:'image/png',bytes:png}],[asset(3),{mime:'image/webp',bytes:Buffer.from('RIFF')}]]);
 const pictures=(bytes:Buffer)=>bytes.toString('latin1').split('/Subtype /Image').length-1;
 it('draws the collage from the other slides\' pictures, embeds each picture once, and notes one it cannot carry once',async()=>{
  const slides=deck(),file=await carouselDeckPdf({title:'Deck',slides,images:images()});
  expect(collageSources(slides,0).map(source=>source.slide)).toEqual([1,3,4]);
  // The WebP on slide 5 is a tile of the cover and the picture of its own slide: one note, and its tile stays the accent colour.
  expect(file.notes).toEqual(['Slide 5: its image was not carried over. Place it in Canva.']);
  // How many image objects one picture drawn once makes in a file (a picture with transparency is two: its colours and its mask).
  const text=(id:string):Slide=>({...base,id,layout:'list',heading:'Three checks',body:'One\nTwo'});
  const each=pictures((await carouselDeckPdf({title:'Deck',slides:[{...slides[1]!},text('t')],images:images()})).bytes);expect(each).toBeGreaterThan(0);
  // Two PNGs, drawn on five pages between them (the cover twice, their own slides, the closing slide), are in the file once each: a fixed count.
  expect(pictures(file.bytes)).toBe(2*each);
  // The same holds without a collage: one picture on two ordinary slides is one picture in the file.
  expect(pictures((await carouselDeckPdf({title:'Deck',slides:[{...slides[1]!},{...slides[1]!,id:'again'},text('t')],images:images()})).bytes)).toBe(each);
  // And the cover adds no picture data of its own: the file with a collage is barely larger than the same deck opening on a headline.
  const same=await carouselDeckPdf({title:'Deck',slides:slides.map((s,i)=>i?s:{...s,layout:'headline' as const}),images:images()});
  expect(pictures(same.bytes)).toBe(2*each);expect(file.bytes.length-same.bytes.length).toBeLessThan(png.length);
  // The cover's own text is real text, each piece with the field it came from; the closing keyword too.
  expect(file.texts[0]!.map(unit=>[unit.role,unit.part,unit.source])).toEqual([['heading',0,slides[0]!.heading],['body',0,slides[0]!.body],['footer',0,'maplestudios.ai']]);
  expect(file.texts[5]!.map(unit=>[unit.role,unit.source])).toEqual([['heading','SAVE'],['body',slides[5]!.body],['footer','maplestudios.ai']]);
  // The copy sits under the pictures, inside the slide.
  const [heading,body,brand]=file.texts[0]!;
  expect(heading!.x).toBe(64);expect(heading!.y).toBeGreaterThan(700);expect(body!.y+body!.height).toBeLessThanOrEqual(1181);expect(brand!.y).toBeGreaterThan(1180);
  // With no pictures at all the file still builds: the cover is an opening headline and nothing is noted for it.
  const bare=await carouselDeckPdf({title:'Deck',slides:slides.map(({assetId:_asset,...s})=>{void _asset;return s;}),images:new Map()});
  expect(bare.notes).toEqual([]);expect(bare.texts[0]!.map(unit=>unit.role)).toEqual(['heading','body','footer']);expect(bare.texts[0]![0]!.y).toBeLessThan(heading!.y);
 });
 it('maps text edited on a collage cover and on a closing keyword back to its field, and changes nothing for an untouched deck',async()=>{
  const slides=deck(),texts=(await carouselDeckPdf({title:'Deck',slides,images:new Map()})).texts;
  for(const mode of ['lines','flow'] as const){
   const untouched=mapCanvaReturn(slides,texts,readPptx(pptxFile(texts.map(page=>boxesFrom(page,mode)))));
   expect(untouched.changes,mode).toEqual([]);expect(untouched.slides).toEqual(slides);
   const boxes=texts.map(page=>boxesFrom(page,mode)),find=(page:number,text:RegExp)=>boxes[page]!.find(box=>box.lines.join(' ').match(text))!;
   const heading=find(0,/Small rooms/),line=find(0,/Five changes/),word=find(5,/SAVE/),ask=find(5,/Keep this/);
   heading.lines=heading.lines.map(row=>row.replace('bigger','twice the size'));line.lines=line.lines.map(row=>row.replace('Five','Six'));
   word.lines=['KEEP'];ask.lines=ask.lines.map(row=>row.replace('Keep this','Hold this'));
   const result=mapCanvaReturn(slides,texts,readPptx(pptxFile(boxes)));
   expect(result.changes,mode).toEqual([
    {slide:1,slideId:'s1',field:'heading',from:'Small rooms that feel bigger',to:'Small rooms that feel twice the size'},
    {slide:1,slideId:'s1',field:'body',from:'Five changes that cost less than a weekend.',to:'Six changes that cost less than a weekend.'},
    {slide:6,slideId:'s6',field:'heading',from:'SAVE',to:'KEEP'},
    {slide:6,slideId:'s6',field:'body',from:'Keep this for your next free weekend.',to:'Hold this for your next free weekend.'},
   ]);
   expect(result.slides[0]).toMatchObject({layout:'collage',heading:'Small rooms that feel twice the size',locked:true});expect(result.slides[5]).toMatchObject({layout:'keyword',heading:'KEEP'});
  }
  // The pictures a design tool shows on the cover are not text, and a cover whose brand line is edited maps to the footer.
  const boxes=texts.map(page=>boxesFrom(page,'lines')),brand=boxes[0]!.find(box=>box.lines[0]==='maplestudios.ai')!;brand.lines=['maple.studio'];
  expect(mapCanvaReturn(slides,texts,readPptx(pptxFile(boxes))).changes).toEqual([{slide:1,slideId:'s1',field:'footer',from:'maplestudios.ai',to:'maple.studio'}]);
 });
});

describe('a soft gradient on panels is a style choice a slide carries',()=>{
 const base={type:'image' as const,visualPrompt:'',background:'#F5E8EC',textColor:'#321F2B',accent:'#8D425F',font:'sans' as const,locked:false,sourceIds:[] as string[]};
 const deck=(surface?:'soft'):Slide[]=>[
  {...base,id:'s1',layout:'headline',heading:'Small rooms that feel bigger',body:'Five changes.',footer:'maplestudios.ai'},
  {...base,id:'s2',layout:'panel-left',heading:'Start with light',body:'Open the window wall.',assetId:asset(1)},
  {...base,id:'s3',layout:'panel-bottom',heading:'One large rug',body:'It joins the room.',assetId:asset(1)},
  {...base,id:'s4',layout:'overlay-left',heading:'Mirrors',body:'Opposite the window.',assetId:asset(1)},
  {...base,id:'s5',layout:'editorial',heading:'What changes',body:'A paragraph.'},
  {...base,id:'s6',layout:'cta',heading:'Start with one corner',body:'Pick it tonight.',button:'Save this',footer:'maplestudios.ai'},
 ].map(slide=>({...slide,...(surface?{surface}:{})})) as Slide[];
 const drawing=(bytes:Buffer)=>{const out:string[]=[],text=bytes.toString('latin1');let at=0;for(;;){const start=text.indexOf('stream\n',at);if(start<0)break;const end=text.indexOf('\nendstream',start);try{out.push(inflateSync(bytes.subarray(start+7,end)).toString('latin1'));}catch{/* fonts and images are not drawing operators */}at=end+10;}return out;};
 const shadings=(bytes:Buffer)=>bytes.toString('latin1').split('/ShadingType').length-1;
 it('is accepted on a slide and in a style, copied onto the slides a style creates, and absent means flat',async()=>{
  expect(slideSchema.parse({...deck('soft')[0]})).toMatchObject({surface:'soft'});expect(()=>slideSchema.parse({...deck()[0],surface:'grain'})).toThrow();
  const {revision:_r,...style}=mapleEditorial;void _r;
  expect(styleInput.parse({...style,tokens:{...style.tokens,surface:'soft'}}).tokens.surface).toBe('soft');expect(()=>styleInput.parse({...style,tokens:{...style.tokens,surface:'flat'}})).toThrow();
  const item=await stored(),soft={...mapleEditorial,tokens:{...mapleEditorial.tokens,surface:'soft' as const}};
  expect(carouselSlots(item,options({styleId:'maple-editorial'}),soft).every(s=>s.surface==='soft')).toBe(true);
  const {surface:_s,...bare}=mapleEditorial.tokens;void _s;
  expect(carouselSlots(item,options({styleId:'maple-editorial'}),{...mapleEditorial,tokens:bare}).some(s=>'surface' in s)).toBe(false);
  // Every built-in style is finished: rich, or soft for the two that are meant to stay plain.
  expect(builtinStyles.filter(s=>s.tokens.surface==='soft').map(s=>s.id).sort()).toEqual(['maple-clean-corporate','maple-minimal-explainer']);
  expect(builtinStyles.filter(s=>s.tokens.surface==='rich')).toHaveLength(11);
 });
 it('sets a deck of photographs in the deep version of a style that asks for it, and every other run in its own colours',async()=>{
  const item=await stored(),two=options({styleId:'maple-editorial',imageCount:2}),colours=(...rest:[boolean?])=>new Set(carouselSlots(item,two,mapleEditorial,false,...rest).map(s=>[s.background,s.textColor,s.accent].join()));
  const deep=deepTone({background:'#F5E8EC',textColor:'#321F2B',accent:'#8D425F'});
  expect(colours(true)).toEqual(new Set([[deep.background,deep.textColor,deep.accent].join()]));expect(deep.background).not.toBe('#F5E8EC');
  expect(colours()).toEqual(new Set(['#F5E8EC,#321F2B,#8D425F']));
  // Without a picture there is nothing to set the copy on, so the palette stays as it is.
  expect(carouselSlots(item,{...two,imageCount:0},mapleEditorial,false,true)[0]!.background).toBe('#F5E8EC');
  const soft=builtinStyles.find(s=>s.id==='maple-soft-pastel')!;expect(carouselSlots(item,two,soft,false,true)[0]!.background).toBe(soft.tokens.background);
 });
 it('draws the rich finish in the deck file: fades, a corner light and a borrowed picture, with every word kept as text',async()=>{
  const images=new Map([[asset(1),{mime:'image/png',bytes:png}]]),plain=await carouselDeckPdf({title:'Deck',slides:deck(),images}),rich=await carouselDeckPdf({title:'Deck',slides:deck('rich'),images});
  expect(rich.pages).toBe(plain.pages);expect(shadings(rich.bytes)).toBeGreaterThan(shadings(plain.bytes));
  expect(rich.texts.map(page=>page.filter(t=>t.role!=='chrome').map(t=>t.source))).toEqual(plain.texts.map(page=>page.filter(t=>t.role!=='chrome').map(t=>t.source)));
  // The borrowed picture is decoration: one that cannot be carried is left out without a second note.
  const none=await carouselDeckPdf({title:'Deck',slides:deck('rich'),images:new Map()});
  expect(none.notes).toEqual((await carouselDeckPdf({title:'Deck',slides:deck(),images:new Map()})).notes);
 });
 it('draws the gradient in the deck file over each panel, and leaves the text and every flat slide as they were',async()=>{
  const images=()=>new Map([[asset(1),{mime:'image/png',bytes:png}]]);
  const flat=await carouselDeckPdf({title:'Deck',slides:deck(),images:images()}),soft=await carouselDeckPdf({title:'Deck',slides:deck('soft'),images:images()});
  // Text is where it was: the same pieces, lines and boxes on every page.
  expect(soft.texts).toEqual(flat.texts);expect(soft.notes).toEqual(flat.notes);
  // Four panels gain a gradient: the headline, the side panel, the bottom panel and the closing call. The wash over a picture and the original layout do not.
  expect(shadings(soft.bytes)-shadings(flat.bytes)).toBeGreaterThanOrEqual(4);
  const before=drawing(flat.bytes),after=drawing(soft.bytes);
  expect(after.filter(page=>!before.includes(page)).length).toBeGreaterThanOrEqual(4);
  // The pages without a panel to soften (the wash over a picture, the original layout) are drawn operator for operator as before.
  expect(before.filter(page=>after.includes(page)).length).toBeGreaterThanOrEqual(2);
  // The tone is the one the shared rule gives.
  expect(panelShade(deck('soft')[0]!)).toBe('#E6D1D8');
 });
});
