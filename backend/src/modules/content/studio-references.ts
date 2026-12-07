import mongoose from 'mongoose';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can,type PolicyRequest} from '../access/policy.js';
import {assets,db,withWrite} from './storage.js';
import {imageBytes} from './assets.js';
import {id} from './workflow.js';
import {studioItems,accessContext} from './studio.js';
import {generateImage,referenceImageBytes,referenceProblem,type ReferenceImage} from './studio-provider.js';
import {ProviderResultError} from './automation-provider.js';
import {assertScope,settings,marketingProject} from './automation.js';
import {normalizeGeneration} from './generation-settings.js';
import {prepareStudioCall,releaseUnsentStudioCall,settleStudioCall} from './studio-budget.js';
import {imageConfig,imageKey,imageHoldMicros,imageOptionsSchema,imagePromptLimit,referenceImageLimit,referenceImageBounds,type ImageOptions} from './studio-settings.js';
/**
 * Reference images for image generation: a style's approved references today, a character's later.
 * A reference is always an image already stored in Maple (a content asset), named by project and asset ID.
 * Nothing here takes a URL, and nothing is read from the internet.
 *
 * A reference is only ever sent for a run in the project it belongs to. A style is shared by the whole company,
 * so without that rule an image stored under one client's project could be uploaded to the image provider by a
 * run for another. The rule is applied when a list is saved and again before anything is sent.
 */
export const assetReferenceSchema=z.object({projectId:id,assetId:id}).strict();
export type AssetReference=z.infer<typeof assetReferenceSchema>;
export const assetReferencesSchema=z.array(assetReferenceSchema).max(referenceImageLimit).refine(v=>new Set(v.map(r=>r.projectId+':'+r.assetId)).size===v.length,'Use each reference image once.');
/**
 * A character's reference image: an image generated in Maple for that character and stored under it, never an upload.
 * It is named by project, character and asset, and is only ever sent for a run in the character's own project.
 */
export const characterReferenceSchema=z.object({projectId:id,characterId:id,assetId:id}).strict();
export type CharacterReference=z.infer<typeof characterReferenceSchema>;
export type AnyReference=AssetReference|CharacterReference;
const anyReferencesSchema=z.array(z.union([characterReferenceSchema,assetReferenceSchema])).max(referenceImageLimit).refine(v=>new Set(v.map(r=>r.projectId+':'+r.assetId)).size===v.length,'Use each reference image once.');
const mimes=['image/png','image/jpeg','image/webp'];
type Inspection={ok:true;itemId:string;mime:ReferenceImage['mime'];size:number}|{ok:false;reason:'project'|'unavailable'|'type'|'size'};
/**
 * Whether one stored asset can be sent as a reference by this person, for a run in `projectId`.
 * The asset must belong to that project, and the person must be able to open it under the rule the asset download
 * route applies: content read and download on the creative the asset belongs to. A missing asset and one the person
 * may not read answer the same way, so the check cannot be used to discover what exists. Reads metadata only.
 */
export async function inspectReference(req:PolicyRequest,reference:AnyReference,projectId:string):Promise<Inspection>{
 const oid=(value:string)=>new mongoose.mongo.ObjectId(value);
 if('characterId'in reference){
  // A character's image is stored under the character, not under a creative. It must be one recorded as generated in Maple
  // for that character, in this project, and the person must be allowed to read the project's generation settings or to generate.
  const own=characterReferenceSchema.parse(reference);
  if(own.projectId!==projectId)return {ok:false,reason:'project'};
  const stored=await assets().findOne({_id:oid(own.assetId),projectId:own.projectId,itemId:own.characterId});
  if(!stored)return {ok:false,reason:'unavailable'};
  if(!await db().collection('content_studio_character_sheets').findOne({projectId:own.projectId,characterId:own.characterId,candidates:{$elemMatch:{assetId:own.assetId,state:'stored'}}},{projection:{_id:1}}))return {ok:false,reason:'unavailable'};
  if(!await can(req,'generation','read',{projectId})&&!await can(req,'generation','run',{projectId}))return {ok:false,reason:'unavailable'};
  if(!mimes.includes(stored.mime))return {ok:false,reason:'type'};
  if(!Number.isSafeInteger(stored.size)||stored.size<=0||stored.size>referenceImageBounds.generatedBytes)return {ok:false,reason:'size'};
  return {ok:true,itemId:own.characterId,mime:stored.mime as ReferenceImage['mime'],size:stored.size};
 }
 const parsed=assetReferenceSchema.parse(reference);
 if(parsed.projectId!==projectId)return {ok:false,reason:'project'};
 const asset=await assets().findOne({_id:oid(parsed.assetId),projectId:parsed.projectId});
 if(!asset)return {ok:false,reason:'unavailable'};
 const item=await studioItems().findOne({_id:oid(asset.itemId),projectId:parsed.projectId,deleted:{$ne:true}});
 if(!item)return {ok:false,reason:'unavailable'};
 const context=accessContext(item,req.admin!.id);
 if(!await can(req,'content','read',context)||!await can(req,'content','download',context))return {ok:false,reason:'unavailable'};
 if(!mimes.includes(asset.mime))return {ok:false,reason:'type'};
 if(!Number.isSafeInteger(asset.size)||asset.size<=0||asset.size>referenceImageBytes)return {ok:false,reason:'size'};
 return {ok:true,itemId:asset.itemId,mime:asset.mime as ReferenceImage['mime'],size:asset.size};
}
const refusal={project:'A reference image must belong to the project the image is generated for.',unavailable:'A reference image is missing or is not one you can open.',type:'Reference images must be PNG, JPEG or WebP images.',size:'Reference images must be 4 MiB or smaller.'} as const;
const refuse=(reason:keyof typeof refusal)=>reason==='project'||reason==='unavailable'?AppError.forbidden(refusal[reason]):AppError.badRequest(refusal[reason]);
/**
 * Stored images this person could approve as a style's reference images, newest first, a page at a time: still images of
 * creatives in the one project generation is allowed for, that the person may open, of a type and size a reference may be.
 * Each is checked with the same rule as a saved reference, so nothing is listed that could not be chosen and nothing that
 * the person could not already open. Metadata only: the pixel size is read when the style is previewed or saved.
 */
export async function referenceCandidates(req:PolicyRequest,cursor?:string,limit=12){
 // Rows are looked at in batches until the page is full, the rows run out, or enough have been looked at for one request.
 const projectId=marketingProject,batch=120,most=600;
 const images:{assetId:string;itemId:string;title:string;mime:string;size:number}[]=[],titles=new Map<string,string>();
 let after=cursor===undefined?undefined:new mongoose.mongo.ObjectId(id.parse(cursor)),looked=0,more=true;
 while(more&&images.length<limit&&looked<most){
  const rows=await assets().find({projectId,mime:{$in:mimes},size:{$gt:0,$lte:referenceImageBytes},...(after?{_id:{$lt:after}}:{})},{projection:{_id:1}}).sort({_id:-1}).limit(batch+1).toArray();
  more=rows.length>batch;
  for(const row of rows.slice(0,batch)){
   // A full page stops here; the cursor is the last row looked at, so the next page starts with the one after it.
   if(images.length===limit){more=true;break;}
   after=row._id;looked++;
   // One stored row that cannot be read (an older record with a malformed creative ID, say) is passed over, not allowed to fail the list.
   let checked:Inspection;
   try{checked=await inspectReference(req,{projectId,assetId:row._id.toHexString()},projectId);}catch{continue;}
   if(!checked.ok)continue;
   if(!titles.has(checked.itemId))titles.set(checked.itemId,(await studioItems().findOne({_id:new mongoose.mongo.ObjectId(checked.itemId),projectId},{projection:{title:1}}))?.title??'');
   images.push({assetId:row._id.toHexString(),itemId:checked.itemId,title:titles.get(checked.itemId)!,mime:checked.mime,size:checked.size});
  }
 }
 // The cursor is a place in the list, not an image: it may be a row that was passed over. A page can be empty and still have one,
 // when everything looked at so far was passed over and more rows remain.
 return {projectId,images,nextCursor:more&&after?after.toHexString():null};
}
/** The references this person could send for a run in `projectId`, in order, and how many were left out. Used where the list was chosen by someone else (a style's references). */
export async function readableReferences(req:PolicyRequest,references:AssetReference[],projectId:string){
 const usable:AssetReference[]=[];
 for(const reference of references.slice(0,referenceImageLimit))if((await inspectReference(req,reference,projectId)).ok)usable.push({projectId:reference.projectId,assetId:reference.assetId});
 return {usable,skipped:references.length-usable.length};
}
/** Reads one reference's bytes from Maple's own storage and checks what the file really is, including its pixel size. */
async function readReference(reference:AnyReference,found:Extract<Inspection,{ok:true}>):Promise<ReferenceImage>{
 const generated='characterId'in reference,image=await imageBytes(reference.projectId,found.itemId,reference.assetId,generated?referenceImageBounds.generatedBytes:referenceImageBytes);
 if(!image||image.mime!==found.mime)throw refuse('unavailable');
 const loaded:ReferenceImage={mime:found.mime,bytes:image.bytes,...(generated?{generated:true as const}:{})},problem=referenceProblem(loaded);
 if(problem)throw AppError.badRequest(problem);
 return loaded;
}
/**
 * Refuses the whole list if any reference cannot be sent by this person for a run in `projectId`.
 * With `pixels`, each file is also read and its pixel size checked; used when a list is saved.
 */
export async function assertReferences(req:PolicyRequest,references:unknown,projectId:string,options:{pixels?:boolean}={}){
 const list=anyReferencesSchema.parse(references);
 for(const reference of list){
  const found=await inspectReference(req,reference,projectId);
  if(!found.ok)throw refuse(found.reason);
  if(options.pixels)await readReference(reference,found);
 }
 return list;
}
/**
 * For a list that is saved without a run, such as a style's references: every image must sit in a project that
 * generation is allowed for, and all in the same one, so the list can be used by that project's runs and by no other.
 */
export async function assertStoredReferences(req:PolicyRequest,references:unknown){
 const list=assetReferencesSchema.parse(references);
 if(!list.length)return list;
 try{for(const reference of list)assertScope(reference.projectId);}catch{throw refuse('project');}
 if(new Set(list.map(reference=>reference.projectId)).size>1)throw refuse('project');
 return assertReferences(req,list,list[0]!.projectId,{pixels:true});
}
/** Reads the image bytes from Maple's own storage after checking every reference again. Integrity is verified by the asset store. */
export async function loadReferenceImages(req:PolicyRequest,references:unknown,projectId:string):Promise<ReferenceImage[]>{
 const list=anyReferencesSchema.parse(references),out:ReferenceImage[]=[];
 for(const reference of list){
  const found=await inspectReference(req,reference,projectId);
  if(!found.ok)throw refuse(found.reason);
  out.push(await readReference(reference,found));
 }
 return out;
}
/** The budget hold for one image with this many references. */
export const referencedImageHoldMicros=(options:Partial<ImageOptions>,references:number)=>imageHoldMicros(imageOptionsSchema.parse(options),references);
const referencedInput=z.object({projectId:id,requestId:z.string().uuid(),prompt:z.string().min(1).refine(v=>Buffer.byteLength(v)<=imagePromptLimit,'Image prompt is too large.'),references:anyReferencesSchema,size:z.enum(['square','portrait']).optional(),quality:z.enum(['low','medium','high']).optional()}).strict();
/**
 * One image generated from a prompt and up to three stored reference images, for a module that is not the carousel job
 * (the characters feature). It is complete on its own: it checks that generation is allowed for the project and for this
 * person, that the image connector is on, and that every reference belongs to the project and can be opened by them;
 * it takes its own budget hold under the project's per-run, daily and monthly caps before anything is sent; and it
 * records the provider's reported usage afterwards. `requestId` makes the hold idempotent: reuse it only to ask about
 * the same request.
 *
 * Outcomes: a refusal before sending releases the hold and throws; a provider rejection or an unusable image settles
 * the reported cost and throws; a request whose outcome is unknown keeps its hold for reconciliation and throws.
 * Nothing is retried.
 *
 * `deps.beforeSend` lets the caller add its own check (a character that changed, say) to the checks made before the hold
 * and again at the send boundary.
 */
export async function generateReferencedImage(req:PolicyRequest,value:{projectId:string;requestId:string;prompt:string;references:AnyReference[];size?:ImageOptions['size'];quality?:ImageOptions['quality']},deps:{generateImage:typeof generateImage;beforeSend?:()=>Promise<void>}={generateImage}){
 const input=referencedInput.parse(value),projectId=input.projectId;
 const allowed=async()=>{
  assertScope(projectId);await assertPermission(req,'generation','run',{projectId});await deps.beforeSend?.();
  const config=await settings().findOne({_id:projectId});if(!config?.enabled)throw AppError.conflict('Enable content generation in Settings first.');
  const ic=await imageConfig();if(!ic.imageEnabled||!await imageKey())throw AppError.conflict('Enable the OpenAI image connector in Settings.');
  return {config,generation:normalizeGeneration(config),ic,references:await assertReferences(req,input.references,projectId)};
 };
 return withWrite(async()=>{
  const c=await allowed(),options=imageOptionsSchema.parse({size:input.size,quality:input.quality}),hold=imageHoldMicros(options,c.references.length);
  if(hold>Math.round(c.generation.perRunUsd*1000000))throw AppError.conflict('The conservative reservation exceeds the saved per-run cap.');
  const images=await loadReferenceImages(req,c.references,projectId);
  const jobId='studio:'+req.admin!.id+':reference:'+input.requestId,day=new Date(Date.now()+330*60000).toISOString().slice(0,10);
  const receipt=await prepareStudioCall({jobId,projectId,model:c.ic.imageModel,month:day.slice(0,7),day,amount:hold,monthlyLimit:Math.round(c.config.monthlyUsd*1000000),dailyLimit:Math.round(c.generation.dailyUsd*1000000)});
  try{
   // Scope, permission, connector and every reference are checked again at the send boundary.
   const result=await deps.generateImage(input.prompt,{model:c.ic.imageModel,revision:c.ic.revision,beforeSend:async()=>{await allowed();}},{...options,references:images});
   await settleStudioCall(receipt,result.costMicros,result.usage);
   return {...result,reservationMicros:hold};
  }catch(error){
   if(error instanceof ProviderResultError){
    const unsent=!!error.usage&&typeof error.usage==='object'&&'notSent'in error.usage;
    if(unsent)await releaseUnsentStudioCall(jobId);else await settleStudioCall(receipt,error.costMicros,error.usage);
   }
   // Anything else has no known outcome: the hold stays in place for reconciliation.
   throw error;
  }
 });
}
