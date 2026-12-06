import mongoose from 'mongoose';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {can,type PolicyRequest} from '../access/policy.js';
import {assets} from './storage.js';
import {imageBytes} from './assets.js';
import {id} from './workflow.js';
import {studioItems,accessContext} from './studio.js';
import {generateImage,referenceImageBytes,type ReferenceImage} from './studio-provider.js';
import {ProviderResultError} from './automation-provider.js';
import {imageHoldMicros,imageOptionsSchema,referenceImageLimit,type ImageOptions} from './studio-settings.js';
/**
 * Reference images for image generation: a style's approved references today, a character's later.
 * A reference is always an image already stored in Maple (a content asset), named by project and asset ID.
 * Nothing here takes a URL, and nothing is read from the internet.
 */
export const assetReferenceSchema=z.object({projectId:id,assetId:id}).strict();
export type AssetReference=z.infer<typeof assetReferenceSchema>;
export const assetReferencesSchema=z.array(assetReferenceSchema).max(referenceImageLimit).refine(v=>new Set(v.map(r=>r.projectId+':'+r.assetId)).size===v.length,'Use each reference image once.');
const mimes=['image/png','image/jpeg','image/webp'];
type Inspection={ok:true;itemId:string;mime:ReferenceImage['mime'];size:number}|{ok:false;reason:'unavailable'|'type'|'size'};
/**
 * Whether one stored asset can be sent as a reference by this person. The rule is the one the asset download route applies:
 * content read and download on the creative the asset belongs to. A missing asset and one the person may not read answer
 * the same way, so the check cannot be used to discover what exists. Reads metadata only.
 */
export async function inspectReference(req:PolicyRequest,reference:AssetReference):Promise<Inspection>{
 const parsed=assetReferenceSchema.parse(reference),oid=(value:string)=>new mongoose.mongo.ObjectId(value);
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
const refusal={unavailable:'A reference image is missing or is not one you can open.',type:'Reference images must be PNG, JPEG or WebP images.',size:'Reference images must be 4 MiB or smaller.'} as const;
/** The references this person could send, in order, and how many were left out. Used where a list was chosen by someone else (a style's references). */
export async function readableReferences(req:PolicyRequest,references:AssetReference[]){
 const usable:AssetReference[]=[];
 for(const reference of references.slice(0,referenceImageLimit))if((await inspectReference(req,reference)).ok)usable.push({projectId:reference.projectId,assetId:reference.assetId});
 return {usable,skipped:references.length-usable.length};
}
/** Refuses the whole list if any reference cannot be sent by this person. Used when saving a list and before sending one. */
export async function assertReferences(req:PolicyRequest,references:unknown){
 const list=assetReferencesSchema.parse(references);
 for(const reference of list){const found=await inspectReference(req,reference);if(!found.ok)throw found.reason==='unavailable'?AppError.forbidden(refusal.unavailable):AppError.badRequest(refusal[found.reason]);}
 return list;
}
/** Reads the image bytes from Maple's own storage after checking every reference again. Integrity is verified by the asset store. */
export async function loadReferenceImages(req:PolicyRequest,references:unknown):Promise<ReferenceImage[]>{
 const list=assetReferencesSchema.parse(references),out:ReferenceImage[]=[];
 for(const reference of list){
  const found=await inspectReference(req,reference);
  if(!found.ok)throw found.reason==='unavailable'?AppError.forbidden(refusal.unavailable):AppError.badRequest(refusal[found.reason]);
  const image=await imageBytes(reference.projectId,found.itemId,reference.assetId,referenceImageBytes);
  if(!image||image.mime!==found.mime)throw AppError.forbidden(refusal.unavailable);
  out.push({mime:found.mime,bytes:image.bytes});
 }
 return out;
}
/** The budget hold for one image with this many references. Callers reserve this amount before calling generateReferencedImage. */
export const referencedImageHoldMicros=(options:Partial<ImageOptions>,references:number)=>imageHoldMicros(imageOptionsSchema.parse(options),references);
/**
 * One image generated from a prompt and up to three stored reference images.
 * For other modules: pass the requester, the prompt and a list of {projectId, assetId}. The caller owns the budget
 * (reserve referencedImageHoldMicros first, settle with the returned costMicros) and the provider settings check
 * (`expected`). Permission to read every reference is checked here before loading and again just before sending.
 */
export async function generateReferencedImage(req:PolicyRequest,input:{prompt:string;references:AssetReference[];size?:ImageOptions['size'];quality?:ImageOptions['quality']},expected?:{model:string;revision:number;beforeSend?:()=>Promise<void>},deps={generateImage}){
 const list=assetReferencesSchema.parse(input.references);
 let images:ReferenceImage[];
 // A refusal here is before any spend, so it is reported as not sent and the caller can release its hold.
 try{images=await loadReferenceImages(req,list);}catch(error){throw new ProviderResultError(error instanceof AppError?error.message:'Reference images could not be read. No image request was sent.',0,{notSent:true});}
 return deps.generateImage(input.prompt,{...(expected?{model:expected.model,revision:expected.revision}:{}),beforeSend:async()=>{await assertReferences(req,list);await expected?.beforeSend?.();}},{size:input.size,quality:input.quality,references:images});
}
