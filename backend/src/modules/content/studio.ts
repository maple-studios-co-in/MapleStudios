import {layersSchema} from "./carousel-layer-schema.js";
import mongoose from 'mongoose';
import {z} from 'zod';
import type {Request} from 'express';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can,type PolicyRequest} from '../access/policy.js';
import {Project} from '../business/business.model.js';
import {assets,items,withWrite} from './storage.js';
import {holdForAttach} from './assets.js';
import {id,revision,editVariant,captionRoom,type Item} from './workflow.js';
import {invalidateContentJobs} from './publishing.js';
import {invalidateItemExamples} from './learning.js';
import {withEditorialMutation} from './references.js';
import {brandSlides,projectBrand} from './project-brand.js';
import {layoutIds,panelShapes,type Layout,type PanelShape} from '../../../../shared/carousel-layout.mjs';
export const layoutSchema=z.enum(layoutIds as [Layout,...Layout[]]);
const oneLine=(max:number,label:string)=>z.string().max(max).refine(v=>!/[\r\n\t]/.test(v),label+' must be a single line.');
/** Style choices a slide carries from its style pack, so every renderer draws it the same without looking the style up. */
export const slideStyleFields={panelShape:z.enum(panelShapes as [PanelShape,...PanelShape[]]).optional(),accentStyle:z.enum(['benefit','button','both']).optional(),headingCase:z.literal('upper').optional(),
 // How a slide's colour is finished: 'soft' is a gradient on its panels; 'rich' adds gradients, pictures that fade into the colour, and
 // quiet shapes (see RICH in the shared layout file). Absent means flat, which is what every slide saved before the choice existed is.
 surface:z.enum(['soft','rich']).optional()};
export const slideSchema=z.object({layers:layersSchema.optional(),id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),type:z.enum(['image','video']),heading:z.string().max(160),body:z.string().max(800),visualPrompt:z.string().max(3000),assetId:id.optional(),background:z.string().regex(/^#[0-9a-fA-F]{6}$/),textColor:z.string().regex(/^#[0-9a-fA-F]{6}$/),locked:z.boolean(),sourceIds:z.array(z.string().max(128)).max(10).default([]),layout:layoutSchema.optional(),accent:z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),font:z.enum(['sans','serif']).optional(),footer:z.string().max(60).optional(),brand:oneLine(40,'The brand name').optional(),spec:oneLine(80,'The spec line').optional(),button:oneLine(32,'The button label').optional(),...slideStyleFields}).strict();
export const slidesSchema=z.array(slideSchema).min(2).max(10).refine(slides=>new Set(slides.map(s=>s.id)).size===slides.length,'Slide IDs must be unique.');
export type Slide=z.infer<typeof slideSchema>;
export type StudioVersion={style?:{id:string;revision:number;name:string};revision:number;slides:Slide[];updatedAt:string;updatedBy:string};
export type Studio={style?:{id:string;revision:number;name:string};versions?:StudioVersion[];slides:Slide[];updatedAt:string;updatedBy:string;storyboardApproved:boolean;figma?:{fileKey:string;importedAt:string;nodes?:{slideId:string;nodeId:string}[]};
 /** The takeaway the deck in use was written toward, as the person who generated it stated it. Kept so the next run does not ask again. */
 brief?:{takeaway:string};
 /** Set when text was last brought back from a Canva design: the design, and the item revision at which the deck and the design agreed. */
 canva?:{designId:string;revision:number;importedAt:string}};
export type StudioItem=mongoose.mongo.WithId<Item & {studio?:Studio;deleted?:boolean}>;
export const studioItems=()=>items() as unknown as mongoose.mongo.Collection<StudioItem>;
export function accessContext(item:StudioItem,actor:string){return {projectId:item.projectId,ownerId:item.contributorIds.includes(actor)?actor:item.ownerId||undefined};}
export async function readStudio(req:PolicyRequest,projectId:string,itemId:string,action='read'){
 id.parse(projectId);id.parse(itemId);
 const item=await studioItems().findOne({_id:new mongoose.mongo.ObjectId(itemId),projectId,deleted:{$ne:true}});
 if(!item)throw AppError.notFound();
 await assertPermission(req,'content',action,accessContext(item,req.admin!.id));
 const project=await Project.findOne({_id:projectId,deleted:{$ne:true}});
 if(!project)throw AppError.notFound();
 if(action!=='read'&&(item.archived||item.publishingLock||['archived','completed'].includes(project.status)))throw AppError.conflict('Reopen the item/project or resolve publishing before editing.');
 return item;
}
export function deck(item:StudioItem){return {schemaVersion:1,deckId:item._id.toHexString(),revision:item.revision,title:item.title,width:1080,height:1350,slides:item.studio?.slides??[],storyboardApproved:item.studio?.storyboardApproved??false,figma:item.studio?.figma,versions:item.studio?.versions??[],style:item.studio?.style};}
export async function studioWire(req:PolicyRequest,item:StudioItem){const ctx=accessContext(item,req.admin!.id);const bound=[...(item.studio?.slides??[]),...(item.studio?.versions??[]).flatMap(v=>v.slides)].flatMap(s=>s.assetId?[new mongoose.mongo.ObjectId(s.assetId)]:[])??[];const media=await assets().find({_id:{$in:bound},projectId:item.projectId,itemId:item._id.toHexString()},{projection:{_id:1,mime:1,size:1}}).toArray();const brand=await projectBrand(item.projectId);return {deck:deck(item),...(brand?{brand}:{}),assets:media.map(a=>({id:a._id.toHexString(),mime:a.mime,size:a.size})),capabilities:{...(await can(req,'generation','costs',{projectId:item.projectId})?{artDirection:true,...(req.admin?.role==='owner'&&await can(req,'generation','update',{projectId:item.projectId})?{modelOverride:true}:{})}:{}),edit:await can(req,'content','update',ctx),export:await can(req,'content','download',ctx),generate:await can(req,'generation','run',{projectId:item.projectId})&&await can(req,'content','update',ctx)}};}
/**
 * What the requester told the generator for a run whose result is being used: the audience and the takeaway they stated for it.
 * Saved with the result so the next run does not ask for them again. See `keepStatedBrief`.
 */
export type StatedBrief={audience?:string;takeaway?:string;/** Written with the slides. It fills a platform's empty caption and never replaces one. */caption?:string};
/**
 * Keeps a used run's stated audience and takeaway on the item, and returns which were kept.
 * The audience goes into the item's own brief only when that field is empty: what a person wrote there is never replaced.
 * It counts as an edit of the brief, as typing it in the Brief step would. An item has no field for a takeaway, so it is kept
 * with the deck, and follows the deck: it is the takeaway the deck in use was written toward.
 */
export function keepStatedBrief(item:StudioItem,stated:StatedBrief|undefined){
 const kept:string[]=[],audience=stated?.audience?.trim(),takeaway=stated?.takeaway?.trim();
 // The item's audience holds 240 characters; a longer statement is not cut to fit, it is left where it was.
 if(audience&&audience.length<=240&&!item.audience.trim()){item.audience=audience;item.briefRevision++;kept.push('audience');}
 if(takeaway&&item.studio&&takeaway!==item.studio.brief?.takeaway){item.studio.brief={takeaway};kept.push('takeaway');}
 return kept;
}
export async function saveDeck(req:PolicyRequest,projectId:string,itemId:string,expected:number,slides:Slide[],action='studio_edit',extra:Partial<Studio>={},beforeCommit?:()=>Promise<void>,editorialLocked=false,stated?:StatedBrief):Promise<Awaited<ReturnType<typeof studioWire>>>{
 return withWrite(async()=>{
 const item=await readStudio(req,projectId,itemId,'update');
 if(item.revision!==expected)throw AppError.conflict('This creative changed. Reload before saving.');
 const hadApproval=item.variants.some(v=>['approved','published'].includes(v.status)&&v.snapshot);
 if(hadApproval&&beforeCommit)throw AppError.conflict('Save an edited draft to reopen this approved creative before generating a replacement.');
 if(!editorialLocked&&projectId==='6b0edcdd63642319d8242c9b'&&hadApproval)return withEditorialMutation(projectId,()=>saveDeck(req,projectId,itemId,expected,slides,action,extra,beforeCommit,true,stated));
 const parsed=brandSlides(slidesSchema.parse(slides),[...(item.studio?.versions??[]).flatMap(v=>v.slides),...(item.studio?.slides??[])],await projectBrand(projectId));
 // A video on a slide may be an older render of this item's reel. It is held before it is looked up, so it is not archived
 // between this look and the save; one that is archived already is kept for recovery only and cannot be put on a slide.
 const videos=parsed.flatMap(slide=>slide.type==='video'&&slide.assetId?[slide.assetId]:[]);
 if(videos.length&&!await holdForAttach(projectId,itemId,videos))throw AppError.notFound('Choose an asset uploaded to this creative.');
 for(const slide of parsed){if(!slide.assetId)continue;const asset=await assets().findOne({_id:new mongoose.mongo.ObjectId(slide.assetId),projectId,itemId,archivedRender:{$exists:false}});if(!asset)throw AppError.notFound('Choose an asset uploaded to this creative.');if(slide.type==='video'?asset.mime!=='video/mp4':!['image/jpeg','image/png','image/webp'].includes(asset.mime))throw AppError.badRequest('The slide type does not match its asset.');}
 // The review snapshot remains an immutable rendered delivery. Any deck change requires a fresh review.
 const caption=stated?.caption,captioned=caption?item.variants.filter(v=>!v.caption.trim()&&caption.length<=captionRoom(v.channel)):[];
 for(const v of item.variants)editVariant(v,captioned.includes(v)?{caption}:{});
 const versions=[...(item.studio?.versions??[]),...(item.studio?.slides.length?[{revision:item.revision,slides:item.studio.slides,...(item.studio.style?{style:item.studio.style}:{}),updatedAt:item.studio.updatedAt,updatedBy:item.studio.updatedBy}]:[])].slice(-10);
 item.studio={...item.studio,versions,slides:parsed,updatedAt:new Date().toISOString(),updatedBy:req.admin!.id,storyboardApproved:false,...extra};
 item.history.push({action,actor:req.admin!.id,at:new Date().toISOString()});item.revision++;
 // Applying already reopens review and changes the revision, so keeping the stated brief here adds nothing to either. It gets its own line in the history.
 if(captioned.length)item.history.push({action:'studio_caption_added',actor:req.admin!.id,at:new Date().toISOString()});
 if(keepStatedBrief(item,stated).length)item.history.push({action:'studio_brief_saved',actor:req.admin!.id,at:new Date().toISOString()});
 if(mongoose.mongo.BSON.calculateObjectSize(item)>15*1024*1024)throw AppError.conflict('History limit reached. Start a new creative.');
 await readStudio(req,projectId,itemId,'update');
 await beforeCommit?.();
 const saved=await studioItems().replaceOne({_id:item._id,revision:expected,publishingLock:{$exists:false}},item);
 if(!saved.modifiedCount)throw AppError.conflict('This creative changed. Reload before saving.');
 await invalidateContentJobs(item);
 if(hadApproval)await invalidateItemExamples(projectId,itemId,editorialLocked);
 return studioWire(req,item);
 });
}
export async function restoreDeckVersion(req:PolicyRequest,projectId:string,itemId:string,expected:number,restoreRevision:number,slides:Slide[]){
 const item=await readStudio(req,projectId,itemId,'update');
 const version=item.studio?.versions?.find(v=>v.revision===restoreRevision);
 if(!version)throw AppError.conflict('The saved version is no longer available. Reload the deck.');
 return saveDeck(req,projectId,itemId,expected,slides,'studio_restore',{style:version.style});
}
export function parseFigma(value:unknown,item:StudioItem){
 const header=z.object({schemaVersion:z.literal(1),deckId:id,revision,frames:z.array(z.unknown()).min(2).max(10),fileKey:z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)}).passthrough().parse(value);
 if(header.deckId!==item._id.toHexString()||header.revision!==item.revision)throw AppError.conflict('This Figma file is based on an older or different deck. Export the latest version first.');
 const frames=header.frames.map(value=>z.object({nodeId:z.string().regex(/^[0-9]+:[0-9]+$/).max(64).optional(),slideId:z.string(),heading:z.string().max(160),body:z.string().max(800),background:z.string().regex(/^#[0-9a-fA-F]{6}$/),textColor:z.string().regex(/^#[0-9a-fA-F]{6}$/),layout:slideSchema.shape.layout,accent:slideSchema.shape.accent,font:slideSchema.shape.font,footer:slideSchema.shape.footer,spec:slideSchema.shape.spec,button:slideSchema.shape.button}).passthrough().parse(value));
 const slides=item.studio?.slides??[];
 if(frames.length!==slides.length||new Set(frames.map(f=>f.slideId)).size!==slides.length||frames.some(f=>!slides.some(s=>s.id===f.slideId)))throw AppError.badRequest('Return each existing slide exactly once.');
 // A spec line or button emptied in Figma is removed from the slide, not stored as an empty string.
 return {fileKey:header.fileKey,nodes:frames.flatMap(f=>f.nodeId?[{slideId:f.slideId,nodeId:f.nodeId}]:[]),slides:frames.map(f=>({...slides.find(s=>s.id===f.slideId)!,heading:f.heading,body:f.body,background:f.background,textColor:f.textColor,...(f.layout?{layout:f.layout}:{}),...(f.accent?{accent:f.accent}:{}),...(f.font?{font:f.font}:{}),...(f.footer!==undefined?{footer:f.footer}:{}),locked:true})).map((slide,i)=>{const f=frames[i]!,next:Slide={...slide};for(const key of ['spec','button'] as const){if(f[key]===undefined)continue;if(f[key])next[key]=f[key];else delete next[key];}return next;})};
}
export function params(req:Request){return {projectId:id.parse(req.params.projectId),itemId:id.parse(req.params.itemId)};}
