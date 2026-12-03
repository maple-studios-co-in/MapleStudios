import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {AppError} from '../../lib/AppError.js';
import {can,type PolicyRequest} from '../access/policy.js';
import {readStudio,accessContext,type StudioItem} from './studio.js';
import {items,withWrite} from './storage.js';
import {editVariant,type channel} from './workflow.js';
import type {z} from 'zod';
import {reelScenesSchema,type ReelScene} from './reel-schema.js';
import {invalidateContentJobs} from './publishing.js';
import {syncProductionTask} from './production.js';
import {invalidateItemExamples} from './learning.js';
import {withEditorialMutation} from './references.js';
type Channel=z.infer<typeof channel>;
type ReelVersion={revision:number;scenes:ReelScene[];sourceScriptHash:string;updatedAt:string;updatedBy:string};
type Reel=ReelVersion & {versions:ReelVersion[]};
type ReelItem=StudioItem & {reels?:Partial<Record<Channel,Reel>>};
const reelItems=()=>items() as unknown as mongoose.mongo.Collection<ReelItem>;
const scriptHash=(script:string)=>createHash('sha256').update(script).digest('hex');
export async function readReel(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,action='read'){
 const item=await readStudio(req,projectId,itemId,action) as ReelItem;
 if(item.format!=='reel')throw AppError.badRequest('Choose the Reel format to use the reel editor.');
 if(!item.variants.some(v=>v.channel===channel))throw AppError.notFound('Add this channel before editing its reel.');
 return item;
}
export async function reelWire(req:PolicyRequest,item:ReelItem,channel:Channel){
 const reel=item.reels?.[channel],script=item.variants.find(v=>v.channel===channel)!.script;
 const ctx=accessContext(item,req.admin!.id);
 return {reel:{schemaVersion:1,itemId:item._id.toHexString(),channel,title:item.title,revision:item.revision,scenes:reel?.scenes??[],versions:reel?.versions??[],sourceChanged:!!reel&&reel.sourceScriptHash!==scriptHash(script)},capabilities:{edit:await can(req,'content','update',ctx),export:await can(req,'content','download',ctx)}};
}
export async function saveReel(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,expected:number,scenes?:ReelScene[],restoreRevision?:number,editorialLocked=false):Promise<Awaited<ReturnType<typeof reelWire>>>{
 return withWrite(async()=>{
 const item=await readReel(req,projectId,itemId,channel,'update');
 if(item.revision!==expected)throw AppError.conflict('This creative changed. Reload before saving.');
 const variant=item.variants.find(v=>v.channel===channel)!;
 const hadApproval=['approved','published'].includes(variant.status)&&!!variant.snapshot;
 if(!editorialLocked&&projectId==='6b0edcdd63642319d8242c9b'&&hadApproval)return withEditorialMutation(projectId,()=>saveReel(req,projectId,itemId,channel,expected,scenes,restoreRevision,true));
 const old=item.reels?.[channel];
 const restored=restoreRevision===undefined?undefined:old?.versions.find(v=>v.revision===restoreRevision);
 if(restoreRevision!==undefined&&!restored)throw AppError.conflict('This saved version is no longer available.');
 const parsed=reelScenesSchema.parse(restored?.scenes??scenes);
 const versions=[...(old?.versions??[]),...(old?[{revision:old.revision,scenes:old.scenes,sourceScriptHash:old.sourceScriptHash,updatedAt:old.updatedAt,updatedBy:old.updatedBy}]:[])].slice(-10);
 const now=new Date().toISOString();
 item.reels={...item.reels,[channel]:{revision:expected+1,scenes:parsed,sourceScriptHash:restored?.sourceScriptHash??scriptHash(item.variants.find(v=>v.channel===channel)!.script),updatedAt:now,updatedBy:req.admin!.id,versions}};
 // Storyboard edits invalidate review, but never replace an approved render or its publication history.
 editVariant(variant,{});
 item.history.push({action:restored?'reel_restore':'reel_edit',channel,actor:req.admin!.id,at:now});item.revision++;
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
