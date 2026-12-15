import {PNG} from 'pngjs';
import {prepareMask} from '../modules/content/studio-mask.js';
import http from 'supertest';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import type {Request} from 'express';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {upload,imageBytes} from '../modules/content/assets.js';
import {settings,marketingProject as project} from '../modules/content/automation.js';
import {studioEstimate,queueStudio,processStudioJob,applyStudioJob,studioJobs,cancelStudioJob} from '../modules/content/studio-jobs.js';
import {saveDeck,type Slide} from '../modules/content/studio.js';
import {pictureQuery,type PictureRequest} from '../modules/content/studio-pictures.js';
import type {ReferenceImage} from '../modules/content/studio-provider.js';
import type {PolicyRequest} from '../modules/access/policy.js';

const actor='100000000000000000000001';
const req:PolicyRequest={admin:{id:actor,email:'owner@example.invalid',role:'owner',tokenVersion:0}};
const png=readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url));
const store=async(projectId:string,id:string,pngBytes=png)=>{
 const stream=Readable.from([pngBytes]) as unknown as Request;
 stream.get=((name:string)=>name==='content-type'?'image/png':name==='content-length'?String(pngBytes.length):undefined) as Request['get'];
 return (await upload(stream,projectId,id,async()=>{})).id;
};
let itemId:string,assetId:string;
const picture=(mode:PictureRequest['mode']='edit',slideIds=['s0','s1'],referenceIds:string[]=[]):PictureRequest=>({mode,slideIds,referenceIds});
const estimate=(p:PictureRequest)=>studioEstimate(req,project,itemId,'image',p.slideIds[0],{picture:p});
async function request(p=picture()){
 const e=await estimate(p);
 return {kind:'image',slideId:p.slideIds[0],revision:e.revision,eventId:randomUUID(),contextToken:e.contextToken,options:{picture:p}};
}
const row=(key:string)=>studioJobs().findOne({_id:key});
const generate=async()=>{throw Error('Unexpected text call');};
const returned={bytes:png,costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'};
const painter=()=>vi.fn(async(_prompt:string,_expected?:unknown,_request?:{references?:ReferenceImage[]})=>returned);
beforeEach(async()=>{
 for(const collection of await db().collections())await collection.deleteMany({});
 vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create({_id:actor,name:'Owner',email:'owner@example.invalid',role:'owner',passwordHash:'unused'});
 await Project.create({_id:project,title:'Studio',kind:'internal',status:'draft'});
 await settings().insertOne({_id:project,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:actor,brief:'Studio',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 itemId=(await items().insertOne(createItem(project,{title:'Test deck',format:'carousel',channels:['instagram']},actor))).insertedId.toHexString();
 assetId=await store(project,itemId);
 const slides:Slide[]=[0,1,2,3].map(i=>({id:'s'+i,type:'image',heading:'Slide '+i,body:'Short copy',visualPrompt:'Add warm lights '+i,sourceIds:[],background:'#F5E8EC',textColor:'#321F2B',locked:i===2,layout:'editorial',...(i<2?{assetId}:{})}));
 await saveDeck(req,project,itemId,0,slides,'studio_edit');
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

it('estimates and edits both originals with one receipt, leaves all other slides untouched and applies once',async()=>{
 const quote=await estimate(picture());
 expect(quote.reservationMicros).toBe(760000);
 const value=await request(),job=await queueStudio(req,project,itemId,value);
 expect((await queueStudio(req,project,itemId,value))._id).toBe(job._id);
 const generateImage=painter();
 await processStudioJob(job._id,{generate,generateImage});
 const result=await row(job._id);
 expect(result).toMatchObject({state:'generated',costMicros:400,reservationMicros:760000,progress:{completedImages:2,totalImages:2}});
 expect(generateImage).toHaveBeenCalledTimes(2);
 generateImage.mock.calls.forEach(([prompt,,options],i)=>{
  expect(prompt).toContain('Edit the LAST attached image');
  expect(prompt).toContain('Add warm lights '+i);
  expect(options?.references?.[0]?.bytes.equals(png)).toBe(true);
  expect(result?.result?.[i]?.assetId).not.toBe(assetId);
  expect(result?.result?.[i]?.layout).toBe('editorial');
 });
 expect(result?.result?.[2]).toMatchObject({locked:true,heading:'Slide 2'});
 expect(result?.result?.[3]?.assetId).toBeUndefined();
 const receipts=await db().collection('content_ai_calls').find({jobId:job._id}).toArray();
 expect(receipts).toHaveLength(1);expect(receipts[0]).toMatchObject({state:'settled',costMicros:400});
 await applyStudioJob(req,project,itemId,job._id,{revision:1});
 expect((await row(job._id))?.state).toBe('applied');
});
it('uses actual reference bytes on each target, including a slide with no picture',async()=>{
 const p=picture('reference',['s1','s3'],[assetId]);
 const job=await queueStudio(req,project,itemId,await request(p)),generateImage=painter();
 await processStudioJob(job._id,{generate,generateImage});
 expect(generateImage).toHaveBeenCalledTimes(2);
 for(const [prompt,,opts] of generateImage.mock.calls){
  expect(prompt).toContain('uploaded visual references');expect(opts?.references?.[0]?.bytes.equals(png)).toBe(true);
 }
});
it('quotes a mixed add operation against the real input count',async()=>{
 const p=picture('add',['s1','s3']);
 expect(await estimate(p)).toMatchObject({reservationMicros:680000,image:{targets:[{editing:true,references:1},{editing:false,references:0}]}});
});
it('refuses invalid targets and references, including cross-project storage',async()=>{
 expect(()=>pictureQuery({pictureMode:'generate',slideIds:'s0,s0'})).toThrow();
 for(const p of [picture('edit',['s2']),picture('edit',['s3']),picture('generate',['absent']),picture('reference',['s0'],[]),picture('reference',['s0'],['200000000000000000000000'])])await expect(estimate(p)).rejects.toThrow();
 const foreign=await store('200000000000000000000009',itemId);
 await expect(estimate(picture('reference',['s0'],[foreign]))).rejects.toThrow();
 expect(await studioJobs().countDocuments()).toBe(0);
});
it('binds confirmation to mode, slides, quality, cost policy and revision',async()=>{
 const value=await request();
 for(const change of [{contextToken:undefined},{options:{picture:picture('generate')}},{options:{picture:picture('edit',['s0'])}},{options:{...value.options,imageQuality:'high'}}])
  await expect(queueStudio(req,project,itemId,{...value,...change})).rejects.toThrow();
 await settings().updateOne({_id:project},{$set:{'generation.perRunUsd':.5}});
 await expect(estimate(picture())).rejects.toThrow();
});
it('cancellation between calls settles only completed work and never publishes a partial deck',async()=>{
 const job=await queueStudio(req,project,itemId,await request());
 const generateImage=vi.fn(async()=>{await cancelStudioJob(req,project,itemId,job._id);return returned;});
 await processStudioJob(job._id,{generate,generateImage});
 expect(generateImage).toHaveBeenCalledTimes(1);
 const result=await row(job._id);
 expect(result).toMatchObject({state:'cancelled',costMicros:200});expect(result?.result).toBeUndefined();
});
it('retains the hold for an ambiguous second call and never retries it',async()=>{
 const job=await queueStudio(req,project,itemId,await request(picture('generate')));
 const generateImage=painter().mockResolvedValueOnce(returned).mockRejectedValueOnce(Error('Interruption'));
 await processStudioJob(job._id,{generate,generateImage});
 await processStudioJob(job._id,{generate,generateImage});
 expect(generateImage).toHaveBeenCalledTimes(2);
 const result=await row(job._id);
 expect(result?.state).toBe('uncertain');expect(result?.result).toBeUndefined();
 expect(await db().collection('content_ai_calls').findOne({jobId:job._id})).toMatchObject({state:'reserved'});
});

it('accepts the editor query and confirms all its slides through the authenticated routes',async()=>{
 const app=createApp(),url='/api/v1/content/projects/'+project+'/items/'+itemId+'/studio';
 const auth='Bearer '+signAccessToken({sub:actor,email:'owner@example.invalid',role:'owner',ver:0});
 const query={kind:'image',slideId:'s0',pictureMode:'reference',slideIds:'s0,s3',referenceIds:assetId,imageSize:'square',imageQuality:'low'};
 const quote=await http(app).get(url+'/estimate').set('Authorization',auth).query(query).expect(200);
 expect(quote.body.image.targets.map((t:{slideId:string})=>t.slideId)).toEqual(['s0','s3']);
 expect(quote.body.reservationMicros).toBe(760000);
 const options={imageSize:'square',imageQuality:'low',picture:picture('reference',['s0','s3'],[assetId])};
 const body={kind:'image',revision:quote.body.revision,slideId:'s0',options,eventId:randomUUID(),contextToken:quote.body.contextToken};
 const queued=await http(app).post(url+'/jobs').set('Authorization',auth).send(body).expect(202);
 expect((await row(queued.body.job.id))?.options?.picture).toEqual(options.picture);
 await http(app).get(url+'/estimate').set('Authorization',auth).query({...query,slideIds:'s0,s0'}).expect(400);
});

it('checks access again if the account loses permission during a batch',async()=>{
 const job=await queueStudio(req,project,itemId,await request());
 const generateImage=vi.fn(async()=>{await AdminUser.updateOne({_id:actor},{$set:{active:false}});return returned;});
 await processStudioJob(job._id,{generate,generateImage});
 expect(generateImage).toHaveBeenCalledTimes(1);
 const result=await row(job._id);
 expect(result).toMatchObject({state:'failed',costMicros:200});expect(result?.result).toBeUndefined();
});

it('passes the original and multiple references through the actual multipart adapter with fetch intercepted',async()=>{
 const transport=vi.fn(async(_url:string,_init:RequestInit)=>new Response(JSON.stringify({
  data:[{b64_json:png.toString('base64')}],usage:{input_tokens:100,output_tokens:10},
 }),{status:200}));
 vi.stubGlobal('fetch',transport);
 const second=await store(project,itemId);
 for(const p of [picture('edit',['s0']),picture('reference',['s1'],[assetId,second])]){
  const job=await queueStudio(req,project,itemId,await request(p));
  await processStudioJob(job._id);
  expect((await row(job._id))?.state).toBe('generated');
 }
 expect(transport).toHaveBeenCalledTimes(2);
 for(const [i,[url,init]] of transport.mock.calls.entries()){
  expect(url).toBe('https://api.openai.com/v1/images/edits');
  const files=(init.body as FormData).getAll('image[]') as File[];
  expect(files).toHaveLength(i+1);
  for(const file of files)expect(Buffer.from(await file.arrayBuffer()).equals(png)).toBe(true);
 }
});

function bitmap(width:number,height:number,fill:(x:number,y:number)=>number){
 const value=new PNG({width,height});
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)value.data.writeUInt32BE(fill(x,y),4*(y*width+x));
 return PNG.sync.write(value);
}
it('restores every unselected RGBA pixel even when the model replaces the entire image',()=>{
 const w=127,h=89,chosen=(x:number,y:number)=>(x-40)**2+(y-30)**2<100||x===126&&y===88;
 const base=bitmap(w,h,(x,y)=>x*16777216+y*65536+((x+y)%256));
 const selection=bitmap(w,h,(x,y)=>chosen(x,y)?0:255);
 const mask=prepareMask(base,selection,'portrait');
 const output=bitmap(1024,1536,()=>0xe1a35aff);
 const result=PNG.sync.read(mask.finish(output)),original=PNG.sync.read(base);
 expect([result.width,result.height]).toEqual([w,h]);
 let changed=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const offset=(y*w+x)*4;
  if(chosen(x,y)){original.data.writeUInt32BE(0xe1a35aff,offset);changed++;}
 }
 expect(changed).toBe(mask.count);
 expect(result.data.equals(original.data)).toBe(true);
 expect(()=>mask.finish(base)).toThrow(/dimensions/);
});
it('refuses empty, entire, fuzzy, corrupt and mismatched selections',()=>{
 const base=bitmap(80,70,()=>0xff);
 for(const alpha of [0,125,255])expect(()=>prepareMask(base,bitmap(80,70,()=>alpha),'square')).toThrow();
 expect(()=>prepareMask(base,bitmap(80,71,()=>0),'square')).toThrow(/dimensions/);
 expect(()=>prepareMask(base,Buffer.from('bad'),'square')).toThrow();
 const huge=Buffer.from(base);huge.writeUInt32BE(50000,16);
 expect(()=>prepareMask(huge,base,'square')).toThrow();
});
it('maps masks to the exact target IDs and uses only authorized selections on the current item',async()=>{
 const {width,height}=PNG.sync.read(png);
 const selection=bitmap(width,height,(x,y)=>x===11&&y===10?0:255);
 const id=await store(project,itemId,selection);
 const other=(await items().insertOne(createItem(project,{title:'Another deck',channels:['instagram']},actor))).insertedId.toHexString();
 const foreign=await store(project,other,selection);
 const p={...picture('mask',['s1']),maskIds:[id]};
 await expect(estimate({...p,maskIds:[foreign]})).rejects.toThrow();
 await expect(estimate({...p,slideIds:['s1','s0']})).rejects.toThrow();
 await expect(estimate({...p,mode:'edit'})).rejects.toThrow();
 const quote=await estimate(p);
 expect(quote).toMatchObject({reservationMicros:460000,image:{targets:[{slideId:'s1',masked:true}]}});
 const different=await store(project,itemId,bitmap(width,height,(x,y)=>x===9&&y===9?0:255));
 const value=await request(p);
 await expect(queueStudio(req,project,itemId,{...value,options:{picture:{...p,maskIds:[different]}}})).rejects.toThrow(/estimate|cost/i);
 const output=bitmap(1024,1024,()=>0x123456ff);
 const network=vi.fn(async(_url:string,_init:RequestInit)=>new Response(JSON.stringify({
  data:[{b64_json:output.toString('base64')}],usage:{input_tokens:100,output_tokens:10},
 }),{status:200}));
 vi.stubGlobal('fetch',network);
 const job=await queueStudio(req,project,itemId,value);
 await processStudioJob(job._id);
 expect(network).toHaveBeenCalledTimes(1);
 const [url,init]=network.mock.calls[0]!;
 expect(url).toBe('https://api.openai.com/v1/images/edits');
 const form=init.body as FormData;
 expect(form.getAll('image[]')).toHaveLength(1);
 expect(form.get('prompt')).toContain('transparent area');
 const alpha=PNG.sync.read(Buffer.from(await (form.get('mask') as File).arrayBuffer()));
 expect([alpha.width,alpha.height]).toEqual([1024,1024]);
 expect(alpha.data.some((v,i)=>i%4===3&&v===0)).toBe(true);
 const result=await row(job._id);
 expect(result?.state).toBe('generated');
 const file=await imageBytes(project,itemId,result!.result![1]!.assetId!,25000000);
 const original=PNG.sync.read(png);
 original.data.writeUInt32BE(0x123456ff,(width*10+11)*4);
 expect(PNG.sync.read(file!.bytes).data.equals(original.data)).toBe(true);
 expect(result?.result?.[0]?.assetId).toBe(assetId);
});

it('applies each independent selection only to its matching slide under one confirmation',async()=>{
 const source=PNG.sync.read(png);
 const selections=await Promise.all([1,2].map(n=>store(project,itemId,bitmap(source.width,source.height,(x,y)=>x===n&&y===2?0:255))));
 const p={...picture('mask',['s0','s1']),maskIds:selections};
 const job=await queueStudio(req,project,itemId,await request(p));
 const bytes=bitmap(1024,1024,()=>0x2982bbff);
 const generateImage=vi.fn(async()=>({...returned,bytes}));
 await processStudioJob(job._id,{generate,generateImage});
 const finished=await row(job._id);
 expect(finished).toMatchObject({state:'generated',reservationMicros:920000,costMicros:400});
 for(let i=0;i<2;i++){
  const file=await imageBytes(project,itemId,finished!.result![i]!.assetId!,25000000);
  const expected=Buffer.from(source.data);
  expected.writeUInt32BE(0x2982bbff,(source.width*2+i+1)*4);
  expect(PNG.sync.read(file!.bytes).data.equals(expected)).toBe(true);
 }
});
