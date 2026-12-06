import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {Readable} from 'node:stream';
import type {Request} from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {db,items,assets} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {upload} from '../modules/content/assets.js';
import type {Slide} from '../modules/content/studio.js';
import {carouselDeckPdf,unsupportedDeckCharacters} from '../modules/content/carousel-deck-pdf.js';
import {saveConnectorConfig,beginCanva,completeCanva,saveHandoff,readHandoffs,startCanvaExport,startCanvaImport,recentCanvaImport,canvaImportStatus} from '../modules/content/creative-connectors.js';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';

const owner='100000000000000000000001',member='100000000000000000000002',project='200000000000000000000001';
const req={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}} as Request;
const png=readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url));
const settings={revision:0,canvaClientId:'client-id',canvaClientSecret:'test-secret-value',adobeClientId:'',adobeAppName:'Maple Studios',adobeEnabled:false};
const base={type:'image' as const,visualPrompt:'',background:'#FFFAF0',textColor:'#28211C',accent:'#741A14',font:'sans' as const,footer:'Maple Studios',locked:false,sourceIds:[] as string[]};
const slides=():Slide[]=>[
 {...base,id:'s1',layout:'cover',heading:'Where automation saves a small team time',body:'Five places to look before you buy another tool.'},
 {...base,id:'s2',layout:'steps',heading:'A simple order of work',body:'1. Write the steps down.\n2. Remove the ones you can.'},
 {...base,id:'s3',layout:'closing',heading:'Try step 1 this week',body:'Costs in ₹ and € still print.'},
];
let itemId:string;const fetchMock=vi.fn();
const stream=(bytes:Buffer,mime:string)=>{const out=Readable.from([bytes]) as unknown as Request;out.get=((name:string)=>name==='content-type'?mime:name==='content-length'?String(bytes.length):undefined) as Request['get'];return out;};
const settingsRow=(key:string)=>db().collection('content_studio_settings').findOne({_id:key as never});
async function saveSlides(value:Slide[]){await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{studio:{slides:value,updatedAt:new Date().toISOString(),updatedBy:owner,storyboardApproved:false}}} as never);}
async function connect(){await saveConnectorConfig(req,settings);const start=await beginCanva(req,project);fetchMock.mockResolvedValueOnce(Response.json({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600}));await completeCanva(req,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});}
async function pdfText(bytes:Buffer){
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs'),doc=await pdfjs.getDocument({data:new Uint8Array(bytes),useSystemFonts:false}).promise,pages:string[]=[];
 for(let n=1;n<=doc.numPages;n++)pages.push((await (await doc.getPage(n)).getTextContent()).items.map(item=>'str' in item?item.str:'').join(' '));
 return {pages,size:(await doc.getPage(1)).getViewport({scale:1})};
}
beforeEach(async()=>{for(const c of await db().collections())await c.deleteMany({});vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:member,name:'Member',email:'member@test.com',role:'member',passwordHash:'unused'}]);await Project.create([{_id:project,title:'Marketing',status:'draft'}]);itemId=(await items().insertOne(createItem(project,{title:'Automation for small teams',channels:['instagram']},owner))).insertedId.toHexString();});
afterEach(()=>vi.unstubAllGlobals());

it('builds one page per slide at carousel size with real, extractable text',async()=>{
 const deck=await carouselDeckPdf({title:'Deck',slides:slides(),images:new Map()});
 expect(deck.pages).toBe(3);expect(deck.bytes.subarray(0,5).toString()).toBe('%PDF-');expect(deck.notes).toEqual([]);
 const text=await pdfText(deck.bytes);
 expect(text.pages).toHaveLength(3);expect([text.size.width,text.size.height]).toEqual([810,1012.5]);
 expect(text.pages[0]).toMatch(/Where automation saves a small\s+team time/);expect(text.pages[0]).toContain('MAPLE STUDIOS');expect(text.pages[0]).toContain('1 / 3');
 expect(text.pages[1]).toContain('2. Remove the ones you can.');expect(text.pages[2]).toMatch(/Costs in\s+₹\s+and € still print\./);
});
it('carries supported slide images and says what it could not carry',async()=>{
 const withImage=slides();withImage[1]={...withImage[1]!,layout:'split',assetId:'a00000000000000000000001'};withImage[2]={...withImage[2]!,font:'serif',assetId:'a00000000000000000000002'};
 const plain=await carouselDeckPdf({title:'Deck',slides:slides(),images:new Map()});
 const deck=await carouselDeckPdf({title:'Deck',slides:withImage,images:new Map([['a00000000000000000000001',{mime:'image/png',bytes:png}],['a00000000000000000000002',{mime:'image/webp',bytes:Buffer.from('RIFF')}]])});
 const count=(bytes:Buffer)=>bytes.toString('latin1').split('/Subtype /Image').length;
 expect(count(deck.bytes)).toBeGreaterThan(count(plain.bytes));
 expect(deck.notes).toEqual([expect.stringMatching(/Slide 3: its image was not carried over/),expect.stringMatching(/Serif slides/)]);
});
it('draws a style\'s capital headings on the original layouts, as the fit check measures them',async()=>{
 const upper=slides().map(slide=>({...slide,headingCase:'upper' as const}));
 const text=await pdfText((await carouselDeckPdf({title:'Deck',slides:upper,images:new Map()})).bytes);
 expect(text.pages[0]).toMatch(/WHERE AUTOMATION SAVES A SMALL\s+TEAM TIME/);expect(text.pages[0]).not.toContain('Where automation');expect(text.pages[0]).toContain('Five places to look before you buy another tool.');
 expect(text.pages[1]).toContain('A SIMPLE ORDER OF WORK');expect(text.pages[2]).toContain('TRY STEP 1 THIS WEEK');
});
it('refuses copy it cannot draw or fit instead of sending a damaged deck',async()=>{
 const emoji=slides();emoji[0]={...emoji[0]!,heading:'Launch day 🚀'};
 expect(unsupportedDeckCharacters(emoji)).toEqual(['🚀']);
 await expect(carouselDeckPdf({title:'Deck',slides:emoji,images:new Map()})).rejects.toThrow(/cannot carry these characters yet: 🚀/);
 const long=slides();long[1]={...long[1]!,body:'word '.repeat(160)};
 await expect(carouselDeckPdf({title:'Deck',slides:long,images:new Map()})).rejects.toThrow(/Slide 2: .*Shorten/);
 await expect(carouselDeckPdf({title:'Deck',slides:slides().slice(0,1),images:new Map()})).rejects.toThrow(/two to ten/);
});

// Full-bleed and newer typographic layouts: the deck file runs the same draw list as the browser canvas.
const studioSlides=():Slide[]=>[
 {...base,id:'n1',layout:'panel-left',heading:'Aurora desk lamp',body:'Warm light that follows your day.',spec:'2700–5000 K · USB-C',button:'See the range',assetId:'a00000000000000000000001'},
 {...base,id:'n2',layout:'panel-right',heading:'A calmer week',body:'One page, three priorities.',button:'Try it',accentStyle:'benefit',panelShape:'slant',headingCase:'upper'},
 {...base,id:'n3',layout:'panel-bottom',heading:'Built for small teams',body:'Automate the hand-offs.',spec:'Setup in an afternoon',assetId:'a00000000000000000000002'},
 {...base,id:'n4',layout:'band-top',heading:'Meet the field kit',body:'Everything a site visit needs.',button:'Swipe for details'},
 {...base,id:'n5',layout:'list',heading:'Three checks first',body:'1. Write the steps down\n2. Remove what nobody needs\nGive it one owner'},
 {...base,id:'n6',layout:'stat',heading:'3 in 4',body:'teams repeat the same hand-off every week.'},
 {...base,id:'n7',layout:'compare',heading:'Before and after',body:'Before\nThree people chase one update\n\nAfter\nOne person owns the hand-off'},
 {...base,id:'n8',layout:'testimonial',heading:'We got our Fridays back.',body:'Operations lead, 12-person studio'},
];
const drawing=(bytes:Buffer)=>{const out:string[]=[],text=bytes.toString('latin1');let at=0;for(;;){const start=text.indexOf('stream\n',at);if(start<0)break;const end=text.indexOf('\nendstream',start);try{out.push(inflateSync(bytes.subarray(start+7,end)).toString('latin1'));}catch{/* fonts and images are not drawing operators */}at=end+10;}return out.join('\n');};
it('builds every new layout with real text, the panel shapes and the full-bleed image',async()=>{
 const images=new Map([['a00000000000000000000001',{mime:'image/png',bytes:png}],['a00000000000000000000002',{mime:'image/webp',bytes:Buffer.from('RIFF')}]]);
 const deck=await carouselDeckPdf({title:'Deck',slides:studioSlides(),images});
 expect(deck.pages).toBe(8);expect(deck.notes).toEqual([expect.stringMatching(/Slide 3: its image was not carried over/)]);
 const text=await pdfText(deck.bytes);expect(text.pages).toHaveLength(8);expect([text.size.width,text.size.height]).toEqual([810,1012.5]);
 // Name, benefit, spec line and button label are all selectable text on every full-bleed page that has them.
 expect(text.pages[0]).toMatch(/Aurora\s+desk\s+lamp/);expect(text.pages[0]).toMatch(/Warm\s+light\s+that\s+follows\s+your\s+day\./);expect(text.pages[0]).toContain('2700–5000 K · USB-C');expect(text.pages[0]).toContain('See the range');
 expect(text.pages[1]).toMatch(/A CALMER\s+WEEK/);expect(text.pages[1]).toContain('Try it');expect(text.pages[2]).toContain('Setup in an afternoon');expect(text.pages[3]).toContain('Swipe for details');
 // None of these pages carries a brand row, footer or page count: only its copy.
 for(const [n,page] of text.pages.entries()){expect(page).not.toContain('MAPLE STUDIOS');expect(page).not.toContain(`${n+1} / 8`);expect(page).not.toContain('Maple Studios');}
 // Typed list markers are replaced by Maple's own numerals; both comparison columns and the quotation mark are text too.
 expect(text.pages[4]).toMatch(/01\s+Write the steps down\s+02\s+Remove what nobody needs\s+03\s+Give it one owner/);expect(text.pages[4]).not.toContain('1.');
 expect(text.pages[5]).toContain('3 in 4');expect(text.pages[6]).toMatch(/Before\s+Three people chase one\s+update/);expect(text.pages[6]).toMatch(/After\s+One person owns the hand-\s*off/);
 expect(text.pages[7]).toContain('\u201C');expect(text.pages[7]).toContain('Operations lead, 12-person studio');
 // The carried image is in the file, and the side panel curve, the bottom fade, the button outline and its arrow are vector drawing.
 const plain=await carouselDeckPdf({title:'Deck',slides:studioSlides().map(({assetId:_asset,...slide})=>{void _asset;return slide;}),images:new Map()});
 const count=(bytes:Buffer)=>bytes.toString('latin1').split('/Subtype /Image').length;expect(count(deck.bytes)).toBeGreaterThan(count(plain.bytes));expect(plain.notes).toEqual([]);
 const ops=drawing(deck.bytes);expect(ops).toMatch(/ c\n/);expect(ops).toMatch(/\/Sh\d+ sh|\/P\d+ scn|\/Pattern cs/);expect(ops).toMatch(/\nS\n|\nS /);
});
it('opens with a headline and closes with a centred call, each with one brand line',async()=>{
 const deck=await carouselDeckPdf({title:'Deck',slides:[
  {...base,id:'h1',layout:'headline',heading:'Automation that keeps people in charge',body:'Five places a small team wins back its week.',footer:'maplestudios.ai'},
  {...base,id:'h2',layout:'headline',heading:'One owner per hand-off',body:'',footer:'maplestudios.ai'},
  {...base,id:'h3',layout:'cta',heading:'Start with one hand-off',body:'Write its steps down today.',button:'Send this to your team',footer:'maplestudios.ai'},
 ],images:new Map()});
 expect(deck.pages).toBe(3);expect(deck.notes).toEqual([]);
 const text=await pdfText(deck.bytes);
 expect(text.pages[0]).toMatch(/Automation\s+that\s+keeps\s+people\s+in\s+charge/);expect(text.pages[0]).toContain('Five places a small team wins back its week.');
 // The brand line is on the opening headline and the closing call only.
 expect(text.pages[0]).toContain('maplestudios.ai');expect(text.pages[1]).not.toContain('maplestudios.ai');expect(text.pages[2]).toContain('maplestudios.ai');
 expect(text.pages[2]).toContain('Start with one hand-off');expect(text.pages[2]).toContain('Send this to your team');
 for(const page of text.pages){expect(page).not.toContain('MAPLE STUDIOS');expect(page).not.toMatch(/\d \/ 3/);}
});
it('refuses new-layout copy it cannot draw or fit, naming the slide',async()=>{
 const emoji=studioSlides();emoji[0]={...emoji[0]!,button:'Go 🚀'};
 expect(unsupportedDeckCharacters(emoji)).toEqual(['🚀']);
 await expect(carouselDeckPdf({title:'Deck',slides:emoji,images:new Map()})).rejects.toThrow(/cannot carry these characters yet: 🚀/);
 // Overlong copy on a slide with a button is refused, not moved to a layout that would drop the button.
 const long=studioSlides();long[1]={...long[1]!,heading:'word '.repeat(31).trim()};
 await expect(carouselDeckPdf({title:'Deck',slides:long,images:new Map()})).rejects.toThrow(/Slide 2: .*Shorten/);
 // Without a spec line or button the same copy moves to the editorial layout, as the original layouts do.
 const roomy=studioSlides();roomy[4]={...roomy[4]!,body:Array.from({length:15},(_,i)=>`Line ${i+1}`).join('\n')};
 const moved=await carouselDeckPdf({title:'Deck',slides:roomy,images:new Map()});expect(moved.pages).toBe(8);
 const page=(await pdfText(moved.bytes)).pages[4]!;expect(page).toContain('Line 15');expect(page).not.toMatch(/\b01\b/);
});

it('sends the saved deck through the caller\'s own connection and links the design when Canva finishes',async()=>{
 await connect();const asset=await upload(stream(png,'image/png'),project,itemId,async()=>{});
 const deckSlides=slides();deckSlides[1]={...deckSlides[1]!,layout:'split',assetId:asset.id};await saveSlides(deckSlides);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'in_progress'}}));
 const started=await startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});
 expect(started).toMatchObject({jobId:'IMP1',pages:3,notes:[]});
 const [url,init]=fetchMock.mock.calls.at(-1)! as [string,RequestInit&{headers:Record<string,string>}];
 expect(url).toBe('https://api.canva.com/rest/v1/imports');expect(init.method).toBe('POST');expect(init.headers.Authorization).toBe('Bearer access-secret');expect(init.headers['Content-Type']).toBe('application/octet-stream');
 const metadata=JSON.parse(init.headers['Import-Metadata']!);expect(metadata.mime_type).toBe('application/pdf');expect(Buffer.from(metadata.title_base64,'base64').toString()).toBe('Automation for small teams');
 const body=init.body as Buffer;expect(body.subarray(0,5).toString()).toBe('%PDF-');expect((await pdfText(body)).pages[0]).toContain('Where automation saves');
 expect((await readHandoffs(req,project,itemId)).links).toEqual([]);
 expect((await recentCanvaImport(req,project,itemId)).job).toMatchObject({jobId:'IMP1'});
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()})).rejects.toThrow(/still running/);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'in_progress'}}));
 expect(await canvaImportStatus(req,project,itemId,'IMP1')).toEqual({status:'in_progress'});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'success',result:{designs:[{id:'DAimport1',urls:{edit_url:'https://www.canva.com/api/design/temporary',view_url:'https://www.canva.com/api/design/view'}}]}}}));
 const done=await canvaImportStatus(req,project,itemId,'IMP1');
 expect(done).toMatchObject({status:'success',notes:[],links:[{provider:'canva',url:'https://www.canva.com/design/DAimport1/edit',designId:'DAimport1',sourceRevision:0,stale:false,version:1}]});
 const calls=fetchMock.mock.calls.length;
 expect(await canvaImportStatus(req,project,itemId,'IMP1')).toMatchObject({status:'success'});expect(fetchMock).toHaveBeenCalledTimes(calls);
 expect((await recentCanvaImport(req,project,itemId)).job).toBeNull();
 expect(JSON.stringify(await settingsRow(`canva-import:${owner}:IMP1`))).not.toMatch(/access-secret|temporary/);
});
it('sends nothing for a stale or empty deck and lets the same request be retried after a definite refusal',async()=>{
 await connect();const calls=fetchMock.mock.calls.length,requestId=crypto.randomUUID();
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId})).rejects.toThrow(/at least two carousel slides/);
 await saveSlides(slides());
 await expect(startCanvaImport(req,project,itemId,{revision:7,requestId})).rejects.toThrow(/changed/);
 const emoji=slides();emoji[0]={...emoji[0]!,heading:'Launch 🚀'};await saveSlides(emoji);
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId})).rejects.toThrow(/cannot carry/);
 expect(fetchMock).toHaveBeenCalledTimes(calls);
 await saveSlides(slides());
 fetchMock.mockResolvedValueOnce(new Response('{}',{status:429}));
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId})).rejects.toThrow(/too many requests/);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMPFAIL',status:'failed',error:{code:'invalid_file',message:'provider detail'}}}));
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()})).rejects.toThrow(/could not read the deck file/);
 expect(await settingsRow(`canva-import:${owner}:IMPFAIL`)).toBeNull();
 const other={admin:{id:member,email:'member@test.com',role:'member',tokenVersion:0}} as Request;
 await expect(startCanvaImport(other,project,itemId,{revision:0,requestId:crypto.randomUUID()})).rejects.toThrow();
});
it('does not repeat an unconfirmed import and keeps imports private to the person who sent them',async()=>{
 await connect();await saveSlides(slides());const requestId=crypto.randomUUID();
 fetchMock.mockRejectedValueOnce(new Error('Socket lost'));
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId})).rejects.toThrow(/did not confirm the import/);
 const calls=fetchMock.mock.calls.length;
 await expect(startCanvaImport(req,project,itemId,{revision:0,requestId})).rejects.toThrow(/already sent/);expect(fetchMock).toHaveBeenCalledTimes(calls);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP2',status:'in_progress'}}));
 await startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});
 await AdminUser.updateOne({_id:member},{$set:{role:'owner'}});const second={admin:{id:member,email:'member@test.com',role:'owner',tokenVersion:0}} as Request;
 expect((await recentCanvaImport(second,project,itemId)).job).toBeNull();
 await expect(canvaImportStatus(second,project,itemId,'IMP2')).rejects.toThrow();
 await db().collection('content_studio_settings').updateOne({_id:`canva-import:${owner}:IMP2` as never},{$set:{createdAt:new Date(Date.now()-2*3600000).toISOString()}});
 await expect(canvaImportStatus(req,project,itemId,'IMP2')).rejects.toThrow(/expired/);
});
it('never replaces a link saved meanwhile, and marks a draft edited meanwhile as changed since linking',async()=>{
 await connect();await saveSlides(slides());
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP3',status:'in_progress'}}));
 await startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});
 await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DAmanual/edit'});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP3',status:'success',result:{designs:[{id:'DAimport3'}]}}}));
 expect(await canvaImportStatus(req,project,itemId,'IMP3')).toMatchObject({status:'failed',message:expect.stringMatching(/changed while this import was running/)});
 expect((await readHandoffs(req,project,itemId)).links[0]).toMatchObject({designId:'DAmanual',version:1});
 await db().collection('content_studio_settings').updateOne({_id:`canva-import:${owner}:IMP3` as never},{$set:{createdAt:new Date(Date.now()-5*60000).toISOString()}});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP4',status:'in_progress'}}));
 await startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$inc:{revision:1}});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP4',status:'success',result:{designs:[{id:'DAimport4'},{id:'DAimport5'}]}}}));
 expect(await canvaImportStatus(req,project,itemId,'IMP4')).toMatchObject({status:'success',designs:2,links:[{designId:'DAimport4',sourceRevision:0,stale:true,version:2}]});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP5',status:'in_progress'}}));
 await db().collection('content_studio_settings').updateOne({_id:`canva-import:${owner}:IMP4` as never},{$set:{createdAt:new Date(Date.now()-5*60000).toISOString()}});
 await startCanvaImport(req,project,itemId,{revision:1,requestId:crypto.randomUUID()});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP5',status:'failed',error:{code:'design_import_throttled',message:'provider detail'}}}));
 const failed=await canvaImportStatus(req,project,itemId,'IMP5');
 expect(failed).toMatchObject({status:'failed',message:expect.stringMatching(/limiting imports/)});expect(JSON.stringify(failed)).not.toContain('provider detail');
});

async function exported(format:'png'|'jpg'|'mp4',jobId:string){
 fetchMock.mockResolvedValueOnce(Response.json({formats:{png:{},jpg:{},mp4:{},pdf:{}}}));fetchMock.mockResolvedValueOnce(Response.json({job:{id:jobId}}));
 const links=await readHandoffs(req,project,itemId),current=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});
 await startCanvaExport(req,project,itemId,{format,revision:current!.revision,linkVersion:links.links[0]!.version});
}
const file=(bytes:Buffer)=>new Response(new Uint8Array(bytes),{headers:{'content-length':String(bytes.length)}});
it('attaches a finished export to the draft through the private upload path, once',async()=>{
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});await exported('png','EXA');
 const app=createApp(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}),path=`/api/v1/content/projects/${project}/items/${itemId}/canva-export-attachments`;
 expect((await request(app).post(path).send({revision:0,channel:'instagram',jobId:'EXA'})).status).toBe(401);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXA',status:'success',urls:['https://export-download.canva.com/a/1.png?sig=one','https://export-download.canva.com/a/2.png?sig=two']}}));
 fetchMock.mockResolvedValueOnce(file(png));fetchMock.mockResolvedValueOnce(file(png));
 const response=await request(app).post(path).auth(token,{type:'bearer'}).send({revision:0,channel:'instagram',jobId:'EXA'});
 expect(response.status).toBe(201);expect(response.body.attached).toBe(2);
 const downloads=fetchMock.mock.calls.slice(-2) as [string,RequestInit][];
 expect(downloads.map(call=>call[0])).toEqual(['https://export-download.canva.com/a/1.png?sig=one','https://export-download.canva.com/a/2.png?sig=two']);
 for(const [,init] of downloads){expect(init.redirect).toBe('manual');expect(JSON.stringify(init)).not.toContain('access-secret');}
 const saved=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}),variant=saved!.variants.find(v=>v.channel==='instagram')!;
 expect(saved!.revision).toBe(1);expect(variant.assets).toHaveLength(2);expect(variant.assets.every(a=>a.mime==='image/png'&&a.size===png.length)).toBe(true);
 expect(await assets().countDocuments({projectId:project,itemId})).toBe(2);
 expect(response.body.item.variants[0].assets).toHaveLength(2);
 const again=await request(app).post(path).auth(token,{type:'bearer'}).send({revision:1,channel:'instagram',jobId:'EXA'});
 expect(again.status).toBe(409);expect(await assets().countDocuments({projectId:project,itemId})).toBe(2);
});
it('refuses unexpected hosts, video, unfinished exports and files that are not what was requested',async()=>{
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 const app=createApp(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}),path=`/api/v1/content/projects/${project}/items/${itemId}/canva-export-attachments`;
 const attach=(jobId:string)=>request(app).post(path).auth(token,{type:'bearer'}).send({revision:0,channel:'instagram',jobId});
 await exported('mp4','EXV');const before=fetchMock.mock.calls.length;
 const video=await attach('EXV');expect(video.status).toBe(409);expect(JSON.stringify(video.body)).toMatch(/resumable uploader/);expect(fetchMock).toHaveBeenCalledTimes(before);
 await exported('jpg','EXJ');
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXJ',status:'in_progress'}}));
 expect((await attach('EXJ')).status).toBe(409);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXJ',status:'success',urls:['https://export-download.canva.com/a/1.jpg']}}));
 fetchMock.mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://files.example.test/1.jpg'}}));
 expect((await attach('EXJ')).status).toBe(503);
 // The export asked for JPG; a PNG body fails the signature check of the upload path.
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXJ',status:'success',urls:['https://export-download.canva.com/a/1.jpg']}}));
 fetchMock.mockResolvedValueOnce(file(png));
 expect((await attach('EXJ')).status).toBe(400);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXJ',status:'success',urls:Array.from({length:11},(_,n)=>`https://export-download.canva.com/a/${n}.jpg`)}}));
 const many=await attach('EXJ');expect(many.status).toBe(409);
 const saved=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});
 expect(saved!.revision).toBe(0);expect(saved!.variants[0]!.assets).toEqual([]);expect(await assets().countDocuments({projectId:project,itemId})).toBe(0);
 expect((await settingsRow(`canva-export:${owner}:EXJ`))?.attachedAt).toBeUndefined();
 expect((await request(app).post(path).auth(signAccessToken({sub:member,email:'member@test.com',role:'member',ver:0}),{type:'bearer'}).send({revision:0,channel:'instagram',jobId:'EXJ'})).status).toBeGreaterThanOrEqual(403);
});
