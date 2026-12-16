import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {AppError} from '../../lib/AppError.js';
import {can,type PolicyRequest} from '../access/policy.js';
import {readStudio,accessContext,type StudioItem} from './studio.js';
import {assets,items,withWrite} from './storage.js';
import {holdForAttach} from './assets.js';
import {editVariant,type channel,type Variant} from './workflow.js';
import type {z} from 'zod';
import {reelScenesSchema,reelBeatsSchema,reelAssetsSchema,reelCuesSchema,reelStyleNotesSchema,reelClipPlanSchema,checkBeats,parseCueCsv,sortCues,reelCredits,reelFlags,type ReelScene,type ReelBeat,type ReelAsset,type ReelCue,type ReelClipPlan,type StillsStatus} from './reel-schema.js';
import {invalidateContentJobs} from './publishing.js';
import {syncProductionTask} from './production.js';
import {invalidateItemExamples} from './learning.js';
import {withEditorialMutation} from './references.js';
import {videoClipsEnabled} from './video-provider.js';
import {brokenLock,type ReelDirection} from './reel-direction.js';
type Channel=z.infer<typeof channel>;
type ReelVersion={revision:number;scenes:ReelScene[];beats?:ReelBeat[];sourceScriptHash:string;updatedAt:string;updatedBy:string};
/** One review of a stills strip. Rounds are appended and never rewritten after a decision. */
type StillsRound={round:number;storyboardRevision:number;assetId:string;status:'requested'|'approved'|'returned';requestedBy:string;requestedAt:string;flags:string[];decidedBy?:string;decidedAt?:string;notes?:string};
type StillsOverride={storyboardRevision:number;assetId:string;stills:Exclude<StillsStatus,'approved'>;by:string;at:string};
// The storyboard (scenes and beats) is versioned. The production record beside it is not, so
// importing a cue sheet or correcting a credit after the stills review does not reopen that review.
/**
 * The template a reel was started from, with the blanks as they were filled and the cut list the edit is built from once
 * takes exist. It holds words a person wrote and IDs; the edit itself is built later and holds only IDs and numbers.
 */
export type ReelRecipe={id:string;name:string;version:number;productId:string;productName:string;characterId?:string;setting:string;wording:Record<string,string>;productAssetIds:string[];/** The product's logo as a file of the item, drawn on the end card by Maple's renderer. */logo?:{assetId:string;mime:string;size:number};
 shots:{sceneId:string;label:string;/** False for a shot that shows the place and not the product: the product's pictures are not sent with its clip. */product?:false}[];reuse:{sceneId:string;shot:'product'|'scenery';label:string;/** The name a kept clip of this shot is filed under in the product's library. */key?:string}[];
 cuts:{sceneId:string;kind:'take'|'card';fromMs:number;toMs:number;speed:number;text?:string;place?:'lower'|'upper'|'centre';join:'cut'|'dissolve';joinMs?:number}[];sound:'track'|'talking'|'none';talkingSceneId?:string;appliedBy:string;appliedAt:string};
/**
 * The scenes of a reel that Maple draws itself when the video is put together: a card of the template the reel was started
 * from, for which no clip is planned. No still is made for one, and a stills strip is complete without it. A person who
 * plans a clip for such a scene after all makes it an ordinary scene again.
 */
export const drawnScenes=(reel:{template?:Pick<ReelRecipe,'cuts'>;clipPlan?:ReelClipPlan}|undefined)=>new Set((reel?.template?.cuts??[]).filter(cut=>cut.kind==='card'&&reel!.clipPlan?.scenes.find(row=>row.sceneId===cut.sceneId)?.kind==='none').map(cut=>cut.sceneId));
export type Reel=ReelVersion & {versions:ReelVersion[];assets?:ReelAsset[];cues?:ReelCue[];styleNotes?:string;clipPlan?:ReelClipPlan;template?:ReelRecipe;/** What the reel team made for this reel: its direction, its continuity sheet, its shots and its locks. */direction?:ReelDirection;stills?:StillsRound[];overrides?:StillsOverride[]};
export type ReelItem=StudioItem & {reels?:Partial<Record<Channel,Reel>>};
const reelItems=()=>items() as unknown as mongoose.mongo.Collection<ReelItem>;
export const scriptHash=(script:string)=>createHash('sha256').update(script).digest('hex');
/**
 * Money is spent on pictures and clips only after a person has approved the storyboard they are made from. This holds for a
 * reel the team directed; a storyboard made by hand keeps its own flow.
 */
export function assertStoryboardApproved(reel:Reel){if(reel.direction&&reel.direction.approved?.storyboardRevision!==reel.revision)throw AppError.conflict(reel.direction.approved?'The storyboard changed after it was approved. Approve it again before making pictures or clips.':'Approve the storyboard before making pictures or clips.');}
/** Where the stills review stands for the storyboard as it is saved now. */
export function stillsStatus(reel?:Reel):StillsStatus{const last=reel?.stills?.at(-1);return !reel||!last?'none':last.storyboardRevision!==reel.revision?'outdated':last.status;}
export async function readReel(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,action='read'){
 const item=await readStudio(req,projectId,itemId,action) as ReelItem;
 if(item.format!=='reel')throw AppError.badRequest('Choose the Reel format to use the reel editor.');
 if(!item.variants.some(v=>v.channel===channel))throw AppError.notFound('Add this channel before editing its reel.');
 return item;
}
export async function reelWire(req:PolicyRequest,item:ReelItem,channel:Channel){
 const reel=item.reels?.[channel],variant=item.variants.find(v=>v.channel===channel)!;
 const ctx=accessContext(item,req.admin!.id),scenes=reel?.scenes??[],registered=reel?.assets??[],cues=reel?.cues??[],status=stillsStatus(reel),mp4=variant.assets.find(a=>a.mime==='video/mp4');
 const rounds=reel?.stills??[],strips=rounds.length?await assets().find({_id:{$in:[...new Set(rounds.map(r=>r.assetId))].map(id=>new mongoose.mongo.ObjectId(id))},projectId:item.projectId,itemId:item._id.toHexString()},{projection:{_id:1,mime:1,size:1}}).toArray():[];
 return {reel:{schemaVersion:1,itemId:item._id.toHexString(),channel,title:item.title,revision:item.revision,storyboardRevision:reel?.revision??null,scenes,beats:reel?.beats??[],versions:reel?.versions??[],sourceChanged:!!reel&&reel.sourceScriptHash!==scriptHash(variant.script),
  assets:registered,cues,styleNotes:reel?.styleNotes??'',credits:reelCredits(registered),flags:reelFlags({scenes,assets:registered,cues}),
  stills:{status,rounds,assets:strips.map(a=>({id:a._id.toHexString(),mime:a.mime,size:a.size}))},
  finalMp4:{assetId:mp4?.id??null,stillsApproved:status==='approved',overrideRecorded:!!mp4&&(reel?.overrides??[]).some(o=>o.assetId===mp4.id),overrides:reel?.overrides??[]},
  // The template the reel was last started from, with the blanks as they were filled, so the same ones can be offered again.
  ...(reel?.template?{template:{id:reel.template.id,name:reel.template.name,productId:reel.template.productId,productName:reel.template.productName,...(reel.template.characterId?{characterId:reel.template.characterId}:{}),setting:reel.template.setting,wording:reel.template.wording,appliedAt:reel.template.appliedAt}}:{})},
  viewerId:req.admin!.id,
  // What this server has switched on, so a screen can leave out what cannot be used here.
  features:{videoClips:videoClipsEnabled(),...(process.env.CONTENT_REEL_DIRECTOR_ENABLED==='true'?{team:true}:{})},
  capabilities:{edit:await can(req,'content','update',ctx),export:await can(req,'content','download',ctx),review:await can(req,'content','review',ctx),upload:await can(req,'content','upload',ctx)}};
}
type Wire=Awaited<ReturnType<typeof reelWire>>;
/** What the reel team saves together with a storyboard. It is worked out from the saved reel, inside the same guarded write. */
export type DirectedSave={event:string;reason?:string;next:(old:Reel|undefined)=>{direction:ReelDirection;clipPlan?:ReelClipPlan;styleNotes?:string};/** Locks that stay on through this save. Left out, every saved lock does. */locked?:(old:Reel|undefined)=>string[]};
export async function saveReel(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,input:{scenes?:ReelScene[];beats?:ReelBeat[];restoreRevision?:number;directed?:DirectedSave},editorialLocked=false):Promise<Wire>{
 const {scenes,restoreRevision}=input;
 return withWrite(async()=>{
 const item=await readReel(req,projectId,itemId,channel,'update');
 if(item.revision!==expected)throw AppError.conflict('This creative changed. Reload before saving.');
 const variant=item.variants.find(v=>v.channel===channel)!;
 const hadApproval=['approved','published'].includes(variant.status)&&!!variant.snapshot;
 if(!editorialLocked&&projectId==='6b0edcdd63642319d8242c9b'&&hadApproval)return withEditorialMutation(projectId,()=>saveReel(req,projectId,itemId,channel,expected,input,true));
 const old=item.reels?.[channel];
 const restored=restoreRevision===undefined?undefined:old?.versions.find(v=>v.revision===restoreRevision);
 if(restoreRevision!==undefined&&!restored)throw AppError.conflict('This saved version is no longer available.');
 const parsed=reelScenesSchema.parse(restored?.scenes??scenes);
 // A client that sends no beats keeps the saved ones; a restored version brings back its own.
 const beats=reelBeatsSchema.parse(restored?restored.beats??[]:input.beats??old?.beats??[]);
 checkBeats(parsed,beats);
 // A locked scene is finished work. No save, restore or redraft may change or drop it; a person unlocks it first.
 const broken=old?brokenLock(old.scenes,parsed,input.directed?.locked?.(old)??old.direction?.locked):null;
 if(broken!==null)throw AppError.conflict(`Scene ${broken} is locked. Unlock it before changing or removing it.`);
 const versions=[...(old?.versions??[]),...(old?[{revision:old.revision,scenes:old.scenes,...(old.beats?{beats:old.beats}:{}),sourceScriptHash:old.sourceScriptHash,updatedAt:old.updatedAt,updatedBy:old.updatedBy}]:[])].slice(-10);
 const now=new Date().toISOString();
 // The production record and every stills round are carried over; a new storyboard revision makes the last round outdated.
 const carried=old?Object.fromEntries(Object.entries({assets:old.assets,cues:old.cues,styleNotes:old.styleNotes,clipPlan:old.clipPlan,template:old.template,direction:old.direction,stills:old.stills,overrides:old.overrides}).filter(([,value])=>value!=null)):{};
 item.reels={...item.reels,[channel]:{...carried,...(input.directed?.next(old)??{}),revision:expected+1,scenes:parsed,beats,sourceScriptHash:restored?.sourceScriptHash??scriptHash(item.variants.find(v=>v.channel===channel)!.script),updatedAt:now,updatedBy:req.admin!.id,versions}};
 // Storyboard edits invalidate review, but never replace an approved render or its publication history.
 editVariant(variant,{});
 item.history.push({action:restored?'reel_restore':input.directed?.event??'reel_edit',channel,actor:req.admin!.id,at:now,...(input.directed?.reason?{reason:input.directed.reason}:{})});item.revision++;
 if(mongoose.mongo.BSON.calculateObjectSize(item)>15*1024*1024)throw AppError.conflict('History limit reached. Start a new creative.');
 await readReel(req,projectId,itemId,channel,'update');
 const result=await reelItems().replaceOne({_id:item._id,revision:expected,publishingLock:{$exists:false}},item);
 if(!result.modifiedCount)throw AppError.conflict('This creative changed. Reload before saving.');
 await invalidateContentJobs(item);
 await syncProductionTask(item);
 if(hadApproval)await invalidateItemExamples(projectId,itemId,editorialLocked);
 return reelWire(req,item,channel);
 });
}
type Change={event:string;reason?:string};
/** One guarded write to a saved reel that leaves the storyboard and its revision alone. */
export async function changeReel(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,action:'update'|'review',apply:(ctx:{item:ReelItem;reel:Reel;variant:Variant;now:string})=>Promise<Change>|Change,editorialLocked=false):Promise<Wire>{
 return withWrite(async()=>{
 const item=await readReel(req,projectId,itemId,channel,action);
 if(item.revision!==expected)throw AppError.conflict('This creative changed. Reload before saving.');
 const variant=item.variants.find(v=>v.channel===channel)!,before=variant.revision;
 const hadApproval=['approved','published'].includes(variant.status)&&!!variant.snapshot;
 if(!editorialLocked&&projectId==='6b0edcdd63642319d8242c9b'&&hadApproval)return withEditorialMutation(projectId,()=>changeReel(req,projectId,itemId,channel,expected,action,apply,true));
 const reel=item.reels?.[channel];
 if(!reel)throw AppError.conflict('Save the storyboard first.');
 const now=new Date().toISOString(),change=await apply({item,reel,variant,now});
 item.history.push({action:change.event,channel,actor:req.admin!.id,at:now,...(change.reason?{reason:change.reason}:{})});item.revision++;
 if(mongoose.mongo.BSON.calculateObjectSize(item)>15*1024*1024)throw AppError.conflict('History limit reached. Start a new creative.');
 await readReel(req,projectId,itemId,channel,action);
 const result=await reelItems().replaceOne({_id:item._id,revision:expected,publishingLock:{$exists:false}},item);
 if(!result.modifiedCount)throw AppError.conflict('This creative changed. Reload before saving.');
 await invalidateContentJobs(item);
 await syncProductionTask(item);
 // Only a change that reopened this channel's review (attaching the final MP4) retires its approved example.
 if(hadApproval&&variant.revision!==before)await invalidateItemExamples(projectId,itemId,editorialLocked);
 return reelWire(req,item,channel);
 });
}
const oid=(value:string)=>new mongoose.mongo.ObjectId(value);
const stillImages=['image/jpeg','image/png','image/webp'];
export async function saveReelRecord(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,input:{assets?:ReelAsset[];cues?:ReelCue[];styleNotes?:string}){
 return changeReel(req,projectId,itemId,channel,expected,'update',({reel})=>{
  if(input.assets){const parsed=reelAssetsSchema.parse(input.assets);if(parsed.some(a=>a.sceneIds.some(id=>!reel.scenes.some(s=>s.id===id))))throw AppError.badRequest('Link each asset to scenes in the saved storyboard.');reel.assets=parsed;}
  if(input.cues)reel.cues=sortCues(reelCuesSchema.parse(input.cues));
  if(input.styleNotes!==undefined)reel.styleNotes=reelStyleNotesSchema.parse(input.styleNotes);
  return {event:'reel_record_edit'};
 });
}
/** Saves how each scene becomes a clip. It is part of the production record: the storyboard and its stills review are left alone. */
export async function saveReelClipPlan(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,value:unknown){
 const plan=reelClipPlanSchema.parse(value);
 return changeReel(req,projectId,itemId,channel,expected,'update',({reel})=>{
  if(plan.scenes.some(row=>!reel.scenes.some(scene=>scene.id===row.sceneId)))throw AppError.badRequest('Plan clips for scenes in the saved storyboard.');
  reel.clipPlan=plan;
  return {event:'reel_clip_plan_edit'};
 });
}
/** Saves the clip plan and the recipe a template made for this reel, in one change. The storyboard is saved before it, by the ordinary save. */
export async function saveReelTemplate(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,plan:unknown,recipe:ReelRecipe){
 const parsed=reelClipPlanSchema.parse(plan);
 return changeReel(req,projectId,itemId,channel,expected,'update',({reel})=>{
  if(parsed.scenes.some(row=>!reel.scenes.some(scene=>scene.id===row.sceneId))||recipe.cuts.some(cut=>!reel.scenes.some(scene=>scene.id===cut.sceneId)))throw AppError.badRequest('The template names a scene that is not in the saved storyboard.');
  reel.clipPlan=parsed;reel.template=recipe;
  return {event:'reel_template_apply',reason:`Started from the template “${recipe.name}”`};
 });
}
export async function importReelCues(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,csv:string){
 const cues=parseCueCsv(csv);
 return changeReel(req,projectId,itemId,channel,expected,'update',({reel})=>{reel.cues=cues;return {event:'reel_cues_import',reason:`${cues.length} cue${cues.length===1?'':'s'} imported from CSV`};});
}
export async function requestStills(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,assetId:string){
 return changeReel(req,projectId,itemId,channel,expected,'update',async({reel,now})=>{
  const status=stillsStatus(reel),rounds=reel.stills??[];
  if(status==='requested')throw AppError.conflict('A stills strip is already waiting for review.');
  if(status==='approved')throw AppError.conflict('The stills for this storyboard are already approved. A new round starts when the storyboard changes.');
  if(rounds.length>=50)throw AppError.conflict('This reel has reached 50 stills rounds. Start a new creative.');
  const asset=await assets().findOne({_id:oid(assetId),projectId,itemId});
  if(!asset)throw AppError.notFound('Choose an image uploaded to this creative.');
  if(!stillImages.includes(asset.mime))throw AppError.badRequest('A stills strip is one JPEG, PNG or WebP image.');
  // The open flags are kept with the round, so the record shows what the reviewer was told.
  reel.stills=[...rounds,{round:rounds.length+1,storyboardRevision:reel.revision,assetId,status:'requested',requestedBy:req.admin!.id,requestedAt:now,flags:reelFlags({scenes:reel.scenes,assets:reel.assets??[],cues:reel.cues??[]}).map(f=>f.message).slice(0,40)}];
  return {event:'reel_stills_request'};
 });
}
export async function decideStills(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,input:{round:number;decision:'approve'|'return';notes?:string}){
 return changeReel(req,projectId,itemId,channel,expected,'review',({reel,now})=>{
  const last=reel.stills?.at(-1),actor=req.admin!.id,notes=input.notes?.trim();
  if(!last||last.round!==input.round||last.status!=='requested')throw AppError.conflict('This stills round is no longer waiting for review. Reload.');
  if(last.storyboardRevision!==reel.revision)throw AppError.conflict('The storyboard changed after this strip was sent. Ask for a new strip.');
  // The same rule as channel review: a maker cannot pass their own work.
  if(actor===last.requestedBy&&!(req.admin!.role==='owner'&&notes))throw AppError.forbidden('Self-review requires an organization owner and a recorded reason.');
  if(input.decision==='return'&&!notes)throw AppError.badRequest('Describe the requested changes.');
  Object.assign(last,{status:input.decision==='approve'?'approved':'returned',decidedBy:actor,decidedAt:now,...(notes?{notes}:{})});
  return {event:input.decision==='approve'?'reel_stills_approve':'reel_stills_return',...(notes?{reason:notes}:{})};
 });
}
/** Puts the finished MP4 on the channel draft. Unapproved stills warn and are recorded; they do not block. */
export async function attachFinalMp4(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,input:{assetId:string;acknowledgeUnapprovedStills?:boolean}){
 return changeReel(req,projectId,itemId,channel,expected,'update',async({reel,variant,now})=>{
  // The file is held before it is read, so an older render is not archived between this look and the save below. An
  // archived one is not held and not found: it is kept for recovery only and cannot be attached again.
  const asset=await holdForAttach(projectId,itemId,[input.assetId])?await assets().findOne({_id:oid(input.assetId),projectId,itemId,archivedRender:{$exists:false}}):null;
  if(!asset)throw AppError.notFound('Choose an MP4 uploaded to this creative.');
  if(asset.mime!=='video/mp4')throw AppError.badRequest('The final reel is one MP4 video.');
  if(variant.assets.some(a=>a.id===input.assetId))throw AppError.conflict('This MP4 is already attached to the channel draft.');
  const kept=variant.assets.filter(a=>a.mime!=='video/mp4');
  if(kept.length>=10)throw AppError.conflict('A draft holds up to 10 review assets. Remove attachments first.');
  const status=stillsStatus(reel);
  if(status!=='approved'&&!input.acknowledgeUnapprovedStills)throw new AppError(409,'STILLS_NOT_APPROVED','The stills strip for this storyboard is not approved. Confirm to attach the final MP4 anyway; the override is recorded.');
  // A reel holds one video, so the new file replaces an earlier MP4 on the draft. The stored upload is kept.
  editVariant(variant,{assets:[...kept,{id:input.assetId,size:asset.size,sha256:asset.sha256,mime:asset.mime}]});
  if(status==='approved')return {event:'reel_final_attach'};
  reel.overrides=[...(reel.overrides??[]),{storyboardRevision:reel.revision,assetId:input.assetId,stills:status,by:req.admin!.id,at:now}].slice(-50);
  return {event:'reel_stills_override',reason:`Final MP4 attached without approved stills (stills: ${status})`};
 });
}
