import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import type {Request} from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {db,items} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {saveDeck,type Slide,type Studio} from '../modules/content/studio.js';
import {carouselDeckPdf} from '../modules/content/carousel-deck-pdf.js';
import {PPTX_LIMITS} from '../modules/content/pptx-read.js';
import {saveConnectorConfig,connectorStatus,beginCanva,completeCanva,saveHandoff,startCanvaImport,canvaImportStatus,startCanvaReturn,canvaReturnStatus,applyCanvaReturn} from '../modules/content/creative-connectors.js';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';
import {pptxFile,boxesFrom,type FixtureBox} from './pptx-fixture.js';

// Text edited in Canva, brought back to the saved deck. Canva is mocked throughout; every file is built here.
const owner='100000000000000000000001',member='100000000000000000000002',project='200000000000000000000001';
const req={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}} as Request;
const settings={revision:0,canvaClientId:'client-id',canvaClientSecret:'test-secret-value',adobeClientId:'',adobeAppName:'Maple Studios',adobeEnabled:false};
const base={type:'image' as const,visualPrompt:'',background:'#FFFAF0',textColor:'#28211C',accent:'#741A14',font:'sans' as const,footer:'Maple Studios',locked:false,sourceIds:[] as string[]};
const slides=():Slide[]=>[
 {...base,id:'s1',layout:'cover',heading:'Where automation saves a small team time',body:'Five places to look before you buy another tool.'},
 {...base,id:'s2',layout:'list',heading:'Three checks first',body:'1. Write the steps down\n2. Remove what nobody needs'},
 {...base,id:'s3',layout:'closing',heading:'Try step 1 this week',body:'Then tell us how it went.'},
];
let itemId:string;const fetchMock=vi.fn();
const stored=async()=>(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)})) as unknown as {revision:number;studio:Studio;history:{action:string;actor:string}[]};
const row=(key:string)=>db().collection('content_studio_settings').findOne({_id:key as never});
async function connect(){await saveConnectorConfig(req,settings);const start=await beginCanva(req,project);fetchMock.mockResolvedValueOnce(Response.json({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600}));await completeCanva(req,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});}
/** A saved deck that was sent to Canva and is linked to the design Canva built from it. */
async function sentDeck(value=slides()){
 await connect();
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{studio:{slides:value,updatedAt:new Date().toISOString(),updatedBy:owner,storyboardApproved:false}}} as never);
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'in_progress'}}));
 await startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'success',result:{designs:[{id:'DAdeck'}]}}}));
 await canvaImportStatus(req,project,itemId,'IMP1');
}
/** The design's pages as Canva would hold them, after `edit` has changed some text. */
async function design(edit:(pages:FixtureBox[][])=>FixtureBox[][]|void=()=>{},from?:Slide[]){
 const pages=(await carouselDeckPdf({title:'Deck',slides:from??(await stored()).studio.slides,images:new Map()})).texts.map(page=>boxesFrom(page));
 return pptxFile(edit(pages)??pages);
}
const box=(page:FixtureBox[],text:string)=>{const found=page.find(candidate=>candidate.lines.join(' ').includes(text));if(!found)throw new Error('no box with '+text);return found;};
const file=(bytes:Buffer,headers:Record<string,string>={})=>new Response(new Uint8Array(bytes),{headers});
async function start(revision=0,linkVersion=1,jobId='RET1'){
 fetchMock.mockResolvedValueOnce(Response.json({formats:{pdf:{},png:{},pptx:{}}}));fetchMock.mockResolvedValueOnce(Response.json({job:{id:jobId,status:'in_progress'}}));
 return startCanvaReturn(req,project,itemId,{revision,linkVersion});
}
/** Canva reports the export finished and serves `bytes` for it. */
function ready(bytes:Buffer,jobId='RET1'){fetchMock.mockResolvedValueOnce(Response.json({job:{id:jobId,status:'success',urls:['https://export-download.canva.com/files/deck.pptx']}}));fetchMock.mockResolvedValueOnce(file(bytes));}
beforeEach(async()=>{for(const c of await db().collections())await c.deleteMany({});vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:member,name:'Member',email:'member@test.com',role:'member',passwordHash:'unused'}]);await Project.create([{_id:project,title:'Marketing',status:'draft'}]);itemId=(await items().insertOne(createItem(project,{title:'Automation for small teams',channels:['instagram']},owner))).insertedId.toHexString();});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

it('is switched off unless the deployment turns it on: no action offered, every route answers 404, Canva is not called',async()=>{
 await sentDeck();const calls=fetchMock.mock.calls.length;
 expect((await connectorStatus(req)).canva).not.toHaveProperty('editableReturn');
 await expect(startCanvaReturn(req,project,itemId,{revision:0,linkVersion:1})).rejects.toMatchObject({statusCode:404});
 await expect(canvaReturnStatus(req,project,itemId,'RET1')).rejects.toMatchObject({statusCode:404});
 await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:'0'.repeat(64)})).rejects.toMatchObject({statusCode:404});
 const app=createApp(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}),path=`/api/v1/content/projects/${project}/items/${itemId}/canva/returns`;
 expect((await request(app).post(path).auth(token,{type:'bearer'}).send({revision:0,linkVersion:1})).status).toBe(404);
 expect((await request(app).get(path+'/RET1').auth(token,{type:'bearer'})).status).toBe(404);
 expect((await request(app).post(path+'/RET1').auth(token,{type:'bearer'}).send({revision:0,digest:'0'.repeat(64)})).status).toBe(404);
 expect(fetchMock).toHaveBeenCalledTimes(calls);
 vi.stubEnv('CANVA_EDITABLE_RETURN_ENABLED','true');
 expect((await connectorStatus(req)).canva).toMatchObject({editableReturn:true});
});

describe('with CANVA_EDITABLE_RETURN_ENABLED=true',()=>{
 beforeEach(()=>{vi.stubEnv('CANVA_EDITABLE_RETURN_ENABLED','true');});
 it('asks Canva for a PowerPoint export, shows what would change, and saves it only when the person applies what they saw',async()=>{
  await sentDeck();
  expect(await start()).toEqual({jobId:'RET1'});
  const [formats,exportCall]=fetchMock.mock.calls.slice(-2) as [string,RequestInit&{headers:Record<string,string>}][];
  expect(formats![0]).toBe('https://api.canva.com/rest/v1/designs/DAdeck/export-formats');
  expect(exportCall![0]).toBe('https://api.canva.com/rest/v1/exports');expect(JSON.parse(String(exportCall![1].body))).toEqual({design_id:'DAdeck',format:{type:'pptx'}});expect(exportCall![1].headers.Authorization).toBe('Bearer access-secret');
  expect(JSON.stringify(await row(`canva-return:${owner}:RET1`))).not.toMatch(/access-secret|refresh-secret/);
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'in_progress'}}));
  expect(await canvaReturnStatus(req,project,itemId,'RET1')).toEqual({status:'in_progress'});
  const edited=await design(pages=>{box(pages[0]!,'Where automation').lines=['Where automation saves a small team an hour a day'];box(pages[1]!,'Remove what nobody needs').lines=['Remove what nobody reads'];});
  ready(edited);
  const preview=await canvaReturnStatus(req,project,itemId,'RET1');
  expect(preview).toMatchObject({status:'ready',notes:[],changes:[
   {slide:1,slideId:'s1',field:'heading',from:'Where automation saves a small team time',to:'Where automation saves a small team an hour a day'},
   {slide:2,slideId:'s2',field:'body',from:'1. Write the steps down\n2. Remove what nobody needs',to:'1. Write the steps down\n2. Remove what nobody reads'},
  ]});
  // The file is fetched without the Canva token, from Canva's download host.
  const download=fetchMock.mock.calls.at(-1)! as [string,RequestInit];expect(download[0]).toBe('https://export-download.canva.com/files/deck.pptx');expect(JSON.stringify(download[1])).not.toContain('access-secret');
  // Looking changes nothing.
  expect(await stored()).toMatchObject({revision:0,studio:{slides:slides()}});
  if(preview.status!=='ready')throw new Error('not ready');
  const calls=fetchMock.mock.calls.length;
  await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:3,digest:preview.digest})).rejects.toThrow(/changed/);
  ready(edited);await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:'f'.repeat(64)})).rejects.toThrow(/not what was shown/);
  // A file that changed between looking and applying is not applied either.
  ready(await design(pages=>{box(pages[2]!,'Try step 1').lines=['Try step 2 this week'];}));
  await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest})).rejects.toThrow(/not what was shown/);
  expect(fetchMock.mock.calls.length).toBe(calls+4);expect((await stored()).revision).toBe(0);
  ready(edited);
  const applied=await applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest});
  expect(applied).toMatchObject({applied:2,notes:[],deck:{revision:1}});
  const saved=await stored();
  expect(saved.revision).toBe(1);expect(saved.history.at(-1)).toMatchObject({action:'studio_canva_import',actor:owner});
  expect(saved.studio.slides.map(slide=>[slide.heading,slide.body,slide.locked])).toEqual([['Where automation saves a small team an hour a day','Five places to look before you buy another tool.',true],['Three checks first','1. Write the steps down\n2. Remove what nobody reads',true],['Try step 1 this week','Then tell us how it went.',false]]);
  // The earlier text is kept as a version, the storyboard needs approval again, and the deck records which design it now agrees with.
  expect(saved.studio.versions!.at(-1)).toMatchObject({revision:0,slides:slides()});expect(saved.studio.storyboardApproved).toBe(false);
  expect(saved.studio.canva).toMatchObject({designId:'DAdeck',revision:1});
  // The same request cannot be applied twice.
  await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:1,digest:preview.digest})).rejects.toThrow(/already brought back/);
 });
 it('can bring text back again after a return, and refuses once the deck was edited in Maple',async()=>{
  await sentDeck();await start();
  const first=await design(pages=>{box(pages[2]!,'Then tell us').lines=['Then tell us what you found.'];});
  ready(first);const preview=await canvaReturnStatus(req,project,itemId,'RET1');if(preview.status!=='ready')throw new Error('not ready');
  ready(first);await applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest});
  // The design still holds what Maple now holds, so a second round starts from there.
  await start(1,1,'RET2');
  const second=await design(pages=>{box(pages[2]!,'Try step 1').lines=['Try step one this week'];});
  ready(second,'RET2');const again=await canvaReturnStatus(req,project,itemId,'RET2');
  expect(again).toMatchObject({status:'ready',changes:[{slide:3,field:'heading',to:'Try step one this week'}]});if(again.status!=='ready')throw new Error('not ready');
  ready(second,'RET2');await applyCanvaReturn(req,project,itemId,'RET2',{revision:1,digest:again.digest});
  expect((await stored()).studio.slides[2]).toMatchObject({heading:'Try step one this week',body:'Then tell us what you found.'});
  // A colour change in Maple does not touch what Canva was given.
  const now=(await stored()).studio.slides;
  await saveDeck(req,project,itemId,2,now.map(slide=>({...slide,background:'#FFFFFF'})));
  await start(3,1,'RET3');
  // A text change does: bringing Canva's text back would undo it.
  await saveDeck(req,project,itemId,3,now.map((slide,i)=>i===1?{...slide,heading:'Three checks before you buy'}:slide));
  const calls=fetchMock.mock.calls.length;
  await expect(startCanvaReturn(req,project,itemId,{revision:4,linkVersion:1})).rejects.toThrow(/edited in Maple after it was sent to Canva \(slide 2\)\. Bringing text back now would overwrite those edits/);
  expect(fetchMock).toHaveBeenCalledTimes(calls);
  // The request made before that edit is dead too.
  await expect(canvaReturnStatus(req,project,itemId,'RET3')).rejects.toThrow(/changed/);
 });
 it('refuses before asking Canva when the design was not made from the deck or cannot be exported as PowerPoint',async()=>{
  await connect();
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{studio:{slides:slides(),updatedAt:new Date().toISOString(),updatedBy:owner,storyboardApproved:false}}} as never);
  const calls=fetchMock.mock.calls.length;
  await expect(startCanvaReturn(req,project,itemId,{revision:0,linkVersion:1})).rejects.toThrow(/Link a Canva/);
  await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DApasted/edit'});
  await expect(startCanvaReturn(req,project,itemId,{revision:0,linkVersion:1})).rejects.toThrow(/was not made by sending the saved deck/);
  expect(fetchMock).toHaveBeenCalledTimes(calls);
  // A deck that was sent, then replaced by a pasted link, is not the linked design either.
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'in_progress'}}));await startCanvaImport(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'IMP1',status:'success',result:{designs:[{id:'DAdeck'}]}}}));await canvaImportStatus(req,project,itemId,'IMP1');
  await expect(startCanvaReturn(req,project,itemId,{revision:0,linkVersion:1})).rejects.toThrow(/changed/);
  for(const formats of [{pdf:{},png:{}},{pptx:{page_numbers:[1,2]}}]){
   fetchMock.mockResolvedValueOnce(Response.json({formats}));const before=fetchMock.mock.calls.length;
   await expect(startCanvaReturn(req,project,itemId,{revision:0,linkVersion:2})).rejects.toThrow(/does not offer a PowerPoint export for every page/);
   expect(fetchMock).toHaveBeenCalledTimes(before+1);
  }
  await saveHandoff(req,project,itemId,{revision:0,linkVersion:2,provider:'canva',url:'https://www.canva.com/design/DApasted/edit'});
  await expect(startCanvaReturn(req,project,itemId,{revision:0,linkVersion:3})).rejects.toThrow(/was not made by sending the saved deck/);
  expect(await db().collection('content_studio_settings').countDocuments({_id:{$regex:'^canva-return:'} as never})).toBe(0);
 });
 it('keeps a request to the person who made it and respects permissions, the item lock and a changed link',async()=>{
  await sentDeck();await start();
  const edited=await design(pages=>{box(pages[2]!,'Try step 1').lines=['Try step 2 this week'];});
  ready(edited);const preview=await canvaReturnStatus(req,project,itemId,'RET1');if(preview.status!=='ready')throw new Error('not ready');
  const calls=fetchMock.mock.calls.length;
  // A member with no role on the project cannot start, look or apply.
  const outsider={admin:{id:member,email:'member@test.com',role:'member',tokenVersion:0}} as Request;
  await expect(startCanvaReturn(outsider,project,itemId,{revision:0,linkVersion:1})).rejects.toThrow();
  await expect(canvaReturnStatus(outsider,project,itemId,'RET1')).rejects.toThrow();
  // Another owner has their own connection and their own requests; this one is not theirs.
  await AdminUser.updateOne({_id:member},{$set:{role:'owner'}});const second={admin:{id:member,email:'member@test.com',role:'owner',tokenVersion:0}} as Request;
  await expect(canvaReturnStatus(second,project,itemId,'RET1')).rejects.toMatchObject({statusCode:404});
  await expect(applyCanvaReturn(second,project,itemId,'RET1',{revision:0,digest:preview.digest})).rejects.toMatchObject({statusCode:404});
  await expect(startCanvaReturn(second,project,itemId,{revision:0,linkVersion:1})).rejects.toThrow(/Connect your own Canva account/);
  // An item that is being published, or archived, is not edited.
  const id=new mongoose.mongo.ObjectId(itemId);
  await items().updateOne({_id:id},{$set:{publishingLock:'job'}} as never);
  await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest})).rejects.toThrow(/resolve publishing/);
  await items().updateOne({_id:id},{$unset:{publishingLock:''},$set:{archived:true}} as never);
  await expect(canvaReturnStatus(req,project,itemId,'RET1')).rejects.toThrow(/Reopen/);
  await items().updateOne({_id:id},{$set:{archived:false}} as never);
  expect(fetchMock).toHaveBeenCalledTimes(calls);
  // A link replaced while Canva is answering stops the return before the file is read.
  fetchMock.mockImplementationOnce(async()=>{await saveHandoff(req,project,itemId,{revision:0,linkVersion:1,provider:'canva',url:'https://www.canva.com/design/DAother/edit'});return Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/files/deck.pptx']}});});
  await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest})).rejects.toThrow(/changed/);
  expect(await stored()).toMatchObject({revision:0,studio:{slides:slides()}});
 });
 it('saves nothing when the file is refused: unmappable pages, a damaged or oversized file, a foreign host, a failed export',async()=>{
  await sentDeck();await start();
  const status=()=>canvaReturnStatus(req,project,itemId,'RET1');
  ready(await design(pages=>[pages[1]!,pages[0]!,pages[2]!]));await expect(status()).rejects.toThrow(/slide order changed in Canva: page 1 carries the text of slide 2/);
  ready(await design(pages=>[...pages,[{lines:['One more thing'],x:80,y:300,width:600,height:90}]]));await expect(status()).rejects.toThrow(/has 4 pages but the deck that was sent has 3 slides/);
  ready(await design(pages=>{pages[1]!.push({lines:['A sticker added in Canva'],x:600,y:1150,width:400,height:60});}));await expect(status()).rejects.toThrow(/Slide 2: the text box “A sticker added in Canva”/);
  ready(Buffer.from('<html>Sign in to continue</html>'));await expect(status()).rejects.toThrow(/could not be read \(it is not a PowerPoint file\)\. Nothing was changed/);
  ready((await design()).subarray(0,900));await expect(status()).rejects.toThrow(/could not be read/);
  // Too large: refused from the stated length, and again while it arrives if the length was not stated.
  const limit=PPTX_LIMITS.bytes;
  try{
   PPTX_LIMITS.bytes=2048;const large=Buffer.concat([await design(),Buffer.alloc(4096)]);
   fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/files/deck.pptx']}}));fetchMock.mockResolvedValueOnce(file(large,{'content-length':String(large.length)}));
   await expect(status()).rejects.toThrow(/larger than Maple reads/);
   ready(large);await expect(status()).rejects.toThrow(/larger than Maple reads/);
  }finally{PPTX_LIMITS.bytes=limit;}
  // Only Canva's export hosts are fetched, and only one file is expected.
  const calls=fetchMock.mock.calls.length;
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'success',urls:['https://files.example.test/deck.pptx']}}));await expect(status()).rejects.toThrow(/unexpected download host/);
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/a.pptx','https://export-download.canva.com/b.pptx']}}));await expect(status()).rejects.toThrow(/more than one file/);
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/a.pptx']}}));fetchMock.mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://files.example.test/deck.pptx'}}));await expect(status()).rejects.toThrow(/unexpected download host/);
  expect(fetchMock).toHaveBeenCalledTimes(calls+4);
  // Canva's own error text is not passed on.
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'failed',error:{code:'license_required',message:'provider detail'}}}));
  const failed=await status();expect(failed).toMatchObject({status:'failed',message:expect.stringMatching(/license/)});expect(JSON.stringify(failed)).not.toContain('provider detail');
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'OTHER',status:'success',urls:[]}}));await expect(status()).rejects.toThrow(/different export/);
  // Nothing matched to change, nothing to apply.
  ready(await design());const same=await status();expect(same).toMatchObject({status:'ready',changes:[]});if(same.status!=='ready')throw new Error('not ready');
  ready(await design());await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:same.digest})).rejects.toThrow(/nothing to bring back/);
  const after=await stored();expect(after).toMatchObject({revision:0,studio:{slides:slides()}});expect(after.history.some(entry=>entry.action==='studio_canva_import')).toBe(false);expect(after.studio.canva).toBeUndefined();
 });
 it('brings text back a second time from a design whose first return changed how the deck lays out',async()=>{
  const deck=():Slide[]=>[
   {...base,id:'q1',layout:'testimonial',heading:'We got our Fridays back.',body:'Operations lead, 12-person studio'},
   {...base,id:'q2',layout:'cta',heading:'Start with one hand-off',body:'Write its steps down today.',button:'Send this to your team'},
  ];
  const longer=['We got our Fridays back, then our Thursday afternoons, and nobody on the team misses the weekly chase for updates.','Start with one hand-off, the one that slips most often in your own team'];
  await sentDeck(deck());await start();
  // The design's boxes stay where the first deck file put them, so every later file is built from the deck as it was sent.
  const first=await design(pages=>{box(pages[0]!,'We got our').lines=[longer[0]!];box(pages[1]!,'Start with one').lines=[longer[1]!];},deck());
  ready(first);const preview=await canvaReturnStatus(req,project,itemId,'RET1');if(preview.status!=='ready')throw new Error('not ready');
  ready(first);await applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest});
  await start(1,1,'RET2');
  const second=await design(pages=>{box(pages[0]!,'We got our').lines=[longer[0]!];box(pages[1]!,'Start with one').lines=[longer[1]!];box(pages[0]!,'Operations lead').lines=['Head of operations, 12-person studio'];box(pages[1]!,'Write its steps').lines=['Write its steps down this week.'];},deck());
  ready(second,'RET2');
  expect(await canvaReturnStatus(req,project,itemId,'RET2')).toMatchObject({status:'ready',changes:[{slide:1,field:'body',to:'Head of operations, 12-person studio'},{slide:2,field:'body',to:'Write its steps down this week.'}]});
 });
 it('lets a request lapse after a day, and refuses when the saved versions no longer reach back to the sent deck',async()=>{
  await sentDeck();await start();
  const calls=fetchMock.mock.calls.length;
  await db().collection('content_studio_settings').updateOne({_id:`canva-return:${owner}:RET1` as never},{$set:{createdAt:new Date(Date.now()-24*60*60*1000-1000).toISOString()}});
  await expect(canvaReturnStatus(req,project,itemId,'RET1')).rejects.toThrow(/expired\. Read the text from Canva again/);
  await expect(applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:'0'.repeat(64)})).rejects.toThrow(/expired/);
  // Ten saves later, with no kept version from before the send, the sent text can no longer be told from later edits.
  const version=(revision:number)=>({revision,slides:slides(),updatedAt:new Date().toISOString(),updatedBy:owner});
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{revision:12,'studio.versions':Array.from({length:10},(_,i)=>version(i+2))}} as never);
  await expect(startCanvaReturn(req,project,itemId,{revision:12,linkVersion:1})).rejects.toThrow(/saved too many times since it was sent to Canva/);
  // With a version from before the send still kept, the comparison is possible again.
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'studio.versions':Array.from({length:9},(_,i)=>version(i+3))}} as never);
  expect(fetchMock).toHaveBeenCalledTimes(calls);
  expect(await start(12,1,'RET2')).toEqual({jobId:'RET2'});
 });
 it('follows at most two redirects on the download, reads one file at a time for each person, and applies a request once',async()=>{
  await sentDeck();await start();
  const hop=()=>new Response(null,{status:302,headers:{location:'https://export-download.canva.com/files/next.pptx'}});
  fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/files/deck.pptx']}}));fetchMock.mockResolvedValueOnce(hop());fetchMock.mockResolvedValueOnce(hop());fetchMock.mockResolvedValueOnce(hop());
  const before=fetchMock.mock.calls.length;
  await expect(canvaReturnStatus(req,project,itemId,'RET1')).rejects.toThrow(/redirected this download too many times/);
  // The status call and three download attempts; a fourth address is never fetched.
  expect(fetchMock).toHaveBeenCalledTimes(before+4);
  // From here Canva answers by address, so calls may overlap.
  const edited=await design(pages=>{box(pages[2]!,'Try step 1').lines=['Try step 2 this week'];});
  let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});let downloads=0;
  fetchMock.mockImplementation(async(url:string)=>{
   if(url.endsWith('/exports/RET1'))return Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/files/deck.pptx']}});
   if(url==='https://export-download.canva.com/files/deck.pptx'){downloads++;await held;return file(edited);}
   throw new Error('unexpected request '+url);
  });
  const slow=canvaReturnStatus(req,project,itemId,'RET1');
  while(!downloads)await new Promise(resolve=>setTimeout(resolve,5));
  // A second check while the first is still downloading is refused rather than holding a second file.
  await expect(canvaReturnStatus(req,project,itemId,'RET1')).rejects.toThrow(/already reading text from a Canva design for you, here or in another tab\. It reads one at a time\. Wait a moment/);
  expect(downloads).toBe(1);release();
  const preview=await slow;if(preview.status!=='ready')throw new Error('not ready');
  // Two applies at once: one saves, the other is refused, and the deck changes once.
  const outcomes=await Promise.allSettled([applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest}),applyCanvaReturn(req,project,itemId,'RET1',{revision:0,digest:preview.digest})]);
  expect(outcomes.map(outcome=>outcome.status).sort()).toEqual(['fulfilled','rejected']);
  const saved=await stored();expect(saved.revision).toBe(1);expect(saved.history.filter(entry=>entry.action==='studio_canva_import')).toHaveLength(1);expect(saved.studio.slides[2]!.heading).toBe('Try step 2 this week');
 });
 it('reads the whole file whether Canva states its length correctly, too short, too long or not at all',async()=>{
  await sentDeck();await start();
  const edited=await design(pages=>{box(pages[2]!,'Try step 1').lines=['Try step 2 this week'];});
  const pieces=(bytes:Buffer,headers:Record<string,string>)=>new Response(new ReadableStream({start(controller){for(let at=0;at<bytes.length;at+=700)controller.enqueue(new Uint8Array(bytes.subarray(at,at+700)));controller.close();}}),{headers});
  for(const headers of [{'content-length':String(edited.length)},{'content-length':String(edited.length-1500)},{'content-length':String(edited.length+900)},{'content-length':'0'},{'content-length':String(edited.length),'content-encoding':'gzip'},{}] as Record<string,string>[]){
   fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'success',urls:['https://export-download.canva.com/files/deck.pptx']}}));fetchMock.mockResolvedValueOnce(pieces(edited,headers));
   expect(await canvaReturnStatus(req,project,itemId,'RET1'),JSON.stringify(headers)).toMatchObject({status:'ready',changes:[{slide:3,field:'heading',to:'Try step 2 this week'}]});
  }
 });
 it('serves the three steps over HTTP to a signed-in person with the right to edit the item',async()=>{
  await sentDeck();
  const app=createApp(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}),path=`/api/v1/content/projects/${project}/items/${itemId}/canva/returns`;
  expect((await request(app).post(path).send({revision:0,linkVersion:1})).status).toBe(401);
  expect((await request(app).post(path).auth(signAccessToken({sub:member,email:'member@test.com',role:'member',ver:0}),{type:'bearer'}).send({revision:0,linkVersion:1})).status).toBeGreaterThanOrEqual(403);
  fetchMock.mockResolvedValueOnce(Response.json({formats:{pptx:{}}}));fetchMock.mockResolvedValueOnce(Response.json({job:{id:'RET1',status:'in_progress'}}));
  const started=await request(app).post(path).auth(token,{type:'bearer'}).send({revision:0,linkVersion:1});
  expect(started.status).toBe(200);expect(started.body).toEqual({jobId:'RET1'});
  const edited=await design(pages=>{box(pages[2]!,'Then tell us').lines=['Then tell us what you found.'];});
  ready(edited);const preview=await request(app).get(path+'/RET1').auth(token,{type:'bearer'});
  expect(preview.status).toBe(200);expect(preview.headers['cache-control']).toContain('no-store');expect(preview.body).toMatchObject({status:'ready',changes:[{slide:3,field:'body',to:'Then tell us what you found.'}]});
  ready(edited);const refused=await request(app).post(path+'/RET1').auth(token,{type:'bearer'}).send({revision:0,digest:preview.body.digest,extra:true});
  expect(refused.status).toBe(400);
  const applied=await request(app).post(path+'/RET1').auth(token,{type:'bearer'}).send({revision:0,digest:preview.body.digest});
  expect(applied.status).toBe(200);expect(applied.body).toMatchObject({applied:1,deck:{revision:1}});expect(JSON.stringify(applied.body)).not.toContain('access-secret');
  expect((await stored()).studio.slides[2]!.body).toBe('Then tell us what you found.');
 });
});
