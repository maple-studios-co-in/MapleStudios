import { Router, type Request } from 'express';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../lib/AppError.js';
import { assertPermission } from '../access/policy.js';
import { Project } from '../business/business.model.js';
import { assertScope, type Idea, jobs } from './automation.js';
import { db, reserve, settle, withWrite } from './storage.js';
import { id, revision, type Asset } from './workflow.js';
import { download, upload } from './assets.js';
import { documentLimit, extractDocument, htmlToText, type SourceSection } from './source-import-extract.js';
import { fetchPublicSource } from './source-import-url.js';

export const sourceImportRoutes=Router();
const base='/projects/:projectId';
const metadata=z.object({purpose:z.enum(['factual_evidence','visual_inspiration','brand_rules','licensed_material']),owner:z.string().trim().min(1).max(240),rightsDeclaration:z.string().trim().min(1).max(1000)}).strict();
type Metadata=z.infer<typeof metadata>;
type SourceRecord=Metadata&{_id:string;projectId:string;actorId:string;name:string;kind:'document'|'url'|'visual';mime:string;sha256:string;parserVersion:string;sections:SourceSection[];revision:number;createdAt:string;referenceOnly:true;url?:string;topicId?:string;asset?:Asset;storedBytes:number};
type SourceIdea=Idea&{sourceImportIds?:string[];referenceImportIds?:string[];sourceConfirmationHash?:string};
const sources=()=>db().collection<SourceRecord>('content_source_imports');
const ideas=()=>db().collection<SourceIdea>('content_ideas');
async function scope(req:Request,action:string,write=false,ownerId=req.admin?.id){
 const projectId=id.parse(req.params.projectId);assertScope(projectId);
 await assertPermission(req,'ideas',action,{projectId,ownerId});
 const project=await Project.findOne({_id:projectId,deleted:{$ne:true}});
 if(!project)throw AppError.notFound();
 if(write&&['archived','completed'].includes(project.status))throw AppError.conflict('Reopen the project first.');
 return projectId;
}
const sourceKey=(req:Request)=>id.parse(req.params.sourceId);
function headerMetadata(req:Request):Metadata{
 try{return metadata.parse(JSON.parse(decodeURIComponent(req.get('X-Source-Metadata')??'')));}catch{throw AppError.badRequest('Provide the source owner, purpose and rights declaration.');}
}
async function readable(req:Request){
 const projectId=await scope(req,'read');
 const source=await sources().findOne({_id:sourceKey(req),projectId});
 if(!source)throw AppError.notFound();
 if(source.topicId){const topic=await ideas().findOne({_id:source.topicId,projectId,deleted:{$ne:true}});if(!topic)throw AppError.notFound();await assertPermission(req,'ideas','read',{projectId,ownerId:topic.managerId});}
 else if(source.actorId!==req.admin!.id)throw AppError.notFound();
 await scope(req,'read',false,source.actorId);return source;
}
async function readDocument(req:Request){
 if(req.get('content-encoding')&&req.get('content-encoding')!=='identity')throw AppError.badRequest('Compressed uploads are not supported.');
 const length=req.get('content-length');if(length!==undefined&&(!/^\d+$/.test(length)||Number(length)>documentLimit))throw new AppError(413,'SIZE','Documents must be at most 10 MiB.');
 const chunks:Buffer[]=[];let size=0;
 const timer=setTimeout(()=>req.destroy(),30000);
 try{for await(const part of req){const chunk=Buffer.isBuffer(part)?part:Buffer.from(part);size+=chunk.length;if(size>documentLimit)throw new AppError(413,'SIZE','Documents must be at most 10 MiB.');chunks.push(chunk);}}finally{clearTimeout(timer);}
 if(length!==undefined&&Number(length)!==size)throw AppError.badRequest('The upload was incomplete.');
 return Buffer.concat(chunks);
}
async function retain(req:Request,value:Omit<SourceRecord,'_id'|'projectId'|'actorId'|'revision'|'createdAt'|'referenceOnly'|'storedBytes'>){
 const projectId=await scope(req,'create',true),key=new mongoose.mongo.ObjectId().toHexString();
 const storedBytes=Buffer.byteLength(JSON.stringify(value));
 await reserve(key,storedBytes);
 let persisted=false;
 try{await scope(req,'create',true);const source:SourceRecord={...value,_id:key,projectId,actorId:req.admin!.id,revision:1,createdAt:new Date().toISOString(),referenceOnly:true,storedBytes};await sources().insertOne(source);persisted=true;await settle(key,storedBytes,storedBytes);return source;}catch(error){if(!persisted)await settle(key,storedBytes,0);throw error;}
}
sourceImportRoutes.post(base+'/source-imports/file',async(req,res)=>withWrite(async()=>{
 await scope(req,'create',true);const meta=headerMetadata(req);
 const name=z.string().trim().min(1).max(240).parse(decodeURIComponent(req.get('X-Source-Name')??''));
 const mime=req.get('X-Source-Mime')??'';
 const parsed=await extractDocument(await readDocument(req),mime,name);
 const source=await retain(req,{...meta,name,mime,kind:'document',sha256:parsed.sha256,parserVersion:parsed.parserVersion,sections:parsed.sections});
 res.set('Cache-Control','private, no-store').status(201).json({source});
}));
sourceImportRoutes.post(base+'/source-imports/url',async(req,res)=>withWrite(async()=>{
 await scope(req,'create',true);
 const value=metadata.extend({url:z.string().max(2000)}).strict().parse(req.body);
 const fetched=await fetchPublicSource(value.url);
 const isHtml=fetched.mime==='text/html',mime=isHtml?'text/plain':fetched.mime;
 const name=new URL(fetched.url).hostname+(mime==='application/pdf'?'.pdf':mime==='text/markdown'?'.md':'.txt');
 const parsed=await extractDocument(isHtml?Buffer.from(htmlToText(fetched.body.toString('utf8'))):fetched.body,mime,name);
 const source=await retain(req,{purpose:value.purpose,owner:value.owner,rightsDeclaration:value.rightsDeclaration,name,mime,kind:'url',url:fetched.url,sha256:createHash('sha256').update(fetched.body).digest('hex'),parserVersion:parsed.parserVersion,sections:parsed.sections});
 res.set('Cache-Control','private, no-store').status(201).json({source});
}));
sourceImportRoutes.get(base+'/source-imports/:sourceId',async(req,res)=>{res.set('Cache-Control','private, no-store').json({source:await readable(req)});});
sourceImportRoutes.post(base+'/source-imports/:sourceId/confirm',async(req,res)=>withWrite(async()=>{
 const projectId=await scope(req,'create',true);
 const value=z.object({revision,title:z.string().trim().min(1).max(240),angle:z.string().trim().min(1).max(2000),shareWithProject:z.literal(true)}).strict().parse(req.body);
 const source=await sources().findOne({_id:sourceKey(req),projectId,actorId:req.admin!.id,kind:{$in:['document','url']}});
 if(!source)throw AppError.notFound();
 const hash=createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const existing=await ideas().findOne({_id:source._id,projectId});
 if(existing){if(existing.sourceConfirmationHash!==hash||existing.deleted)throw AppError.conflict('This source already has a confirmed topic.');await scope(req,'read',false,existing.managerId);await sources().updateOne({_id:source._id,projectId},{$set:{topicId:existing._id,revision:2}});res.json({idea:existing});return;}
 if(value.revision!==source.revision)throw AppError.conflict('The source changed. Refresh the preview.');
 const now=new Date().toISOString();
 const idea:SourceIdea={_id:source._id,projectId,title:value.title,angle:value.angle,managerId:req.admin!.id,createdAt:now,state:'new',revision:1,archived:false,deleted:false,sourceImportIds:[source._id],sourceConfirmationHash:hash,provenance:{provider:'manual',model:'source-import-v1',runId:'source:'+source._id},sources:source.url?[{id:source._id,title:source.name,url:source.url,publishedAt:'',retrievedAt:source.createdAt,excerpt:source.sections.map(s=>s.text).join('\n').slice(0,900),provenance:'manual'}]:[]};
 await scope(req,'create',true);
 try{await ideas().insertOne(idea);}catch(error){if(error instanceof mongoose.mongo.MongoServerError&&error.code===11000)throw AppError.conflict('This source was just confirmed. Refresh the topic list.');throw error;}
 await sources().updateOne({_id:source._id,projectId,revision:value.revision},{$set:{topicId:idea._id,revision:value.revision+1}});
 await db().collection('content_idea_history').insertOne({ideaId:idea._id,projectId,revision:1,snapshot:idea,actor:req.admin!.id,action:'source_confirmed',at:new Date()});
 res.status(201).json({idea});
}));
async function topicAccess(req:Request,action:string,write=false){
 const projectId=await scope(req,action,write);
 // A topic's id is not always a database id: a generated topic is named by its project, day and place in the batch.
 const ideaId=z.string().min(1).max(250).parse(req.params.ideaId);
 const idea=await ideas().findOne({_id:ideaId,projectId,deleted:{$ne:true}});
 if(!idea)throw AppError.notFound();await scope(req,action,write,idea.managerId);
 if(write&&(idea.archived||idea.state!=='new'||await jobs().findOne({projectId,ideaId})))throw AppError.conflict('Add references before this topic enters production.');
 return idea;
}
sourceImportRoutes.get(base+'/ideas/:ideaId/references',async(req,res)=>{
 const idea=await topicAccess(req,'read');
 const page=z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
 const filter={projectId:idea.projectId,topicId:idea._id};
 const [references,total]=await Promise.all([sources().find(filter,{projection:{sections:0}}).sort({createdAt:-1,_id:1}).skip((page-1)*20).limit(20).toArray(),sources().countDocuments(filter)]);
 await topicAccess(req,'read');res.set('Cache-Control','private, no-store').json({references,meta:{page,total,pages:Math.max(1,Math.ceil(total/20))}});
});
sourceImportRoutes.post(base+'/ideas/:ideaId/references',async(req,res)=>withWrite(async()=>{
 const idea=await topicAccess(req,'update',true);const meta=headerMetadata(req);
 const rev=revision.parse(Number(req.get('X-Topic-Revision')));
 if((idea.revision??0)!==rev)throw AppError.conflict('The topic changed. Refresh before uploading.');
 if((idea.referenceImportIds?.length??0)>=10)throw AppError.badRequest('A topic can have up to 10 visual references.');
 if(!['image/jpeg','image/png','image/webp','video/mp4'].includes(req.get('content-type')??''))throw new AppError(415,'FORMAT','Use JPEG, PNG, WebP or MP4 for visual references.');
 const name=z.string().trim().min(1).max(240).parse(decodeURIComponent(req.get('X-Source-Name')??''));
 const sourceId=new mongoose.mongo.ObjectId().toHexString();
 const asset=await upload(req,idea.projectId,sourceId,async()=>{const current=await topicAccess(req,'update',true);if((current.revision??0)!==rev)throw AppError.conflict('The topic changed during upload. Retry from the current topic.');});
 // Store the reference privately first. A concurrent edit cannot attach it to a
 // changed topic; a detached row remains readable only by its uploader.
 const source:SourceRecord={...meta,_id:sourceId,projectId:idea.projectId,actorId:req.admin!.id,name,kind:'visual',mime:asset.mime,sha256:asset.sha256!,parserVersion:'visual-v1',sections:[],revision:1,createdAt:new Date().toISOString(),referenceOnly:true,asset,storedBytes:0};
 await sources().insertOne(source);await topicAccess(req,'update',true);
 const updated=await ideas().findOneAndUpdate({_id:idea._id,projectId:idea.projectId,...(rev===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision:rev}),state:'new',archived:{$ne:true},deleted:{$ne:true},'referenceImportIds.9':{$exists:false}},{$push:{referenceImportIds:sourceId},$inc:{revision:1}},{returnDocument:'after'});
 if(!updated)throw AppError.conflict('The topic changed. Your upload remains a private reference and was not attached.');
 await sources().updateOne({_id:sourceId,projectId:idea.projectId},{$set:{topicId:idea._id}});
 await db().collection('content_idea_history').insertOne({ideaId:idea._id,projectId:idea.projectId,revision:updated.revision,snapshot:updated,actor:req.admin!.id,action:'reference_added',at:new Date()});
 res.status(201).json({reference:{...source,topicId:idea._id},idea:updated});
}));
sourceImportRoutes.get(base+'/source-imports/:sourceId/asset',async(req,res)=>{
 const source=await readable(req);if(!source.asset)throw AppError.notFound();
 await download(res,source.projectId,source.asset.id,async()=>{await readable(req);});
});
