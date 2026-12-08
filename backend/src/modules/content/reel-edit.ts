import mongoose from 'mongoose';
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,readdir,readFile,rm,stat,statfs} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Request} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {logger} from '../../lib/logger.js';
import {registerTick} from '../../lib/scheduler.js';
import {assertPermission,can,type PolicyRequest} from '../access/policy.js';
import {db,withWrite,assets,items,quotaRoom,reserve as reserveQuota,settle as releaseQuota} from './storage.js';
import {upload,uploadsEnabled,saveAssetTo,maxBytes} from './assets.js';
import {id,type channel as channelSchema} from './workflow.js';
import {accessContext} from './studio.js';
import {readReel} from './reel.js';
import {storePaid} from './reel-stills.js';
import {takesForEdit} from './reel-clips.js';
import {readMp4,Mp4Error} from './mp4-lite.js';
import {runProgram,videoTools,type Runner,type VideoTools} from './video-tools.js';
/**
 * Putting a reel together: a saved edit, and the render that turns it into one MP4 on the server.
 *
 * An edit is a list of cuts in order. Each cut takes its picture from a take of this reel, or from an image of this item
 * held for a time (which is how a text card or an end card is made), between an in point and an out point, at a constant
 * speed. A cut may carry one overlay image, faded in and out, and joins the cut before it with a hard cut or a dissolve.
 * The sound is none, or the sound of one MP4 of this item from a start point.
 *
 * Text never reaches the server as text. The edit screen draws every overlay and card with Maple's own renderer and
 * uploads the result as an image, so what is laid over the video is pixels a person has already seen.
 *
 * A render sends nothing to any provider and spends nothing. It runs the server's video tool as a child process with a
 * list of arguments, one render at a time for the whole server, at low priority, within hard limits, in a working folder
 * of its own that is removed afterwards. File names are made here, by position, so nothing a person typed reaches a
 * path or the tool's filter graph. The scheduler does not wait for it, and the write gate is entered only to claim the
 * render and to store its result.
 */
type Channel=z.infer<typeof channelSchema>;
/** The hard limits of one edit and one render. */
export const editLimits={cuts:60,totalMs:180000,cutMinMs:300,cutMaxMs:30000,inputBytes:400*1024*1024,wallMs:10*60000,outputBytes:maxBytes,width:1080,height:1920,fps:30,overlayFadeMs:2000,joinMinMs:100,joinMaxMs:2000,threads:2} as const;
const key=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const cutSchema=z.object({
 id:key,
 source:z.discriminatedUnion('kind',[z.object({kind:z.literal('take'),takeId:id}).strict(),z.object({kind:z.literal('image'),assetId:id}).strict()]),
 inMs:z.number().int().min(0).max(3600000),outMs:z.number().int().min(1).max(3600000),
 speed:z.number().min(0.25).max(4),
 overlay:z.object({assetId:id,fadeMs:z.number().int().min(0).max(editLimits.overlayFadeMs)}).strict().optional(),
 join:z.enum(['cut','dissolve']),joinMs:z.number().int().min(editLimits.joinMinMs).max(editLimits.joinMaxMs).optional(),
}).strict().refine(cut=>cut.outMs>cut.inMs,'A cut ends after it begins.');
const soundSchema=z.discriminatedUnion('kind',[z.object({kind:z.literal('none')}).strict(),z.object({kind:z.literal('asset'),assetId:id,startMs:z.number().int().min(0).max(3600000)}).strict()]);
export const reelEditSchema=z.object({cuts:z.array(cutSchema).min(1).max(editLimits.cuts).refine(cuts=>new Set(cuts.map(cut=>cut.id)).size===cuts.length,'Cut IDs must be unique.'),sound:soundSchema}).strict();
export type ReelEdit=z.infer<typeof reelEditSchema>;
type EditCut=ReelEdit['cuts'][number];
type EditDoc={_id:string;projectId:string;itemId:string;channel:Channel;revision:number;cuts:EditCut[];sound:ReelEdit['sound'];updatedBy:string;updatedAt:string};
/** One cut as the render reads it: where its picture is stored, and its length on screen. */
type Resolved={cuts:{id:string;kind:'take'|'image';assetId:string;inMs:number;outMs:number;speed:number;lengthMs:number;overlay?:{assetId:string;fadeMs:number};join:'cut'|'dissolve';joinMs:number}[];sound?:{assetId:string;startMs:number};totalMs:number;inputBytes:number};
type Render={_id:string;projectId:string;itemId:string;channel:Channel;actor:string;editRevision:number;editHash:string;plan:Resolved;state:'queued'|'running'|'rendered'|'failed';assetId?:string;video?:{durationMs:number;width:number;height:number;audio:boolean};size?:number;error?:string;createdAt:string;startedAt?:string;finishedAt?:string};
const edits=()=>db().collection<EditDoc>('content_reel_edits');
const renders=()=>db().collection<Render>('content_reel_renders');
const editKey=(itemId:string,channel:Channel)=>itemId+':'+channel;
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const restoreBlocked=async()=>(await db().collection<{_id:string;lastBackup?:string}>('content_control').findOne({_id:'gate'}))?.lastBackup==='in_progress';
const now=()=>new Date().toISOString();
const imageMimes=['image/png','image/jpeg','image/webp'];
/** How long a cut lasts on screen: its span of the source, at its speed. An image is held for its span. */
export const cutLengthMs=(cut:Pick<EditCut,'inMs'|'outMs'|'speed'|'source'>)=>Math.round((cut.outMs-cut.inMs)/(cut.source.kind==='image'?1:cut.speed));
/**
 * Holds an edit to what is stored: every source is a take of this reel or an image of this item, every span lies inside its
 * source, every overlay is a PNG of this item, and the whole fits the limits. Answers the edit as the render will read it.
 */
async function resolveEdit(projectId:string,itemId:string,channel:Channel,edit:ReelEdit,tools:VideoTools):Promise<Resolved>{
 const takes=new Map((await takesForEdit(projectId,itemId,channel)).map(take=>[take.id,take]));
 const wanted=[...new Set([...edit.cuts.flatMap(cut=>[cut.source.kind==='image'?cut.source.assetId:undefined,cut.overlay?.assetId]),edit.sound.kind==='asset'?edit.sound.assetId:undefined,...edit.cuts.flatMap(cut=>cut.source.kind==='take'?[takes.get(cut.source.takeId)?.assetId]:[])].filter((value):value is string=>!!value))];
 const files=new Map((await assets().find({_id:{$in:wanted.map(value=>new mongoose.mongo.ObjectId(value))},projectId,itemId},{projection:{_id:1,mime:1,size:1}}).toArray()).map(asset=>[asset._id.toHexString(),asset]));
 const cuts:Resolved['cuts']=[];let totalMs=0;
 for(const [index,cut] of edit.cuts.entries()){
  const n=index+1;let assetId:string;
  if(cut.source.kind==='take'){
   const take=takes.get(cut.source.takeId),file=take?files.get(take.assetId):undefined;
   if(!take||!file||file.mime!=='video/mp4')throw AppError.badRequest(`Cut ${n} uses a take that is not one of this reel's stored takes.`);
   // A span may run a little past what the header says a clip lasts; it is held to the clip.
   if(cut.inMs>=take.durationMs||cut.outMs>take.durationMs+100)throw AppError.badRequest(`Cut ${n} runs past the end of its take, which lasts ${(take.durationMs/1000).toFixed(1)} seconds.`);
   assetId=take.assetId;
  }else{
   const file=files.get(cut.source.assetId);
   if(!file||!imageMimes.includes(file.mime))throw AppError.badRequest(`Cut ${n} uses an image that is not one of this item's images.`);
   if(cut.inMs!==0)throw AppError.badRequest(`Cut ${n} is an image, which is held from the start for its length.`);
   assetId=cut.source.assetId;
  }
  const lengthMs=cutLengthMs(cut);
  if(lengthMs<editLimits.cutMinMs||lengthMs>editLimits.cutMaxMs)throw AppError.badRequest(`Cut ${n} would last ${(lengthMs/1000).toFixed(1)} seconds on screen. A cut lasts ${editLimits.cutMinMs/1000} to ${editLimits.cutMaxMs/1000} seconds.`);
  if(cut.overlay){const file=files.get(cut.overlay.assetId);if(!file||file.mime!=='image/png')throw AppError.badRequest(`The overlay of cut ${n} is not a PNG image of this item.`);
   if(cut.overlay.fadeMs*2>lengthMs)throw AppError.badRequest(`The overlay of cut ${n} fades for longer than the cut lasts.`);}
  let join=cut.join,joinMs=0;
  if(index===0){if(cut.join!=='cut')throw AppError.badRequest('The first cut has nothing before it to dissolve from.');}
  else if(cut.join==='dissolve'){
   // A build of the tool without the dissolve filter joins with a hard cut instead; the screen says so before a render.
   if(!tools.available||!tools.dissolve)join='cut';
   else{joinMs=cut.joinMs??500;const before=cuts[index-1]!;if(joinMs*2>lengthMs||joinMs*2>before.lengthMs)throw AppError.badRequest(`The dissolve into cut ${n} is longer than half of the cuts it joins.`);}
  }
  cuts.push({id:cut.id,kind:cut.source.kind,assetId,inMs:cut.inMs,outMs:cut.outMs,speed:cut.source.kind==='image'?1:cut.speed,lengthMs,...(cut.overlay?{overlay:cut.overlay}:{}),join,joinMs});
  totalMs+=lengthMs-joinMs;
 }
 if(totalMs>editLimits.totalMs)throw AppError.badRequest(`This edit would last ${(totalMs/1000).toFixed(1)} seconds. A reel is put together up to ${editLimits.totalMs/1000} seconds.`);
 let sound:Resolved['sound'];
 if(edit.sound.kind==='asset'){
  const file=files.get(edit.sound.assetId);
  if(!file||file.mime!=='video/mp4')throw AppError.badRequest('The sound must come from an MP4 of this item: a take, or a file uploaded to the item.');
  sound={assetId:edit.sound.assetId,startMs:edit.sound.startMs};
 }
 const used=new Set([...cuts.flatMap(cut=>[cut.assetId,cut.overlay?.assetId]),sound?.assetId].filter((value):value is string=>!!value));
 const inputBytes=[...used].reduce((sum,value)=>sum+(files.get(value)?.size??0),0);
 if(inputBytes>editLimits.inputBytes)throw AppError.badRequest('The files this edit uses are too large to put together in one render. Use fewer or shorter sources.');
 return {cuts,...(sound?{sound}:{}),totalMs,inputBytes};
}
const seconds=(ms:number)=>(ms/1000).toFixed(3);
/**
 * The arguments for the video tool. `files` names the working file of each asset; every name was made by this code. All
 * numbers are formatted here. Nothing a person typed is in the result: an edit holds IDs and numbers only.
 */
export function renderArguments(plan:Resolved,files:Map<string,string>,output:string){
 const {width,height,fps}=editLimits,inputs:string[]=[],graph:string[]=[];let count=0;
 const input=(options:string[],assetId:string)=>{inputs.push(...options,'-i',files.get(assetId)!);return count++;};
 const joined:{label:string;lengthMs:number}[]=[];
 plan.cuts.forEach((cut,index)=>{
  const length=seconds(cut.lengthMs);
  const source=cut.kind==='take'?input(['-ss',seconds(cut.inMs),'-t',seconds(cut.outMs-cut.inMs)],cut.assetId):input(['-loop','1','-framerate',String(fps),'-t',length],cut.assetId);
  let label=`c${index}`;
  graph.push(`[${source}:v]setpts=(PTS-STARTPTS)/${cut.speed.toFixed(3)},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps},format=yuv420p,trim=duration=${length},setpts=PTS-STARTPTS[${label}]`);
  if(cut.overlay){
   const over=input(['-loop','1','-framerate',String(fps),'-t',length],cut.overlay.assetId),fade=cut.overlay.fadeMs?`,fade=t=in:st=0:d=${seconds(cut.overlay.fadeMs)}:alpha=1,fade=t=out:st=${seconds(cut.lengthMs-cut.overlay.fadeMs)}:d=${seconds(cut.overlay.fadeMs)}:alpha=1`:'';
   graph.push(`[${over}:v]scale=${width}:${height},format=rgba${fade}[o${index}]`,`[${label}][o${index}]overlay=0:0:shortest=1,format=yuv420p[c${index}o]`);label=`c${index}o`;
  }
  joined.push({label,lengthMs:cut.lengthMs});
 });
 // The cuts are joined one after another: a hard cut is a concatenation, a dissolve a cross-fade that starts before the earlier cut ends.
 let label=joined[0]!.label,lengthMs=joined[0]!.lengthMs;
 for(let index=1;index<joined.length;index++){
  const cut=plan.cuts[index]!,next=joined[index]!,out=`j${index}`;
  if(cut.join==='dissolve'&&cut.joinMs){graph.push(`[${label}][${next.label}]xfade=transition=fade:duration=${seconds(cut.joinMs)}:offset=${seconds(lengthMs-cut.joinMs)}[${out}]`);lengthMs+=next.lengthMs-cut.joinMs;}
  else{graph.push(`[${label}][${next.label}]concat=n=2:v=1:a=0[${out}]`);lengthMs+=next.lengthMs;}
  label=out;
 }
 const total=seconds(plan.totalMs),maps=['-map',`[${label}]`];
 if(plan.sound){
  const source=input(['-ss',seconds(plan.sound.startMs),'-t',total],plan.sound.assetId),fade=Math.min(300,Math.floor(plan.totalMs/4));
  graph.push(`[${source}:a]atrim=duration=${total},asetpts=PTS-STARTPTS,aresample=48000,afade=t=out:st=${seconds(plan.totalMs-fade)}:d=${seconds(fade)}[sound]`);maps.push('-map','[sound]');
 }
 // The picture's share of the file is held under what one stored asset may be, whatever the edit's length.
 const kbps=Math.max(600,Math.min(6000,Math.floor(editLimits.outputBytes*0.85*8/(plan.totalMs/1000)/1000)-(plan.sound?160:0)));
 return ['-nostdin','-hide_banner','-loglevel','error','-y','-threads',String(editLimits.threads),...inputs,'-filter_complex',graph.join(';'),...maps,
  '-c:v','libx264','-preset','veryfast','-crf','21','-maxrate',kbps+'k','-bufsize',kbps*2+'k','-pix_fmt','yuv420p','-r',String(fps),
  ...(plan.sound?['-c:a','aac','-b:a','160k','-ar','48000','-ac','2']:['-an']),'-movflags','+faststart','-t',total,'-fs',String(editLimits.outputBytes),'-f','mp4',output];
}
const toolsWire=(tools:VideoTools)=>tools.available?{available:true as const,dissolve:tools.dissolve}:{available:false as const,reason:tools.reason};
const renderWire=(render:Render)=>({id:render._id,state:render.state,editRevision:render.editRevision,seconds:render.plan.totalMs/1000,cuts:render.plan.cuts.length,...(render.assetId?{assetId:render.assetId,mime:'video/mp4',size:render.size}:{}),...(render.video?{video:render.video}:{}),...(render.error?{error:render.error}:{}),createdAt:render.createdAt,...(render.finishedAt?{finishedAt:render.finishedAt}:{})});
/** The edit of a reel as the screen shows it: what is saved, what it can be made from, the latest renders, and whether this server can render. */
export async function reelEditWire(req:PolicyRequest,projectId:string,itemId:string,channel:Channel){
 const item=await readReel(req,projectId,itemId,channel),reel=item.reels?.[channel],ctx=accessContext(item,req.admin!.id),tools=await videoTools();
 const saved=await edits().findOne({_id:editKey(itemId,channel),projectId}),takes=await takesForEdit(projectId,itemId,channel);
 const positions=new Map((reel?.scenes??[]).map((scene,index)=>[scene.id,index+1]));
 const files=new Map((takes.length?await assets().find({_id:{$in:takes.map(take=>new mongoose.mongo.ObjectId(take.assetId))},projectId,itemId},{projection:{_id:1,mime:1,size:1}}).toArray():[]).map(asset=>[asset._id.toHexString(),asset]));
 const made=new Set([...(await db().collection<{assetId:string}>('content_reel_stills').find({projectId,itemId,kind:'strip'},{projection:{assetId:1}}).limit(200).toArray()).map(row=>row.assetId)]);
 const images=(await assets().find({projectId,itemId,mime:{$in:imageMimes},size:{$gt:0}},{projection:{_id:1,mime:1,size:1}}).sort({_id:-1}).limit(80).toArray()).filter(asset=>!made.has(asset._id.toHexString())).map(asset=>({assetId:asset._id.toHexString(),mime:asset.mime,size:asset.size}));
 const latest=await renders().find({projectId,itemId,channel}).sort({createdAt:-1}).limit(5).toArray();
 const edit=await can(req,'content','update',ctx),uploads=await can(req,'content','upload',ctx);
 return {revision:item.revision,storyboardRevision:reel?.revision??null,tools:toolsWire(tools),limits:{cuts:editLimits.cuts,totalSeconds:editLimits.totalMs/1000,cutMinSeconds:editLimits.cutMinMs/1000,cutMaxSeconds:editLimits.cutMaxMs/1000,width:editLimits.width,height:editLimits.height,fps:editLimits.fps,outputBytes:editLimits.outputBytes},
  edit:saved?{revision:saved.revision,cuts:saved.cuts,sound:saved.sound,updatedAt:saved.updatedAt}:null,
  takes:takes.filter(take=>files.has(take.assetId)).map(take=>({id:take.id,sceneId:take.sceneId,position:positions.get(take.sceneId)??null,kind:take.kind,seconds:take.seconds,durationMs:take.durationMs,audio:take.audio,chosen:take.chosen,assetId:take.assetId,mime:'video/mp4',size:files.get(take.assetId)!.size})),
  images,renders:latest.map(renderWire),
  capabilities:{edit,render:edit&&uploads&&uploadsEnabled()}};
}
const saveInput=z.object({revision:z.number().int().min(0),edit:z.unknown()}).strict();
/** Saves the edit. It is held to what is stored when it is saved, and again when it is rendered. */
export async function saveReelEdit(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=saveInput.parse(value),edit=reelEditSchema.parse(input.edit);
 return withWrite(async()=>{
  await readReel(req,projectId,itemId,channel,'update');
  await resolveEdit(projectId,itemId,channel,edit,await videoTools());
  const _id=editKey(itemId,channel),old=await edits().findOne({_id,projectId});
  if((old?.revision??0)!==input.revision)throw AppError.conflict('This edit changed. Reload before saving.');
  const next:EditDoc={_id,projectId,itemId,channel,revision:input.revision+1,cuts:edit.cuts,sound:edit.sound,updatedBy:req.admin!.id,updatedAt:now()};
  try{if(old){if(!(await edits().replaceOne({_id,revision:input.revision},next)).modifiedCount)throw AppError.conflict('This edit changed. Reload before saving.');}else await edits().insertOne(next);}
  catch(error){if(error instanceof Error&&'code'in error&&error.code===11000)throw AppError.conflict('This edit changed. Reload before saving.');throw error;}
  return {edit:{revision:next.revision,cuts:next.cuts,sound:next.sound,updatedAt:next.updatedAt}};
 });
}
const queueInput=z.object({eventId:z.string().uuid(),revision:z.number().int().min(1)}).strict();
/** Queues a render of the saved edit. Nothing is run here. One render per reel can be waiting or running. */
export async function queueReelRender(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=queueInput.parse(value);
 return withWrite(async()=>{
  if(await restoreBlocked())throw AppError.conflict('Rendering is paused by a backup or restore. Complete recovery before continuing.');
  const item=await readReel(req,projectId,itemId,channel,'update');
  await assertPermission(req,'content','upload',accessContext(item,req.admin!.id));
  if(!uploadsEnabled())throw AppError.unavailable('Private media recovery must be ready first.');
  const tools=await videoTools();
  if(!tools.available)throw AppError.conflict(tools.reason);
  const _id='reel-render:'+req.admin!.id+':'+input.eventId,old=await renders().findOne({_id});
  if(old){if(old.projectId!==projectId||old.itemId!==itemId||old.channel!==channel||old.editRevision!==input.revision)throw AppError.conflict('This request ID was already used.');return old;}
  const saved=await edits().findOne({_id:editKey(itemId,channel),projectId});
  if(!saved)throw AppError.conflict('Save the edit first.');
  if(saved.revision!==input.revision)throw AppError.conflict('The edit changed. Reload before rendering.');
  const plan=await resolveEdit(projectId,itemId,channel,{cuts:saved.cuts,sound:saved.sound},tools);
  if(await quotaRoom()<editLimits.outputBytes)throw new AppError(413,'QUOTA','Content storage has no room for the finished video. Free some storage first.');
  await renders().createIndex({itemId:1,channel:1},{name:'reel_active_render',unique:true,partialFilterExpression:{state:{$in:['queued','running']}}});
  await renders().createIndex({projectId:1,itemId:1,channel:1,createdAt:-1},{name:'reel_renders_by_reel'});
  await renders().createIndex({state:1,createdAt:1},{name:'reel_renders_by_state'});
  // One render at a time for the whole server, whatever process claims it: only one row can be running.
  await renders().createIndex({state:1},{name:'reel_one_render_running',unique:true,partialFilterExpression:{state:'running'}});
  await expireRenders(new Date(),{itemId,channel});
  const row:Render={_id,projectId,itemId,channel,actor:req.admin!.id,editRevision:saved.revision,editHash:digest(plan),plan,state:'queued',createdAt:now()};
  try{await renders().insertOne(row);return row;}
  catch(error){
   if(!(error instanceof Error&&'code'in error&&error.code===11000))throw error;
   const same=await renders().findOne({_id});if(same)return same;
   throw AppError.conflict('This reel is already being rendered. Wait for that render to finish.');
  }
 });
}
/** Where working files go: the content staging path, or the system's temporary folder. Each render has a folder of its own there. */
const stagingRoot=()=>process.env.CONTENT_STAGING_PATH||tmpdir();
const workName=/^maple-render-[a-f0-9]{24}$/;
const stream=(path:string,size:number)=>{const out=createReadStream(path) as unknown as Request;out.get=((name:string)=>name==='content-type'?'video/mp4':name==='content-length'?String(size):undefined) as Request['get'];return out;};
/** How long a render may be waited for before it is closed, and a queued one before it is given up. */
const renderForMs=editLimits.wallMs+10*60000,queuedForMs=45*60000;
const failed=(key:string,from:Render['state'],error:string)=>renders().updateOne({_id:key,state:from},{$set:{state:'failed',error,finishedAt:now()}});
/**
 * Renders one queued edit. Inside the write gate the render is claimed; outside it the sources are copied to a working
 * folder and the tool is run; inside the gate again the result is stored. The working folder is removed whatever happens.
 */
export async function processReelRender(key:string,deps:{run:Runner}={run:runProgram}){
 const render=await withWrite(async()=>{
  if(await restoreBlocked())return null;
  // Another render is running somewhere on this server: this one stays queued for its turn.
  try{return await renders().findOneAndUpdate({_id:key,state:'queued'},{$set:{state:'running',startedAt:now()}},{returnDocument:'after'});}
  catch(error){if(error instanceof Error&&'code'in error&&error.code===11000)return null;throw error;}
 });
 if(!render)return;
 const gated=async<T>(work:()=>Promise<T>):Promise<T>=>{for(let attempt=0;;attempt++){let entered=false;try{return await withWrite(()=>{entered=true;return work();});}catch(error){if(entered||!(error instanceof AppError&&error.statusCode===503)||attempt>=renderTiming.gateTries)throw error;await new Promise(resolve=>setTimeout(resolve,renderTiming.gatePollMs));}}};
 const folder=join(stagingRoot(),'maple-render-'+randomBytes(12).toString('hex')),ticket='render-'+randomBytes(12).toString('hex');
 let room=false,problem='The video could not be put together.';
 try{
  const tools=await videoTools();
  if(!tools.available)throw new AppError(409,'TOOLS',tools.reason);
  // The disk the working files go on must have room for the sources, the result and a margin.
  const space=await statfs(stagingRoot());
  if(space.bavail*space.bsize<render.plan.inputBytes+editLimits.outputBytes*2+256*1024*1024)throw new AppError(503,'SPACE','The server has too little free disk space to put this video together just now. Try again later.');
  await reserveQuota(ticket,editLimits.outputBytes);room=true;
  await mkdir(folder,{mode:0o700});
  // Every source is copied to a file named by its position. No name comes from a person.
  const files=new Map<string,string>(),used=[...new Set([...render.plan.cuts.flatMap(cut=>[cut.assetId,cut.overlay?.assetId]),render.plan.sound?.assetId].filter((value):value is string=>!!value))];
  for(const [index,assetId] of used.entries()){
   const path=join(folder,'source-'+index),saved=await saveAssetTo(render.projectId,render.itemId,assetId,path,maxBytes*10,[...imageMimes,'video/mp4']);
   if(!saved)throw new AppError(409,'SOURCE','A file this edit uses is no longer stored. Save the edit again, then render.');
   files.set(assetId,path);
  }
  if(render.plan.sound){
   // A file with no sound in it cannot give the edit its sound: said plainly, before the tool is run.
   let audio=false;try{audio=readMp4(await readFile(files.get(render.plan.sound.assetId)!)).audio;}catch(error){if(!(error instanceof Mp4Error))throw error;}
   if(!audio)throw new AppError(409,'SOUND','The file chosen for the sound has no sound in it. Choose another, or render without sound.');
  }
  const output=join(folder,'output.mp4'),result=await deps.run(tools.path,renderArguments(render.plan,files,output),{timeoutMs:editLimits.wallMs,cwd:folder,lowPriority:true,keep:4096});
  if(result.timedOut)throw new AppError(504,'TIME',`Putting this video together took longer than ${editLimits.wallMs/60000} minutes and was stopped. Shorten the edit.`);
  if(result.code!==0){logger.warn({render:key,code:result.code,signal:result.signal,tail:result.stderr.slice(-600)},'reel render: the video tool failed');throw new AppError(502,'TOOL','The video tool could not put this edit together.');}
  const size=(await stat(output)).size;
  if(size<=0||size>editLimits.outputBytes)throw new AppError(502,'SIZE','The finished video is larger than Maple stores for one file. Shorten the edit.');
  let info:ReturnType<typeof readMp4>;
  try{info=readMp4(await readFile(output));}catch{throw new AppError(502,'OUTPUT','The video tool did not produce a video Maple can read.');}
  // The result is what was asked for: the reel's frame, and the edit's length give or take half a second.
  if(info.width!==editLimits.width||info.height!==editLimits.height||Math.abs(info.durationMs-render.plan.totalMs)>500)throw new AppError(502,'OUTPUT','The finished video is not the size or length of the edit, so it was not kept.');
  await releaseQuota(ticket,editLimits.outputBytes,0).catch(()=>{});room=false;
  await gated(async()=>{
   const asset=await storePaid(()=>upload(stream(output,size),render.projectId,render.itemId,async()=>{
    if(!await items().findOne({_id:new mongoose.mongo.ObjectId(render.itemId),projectId:render.projectId,deleted:{$ne:true}} as never,{projection:{_id:1}}))throw AppError.notFound('The item this video was made for is gone.');
    if(!await renders().findOne({_id:key,state:'running'},{projection:{_id:1}}))throw AppError.conflict('Rendering was interrupted.');
   },{readAsMp4:true}));
   await renders().updateOne({_id:key,state:'running'},{$set:{state:'rendered',assetId:asset.id,size:asset.size,video:{durationMs:info.durationMs,width:info.width,height:info.height,audio:info.audio},finishedAt:now()}});
  });
 }catch(error){
  // Only words written here reach the record. What the tool printed goes to the server's log.
  if(error instanceof AppError&&['TOOLS','SPACE','SOURCE','SOUND','TIME','TOOL','SIZE','OUTPUT','QUOTA'].includes(error.code))problem=error.message;
  else logger.warn({render:key,err:error},'reel render: failed');
  await gated(()=>failed(key,'running',problem)).catch(()=>{});
 }finally{
  if(room)await releaseQuota(ticket,editLimits.outputBytes,0).catch(()=>{});
  await rm(folder,{recursive:true,force:true}).catch(()=>{});
 }
}
/** How a write waits for the gate after a render. Tests shorten it. */
export const renderTiming={gateTries:180,gatePollMs:5000};
/** Closes renders that were queued and never started, or whose worker stopped. Nothing was sent anywhere and nothing is owed. */
async function expireRenders(at:Date,only:{itemId?:string;channel?:Channel}={}){
 await renders().updateMany({state:'queued',createdAt:{$lt:new Date(at.getTime()-queuedForMs).toISOString()},...only},{$set:{state:'failed',finishedAt:at.toISOString(),error:'This render was never started. Render again.'}});
 await renders().updateMany({state:'running',startedAt:{$lt:new Date(at.getTime()-renderForMs).toISOString()},...only},{$set:{state:'failed',finishedAt:at.toISOString(),error:'This render stopped before it finished. Render again.'}});
}
export async function recoverReelRenders(at=new Date()){
 return withWrite(async()=>{if(await restoreBlocked())return;await expireRenders(at);});
}
/** Removes working folders that a stopped process left behind: only folders with this code's own name, older than any render can be. */
export async function sweepRenderFolders(at=new Date()){
 let removed=0;
 for(const name of await readdir(stagingRoot()).catch(()=>[] as string[])){
  if(!workName.test(name))continue;
  const path=join(stagingRoot(),name),info=await stat(path).catch(()=>null);
  if(info?.isDirectory()&&at.getTime()-info.mtimeMs>renderForMs){await rm(path,{recursive:true,force:true}).catch(()=>{});removed++;}
 }
 return removed;
}
// One render at a time for the whole server, started by the scheduler and never waited for by it.
let working=false;
registerTick('content-reel-renders',async()=>{
 if(process.env.CONTENT_WORKSPACE_ENABLED!=='true'||await restoreBlocked())return;
 await recoverReelRenders();
 if(working)return;
 if(await renders().findOne({state:'running'},{projection:{_id:1}}))return;
 const next=await renders().findOne({state:'queued'},{sort:{createdAt:1}});if(!next)return;
 working=true;void processReelRender(next._id).catch(()=>{}).finally(()=>{working=false;void sweepRenderFolders().catch(()=>{});});
});
