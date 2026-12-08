import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import type {Response} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can,type PolicyRequest} from '../access/policy.js';
import {db,withWrite,assets} from './storage.js';
import {copyAsset,download,maxBytes} from './assets.js';
import {id,type channel as channelSchema} from './workflow.js';
import {assertReferences} from './studio-references.js';
import {referenceImageBounds} from './studio-settings.js';
import {readReel} from './reel.js';
import {accessContext} from './studio.js';
import {takeForLibrary} from './reel-clips.js';
/**
 * The product library of a project: for each product its name, its photos, its logo and the clips already made of it.
 *
 * A product's files are ordinary private assets, filed under the product the way a character's images are filed under
 * the character, so quota, storage and backups treat them like any other file.
 *
 * Nothing reaches the library through a path of its own. A photo or a logo is copied in from an image already uploaded
 * to an item, after the checks a product image passes anywhere else. A clip is copied in from a stored take when a
 * person chooses to keep it, so a person has looked at every clip in the library. Using something from the library is
 * a copy too, into the reel that uses it; the library itself is never read by a generation or a render.
 */
type Channel=z.infer<typeof channelSchema>;
export const productLimits={photos:6,clips:40,name:80,label:80} as const;
export const clipShots=['product','scenery','other'] as const;
type Image={assetId:string;mime:string;size:number;addedBy:string;addedAt:string};
export type LibraryClip={id:string;assetId:string;size:number;shot:typeof clipShots[number];label:string;key?:string;/** What the take it was kept from was made from: its scene, plan and look. A shot is filled only by a clip made for exactly it. */clipHash?:string;seconds:number;video:{durationMs:number;width:number;height:number;audio:boolean};from:{itemId:string;channel:string;takeId:string};addedBy:string;addedAt:string};
export type Product={_id:string;projectId:string;name:string;revision:number;photos:Image[];logo?:Image;clips:LibraryClip[];createdBy:string;createdAt:string;updatedAt:string};
const products=()=>db().collection<Product>('content_products');
const now=()=>new Date().toISOString();
const imageMimes=['image/png','image/jpeg','image/webp'];
const name=z.string().trim().min(1).max(productLimits.name).refine(value=>!/\p{Cc}/u.test(value),'A name has no line breaks or control characters.');
const revision=z.number().int().min(1);
const reads=(req:PolicyRequest,projectId:string)=>assertPermission(req,'content','read',{projectId});
const writes=(req:PolicyRequest,projectId:string)=>assertPermission(req,'content','update',{projectId});
/** Keeping a file in the library stores bytes, so it asks what every other path that stores a file asks: the right to add files. */
const stores=async(req:PolicyRequest,projectId:string)=>{await writes(req,projectId);await assertPermission(req,'content','upload',{projectId});};
/** A product's file is fetched under the rule for any stored file: the right to read the content and the right to download it. */
const fetches=async(req:PolicyRequest,projectId:string)=>{await reads(req,projectId);await assertPermission(req,'content','download',{projectId});};
const wire=(product:Product)=>({id:product._id,name:product.name,revision:product.revision,photos:product.photos.map(photo=>({assetId:photo.assetId,mime:photo.mime,size:photo.size})),...(product.logo?{logo:{assetId:product.logo.assetId,mime:product.logo.mime,size:product.logo.size}}:{}),
 clips:product.clips.map(clip=>({id:clip.id,assetId:clip.assetId,size:clip.size,shot:clip.shot,label:clip.label,...(clip.key?{key:clip.key}:{}),seconds:clip.seconds,durationMs:clip.video.durationMs,audio:clip.video.audio,addedAt:clip.addedAt})),updatedAt:product.updatedAt});
export type ProductWire=ReturnType<typeof wire>;
async function required(projectId:string,productId:string){
 const product=await products().findOne({_id:id.parse(productId),projectId:id.parse(projectId)});
 if(!product)throw AppError.notFound('This product is not in the project\'s library.');
 return product;
}
/** One guarded change to a product: the revision the person saw must be the one stored. */
async function change(req:PolicyRequest,projectId:string,productId:string,expected:number,apply:(product:Product)=>Promise<void>|void){
 const product=await required(projectId,productId);
 if(product.revision!==expected)throw AppError.conflict('This product changed. Reload before changing it.');
 await apply(product);
 product.revision++;product.updatedAt=now();
 await writes(req,projectId);
 if(!(await products().replaceOne({_id:product._id,projectId,revision:expected},product)).modifiedCount)throw AppError.conflict('This product changed. Reload before changing it.');
 return {product:wire(product)};
}
export async function listProducts(req:PolicyRequest,projectId:string){
 await reads(req,id.parse(projectId));
 const rows=await products().find({projectId}).sort({name:1}).limit(200).toArray();
 const manage=await can(req,'content','update',{projectId});
 return {products:rows.map(wire),limits:productLimits,capabilities:{manage,add:manage&&await can(req,'content','upload',{projectId}),download:await can(req,'content','download',{projectId})}};
}
export async function createProduct(req:PolicyRequest,projectId:string,value:unknown){
 const input=z.object({name}).strict().parse(value);
 return withWrite(async()=>{
  await writes(req,id.parse(projectId));
  if(await products().countDocuments({projectId})>=200)throw AppError.conflict('This project\'s library is full. Remove a product first.');
  const at=now(),product:Product={_id:new mongoose.mongo.ObjectId().toHexString(),projectId,name:input.name,revision:1,photos:[],clips:[],createdBy:req.admin!.id,createdAt:at,updatedAt:at};
  await products().insertOne(product);
  return {product:wire(product)};
 });
}
export async function renameProduct(req:PolicyRequest,projectId:string,productId:string,value:unknown){
 const input=z.object({revision,name}).strict().parse(value);
 return withWrite(async()=>{await writes(req,projectId);return change(req,projectId,productId,input.revision,product=>{product.name=input.name;});});
}
const imageInput=z.object({revision,itemId:id,assetId:id,as:z.enum(['photo','logo'])}).strict();
/**
 * Keeps an image of an item in the library, as a photo of the product or as its logo. The image must be one this person
 * can open, of a type and size a product image may be, and is read to check its pixel size before a copy is filed under the product.
 */
export async function addProductImage(req:PolicyRequest,projectId:string,productId:string,value:unknown){
 const input=imageInput.parse(value);
 return withWrite(async()=>{
  await stores(req,id.parse(projectId));
  const product=await required(projectId,productId);
  if(product.revision!==input.revision)throw AppError.conflict('This product changed. Reload before changing it.');
  if(input.as==='photo'&&product.photos.length>=productLimits.photos)throw AppError.conflict(`A product keeps up to ${productLimits.photos} photos. Remove one first.`);
  // The same checks as a product image sent with a still or a clip: this project, this person may open it, type, size, pixels.
  await assertReferences(req,[{projectId,assetId:input.assetId}],projectId,{pixels:true});
  const source=await assets().findOne({_id:new mongoose.mongo.ObjectId(input.assetId),projectId,itemId:input.itemId},{projection:{_id:1}});
  if(!source)throw AppError.badRequest('Choose an image uploaded to that item.');
  const copy=await copyAsset(projectId,input.itemId,input.assetId,product._id,imageMimes,referenceImageBounds.bytes,async()=>{await stores(req,projectId);await required(projectId,productId);});
  if(!copy)throw AppError.badRequest('That image cannot be kept as a product image.');
  const image:Image={assetId:copy.id,mime:copy.mime,size:copy.size,addedBy:req.admin!.id,addedAt:now()};
  return change(req,projectId,productId,input.revision,current=>{if(input.as==='logo')current.logo=image;else current.photos.push(image);});
 });
}
/** Takes a photo, the logo or a clip out of the library. The file itself is reclaimed by the offline cleanup, like any file nothing names. */
export async function removeProductFile(req:PolicyRequest,projectId:string,productId:string,value:unknown){
 const input=z.object({revision,assetId:id}).strict().parse(value);
 return withWrite(async()=>{
  await writes(req,projectId);
  return change(req,projectId,productId,input.revision,product=>{
   const before=product.photos.length+product.clips.length+(product.logo?1:0);
   product.photos=product.photos.filter(photo=>photo.assetId!==input.assetId);product.clips=product.clips.filter(clip=>clip.assetId!==input.assetId);
   if(product.logo?.assetId===input.assetId)delete product.logo;
   if(product.photos.length+product.clips.length+(product.logo?1:0)===before)throw AppError.notFound('That file is not in this product\'s library.');
  });
 });
}
const clipInput=z.object({revision,itemId:id,channel:z.string().min(1).max(40),takeId:id,shot:z.enum(clipShots).optional(),label:z.string().trim().min(1).max(productLimits.label).refine(value=>!/\p{Cc}/u.test(value)).optional()}).strict();
/**
 * Keeps a stored take in the library as a clip of the product. A person chooses to, so a person has looked at it.
 * What the clip is, is decided here and never taken from the request: when the take is of a reel started from a template
 * for this product, and its scene is a shot the template can reuse, the clip is filed under that shot, with the shot's
 * kind and name. Any other take is kept as a clip with no shot of its own. A take that is outdated, or that came from the
 * library itself, is not kept.
 */
export async function addProductClip(req:PolicyRequest,projectId:string,productId:string,value:unknown){
 const input=clipInput.parse(value);
 return withWrite(async()=>{
  await stores(req,id.parse(projectId));
  const product=await required(projectId,productId);
  if(product.revision!==input.revision)throw AppError.conflict('This product changed. Reload before changing it.');
  if(product.clips.length>=productLimits.clips)throw AppError.conflict(`A product keeps up to ${productLimits.clips} clips. Remove one first.`);
  // The take must be one of a reel this person can read, and whose files they may download: keeping it makes a copy of it.
  const source=await readReel(req,projectId,input.itemId,input.channel as Channel);
  await assertPermission(req,'content','download',accessContext(source,req.admin!.id));
  const reel=source.reels?.[input.channel as Channel],take=await takeForLibrary(projectId,input.itemId,input.channel as Channel,input.takeId,reel);
  if(!take)throw AppError.notFound('Choose one of that reel\'s stored takes.');
  if(take.kind!=='silent')throw AppError.badRequest('A talking take is made for one script and is not kept as a product clip.');
  if(take.fromLibrary)throw AppError.badRequest('This take came from the product library and is already kept there.');
  if(take.outdated)throw AppError.conflict('This take is outdated: its scene, its plan or its still changed after it was made. Keep a current take.');
  const shot=reel?.template?.productId===product._id?reel.template.reuse?.find(one=>one.sceneId===take.sceneId):undefined;
  const copy=await copyAsset(projectId,input.itemId,take.assetId,product._id,['video/mp4'],maxBytes,async()=>{await stores(req,projectId);await required(projectId,productId);},{readAsMp4:true});
  if(!copy)throw AppError.badRequest('That take\'s clip is no longer stored.');
  const clip:LibraryClip={id:randomUUID(),assetId:copy.id,size:copy.size,shot:shot?.shot??input.shot??'other',label:input.label??shot?.label??'Clip',...(shot?.key?{key:shot.key}:{}),clipHash:take.clipHash,seconds:take.seconds,video:take.video,from:{itemId:input.itemId,channel:input.channel,takeId:take.id},addedBy:req.admin!.id,addedAt:now()};
  return change(req,projectId,productId,input.revision,current=>{current.clips.push(clip);});
 });
}
/** Sends one of a product's files to someone who may read the project's content. */
export async function sendProductFile(req:PolicyRequest,res:Response,projectId:string,productId:string,assetId:string){
 const allowed=async()=>{
  await fetches(req,id.parse(projectId));
  const product=await required(projectId,productId),key=id.parse(assetId);
  if(![...product.photos,...product.clips,...(product.logo?[product.logo]:[])].some(file=>file.assetId===key))throw AppError.notFound();
  if(!await assets().findOne({_id:new mongoose.mongo.ObjectId(key),projectId,itemId:product._id},{projection:{_id:1}}))throw AppError.notFound();
 };
 await allowed();
 await download(res,projectId,assetId,allowed);
}
/** A product of the project, for code that is about to use it. Callers check who is asking. */
export const productOf=(projectId:string,productId:string)=>required(projectId,productId);
/**
 * Copies a product's photos into an item, so they are the item's own images and can travel with its stills and clips
 * under the rules those already have. At most three, in the library's order. Returns the item's new asset IDs.
 */
export async function copyProductPhotos(projectId:string,product:Product,itemId:string,recheck:()=>Promise<void>,most=3,made:(assetId:string)=>void=()=>{}){
 const copied:string[]=[];
 for(const photo of product.photos.slice(0,most)){
  const copy=await copyAsset(projectId,product._id,photo.assetId,itemId,imageMimes,referenceImageBounds.bytes,recheck);
  // Each copy is told as it is made, so a caller whose next step fails knows what to take away again.
  if(copy){copied.push(copy.id);made(copy.id);}
 }
 return copied;
}
/** Copies a product's logo into an item, so the edit screen can draw it on the end card from the item's own file. Null when there is none. */
export async function copyProductLogo(projectId:string,product:Product,itemId:string,recheck:()=>Promise<void>){
 if(!product.logo)return null;
 const copy=await copyAsset(projectId,product._id,product.logo.assetId,itemId,imageMimes,referenceImageBounds.bytes,recheck);
 return copy?{assetId:copy.id,mime:copy.mime,size:copy.size}:null;
}
/** Copies one library clip into an item. Returns the item's new asset, or null when the clip's file is gone. */
export const copyProductClip=(projectId:string,product:Product,clip:LibraryClip,itemId:string,recheck:()=>Promise<void>)=>copyAsset(projectId,product._id,clip.assetId,itemId,['video/mp4'],maxBytes,recheck,{readAsMp4:true});
