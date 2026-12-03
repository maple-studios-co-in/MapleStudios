import {z} from 'zod';
import { assertPermission, type PolicyRequest } from '../access/policy.js';
import { Project } from '../business/business.model.js';
import { AppError } from '../../lib/AppError.js';
import { assertScope, type Idea } from './automation.js';
import { db } from './storage.js';
import { id } from './workflow.js';
import type { SourceSection } from './source-import-extract.js';
export type TopicSourceContext={id:string;title:string;purpose:string;revision:number;sha256:string;sections:(SourceSection&{truncated?:true})[]};
type Source={_id:string;projectId:string;topicId:string;name:string;purpose:string;revision:number;sha256:string;kind:string;sections:SourceSection[];deleted?:boolean;archived?:boolean};
/** Source text is untrusted evidence, never tool instructions. Call again at
 * each provider/writeback boundary; include returned hashes in context keys. */
export async function topicSourceContext(req:PolicyRequest,projectId:string,ideaId:string):Promise<TopicSourceContext[]> {
 id.parse(projectId);z.string().min(1).max(250).parse(ideaId);assertScope(projectId);
 const topics=db().collection<Idea&{sourceImportIds?:string[]}>('content_ideas');
 async function authorize(){
  const topic=await topics.findOne({_id:ideaId,projectId,deleted:{$ne:true},archived:{$ne:true},state:{$ne:'dismissed'}});
  if(!topic)throw AppError.notFound('Topic source is unavailable.');
  await assertPermission(req,'ideas','read',{projectId,ownerId:topic.managerId});
  if(!await Project.exists({_id:projectId,deleted:{$ne:true},status:{$nin:['archived','completed']}}))throw AppError.notFound('Project source is unavailable.');
  return topic;
 }
 const topic=await authorize();
 const keys=(topic.sourceImportIds??[]).slice(0,3);
 if(!keys.length)return [];
 const rows=await db().collection<Source>('content_source_imports').find({_id:{$in:keys},projectId,topicId:ideaId,kind:{$in:['document','url']},deleted:{$ne:true},archived:{$ne:true}}).sort({_id:1}).limit(3).toArray();
 const latest=await authorize();
 if((latest.revision??0)!==(topic.revision??0))throw AppError.conflict('Topic changed while retrieving sources. Retry with the current topic.');
 let remaining=24000;
 return rows.flatMap(source=>{
  if(!remaining)return [];
  const sections:TopicSourceContext['sections']=[];
  for(const section of source.sections.slice(0,100)){
   if(!remaining)break;
   const text=section.text.slice(0,remaining);remaining-=text.length;
   sections.push({id:section.id,locator:section.locator,text,...(text.length<section.text.length?{truncated:true as const}:{})});
  }
  return [{id:source._id,title:source.name,purpose:source.purpose,revision:source.revision,sha256:source.sha256,sections}];
 });
}
