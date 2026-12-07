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
import {carouselSlots,collageCover,illustrationSlots,carouselStructure,carouselDraft,carouselCheck,carouselFinish,carouselImagePrompt,promptCheckLayouts,type CarouselOptions} from '../modules/content/studio-carousel.js';
import {previewStudioStyle,saveStudioStyle,styleInput,mapleEditorial,type StyleProfile} from '../modules/content/studio-styles.js';
import {builtinStyles} from '../modules/content/studio-style-library.js';
import {carouselDeckPdf} from '../modules/content/carousel-deck-pdf.js';
import {mapCanvaReturn} from '../modules/content/canva-return.js';
import {readPptx} from '../modules/content/pptx-read.js';
import {collageSources,collageState,layoutIds,panelShade} from '../../../shared/carousel-layout.mjs';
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
 it('tells the generator the cover is a collage with no illustration, and offers the keyword to an illustrated last slide',async()=>{
  const item=await stored(),slots=carouselSlots(item,options({imageCount:4}),favours),structure=carouselStructure(slots,options({imageCount:4}),favours);
  expect(structure.slots[0]).toMatchObject({role:'cover',layout:'collage',illustrated:false});
  expect(structure.slots[4]).toMatchObject({role:'closing',illustrated:true,layout:'keyword, closing, or one of panel-left, panel-right, panel-corner, panel-bottom, band-top, overlay-left, overlay-right'});
  // A style that does not favour the keyword still offers it, after the closing layout.
  expect(carouselStructure(Array.from({length:3},(_,i)=>slot({id:'s'+i})),options({slideCount:3,imageCount:3,styleId:'maple-editorial'}),mapleEditorial).slots[2]!.layout).toMatch(/^closing, keyword, or one of panel-left/);
  expect(structure.layouts.collage).toMatch(/builds from the pictures on the other slides/);expect(structure.layouts.collage).toMatch(/leave its visualPrompt empty/);
  expect(structure.layouts.keyword).toMatch(/one keyword set very large in a pill/);expect(structure.layouts.keyword).toMatch(/must fit on one line/);
  expect(Object.keys(structure.layouts)).toEqual(layoutIds);
  const capacity=structure.layoutCapacity as Record<string,{heading:number;body:number;illustration?:string}>;
  // The keyword is one word; the collage headline holds a short line.
  expect(capacity.keyword).toMatchObject({heading:6,illustration:'required'});expect(capacity.collage!.heading).toBeGreaterThan(30);expect(capacity.collage).not.toHaveProperty('illustration');
 });
 const plan=(slots:Slide[],layouts:string[],extra:Record<number,Partial<{heading:string;body:string;visualPrompt:string}>>={})=>({slides:slots.map((s,i)=>({id:s.id,heading:'Heading '+(i+1),body:i===slots.length-1?'Send this to whoever owns the task.':'A short supporting line.',visualPrompt:'A lamp on a plinth',sourceIds:[],layout:layouts[i]!,...extra[i]}))});
 it('keeps the cover a collage whatever the plan asks for, and gives the keyword only to an illustrated last slide',async()=>{
  const item=await stored(),four=options({imageCount:4}),slots=carouselSlots(item,four,favours);
  const draft=carouselDraft(plan(slots,['cover','panel-left','panel-right','panel-left','keyword'],{4:{heading:'GUIDE',body:'Comment the word and we will send the checklist.'}}),slots,new Set(),four);
  expect(draft.slides.map(s=>s.layout)).toEqual(['collage','panel-left','panel-right','panel-left','keyword']);expect(draft.imageIndices).toEqual([1,2,3,4]);expect(draft.warnings).toEqual([]);
  const finished=carouselFinish(draft,carouselCheck(draft.slides,draft.imageIndices));
  expect(finished.slides[0]).toMatchObject({layout:'collage',heading:'Heading 1'});expect(finished.slides[0]!.assetId).toBeUndefined();expect(finished.slides[4]).toMatchObject({layout:'keyword',heading:'GUIDE'});
  // A keyword asked for a last slide without an image is the closing call; one asked for in the middle is moved, with a note.
  const two=options(),some=carouselSlots(item,two,favours),moved=carouselDraft(plan(some,['collage','keyword','collage','list','keyword']),some,new Set(),two);
  expect(moved.imageIndices).toEqual([1,3]);expect(moved.slides.map(s=>s.layout)).toEqual(['collage','editorial','headline','editorial','cta']);
  expect(moved.warnings).toEqual(['Slide 2 asked for the closing keyword, which belongs to the last slide, so it uses the editorial layout.','Slide 3 asked for the collage cover, which opens a deck, so it uses the headline layout.','Slide 4 carries an image, which the list layout cannot show, so it uses the editorial layout.']);
  // A collage asked for where the run did not decide on one is an opening headline; an illustrated cover stays a cover.
  const plain=options({styleId:'maple-editorial',imageCount:0}),none=carouselSlots(item,plain,mapleEditorial);
  expect(carouselDraft(plan(none,['collage','list','list','list','cta']),none,new Set(),plain).slides[0]!.layout).toBe('headline');
  const lit=options({styleId:'maple-editorial',imageCount:1}),first=carouselSlots(item,lit,mapleEditorial);
  expect(carouselDraft(plan(first,['collage','list','list','list','cta']),first,new Set(),lit).slides[0]!.layout).toBe('cover');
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
  expect(sentSlots[0]).toMatchObject({layout:'collage',illustrated:false});expect(sentSlots[4].layout).toMatch(/^keyword, closing, or one of/);
  // The closing image was composed for the pill.
  expect((paint.mock.calls as unknown as [string][]).at(-1)![0]).toMatch(/one very large keyword pill/);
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
  // Two PNGs, drawn on five pages between them (the cover twice, their own slides, the closing slide), are in the file once each.
  const same=await carouselDeckPdf({title:'Deck',slides:slides.map((s,i)=>i?s:{...s,layout:'headline' as const}),images:images()});
  expect(pictures(file.bytes)).toBe(pictures(same.bytes));expect(pictures(file.bytes)).toBeGreaterThan(0);
  expect(file.bytes.length-same.bytes.length).toBeLessThan(png.length);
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
  expect(carouselSlots(item,options({styleId:'maple-editorial'}),mapleEditorial).some(s=>'surface' in s)).toBe(false);
  // No built-in style sets it, so nothing generated from them changes.
  expect(builtinStyles.some(s=>s.tokens.surface)).toBe(false);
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
