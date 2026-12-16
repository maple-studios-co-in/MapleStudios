import mongoose from 'mongoose';
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,readdir,readFile,rm,stat,statfs} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import type {Request} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {logger} from '../../lib/logger.js';
import {registerTick} from '../../lib/scheduler.js';
import {assertPermission,can,type PolicyRequest} from '../access/policy.js';
import {db,withWrite,assets,items,quotaRoom,reserve as reserveQuota,settle as releaseQuota,beginArchive,archiveNotes,unchargeArchive,abortArchive,endArchive} from './storage.js';
import {upload,uploadsEnabled,saveAssetTo,assetBytes,validSignature,maxBytes,audioBytes,audioMimes,removeLocalAsset,remoteVideo,claimForArchive,releaseArchiveClaim,releaseUnownedArchiveClaim} from './assets.js';
import {imageDimensions} from './studio-provider.js';
import {readAudio,AudioError} from './audio-lite.js';
import {estimateBeats,type BeatEstimate} from './beat-lite.js';
import {id,type channel as channelSchema} from './workflow.js';
import {accessContext} from './studio.js';
import {readReel} from './reel.js';
import {storePaid} from './reel-stills.js';
import {takesForEdit} from './reel-clips.js';
import {readMp4,readMp4Tracks,Mp4Error} from './mp4-lite.js';
import {runProgram,videoTools,type Runner,type VideoTools} from './video-tools.js';
/**
 * Putting a reel together: a saved edit, and the render that turns it into one MP4 on the server.
 *
 * An edit is a list of cuts in order. Each cut takes its picture from a take of this reel, or from an image of this item
 * held for a time (which is how a text card or an end card is made), between an in point and an out point, at a constant
 * speed. A cut may carry one overlay image, faded in and out, and joins the cut before it with a hard cut or a dissolve.
 * The sound is none, or one sound from a start point: that of a take of this reel, or a sound track added to this item
 * whose use a person has vouched for.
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
/** An overlay or a card is an image from a browser: it is held to the reel's frame and to this size before the video tool ever opens it. */
export const editImageBytes=8*1024*1024;
export const editLimits={cuts:60,totalMs:180000,cutMinMs:300,cutMaxMs:30000,inputBytes:400*1024*1024,wallMs:10*60000,outputBytes:maxBytes,width:1080,height:1920,fps:30,overlayFadeMs:2000,joinMinMs:100,joinMaxMs:2000,threads:2} as const;
const key=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
/** How the camera moves over a still picture. */
export const cutMotions=['push-in','pull-out','pan-left','pan-right','tilt-up','tilt-down'] as const;
/** How a soft join looks: a cross-fade, the next picture sliding or wiping in, or a dip to black. */
export const joinLooks={fade:'fade',slide:'slideleft',wipe:'wipeleft',dip:'fadeblack'} as const;
/** A caption is a strip of exactly this size, drawn by the screen. One strip is on at a time. */
export const captionFrame={width:1080,height:420,most:120} as const;
const gainDb=z.number().min(-40).max(12);
const clipOfSound=z.object({id:key,assetId:id,atMs:z.number().int().min(0).max(editLimits.totalMs),gainDb:gainDb.optional(),sceneId:key.optional()}).strict();
const cutSchema=z.object({
 id:key,
 source:z.discriminatedUnion('kind',[z.object({kind:z.literal('take'),takeId:id}).strict(),z.object({kind:z.literal('image'),assetId:id}).strict()]),
 inMs:z.number().int().min(0).max(3600000),outMs:z.number().int().min(1).max(3600000),
 speed:z.number().min(0.25).max(4),
 overlay:z.object({assetId:id,fadeMs:z.number().int().min(0).max(editLimits.overlayFadeMs),/** Text that rises into place as it fades in. */enter:z.enum(['fade','rise']).optional(),/** What the image says, for the screen and the review. It is never given to the video tool. */text:z.string().max(240).optional()}).strict().optional(),
 join:z.enum(['cut','dissolve']),joinMs:z.number().int().min(editLimits.joinMinMs).max(editLimits.joinMaxMs).optional(),look:z.enum(['fade','slide','wipe','dip']).optional(),
 motion:z.enum(cutMotions).optional(),/** The scene this cut shows, so a review can name it. */sceneId:key.optional(),
}).strict().refine(cut=>cut.outMs>cut.inMs,'A cut ends after it begins.');
const soundSchema=z.discriminatedUnion('kind',[z.object({kind:z.literal('none')}).strict(),z.object({kind:z.literal('asset'),assetId:id,startMs:z.number().int().min(0).max(3600000)}).strict()]);
export const reelEditSchema=z.object({cuts:z.array(cutSchema).min(1).max(editLimits.cuts).refine(cuts=>new Set(cuts.map(cut=>cut.id)).size===cuts.length,'Cut IDs must be unique.'),sound:soundSchema,
 /** Timed captions over the whole video. Like every other text, each is an image drawn by the screen; its words are kept beside it for the review. */
 captions:z.object({y:z.number().int().min(0).max(editLimits.height-captionFrame.height),items:z.array(z.object({id:key,assetId:id,startMs:z.number().int().min(0).max(editLimits.totalMs),endMs:z.number().int().min(1).max(editLimits.totalMs),text:z.string().max(200),sceneId:key.optional()}).strict()).max(captionFrame.most)}).strict().optional(),
 /** Recorded voice lines and sound effects, each placed at a time. */
 voice:z.array(clipOfSound).max(30).optional(),effects:z.array(clipOfSound).max(20).optional(),
 /** The level of the music or take under everything else, and whether it steps back while a voice speaks. */
 soundGainDb:gainDb.optional(),duck:z.boolean().optional()}).strict();
export type ReelEdit=z.infer<typeof reelEditSchema>;
type EditCut=ReelEdit['cuts'][number];
type Extra=Pick<ReelEdit,'captions'|'voice'|'effects'|'soundGainDb'|'duck'>;
/** The parts of an edit beside its cuts and its sound, without the ones that are not set. */
const extraOf=(edit:Extra):Extra=>({...(edit.captions?.items.length?{captions:edit.captions}:{}),...(edit.voice?.length?{voice:edit.voice}:{}),...(edit.effects?.length?{effects:edit.effects}:{}),...(edit.soundGainDb!==undefined?{soundGainDb:edit.soundGainDb}:{}),...(edit.duck!==undefined?{duck:edit.duck}:{})});
type EditDoc=Extra&{_id:string;projectId:string;itemId:string;channel:Channel;revision:number;cuts:EditCut[];sound:ReelEdit['sound'];updatedBy:string;updatedAt:string};
/** One cut as the render reads it: where its picture is stored, and its length on screen. */
type Resolved={cuts:{id:string;kind:'take'|'image';assetId:string;inMs:number;outMs:number;speed:number;lengthMs:number;overlay?:{assetId:string;fadeMs:number;enter?:'fade'|'rise'};join:'cut'|'dissolve';joinMs:number;look?:keyof typeof joinLooks;motion?:typeof cutMotions[number]}[];sound?:{assetId:string;startMs:number;kind?:'take'|'track'};
 captions?:{y:number;items:{assetId:string;startMs:number;endMs:number}[]};clips?:{bus:'voice'|'effect';assetId:string;atMs:number;gainDb:number}[];soundGainDb?:number;duck?:boolean;totalMs:number;inputBytes:number};
/** A sound track of an item: an MP3 or M4A the person uploaded, with its name and length, who said they may use it, and its beat when that was found. */
type Track={_id:string;projectId:string;itemId:string;mime:string;size:number;name:string;durationMs:number;approximate:boolean;uploadedBy:string;uploadedAt:string;rights?:{by:string;at:string};/** Made on this computer to time a draft. It is not for publishing. */standIn?:true;/** What the sound is for, the scene a voice line belongs to, and the words it was made for, so a line can be seen to be out of date. */role?:'music'|'voice'|'effect';sceneId?:string;words?:string;beats?:(BeatEstimate&{at:string})|{error:string;at:string}};
type Render={_id:string;projectId:string;itemId:string;channel:Channel;actor:string;editRevision:number;editHash:string;plan:Resolved;state:'queued'|'running'|'rendered'|'failed';assetId?:string;video?:{durationMs:number;width:number;height:number;audio:boolean};size?:number;error?:string;createdAt:string;startedAt?:string;finishedAt?:string;/** Set on an older finished video whose file could not be taken away: it waits, visibly, with its size. */removal?:{waiting:true;size:number;reason:'remote'|'failed';since:string};
 /** Set on a dropped render whose file is kept in remote storage for recovery only: not offered, not served, and not counted in the quota. */archived?:{at:string;size:number}};
const edits=()=>db().collection<EditDoc>('content_reel_edits');
const renders=()=>db().collection<Render>('content_reel_renders');
const tracks=()=>db().collection<Track>('content_reel_tracks');
const editKey=(itemId:string,channel:Channel)=>itemId+':'+channel;
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const restoreBlocked=async()=>(await db().collection<{_id:string;lastBackup?:string}>('content_control').findOne({_id:'gate'}))?.lastBackup==='in_progress';
const now=()=>new Date().toISOString();
/**
 * The quota ticket of a render: made from the render's ID and nothing else, so the room it holds can be found again and
 * given back when the render's worker stops, and so a backup taken while it runs can tell what the room is held for.
 * The backup tooling makes the same name (`renderTicket` in operations/content/source-recovery.mjs).
 */
export const renderTicket=(renderId:string)=>'render-'+createHash('sha256').update(renderId).digest('hex').slice(0,32);
/**
 * A card is a PNG or a JPEG, and an overlay a PNG. No other kind of image is laid into a video: these two say their size
 * in one place that their decoders also use, so what Maple reads is what the video tool will decode.
 */
const imageMimes=['image/png','image/jpeg'];
/**
 * Whether an image may be laid into a video: it is the type it claims to be by its own bytes, and no larger than the
 * reel's frame. Returns why not, in words, or null. The same check is made when an edit is saved and again on the copy
 * in the working folder, before the video tool is run.
 */
export function imageProblem(mime:string,bytes:Buffer):string|null{
 if(!imageMimes.includes(mime)||!validSignature(mime,bytes.subarray(0,16)))return 'it is not the kind of image it claims to be';
 const size=imageDimensions(mime,bytes);
 if(!size||size.width<1||size.height<1)return 'its size cannot be read';
 if(size.width>editLimits.width||size.height>editLimits.height)return `it is ${size.width}×${size.height}, larger than the reel's frame of ${editLimits.width}×${editLimits.height}`;
 // The video tool reads an image file as a run of images. The file must therefore be one image and nothing more: a second
 // picture after the one measured here could have any shape.
 const end=imageEnd(mime,bytes);
 if(end===null)return 'it is not a complete image';
 if(end!==bytes.length)return 'it holds other data after the image';
 return null;
}
/** Where an image ends in its file: after a PNG's closing chunk, or a JPEG's end marker. Null when it never ends properly. */
export function imageEnd(mime:string,b:Buffer):number|null{
 if(mime==='image/png'){
  for(let i=8;i+12<=b.length;){
   const length=b.readUInt32BE(i),type=b.toString('latin1',i+4,i+8),next=i+12+length;
   if(next>b.length)return null;
   if(type==='IEND')return next;
   i=next;
  }
  return null;
 }
 if(mime==='image/jpeg'){
  for(let i=2;i+1<b.length;){
   if(b[i]!==0xff)return null;
   const marker=b[i+1]!;
   if(marker===0xd9)return i+2;
   // A fill byte, a restart marker or the temporary marker stands alone; every other segment says how long it is.
   if(marker===0xff){i++;continue;}
   if((marker>=0xd0&&marker<=0xd7)||marker===0x01){i+=2;continue;}
   if(i+4>b.length)return null;
   i+=2+b.readUInt16BE(i+2);
   // After the start of a scan comes picture data, up to the next marker that is not a stuffed zero or a restart.
   if(marker===0xda)while(i+1<b.length&&!(b[i]===0xff&&b[i+1]!==0x00&&b[i+1]!==0xff&&!(b[i+1]!>=0xd0&&b[i+1]!<=0xd7)))i++;
  }
  return null;
 }
 return null;
}
/**
 * Whether a picture is too far from the reel's shape to be a cut. A cut's picture is scaled until it covers the frame and
 * then cropped, so a very wide or very tall picture is scaled to many times the frame before the crop: a valid 1080 by 4
 * image would become about 518,400 by 1,920, more than a gigabyte for one frame. A picture is refused when covering the
 * frame would make it more than four times the frame's area. That keeps an ordinary landscape photograph or clip usable
 * (16:9 covers the frame at about three times its area) and holds one scaled frame to about eight million pixels. This,
 * with the one-image rule and the pixel ceiling on what the tool decodes, is what bounds the memory a render can ask for.
 */
export const cutScaleLimit=4;
export function shapeProblem(width:number,height:number):string|null{
 const scale=Math.max(editLimits.width/width,editLimits.height/height);
 return width*scale*height*scale>editLimits.width*editLimits.height*cutScaleLimit?`it is ${width}×${height}, too far from the reel's upright shape to fill the frame`:null;
}
/** Why an image cannot be a cut, or null: what holds for any image laid into a video, and that its shape can fill the frame. */
export function cutImageProblem(mime:string,bytes:Buffer):string|null{
 const wrong=imageProblem(mime,bytes);if(wrong)return wrong;
 const size=imageDimensions(mime,bytes)!;
 return shapeProblem(size.width,size.height);
}
/** How long a cut lasts on screen: its span of the source, at its speed. An image is held for its span. */
export const cutLengthMs=(cut:Pick<EditCut,'inMs'|'outMs'|'speed'|'source'>)=>Math.round((cut.outMs-cut.inMs)/(cut.source.kind==='image'?1:cut.speed));
/**
 * Holds an edit to what is stored: every source is a take of this reel or an image of this item, every span lies inside its
 * source, every overlay is a PNG of this item, and the whole fits the limits. Answers the edit as the render will read it.
 */
/**
 * Reads every image an edit uses and says what, if anything, is wrong with each. A stored file never changes, so this is
 * done before the write gate is entered and its answers are used inside it: up to 120 files are not read while every
 * other write waits.
 */
async function checkImages(projectId:string,itemId:string,edit:Pick<ReelEdit,'cuts'|'captions'>){
 const wanted=[...new Set([...edit.cuts.flatMap(cut=>[cut.source.kind==='image'?cut.source.assetId:undefined,cut.overlay?.assetId]),...(edit.captions?.items??[]).map(item=>item.assetId)].filter((value):value is string=>!!value))],checked=new Map<string,string|null>();
 if(!wanted.length)return checked;
 const rows=new Map((await assets().find({_id:{$in:wanted.map(value=>new mongoose.mongo.ObjectId(value))},projectId,itemId},{projection:{_id:1,mime:1,size:1}}).toArray()).map(asset=>[asset._id.toHexString(),asset]));
 // A picture used as a cut is also held to a shape that can fill the frame; one used as an overlay is stretched to the frame as it is.
 for(const cut of edit.cuts){
  if(cut.source.kind==='image'&&!checked.has('cut:'+cut.source.assetId))checked.set('cut:'+cut.source.assetId,await imageCheck(projectId,itemId,cut.source.assetId,rows.get(cut.source.assetId),true));
  if(cut.overlay&&!checked.has('over:'+cut.overlay.assetId))checked.set('over:'+cut.overlay.assetId,await imageCheck(projectId,itemId,cut.overlay.assetId,rows.get(cut.overlay.assetId),false));
 }
 for(const item of edit.captions?.items??[])if(!checked.has('caption:'+item.assetId))checked.set('caption:'+item.assetId,await captionCheck(projectId,itemId,item.assetId,rows.get(item.assetId)));
 return checked;
}
/** Why an image cannot be a caption, or null: what holds for any overlay, and that it is a strip of the one size captions are. */
export function captionProblem(mime:string,bytes:Buffer):string|null{
 const wrong=imageProblem(mime,bytes);if(wrong)return wrong;
 const size=imageDimensions(mime,bytes)!;
 return mime!=='image/png'||size.width!==captionFrame.width||size.height!==captionFrame.height?`a caption is a PNG of ${captionFrame.width}×${captionFrame.height}`:null;
}
async function captionCheck(projectId:string,itemId:string,assetId:string,file:{size:number}|undefined){
 const held=file&&file.size<=editImageBytes?await assetBytes(projectId,itemId,assetId,editImageBytes,imageMimes):null;
 return held?captionProblem(held.mime,held.bytes):'it is not stored, or could not be read';
}
async function imageCheck(projectId:string,itemId:string,assetId:string,file:{size:number}|undefined,asCut:boolean){
 const held=file&&file.size<=editImageBytes?await assetBytes(projectId,itemId,assetId,editImageBytes,imageMimes):null;
 return !file?'it is not stored':file.size>editImageBytes?`it is larger than ${editImageBytes/1048576} MiB`:!held?'it could not be read':asCut?cutImageProblem(held.mime,held.bytes):imageProblem(held.mime,held.bytes);
}
async function resolveEdit(projectId:string,itemId:string,channel:Channel,edit:ReelEdit,tools:VideoTools,checked=new Map<string,string|null>()):Promise<Resolved>{
 const takes=new Map((await takesForEdit(projectId,itemId,channel)).map(take=>[take.id,take]));
 const wanted=[...new Set([...edit.cuts.flatMap(cut=>[cut.source.kind==='image'?cut.source.assetId:undefined,cut.overlay?.assetId]),edit.sound.kind==='asset'?edit.sound.assetId:undefined,...(edit.captions?.items??[]).map(item=>item.assetId),...[...(edit.voice??[]),...(edit.effects??[])].map(clip=>clip.assetId),...edit.cuts.flatMap(cut=>cut.source.kind==='take'?[takes.get(cut.source.takeId)?.assetId]:[])].filter((value):value is string=>!!value))];
 const files=new Map((await assets().find({_id:{$in:wanted.map(value=>new mongoose.mongo.ObjectId(value))},projectId,itemId},{projection:{_id:1,mime:1,size:1}}).toArray()).map(asset=>[asset._id.toHexString(),asset]));
 const cuts:Resolved['cuts']=[];let totalMs=0;
 // An image is checked once however many cuts use it: its type by its own bytes, its size, and that it fits the frame.
 // One read before the gate is the usual case; an image that was not read then is read now.
 const image=async(assetId:string,asCut:boolean)=>{
  const key=(asCut?'cut:':'over:')+assetId;
  if(!checked.has(key))checked.set(key,await imageCheck(projectId,itemId,assetId,files.get(assetId),asCut));
  return checked.get(key)!;
 };
 for(const [index,cut] of edit.cuts.entries()){
  const n=index+1;let assetId:string,outMs=cut.outMs;
  if(cut.source.kind==='take'){
   const take=takes.get(cut.source.takeId),file=take?files.get(take.assetId):undefined;
   if(!take||!file||file.mime!=='video/mp4')throw AppError.badRequest(`Cut ${n} uses a take that is not one of this reel's stored takes.`);
   // A span may be asked for a little past what the header says a clip lasts. It is held to the clip, so the length the
   // render plans for is a length the take has: many whole-take cuts would otherwise add up to a video shorter than planned.
   if(cut.inMs>=take.durationMs||cut.outMs>take.durationMs+100)throw AppError.badRequest(`Cut ${n} runs past the end of its take, which lasts ${(take.durationMs/1000).toFixed(1)} seconds.`);
   outMs=Math.min(cut.outMs,take.durationMs);
   assetId=take.assetId;
  }else{
   const file=files.get(cut.source.assetId);
   if(!file||!imageMimes.includes(file.mime))throw AppError.badRequest(`Cut ${n} uses an image that is not one of this item's PNG or JPEG images.`);
   if(cut.inMs!==0)throw AppError.badRequest(`Cut ${n} is an image, which is held from the start for its length.`);
   const wrong=await image(cut.source.assetId,true);if(wrong)throw AppError.badRequest(`The image of cut ${n} cannot be used: ${wrong}.`);
   assetId=cut.source.assetId;
  }
  const lengthMs=cutLengthMs({...cut,outMs});
  if(lengthMs<editLimits.cutMinMs||lengthMs>editLimits.cutMaxMs)throw AppError.badRequest(`Cut ${n} would last ${(lengthMs/1000).toFixed(1)} seconds on screen. A cut lasts ${editLimits.cutMinMs/1000} to ${editLimits.cutMaxMs/1000} seconds.`);
  if(cut.overlay){const file=files.get(cut.overlay.assetId);if(!file||file.mime!=='image/png')throw AppError.badRequest(`The overlay of cut ${n} is not a PNG image of this item.`);
   if(cut.overlay.fadeMs*2>lengthMs)throw AppError.badRequest(`The overlay of cut ${n} fades for longer than the cut lasts.`);
   const wrong=await image(cut.overlay.assetId,false);if(wrong)throw AppError.badRequest(`The overlay of cut ${n} cannot be used: ${wrong}.`);}
  let join=cut.join,joinMs=0;
  if(index===0){if(cut.join!=='cut')throw AppError.badRequest('The first cut has nothing before it to dissolve from.');}
  else if(cut.join==='dissolve'){
   // A build of the tool without the dissolve filter joins with a hard cut instead; the screen says so before a render.
   if(!tools.available||!tools.dissolve)join='cut';
   else{joinMs=cut.joinMs??500;const before=cuts[index-1]!;if(joinMs*2>lengthMs||joinMs*2>before.lengthMs)throw AppError.badRequest(`The dissolve into cut ${n} is longer than half of the cuts it joins.`);}
  }
  cuts.push({id:cut.id,kind:cut.source.kind,assetId,inMs:cut.inMs,outMs,speed:cut.source.kind==='image'?1:cut.speed,lengthMs,...(cut.overlay?{overlay:{assetId:cut.overlay.assetId,fadeMs:cut.overlay.fadeMs,...(cut.overlay.enter?{enter:cut.overlay.enter}:{})}}:{}),join,joinMs,...(join==='dissolve'&&cut.look&&cut.look!=='fade'?{look:cut.look}:{}),
   // A clip moves by itself; only a still picture is given movement, and only by a build of the tool that can.
   ...(cut.source.kind==='image'&&cut.motion&&tools.available&&tools.motion?{motion:cut.motion}:{})});
  totalMs+=lengthMs-joinMs;
 }
 if(totalMs>editLimits.totalMs)throw AppError.badRequest(`This edit would last ${(totalMs/1000).toFixed(1)} seconds. A reel is put together up to ${editLimits.totalMs/1000} seconds.`);
 let sound:Resolved['sound'];
 if(edit.sound.kind==='asset'){
  // The sound is a take of this reel, or a sound track added to this item whose use a person has vouched for.
  const assetId=edit.sound.assetId,file=files.get(assetId),take=[...takes.values()].find(one=>one.assetId===assetId),track=take?null:await tracks().findOne({_id:assetId,projectId,itemId});
  if(take){
   if(!file||file.mime!=='video/mp4'||!take.audio)throw AppError.badRequest('The take chosen for the sound has no sound in it.');
   if(edit.sound.startMs>=take.durationMs)throw AppError.badRequest('The sound starts after its take ends.');
  }else if(track){
   if(!file||!audioMimes.includes(file.mime))throw AppError.badRequest('The sound track is no longer stored. Add it again.');
   if(!track.rights)throw AppError.badRequest('Confirm that you own this track or have licensed it before using it in an edit.');
   if(edit.sound.startMs>=track.durationMs)throw AppError.badRequest('The sound starts after its track ends.');
  }else throw AppError.badRequest('The sound must be a take of this reel or a sound track added to this item.');
  sound={assetId,startMs:edit.sound.startMs,kind:take?'take':'track'};
 }
 // Captions follow one another and end with the video. One that starts after the end is refused, so nothing is lost without a word.
 let captions:Resolved['captions'];
 if(edit.captions?.items.length){
  if(!tools.available||!tools.captions)throw AppError.badRequest('The video tool on this server cannot lay captions over a video. Remove the captions, or add them as a file where you post.');
  const items=[...edit.captions.items].sort((a,b)=>a.startMs-b.startMs);
  for(const [index,item] of items.entries()){
   const n=index+1,wrong=checked.get('caption:'+item.assetId)??(checked.has('caption:'+item.assetId)?null:await captionCheck(projectId,itemId,item.assetId,files.get(item.assetId)));
   if(wrong)throw AppError.badRequest(`Caption ${n} cannot be used: ${wrong}.`);
   if(item.endMs-item.startMs<200)throw AppError.badRequest(`Caption ${n} is on screen too briefly to be seen.`);
   if(item.startMs>=totalMs)throw AppError.badRequest(`Caption ${n} starts after the video ends.`);
   if(index&&item.startMs<items[index-1]!.endMs)throw AppError.badRequest(`Caption ${n} starts before the one before it ends.`);
  }
  captions={y:edit.captions.y,items:items.map(item=>({assetId:item.assetId,startMs:item.startMs,endMs:Math.min(item.endMs,totalMs)}))};
 }
 const clips:NonNullable<Resolved['clips']>=[];
 for(const [bus,list] of [['voice',edit.voice??[]],['effect',edit.effects??[]]] as const)for(const [index,clip] of list.entries()){
  const name=`${bus==='voice'?'Voice line':'Sound effect'} ${index+1}`,track=await tracks().findOne({_id:clip.assetId,projectId,itemId}),file=files.get(clip.assetId);
  if(!track||!file||!audioMimes.includes(file.mime))throw AppError.badRequest(`${name} is not one of the sounds added to this item.`);
  if(!track.rights)throw AppError.badRequest(`${name} needs a record that you may use it before it goes into an edit.`);
  if(clip.atMs>=totalMs)throw AppError.badRequest(`${name} starts after the video ends.`);
  clips.push({bus,assetId:clip.assetId,atMs:clip.atMs,gainDb:clip.gainDb??0});
 }
 const levelled=clips.length>0||!!sound&&edit.soundGainDb!==undefined;
 if(levelled&&!(tools.available&&tools.mix))throw AppError.badRequest('The video tool on this server cannot mix several sounds. Use one finished sound track instead.');
 const used=new Set([...cuts.flatMap(cut=>[cut.assetId,cut.overlay?.assetId]),sound?.assetId,...(captions?.items??[]).map(item=>item.assetId),...clips.map(clip=>clip.assetId)].filter((value):value is string=>!!value));
 const inputBytes=[...used].reduce((sum,value)=>sum+(files.get(value)?.size??0),0);
 if(inputBytes>editLimits.inputBytes)throw AppError.badRequest('The files this edit uses are too large to put together in one render. Use fewer or shorter sources.');
 return {cuts,...(sound?{sound}:{}),...(captions?{captions}:{}),...(clips.length?{clips}:{}),...(sound&&edit.soundGainDb!==undefined?{soundGainDb:edit.soundGainDb}:{}),...(edit.duck&&sound&&clips.some(clip=>clip.bus==='voice')?{duck:true}:{}),totalMs,inputBytes};
}
const seconds=(ms:number)=>(ms/1000).toFixed(3);
/**
 * The arguments for the video tool. `files` names the working file of each asset; every name was made by this code. All
 * numbers are formatted here. Nothing a person typed is in the result: an edit holds IDs and numbers only.
 */
export type WorkFile={path:string;format:'mov'|'mp3'|'png_pipe'|'jpeg_pipe'};
/** The reader the video tool is told to use for a file Maple has read to be of this type. */
export const workFormat=(mime:string):WorkFile['format']|null=>mime==='video/mp4'||mime==='audio/mp4'?'mov':mime==='audio/mpeg'?'mp3':mime==='image/png'?'png_pipe':mime==='image/jpeg'?'jpeg_pipe':null;
/**
 * How every input is opened: from a local file and nothing else, by the one reader for its kind and never by guessing
 * from its contents, with one decoding thread, and with a ceiling on the pixels of a frame so a file that lies about its
 * size cannot make the tool allocate more than a frame of the reel (for an image) or of a 4096 by 4096 clip (for a take).
 * A decoder rounds a frame's sides up before it allocates (a 1080 by 1920 image is held as 1088 by 1920), so the ceiling
 * leaves 64 pixels on each side for that. Checked on a real run: at exactly 1080 by 1920 the tool refuses its own frame.
 */
const pixelCeiling=(width:number,height:number)=>String((width+64)*(height+64));
export const openOptions=(file:WorkFile)=>['-protocol_whitelist','file','-f',file.format,...(file.format==='mp3'?[]:['-max_pixels',file.format==='mov'?pixelCeiling(4096,4096):pixelCeiling(editLimits.width,editLimits.height)]),'-threads','1'];
/** The movement over a still picture, as the tool's own expression. Only these fixed forms are ever written. */
function moving(motion:typeof cutMotions[number],frames:number){
 const along=`on/${frames}`,centre="x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'";
 const path={'push-in':`z='1+0.1*${along}':${centre}`,'pull-out':`z='1.1-0.1*${along}':${centre}`,
  'pan-right':`z=1.1:x='(iw-iw/zoom)*${along}':y='ih/2-(ih/zoom/2)'`,'pan-left':`z=1.1:x='(iw-iw/zoom)*(1-${along})':y='ih/2-(ih/zoom/2)'`,
  'tilt-down':`z=1.1:x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*${along}'`,'tilt-up':`z=1.1:x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-${along})'`}[motion];
 return `zoompan=${path}:d=${frames}:s=${editLimits.width}x${editLimits.height}:fps=${editLimits.fps}`;
}
export function renderArguments(plan:Resolved,files:Map<string,WorkFile>,output:string){
 const {width,height,fps}=editLimits,inputs:string[]=[],graph:string[]=[];let count=0;
 const input=(options:string[],assetId:string)=>{const file=files.get(assetId)!;inputs.push(...options,...openOptions(file),'-i',file.path);return count++;};
 const joined:{label:string;lengthMs:number}[]=[];
 plan.cuts.forEach((cut,index)=>{
  const length=seconds(cut.lengthMs);
  const source=cut.kind==='take'?input(['-ss',seconds(cut.inMs),'-t',seconds(cut.outMs-cut.inMs)],cut.assetId):cut.motion?input([],cut.assetId):input(['-loop','1','-framerate',String(fps),'-t',length],cut.assetId);
  let label=`c${index}`;
  // A moving still is one picture, enlarged once so the movement is smooth, from which each frame is cut a little further on.
  if(cut.kind==='image'&&cut.motion)graph.push(`[${source}:v]scale=${width*2}:${height*2}:force_original_aspect_ratio=increase,crop=${width*2}:${height*2},setsar=1,${moving(cut.motion,Math.max(1,Math.round(cut.lengthMs*fps/1000)))},format=yuv420p,trim=duration=${length},setpts=PTS-STARTPTS[${label}]`);
  else graph.push(`[${source}:v]setpts=(PTS-STARTPTS)/${cut.speed.toFixed(3)},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps},format=yuv420p,trim=duration=${length},setpts=PTS-STARTPTS[${label}]`);
  if(cut.overlay){
   const over=input(['-loop','1','-framerate',String(fps),'-t',length],cut.overlay.assetId),fade=cut.overlay.fadeMs?`,fade=t=in:st=0:d=${seconds(cut.overlay.fadeMs)}:alpha=1,fade=t=out:st=${seconds(cut.lengthMs-cut.overlay.fadeMs)}:d=${seconds(cut.overlay.fadeMs)}:alpha=1`:'';
   // The picture stays on the reel's frame rate after the overlay too, so whatever joins it next sees one timebase.
   graph.push(`[${over}:v]scale=${width}:${height},format=rgba${fade}[o${index}]`,`[${label}][o${index}]overlay=0:${cut.overlay.enter==='rise'?"'if(lt(t,0.35),48*(1-t/0.35)*(1-t/0.35),0)'":'0'}:shortest=1,format=yuv420p,fps=${fps}[c${index}o]`);label=`c${index}o`;
  }
  joined.push({label,lengthMs:cut.lengthMs});
 });
 // The cuts are joined one after another: a hard cut is a concatenation, a dissolve a cross-fade that starts before the earlier cut ends.
 let label=joined[0]!.label,lengthMs=joined[0]!.lengthMs;
 for(let index=1;index<joined.length;index++){
  const cut=plan.cuts[index]!,next=joined[index]!,out=`j${index}`;
  if(cut.join==='dissolve'&&cut.joinMs){graph.push(`[${label}][${next.label}]xfade=transition=${joinLooks[cut.look??'fade']}:duration=${seconds(cut.joinMs)}:offset=${seconds(lengthMs-cut.joinMs)}[${out}]`);lengthMs+=next.lengthMs-cut.joinMs;}
  // A concatenation answers in a timebase of its own, and a cross-fade refuses two inputs whose timebases differ. Every cut
  // is already at the reel's frame rate, so the joined picture is put back on it: a dissolve can then follow a hard cut.
  else{graph.push(`[${label}][${next.label}]concat=n=2:v=1:a=0,fps=${fps}[${out}]`);lengthMs+=next.lengthMs;}
  label=out;
 }
 const total=seconds(plan.totalMs);
 // Captions are one strip that changes: each image for its time, a clear strip in between, laid over the joined picture once.
 if(plan.captions?.items.length){
  const {width:w,height:h}=captionFrame,parts:string[]=[];let at=0;
  const clear=(ms:number)=>{const name=`g${parts.length}`;graph.push(`color=c=black@0.0:s=${w}x${h}:r=${fps}:d=${seconds(ms)},format=rgba,setsar=1[${name}]`);parts.push(`[${name}]`);};
  for(const item of plan.captions.items){
   if(item.startMs-at>=1000/fps)clear(item.startMs-at);
   const name=`g${parts.length}`,source=input(['-loop','1','-framerate',String(fps),'-t',seconds(item.endMs-item.startMs)],item.assetId);
   graph.push(`[${source}:v]scale=${w}:${h},format=rgba,setsar=1,fps=${fps}[${name}]`);parts.push(`[${name}]`);at=item.endMs;
  }
  if(plan.totalMs-at>=1000/fps)clear(plan.totalMs-at);
  graph.push(`${parts.join('')}concat=n=${parts.length}:v=1:a=0,fps=${fps}[captions]`,`[${label}][captions]overlay=0:${plan.captions.y}:eof_action=pass,format=yuv420p,fps=${fps}[captioned]`);label='captioned';
 }
 const maps=['-map',`[${label}]`];
 if(plan.clips?.length||plan.sound&&plan.soundGainDb!==undefined){
  const fade=Math.min(300,Math.floor(plan.totalMs/4)),buses:string[]=[];
  const bus=(kind:'voice'|'effect')=>{
   const own=(plan.clips??[]).filter(clip=>clip.bus===kind);if(!own.length)return null;
   const names=own.map((clip,index)=>{const source=input([],clip.assetId),name=`${kind}${index}`;graph.push(`[${source}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${clip.gainDb.toFixed(1)}dB,adelay=${Math.round(clip.atMs)}:all=1[${name}]`);return `[${name}]`;});
   graph.push(`${names.join('')}amix=inputs=${names.length}:normalize=0:duration=longest,apad,atrim=duration=${total},asetpts=PTS-STARTPTS[${kind}]`);return kind;
  };
  const voice=bus('voice'),effect=bus('effect');let spoken:string|null=voice;
  if(plan.sound){
   const source=input(['-ss',seconds(plan.sound.startMs),'-t',total],plan.sound.assetId);
   graph.push(`[${source}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${(plan.soundGainDb??0).toFixed(1)}dB,apad,atrim=duration=${total},asetpts=PTS-STARTPTS[music]`);
   if(plan.duck&&voice){graph.push(`[${voice}]asplit=2[spoken][guide]`,'[music][guide]sidechaincompress=threshold=0.02:ratio=9:attack=30:release=450[under]');spoken='spoken';buses.push('[under]');}
   else buses.push('[music]');
  }
  if(spoken)buses.push(`[${spoken}]`);
  if(effect)buses.push(`[${effect}]`);
  // The finished mix is brought to the level phones and feeds expect, with headroom, and fades out with the picture.
  graph.push(`${buses.join('')}${buses.length>1?`amix=inputs=${buses.length}:normalize=0:duration=first,`:''}loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,atrim=duration=${total},asetpts=PTS-STARTPTS,afade=t=out:st=${seconds(plan.totalMs-fade)}:d=${seconds(fade)}[sound]`);maps.push('-map','[sound]');
 }else if(plan.sound){
  const source=input(['-ss',seconds(plan.sound.startMs),'-t',total],plan.sound.assetId),fade=Math.min(300,Math.floor(plan.totalMs/4));
  graph.push(`[${source}:a]atrim=duration=${total},asetpts=PTS-STARTPTS,aresample=48000,afade=t=out:st=${seconds(plan.totalMs-fade)}:d=${seconds(fade)}[sound]`);maps.push('-map','[sound]');
 }
 const sounding=!!plan.sound||!!plan.clips?.length;
 // The picture's share of the file is held under what one stored asset may be, whatever the edit's length.
 const kbps=Math.max(600,Math.min(6000,Math.floor(editLimits.outputBytes*0.85*8/(plan.totalMs/1000)/1000)-(sounding?160:0)));
 // The server is shared: the filter graph and the encoder each get two threads, and each input's decoder one. A thread
 // count before the first input would limit only that input's decoder.
 // It is not told to stop at the first error: one damaged packet in a real-world sound file, such as an MP3 whose last
 // frame is cut short, would then fail the whole video. What that flag was for, an image that cannot be decoded and is
 // retried under the loop for as long as the render may run, is settled before this: each image is decoded once first.
 return ['-nostdin','-hide_banner','-loglevel','error','-y','-filter_complex_threads',String(editLimits.threads),...inputs,'-filter_complex',graph.join(';'),...maps,
  '-threads',String(editLimits.threads),'-c:v','libx264','-preset','veryfast','-crf','21','-maxrate',kbps+'k','-bufsize',kbps*2+'k','-pix_fmt','yuv420p','-r',String(fps),
  ...(sounding?['-c:a','aac','-b:a','160k','-ar','48000','-ac','2']:['-an']),'-movflags','+faststart','-t',total,'-fs',String(editLimits.outputBytes),'-f','mp4',output];
}
/** The older finished videos of a reel whose files are still waiting to be taken away: how many, how large, and why. */
async function waitingRenders(projectId:string,itemId:string,channel:Channel){
 const rows=await renders().find({projectId,itemId,channel,'removal.waiting':true},{projection:{removal:1}}).limit(500).toArray();
 return {count:rows.length,bytes:rows.reduce((sum,row)=>sum+(row.removal?.size??0),0),remote:rows.some(row=>row.removal?.reason==='remote')};
}
const toolsWire=(tools:VideoTools)=>tools.available?{available:true as const,dissolve:tools.dissolve,...(tools.motion?{motion:true}:{}),...(tools.captions?{captions:true}:{}),...(tools.mix?{mix:true}:{})}:{available:false as const,reason:tools.reason};
const trackWire=(track:Track,viewer:string)=>({assetId:track._id,name:track.name,mime:track.mime,size:track.size,durationMs:track.durationMs,approximate:track.approximate,
 ...(track.standIn?{standIn:true as const}:{}),...(track.role?{role:track.role}:{}),...(track.sceneId?{sceneId:track.sceneId,words:track.words??''}:{}),rights:track.rights?{confirmed:true as const,at:track.rights.at,mine:track.rights.by===viewer}:{confirmed:false as const},
 ...(track.beats?{beats:'error'in track.beats?{found:false as const,reason:track.beats.error}:{found:true as const,bpm:track.beats.bpm,offsetMs:track.beats.offsetMs,confidence:track.beats.confidence,steady:track.beats.steady}}:{})});
const renderWire=(render:Render)=>({id:render._id,state:render.state,editRevision:render.editRevision,seconds:render.plan.totalMs/1000,cuts:render.plan.cuts.length,...(render.archived?{archived:true as const}:render.assetId?{assetId:render.assetId,mime:'video/mp4',size:render.size}:{}),...(render.video?{video:render.video}:{}),...(render.error?{error:render.error}:{}),createdAt:render.createdAt,...(render.finishedAt?{finishedAt:render.finishedAt}:{})});
/** The edit of a reel as the screen shows it: what is saved, what it can be made from, the latest renders, and whether this server can render. */
export async function reelEditWire(req:PolicyRequest,projectId:string,itemId:string,channel:Channel){
 const item=await readReel(req,projectId,itemId,channel),reel=item.reels?.[channel],ctx=accessContext(item,req.admin!.id),tools=await videoTools();
 const saved=await edits().findOne({_id:editKey(itemId,channel),projectId}),takes=await takesForEdit(projectId,itemId,channel);
 const positions=new Map((reel?.scenes??[]).map((scene,index)=>[scene.id,index+1]));
 const files=new Map((takes.length?await assets().find({_id:{$in:takes.map(take=>new mongoose.mongo.ObjectId(take.assetId))},projectId,itemId},{projection:{_id:1,mime:1,size:1}}).toArray():[]).map(asset=>[asset._id.toHexString(),asset]));
 const made=new Set([...(await db().collection<{assetId:string}>('content_reel_stills').find({projectId,itemId,kind:'strip'},{projection:{assetId:1}}).limit(200).toArray()).map(row=>row.assetId)]);
 const images=(await assets().find({projectId,itemId,mime:{$in:imageMimes},size:{$gt:0}},{projection:{_id:1,mime:1,size:1}}).sort({_id:-1}).limit(80).toArray()).filter(asset=>!made.has(asset._id.toHexString())).map(asset=>({assetId:asset._id.toHexString(),mime:asset.mime,size:asset.size}));
 const latest=await renders().find({projectId,itemId,channel,archived:{$exists:false}}).sort({createdAt:-1}).limit(5).toArray();
 const edit=await can(req,'content','update',ctx),uploads=await can(req,'content','upload',ctx);
 return {revision:item.revision,storyboardRevision:reel?.revision??null,tools:toolsWire(tools),limits:{cuts:editLimits.cuts,totalSeconds:editLimits.totalMs/1000,cutMinSeconds:editLimits.cutMinMs/1000,cutMaxSeconds:editLimits.cutMaxMs/1000,width:editLimits.width,height:editLimits.height,fps:editLimits.fps,outputBytes:editLimits.outputBytes,rendersKept},
  edit:saved?{revision:saved.revision,cuts:saved.cuts,sound:saved.sound,...extraOf(saved),updatedAt:saved.updatedAt}:null,
  takes:takes.filter(take=>files.has(take.assetId)).map(take=>({...(take.standIn?{standIn:true as const}:{}),id:take.id,sceneId:take.sceneId,position:positions.get(take.sceneId)??null,kind:take.kind,seconds:take.seconds,durationMs:take.durationMs,audio:take.audio,chosen:take.chosen,assetId:take.assetId,mime:'video/mp4',size:files.get(take.assetId)!.size})),
  // The template this reel was started from, with its cut list: the edit is built from it once the takes exist.
  template:reel?.template??null,
  images,tracks:(await tracks().find({projectId,itemId}).sort({uploadedAt:1}).limit(40).toArray()).map(track=>trackWire(track,req.admin!.id)),renders:latest.filter(render=>!render.removal).map(renderWire),waiting:await waitingRenders(projectId,itemId,channel),
  capabilities:{edit,render:edit&&uploads&&uploadsEnabled()}};
}
/** A file name as a person's words, kept for showing only: no control characters, no path, a fixed length. It never becomes part of a path. */
const trackName=(value:string)=>value.replace(/[\p{Cc}\\/]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,120)||'Sound track';
const trackInput=z.object({assetId:id,name:z.string().max(400),role:z.enum(['music','voice','effect']).optional(),sceneId:key.optional()}).strict();
/**
 * Adds a sound track to an item: an MP3 or M4A that was uploaded to it the ordinary way. The file is read here, by its
 * own bytes and never by its name: it must be one of the two kinds, with sound in it, between one second and ten minutes long.
 */
export async function addReelTrack(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=trackInput.parse(value);
 return withWrite(async()=>{
  const item=await readReel(req,projectId,itemId,channel,'update');
  await assertPermission(req,'content','upload',accessContext(item,req.admin!.id));
  const held=await assetBytes(projectId,itemId,input.assetId,audioBytes,audioMimes);
  if(!held)throw AppError.badRequest('Choose an MP3 or M4A file of up to 20 MiB that was uploaded to this item.');
  let info:ReturnType<typeof readAudio>;
  try{if(!validSignature(held.mime,held.bytes.subarray(0,16)))throw new AudioError('The file is not the kind of sound file it claims to be.');info=readAudio(held.mime,held.bytes);}
  catch(error){if(error instanceof AudioError)throw AppError.badRequest('This file cannot be used as a sound track. '+error.message);throw error;}
  if(info.durationMs<1000||info.durationMs>600000)throw AppError.badRequest('A sound track is between one second and ten minutes long.');
  const scene=input.sceneId?item.reels?.[channel]?.scenes.find(one=>one.id===input.sceneId):undefined;
  if(input.sceneId&&!scene)throw AppError.badRequest('Choose a scene from the saved storyboard for this voice line.');
  const old=await tracks().findOne({_id:input.assetId,projectId,itemId});
  const track:Track=old??{_id:input.assetId,projectId,itemId,mime:held.mime,size:held.bytes.length,name:trackName(input.name),durationMs:info.durationMs,approximate:info.approximate,uploadedBy:req.admin!.id,uploadedAt:now(),...(input.role?{role:input.role}:{}),...(scene?{sceneId:scene.id,words:scene.narration}:{})};
  if(!old)await tracks().insertOne(track);
  return {track:trackWire(track,req.admin!.id)};
 });
}
/** Marks a track as a stand-in, so the review and the final attach know it. Called by Maple's own code only. */
export const markStandIn=(projectId:string,itemId:string,assetId:string,by:string)=>withWrite(async()=>{await tracks().updateOne({_id:assetId,projectId,itemId},{$set:{standIn:true,rights:{by,at:now()}}});});
// A render may be reused on a second channel. Check its original takes regardless of the destination.
export async function checkFinalVideo(projectId:string,itemId:string,assetId:string){
 const standIns=await standInsOf(projectId,itemId,assetId);if(standIns?.length)throw AppError.conflict(`This video is a draft: it uses ${standIns.slice(0,3).join(', ')}. Replace ${standIns.length===1?'it':'them'} and make the video again before attaching it.`);
}
/** What in a finished video is only a stand-in: a computer's voice or a clip made without a provider. Null when the file is not a render of this reel. */
export async function standInsOf(projectId:string,itemId:string,assetId:string):Promise<string[]|null>{
 const render=await renders().findOne({projectId,itemId,assetId});if(!render)return null;
 const channel=render.channel;
 const sounds=[render.plan.sound?.assetId,...(render.plan.clips??[]).map(clip=>clip.assetId)].filter((value):value is string=>!!value);
 const voices=await tracks().find({projectId,itemId,_id:{$in:sounds},standIn:true}).toArray(),takes=(await takesForEdit(projectId,itemId,channel)).filter(take=>take.standIn&&render.plan.cuts.some(cut=>cut.assetId===take.assetId));
 return [...new Set(voices.map(track=>track.name)),...(takes.length?[`${takes.length} stand-in clip${takes.length===1?'':'s'}`]:[])];
}
/** The saved edit and one of its finished renders, for the review. */
export async function editForReview(projectId:string,itemId:string,channel:Channel,renderId:string){
 const render=await renders().findOne({_id:renderId,projectId,itemId,channel,state:'rendered',archived:{$exists:false}}),edit=await edits().findOne({_id:editKey(itemId,channel),projectId});
 return {render,edit,tracks:await tracks().find({projectId,itemId}).limit(100).toArray()};
}
export type {EditDoc,Track,Render};
const rightsInput=z.object({assetId:id,confirmed:z.literal(true)}).strict();
/** Records that a person says they own this track or have licensed it. Who and when are kept; the first such record stands. */
export async function confirmReelTrackRights(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=rightsInput.parse(value);
 return withWrite(async()=>{
  await readReel(req,projectId,itemId,channel,'update');
  const track=await tracks().findOneAndUpdate({_id:input.assetId,projectId,itemId,rights:{$exists:false}},{$set:{rights:{by:req.admin!.id,at:now()}}},{returnDocument:'after'})??await tracks().findOne({_id:input.assetId,projectId,itemId});
  if(!track)throw AppError.notFound('Add the sound track to this item first.');
  return {track:trackWire(track,req.admin!.id)};
 });
}
const beatsInput=z.object({assetId:id}).strict();
/** The beat is estimated from the first three minutes of a track, which is longer than any reel. */
const beatSeconds=180;
let findingBeat=false;
/**
 * Finds the beat of a track. The server's video tool turns the track into plain samples in a working folder, Maple's own
 * code estimates the tempo from them, and the folder is removed. Nothing is sent anywhere. The answer says whether the
 * estimate is steady; an unsteady one is kept as that, so nothing is ever snapped to it.
 */
export async function findReelTrackBeats(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown,deps:{run:Runner}={run:runProgram}){
 const input=beatsInput.parse(value);
 const track=await withWrite(async()=>{await readReel(req,projectId,itemId,channel,'update');return tracks().findOne({_id:input.assetId,projectId,itemId});});
 if(!track)throw AppError.notFound('Add the sound track to this item first.');
 const tools=await videoTools();
 if(!tools.available)throw AppError.conflict(tools.reason);
 // One at a time for the process: the estimate runs on the server's own thread, and the tool beside it.
 if(findingBeat)throw AppError.conflict('The beat of another track is being found. Try again in a moment.');
 findingBeat=true;
 const folder=join(stagingRoot(),'maple-render-'+randomBytes(12).toString('hex'));
 let beats:Track['beats'];
 try{
  await mkdir(folder,{mode:0o700});
  const source=join(folder,'source-0'),samples=join(folder,'samples.pcm'),rate=11025;
  if(!await saveAssetTo(projectId,itemId,track._id,source,audioBytes,audioMimes))throw new AudioError('The sound track is no longer stored.');
  const result=await deps.run(tools.path,['-nostdin','-hide_banner','-loglevel','error','-y',...openOptions({path:source,format:workFormat(track.mime)==='mp3'?'mp3':'mov'}),'-i',source,'-vn','-ac','1','-ar',String(rate),'-t',String(beatSeconds),'-threads','1','-f','s16le',samples],{timeoutMs:60000,cwd:folder,lowPriority:true,keep:2048});
  if(result.timedOut||result.code!==0)throw new AudioError('The video tool could not read this track.');
  const raw=await readFile(samples),found=estimateBeats(new Int16Array(raw.buffer,raw.byteOffset,Math.floor(raw.length/2)),rate);
  beats=found?{...found,at:now()}:{error:'No beat was found in this track.',at:now()};
 }catch(error){
  if(!(error instanceof AudioError))logger.warn({track:track._id,err:error},'reel track: beat estimate failed');
  beats={error:error instanceof AudioError?error.message:'The beat of this track could not be found.',at:now()};
 }finally{findingBeat=false;await rm(folder,{recursive:true,force:true}).catch(()=>{});}
 return withWrite(async()=>{
  await readReel(req,projectId,itemId,channel,'update');
  const saved=await tracks().findOneAndUpdate({_id:track._id,projectId,itemId},{$set:{beats}},{returnDocument:'after'});
  if(!saved)throw AppError.notFound('The sound track is no longer on this item.');
  return {track:trackWire(saved,req.admin!.id)};
 });
}
const saveInput=z.object({revision:z.number().int().min(0),edit:z.unknown()}).strict();
/** Saves the edit. It is held to what is stored when it is saved, and again when it is rendered. */
export async function saveReelEdit(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=saveInput.parse(value),edit=reelEditSchema.parse(input.edit);
 await readReel(req,projectId,itemId,channel,'update');
 const checked=await checkImages(projectId,itemId,edit),tools=await videoTools();
 return withWrite(async()=>{
  await readReel(req,projectId,itemId,channel,'update');
  await resolveEdit(projectId,itemId,channel,edit,tools,checked);
  const _id=editKey(itemId,channel),old=await edits().findOne({_id,projectId});
  if((old?.revision??0)!==input.revision)throw AppError.conflict('This edit changed. Reload before saving.');
  const next:EditDoc={_id,projectId,itemId,channel,revision:input.revision+1,cuts:edit.cuts,sound:edit.sound,...extraOf(edit),updatedBy:req.admin!.id,updatedAt:now()};
  try{if(old){if(!(await edits().replaceOne({_id,revision:input.revision},next)).modifiedCount)throw AppError.conflict('This edit changed. Reload before saving.');}else await edits().insertOne(next);}
  catch(error){if(error instanceof Error&&'code'in error&&error.code===11000)throw AppError.conflict('This edit changed. Reload before saving.');throw error;}
  return {edit:{revision:next.revision,cuts:next.cuts,sound:next.sound,...extraOf(next),updatedAt:next.updatedAt}};
 });
}
const queueInput=z.object({eventId:z.string().uuid(),revision:z.number().int().min(1)}).strict();
/** Queues a render of the saved edit. Nothing is run here. One render per reel can be waiting or running. */
export async function queueReelRender(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=queueInput.parse(value);
 // The images of the saved edit are read before the gate; if the edit is another by the time the gate is entered, they are read again.
 await readReel(req,projectId,itemId,channel,'update');
 const seen=await edits().findOne({_id:editKey(itemId,channel),projectId}),checked=seen?.revision===input.revision?await checkImages(projectId,itemId,seen):undefined;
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
  // createdAt is an ISO time in UTC, so it compares as text.
  if(await renders().countDocuments({projectId,itemId,channel,state:{$ne:'failed'},createdAt:{$gt:new Date(Date.now()-24*3600000).toISOString()}},{limit:rendersPerDay})>=rendersPerDay)throw AppError.tooMany('This reel has been rendered '+rendersPerDay+' times in the last 24 hours. Try again later.');
  const plan=await resolveEdit(projectId,itemId,channel,{cuts:saved.cuts,sound:saved.sound,...extraOf(saved)},tools,saved.updatedAt===seen?.updatedAt?checked:undefined);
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
/**
 * Where working files go: the content staging path, or the system's temporary folder. Each render has a folder of its own
 * there. The path is made absolute, because the tool runs inside the working folder and is given full paths.
 */
const stagingRoot=()=>resolve(process.env.CONTENT_STAGING_PATH||tmpdir());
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
 const folder=join(stagingRoot(),'maple-render-'+randomBytes(12).toString('hex')),ticket=renderTicket(key);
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
  const files=new Map<string,WorkFile>(),used=[...new Set([...render.plan.cuts.flatMap(cut=>[cut.assetId,cut.overlay?.assetId]),render.plan.sound?.assetId,...(render.plan.captions?.items??[]).map(item=>item.assetId),...(render.plan.clips??[]).map(clip=>clip.assetId)].filter((value):value is string=>!!value))];
  for(const [index,assetId] of used.entries()){
   // A take, a track and an image are each stored by Maple's own server path, which takes at most this much for one file.
   const path=join(folder,'source-'+index),saved=await saveAssetTo(render.projectId,render.itemId,assetId,path,maxBytes,[...imageMimes,'video/mp4',...audioMimes]),format=saved?workFormat(saved.mime):null;
   if(!saved)throw new AppError(409,'SOURCE','A file this edit uses is no longer stored. Save the edit again, then render.');
   if(!format)throw new AppError(409,'SOURCE','A file this edit uses is not a kind of file an edit can use. Save the edit again, then render.');
   files.set(assetId,{path,format});
   // The video tool is given nothing Maple has not itself read on this copy: a picture source is a video with a picture
   // track or an image that fits the frame, and the sound is a file with sound in it, each told by its own bytes.
   const bytes=await readFile(path),asPicture=render.plan.cuts.some(cut=>cut.assetId===assetId||cut.overlay?.assetId===assetId),asCaption=!!render.plan.captions?.items.some(item=>item.assetId===assetId),asSound=render.plan.sound?.assetId===assetId||!!render.plan.clips?.some(clip=>clip.assetId===assetId);
   const refuse=(why:string)=>new AppError(409,'SOURCE',`A file this edit uses did not pass Maple's checks (${why}), so nothing was given to the video tool. Save the edit again, then render.`);
   if(saved.mime==='video/mp4'){
    let info:ReturnType<typeof readMp4Tracks>;
    try{info=readMp4Tracks(bytes);}catch(error){if(error instanceof Mp4Error)throw refuse('a video could not be read');throw error;}
    if(asPicture&&(!info.video||info.width>4096||info.height>4096))throw refuse('a video has no usable picture');
    // A take is scaled to cover the frame like a card, so it is held to the same shape rule.
    if(asPicture&&shapeProblem(info.width,info.height))throw refuse('a video is too far from the reel\'s upright shape');
    if(asSound&&!info.audio)throw new AppError(409,'SOUND','The file chosen for the sound has no sound in it. Choose another, or render without sound.');
   }else if(imageMimes.includes(saved.mime)){
    const wrong=asSound?'an image was given as the sound':saved.size>editImageBytes?'an image is too large':render.plan.cuts.some(cut=>cut.kind==='image'&&cut.assetId===assetId)?cutImageProblem(saved.mime,bytes):asCaption?captionProblem(saved.mime,bytes):imageProblem(saved.mime,bytes);
    if(wrong)throw refuse(wrong);
   }else{
    if(asPicture)throw refuse('a sound file was given as a picture');
    try{if(!validSignature(saved.mime,bytes.subarray(0,16)))throw new AudioError('wrong kind');readAudio(saved.mime,bytes);}catch(error){if(error instanceof AudioError)throw refuse('a sound track could not be read');throw error;}
   }
  }
  // Each image is decoded once, alone and without the loop, before the render: an image the tool cannot decode fails here
  // in a moment, where under the loop it would be tried again until the render's time ran out.
  for(const file of new Set(files.values())){
   if(file.format!=='png_pipe'&&file.format!=='jpeg_pipe')continue;
   const probe=await deps.run(tools.path,['-nostdin','-hide_banner','-loglevel','error','-xerror',...openOptions(file),'-i',file.path,'-frames:v','1','-f','null','-'],{timeoutMs:20000,cwd:folder,lowPriority:true,keep:1024});
   if(probe.timedOut||probe.code!==0)throw new AppError(409,'SOURCE','An image this edit uses could not be decoded by the video tool, so the video was not started. Save the edit again, then render.');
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
   await pruneRenders(render.projectId,render.itemId,render.channel).catch(error=>{logger.warn({render:key,err:error},'reel render: older renders were not dropped');});
  });
 }catch(error){
  // Only words written here reach the record. What the tool printed goes to the server's log.
  if(error instanceof AppError&&['TOOLS','SPACE','SOURCE','SOUND','TIME','TOOL','SIZE','OUTPUT','QUOTA'].includes(error.code))problem=error.message;
  else logger.warn({render:key,err:error},'reel render: failed');
  // The room set aside is given back before the render is marked failed, as it is before a finished video is stored: a
  // worker that stops between the two then leaves a running render with no room held, which a backup accepts and
  // recovery closes, never a failed render that still holds room.
  if(room){await releaseQuota(ticket,editLimits.outputBytes,0).catch(()=>{});room=false;}
  await gated(()=>failed(key,'running',problem)).catch(()=>{});
 }finally{
  if(room)await releaseQuota(ticket,editLimits.outputBytes,0).catch(()=>{});
  await rm(folder,{recursive:true,force:true}).catch(()=>{});
 }
}
/** How many finished videos of one reel are kept, besides any that is attached to a draft. */
export const rendersKept=3;
/** How many renders one reel may start in any 24 hours. Archived renders are off the quota and nothing deletes them, so this is what bounds their growth. A failed render stores nothing and is not counted. */
export const rendersPerDay=20;
/**
 * Drops the older finished videos of a reel when a new one is stored: the newest few are kept, and so is any that is
 * attached to a channel draft, an approved version or a publication, or that anything else names. Each is up to 25 MiB,
 * and without this they would fill the storage quota for everyone: about forty renders reach the default limit.
 *
 * What dropping means depends on where the file is, and either way it happens here, under the write gate:
 *  - a file whose bytes are in Maple's own database is deleted, with its share of the quota and its record;
 *  - a file held in remote storage is archived (`archiveRender`): the file and its recovery copy stay, because a retained
 *    backup may name them and must still restore, but the render is no longer offered, the file is no longer served or
 *    attachable, and its bytes come off the quota.
 * A file that is in both places (a mirrored copy, from before remote storage was the only store) is left alone and marked
 * as waiting, with its size, so it stays visible; so is one whose removal failed. Both are tried again at the next render.
 * Records of renders that failed are kept to the newest ten.
 */
async function pruneRenders(projectId:string,itemId:string,channel:Channel){
 const older=await renders().find({projectId,itemId,channel,state:'rendered',archived:{$exists:false}}).sort({createdAt:-1}).skip(rendersKept).limit(200).toArray();
 for(const render of older){
  if(!render.assetId){await renders().deleteOne({_id:render._id,state:'rendered'});continue;}
  // Kept: attached to a draft, a version or a publication; or named by an edit, a take or another render.
  if(await assetInUse(projectId,itemId,render.assetId,render._id)){if(render.removal)await renders().updateOne({_id:render._id},{$unset:{removal:''}});continue;}
  let outcome:'archived'|'kept'|'removed'|'remote'|'missing'|'failed';
  try{
   const archive=await archiveRender(render);
   outcome=archive==='local'?(await removeLocalAsset(projectId,itemId,render.assetId)).outcome:archive;
  }catch(error){logger.warn({render:render._id,err:error},'reel render: an older video could not be dropped');outcome='failed';}
  if(outcome==='removed'||outcome==='missing')await renders().deleteOne({_id:render._id,state:'rendered'});
  else if(outcome==='remote'||outcome==='failed')await renders().updateOne({_id:render._id,state:'rendered',archived:{$exists:false}},{$set:{removal:{waiting:true,size:render.size??0,reason:outcome==='remote'?'remote':'failed',since:render.removal?.since??now()}}});
 }
 const stale=await renders().find({projectId,itemId,channel,state:'failed'},{projection:{_id:1}}).sort({createdAt:-1}).skip(10).limit(200).toArray();
 if(stale.length)await renders().deleteMany({_id:{$in:stale.map(render=>render._id)},state:'failed'});
}
type Named={variants?:{assets?:{id?:string}[];snapshot?:{assets?:{id?:string}[]};publications?:{snapshot?:{assets?:{id?:string}[]}}[]}[];history?:{snapshot?:{assets?:{id?:string}[]}}[];
 studio?:{slides?:{assetId?:string}[];versions?:{slides?:{assetId?:string}[]}[]};reels?:Record<string,{template?:{productAssetIds?:string[];logo?:{assetId?:string}}}|undefined>};
/**
 * Whether anything names a stored file of an item, besides the one render it is the finished video of. A file that is
 * named is in use: it is kept, and it is never archived.
 *
 * This is the application's side of one rule that the backup tooling holds too (`archivedInUse` in
 * operations/content/media.mjs), and the two look in the same places, which a test checks one by one: a channel draft, an
 * approved version, a publication or a history entry; a slide of the item's deck or of one of its kept versions; the
 * result of a generation job; the template a reel was started from; a still, a strip or a stills run; a take or a clip
 * run; another render; a sound track; a saved edit. An item that cannot be found counts as in use.
 */
export async function assetInUse(projectId:string,itemId:string,assetId:string,ownRenderId?:string){
 const item=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId),projectId} as never) as Named|null;
 if(!item)return true;
 const attached=[...(item.variants??[]).flatMap(variant=>[...(variant.assets??[]),...(variant.snapshot?.assets??[]),...(variant.publications??[]).flatMap(publication=>publication.snapshot?.assets??[])]),...(item.history??[]).flatMap(event=>event.snapshot?.assets??[])];
 if(attached.some(asset=>asset.id===assetId))return true;
 if([...(item.studio?.slides??[]),...(item.studio?.versions??[]).flatMap(version=>version.slides??[])].some(slide=>slide.assetId===assetId))return true;
 if(Object.values(item.reels??{}).some(reel=>reel?.template?.productAssetIds?.includes(assetId)||reel?.template?.logo?.assetId===assetId))return true;
 const scope={projectId,itemId},found=(name:string,filter:Record<string,unknown>)=>db().collection(name).findOne({...scope,...filter},{projection:{_id:1}});
 if(await found('content_studio_jobs',{'result.assetId':assetId}))return true;
 if(await found('content_reel_stills',{$or:[{assetId},{'stills.assetId':assetId},{'references.product':assetId}]}))return true;
 if(await found('content_reel_still_runs',{$or:[{'stills.assetId':assetId},{productAssetIds:assetId}]}))return true;
 if(await found('content_reel_clips',{kind:'take',$or:[{assetId},{'references.product':assetId},{'references.still':assetId}]}))return true;
 if(await found('content_reel_clip_runs',{$or:[{'entries.assetId':assetId},{productAssetIds:assetId}]}))return true;
 if(await found('content_reel_renders',{assetId,...(ownRenderId?{_id:{$ne:ownRenderId}}:{})}))return true;
 if(await found('content_reel_tracks',{_id:assetId}))return true;
 return !!await found('content_reel_edits',{$or:[{'sound.assetId':assetId},{'cuts.source.assetId':assetId},{'cuts.overlay.assetId':assetId},{'captions.items.assetId':assetId},{'voice.assetId':assetId},{'effects.assetId':assetId}]});
}
/**
 * Archives one dropped render whose file is held in remote storage only. Callers hold the write gate.
 *
 * It begins by writing a note on the quota, and from there `driveArchive` does the rest. "local" and "missing" are a file
 * this does not apply to, and nothing was written for it.
 */
async function archiveRender(render:Render):Promise<'archived'|'kept'|'local'|'missing'>{
 const assetId=render.assetId!,where=await remoteVideo(render.projectId,render.itemId,assetId);
 if(where.outcome!=='remote')return where.outcome;
 await beginArchive(assetId,render._id,where.size);
 return driveArchive(assetId);
}
/**
 * Takes the archiving of one file as far as it will go, from wherever its note on the quota stands. Any worker may do
 * this at any time, and several may at once: each step is either one conditional write on the note or a write that is
 * the same when repeated, so the outcome is one of two and the same for all of them.
 *
 * claimed: the file is marked, which from that moment stops it being served or attached; the item is then read, and if
 * the file is in use, or a save has just taken hold of it, the archiving is given up. Otherwise the bytes come off the
 * quota in the write that moves the note on. uncharged: the render is marked archived, and the note is removed.
 * aborting: the mark is taken off the file again, and the note is removed.
 *
 * A note found for a render that is archived already was begun by a worker that was held up: it is removed, and nothing
 * is taken off the quota a second time. The render is always read after the note, and a render is marked archived before
 * its note is removed, so such a note is always recognised.
 *
 * A save that names a file holds it first (`holdForAttach`), and a held file is not marked. Once a file is marked no
 * new save can name it, so the look at the item after marking is final.
 *
 * The mark on the file carries the note's own value, and is taken off only by that value. A worker that was held up
 * therefore cannot take off the mark of a later, finished archive, and one that marked a file after its note had gone
 * takes its own mark off again.
 */
async function driveArchive(assetId:string):Promise<'archived'|'kept'>{
 for(let turn=0;turn<8;turn++){
  const note=(await archiveNotes())[assetId];
  if(!note)break;
  const render=await renders().findOne({_id:note.renderId});
  if(note.phase==='claimed'){
   if(render?.archived){await endArchive(assetId,note);continue;}
   const live=!!render&&render.state==='rendered'&&render.assetId===assetId;
   const claim=live?await claimForArchive(render.projectId,render.itemId,assetId,render._id,note.n):null;
   const go=claim?.outcome==='claimed'&&claim.size===note.size&&!await assetInUse(render!.projectId,render!.itemId,assetId,render!._id);
   const moved=go?await unchargeArchive(assetId,note):await abortArchive(assetId,note);
   // This worker marked the file and then found the note was no longer its to move. If the note has gone, or is another
   // one, and the render was not archived by it, the mark has nothing behind it: it comes off. A mark is only ever taken
   // off by the value it was made under, so a later note's mark is not touched.
   if(!moved&&claim?.outcome==='claimed'&&(await archiveNotes())[assetId]?.n!==note.n&&!(await renders().findOne({_id:note.renderId},{projection:{archived:1}}))?.archived)await releaseArchiveClaim(assetId,note.n);
  }else if(note.phase==='uncharged'){
   await renders().updateOne({_id:note.renderId,state:'rendered',archived:{$exists:false}},{$set:{archived:{at:now(),size:note.size}},$unset:{removal:''}});
   await endArchive(assetId,note);
  }else{
   await releaseArchiveClaim(assetId,note.n);
   await endArchive(assetId,note);
  }
 }
 return (await renders().findOne({assetId,state:'rendered'},{projection:{archived:1}}))?.archived?'archived':'kept';
}
/** Finishes any archiving that was interrupted, from the notes on the quota. Callers hold the write gate. */
export async function finishArchives(){
 for(const assetId of Object.keys(await archiveNotes()))await driveArchive(assetId).catch(error=>{logger.warn({asset:assetId,err:error},'reel render: archiving could not be finished');});
 if(Date.now()-repairedAt>archiveTiming.repairMs){repairedAt=Date.now();await repairArchives().catch(error=>{logger.warn({err:error},'reel render: archived renders could not be looked over');});}
}
/** How often the archived renders are looked over for what no note explains. Tests shorten it. */
export const archiveTiming={repairMs:10*60000};
let repairedAt=0;
/**
 * Puts right two things that no note on the quota would lead to, at a process's first tick and every ten minutes after.
 *
 * An archived render that is also marked as waiting to be removed: a version of Maple from before archiving, run for a
 * while after a rollback, marks one that way at the next render of its reel. An archived render waits for nothing.
 *
 * A file that carries the archived mark while no note is open for it and its render is not archived: a worker that
 * stopped between marking the file and finding that its note had gone. Nothing was taken off the quota under such a
 * mark, so it comes off, by the value it was made under. The note is read after the mark and the render after the note,
 * and a render is marked archived before its note is removed, so a file being archived at this moment is never touched.
 *
 * And one thing left by the version before archiving: a render waiting, still counted, because its file is in remote
 * storage. It is archived here, so the room it takes is given back at the first tick after a deploy.
 */
export async function repairArchives(){
 await renders().updateMany({archived:{$exists:true},removal:{$exists:true}},{$unset:{removal:''}});
 const loose=await assets().aggregate<{_id:mongoose.mongo.ObjectId;archivedRender:{renderId:string;n:string}}>([{$match:{archivedRender:{$exists:true}}},
  {$lookup:{from:'content_reel_renders',localField:'archivedRender.renderId',foreignField:'_id',as:'render'}},{$match:{'render.archived':{$exists:false}}},{$limit:200},{$project:{archivedRender:1}}]).toArray();
 for(const asset of loose){
  const assetId=asset._id.toHexString();
  if((await archiveNotes())[assetId])continue;
  if((await renders().findOne({_id:asset.archivedRender.renderId},{projection:{archived:1}}))?.archived)continue;
  // By the value it was made under; a mark with no value at all, from a build before marks had one, by that fact.
  if(typeof asset.archivedRender.n==='string'&&asset.archivedRender.n)await releaseArchiveClaim(assetId,asset.archivedRender.n);
  else await releaseUnownedArchiveClaim(assetId);
 }
 // A render that was left waiting because its file is in remote storage, by the version before archiving, is archived now
 // instead of at the next render of its reel. It was dropped then and nothing has changed that; whether it is in use is
 // looked at again by the archiving itself. One whose file is also in Maple's own database goes on waiting, as before.
 for(const render of await renders().find({state:'rendered','removal.reason':'remote',archived:{$exists:false}}).limit(200).toArray()){
  if(!render.assetId)continue;
  if(await assetInUse(render.projectId,render.itemId,render.assetId,render._id)){await renders().updateOne({_id:render._id},{$unset:{removal:''}});continue;}
  await archiveRender(render).catch(error=>{logger.warn({render:render._id,err:error},'reel render: a waiting video could not be archived');});
 }
}
/** How a write waits for the gate after a render. Tests shorten it. */
export const renderTiming={gateTries:180,gatePollMs:5000};
/** Closes renders that were queued and never started, or whose worker stopped. Nothing was sent anywhere and nothing is owed. */
async function expireRenders(at:Date,only:{itemId?:string;channel?:Channel}={}){
 await renders().updateMany({state:'queued',createdAt:{$lt:new Date(at.getTime()-queuedForMs).toISOString()},...only},{$set:{state:'failed',finishedAt:at.toISOString(),error:'This render was never started. Render again.'}});
 // A render whose worker stopped still holds the room it set aside for the finished video. It is given back as the render is closed.
 for await(const stale of renders().find({state:'running',startedAt:{$lt:new Date(at.getTime()-renderForMs).toISOString()},...only},{projection:{_id:1}})){
  if((await renders().updateOne({_id:stale._id,state:'running'},{$set:{state:'failed',finishedAt:at.toISOString(),error:'This render stopped before it finished. Render again.'}})).modifiedCount)await releaseQuota(renderTicket(stale._id),editLimits.outputBytes,0).catch(()=>{});
 }
}
export async function recoverReelRenders(at=new Date()){
 return withWrite(async()=>{if(await restoreBlocked())return;await expireRenders(at);await finishArchives();});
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
let working=false,sweptAt=0;
registerTick('content-reel-renders',async()=>{
 if(process.env.CONTENT_WORKSPACE_ENABLED!=='true'||await restoreBlocked())return;
 await recoverReelRenders();
 // Folders a stopped process left behind are looked for every ten minutes, whether or not anything is rendered here again.
 if(Date.now()-sweptAt>10*60000){sweptAt=Date.now();void sweepRenderFolders().catch(()=>{});}
 if(working)return;
 if(await renders().findOne({state:'running'},{projection:{_id:1}}))return;
 const next=await renders().findOne({state:'queued'},{sort:{createdAt:1}});if(!next)return;
 working=true;void processReelRender(next._id).catch(()=>{}).finally(()=>{working=false;void sweepRenderFolders().catch(()=>{});});
});
