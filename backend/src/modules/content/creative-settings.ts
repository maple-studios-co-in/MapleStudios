import {describeLook,replacesLook,type Look} from '../../../../shared/carousel-memory.mjs';
import {contrastRatio} from '../../../../shared/carousel-layout.mjs';
import {brandPlanning} from "./planning-brand.js";
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can,scopeFilter,type PolicyRequest} from '../access/policy.js';
import {Project} from '../business/business.model.js';
import {db,withWrite} from './storage.js';
import {withEditorialMutation} from './references.js';
import {resolveStudioStyle} from './studio-styles.js';
const projectIdInput=z.string().regex(/^[a-f0-9]{24}$/i);
const revision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1);
const https=z.string().trim().max(1000).url().refine(v=>{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;},'Use an HTTPS link without embedded credentials.');
export const creativeProfileInput=z.object({
 brand:z.object({name:z.string().trim().min(1).max(100),voice:z.string().trim().max(800),website:z.union([z.literal(''),https]),assets:z.array(z.object({name:z.string().trim().min(1).max(80),kind:z.enum(['logo','font','reference','asset']),url:https}).strict()).max(12)}).strict(),
 defaults:z.object({format:z.enum(['carousel','image','reel','story','text']),slideCount:z.number().int().min(2).max(10),captionLength:z.enum(['short','medium','long']),imageTreatment:z.enum(['illustration','photographic','minimal','mixed']),styleId:z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),imageCount:z.number().int().min(0).max(10),reuseFirst:z.boolean(),
  // The project's default image size and quality. Optional so profiles saved before the choice existed keep today's values.
  imageSize:z.enum(['square','portrait']).default('square'),imageQuality:z.enum(['low','medium','high']).default('low')}).strict().refine(v=>v.imageCount<=v.slideCount,'New illustrations cannot exceed the number of slides.'),
 learningEnabled:z.boolean(),
 planning:brandPlanning.optional(),
}).strict();
export type CreativeProfile=z.infer<typeof creativeProfileInput>;
const route=z.enum(["field-guide","photo-essay","bold-type"]);
const hex=z.string().regex(/^#[0-9a-f]{6}$/i);
const lookInput=z.discriminatedUnion("mode",[
 z.object({mode:z.literal("avoid"),route}).strict(),
 z.object({mode:z.literal("prefer"),route,tone:z.object({brightness:z.number().int().min(0).max(100),warmth:z.number().int().min(-100).max(100)}).strict().optional(),ink:hex,paper:hex,accent:hex,font:z.enum(["serif","sans"])}).strict()
]).refine(v=>v.mode==="avoid"||contrastRatio(v.ink,v.paper)>=4.5,"Choose a more readable pair of colours.");
type Guidance={id:string;look?:Look;text:string;reason:string;status:'proposed'|'active'|'suspended';createdBy:string;createdAt:string;decidedBy?:string;decidedAt?:string};
type Stored={_id:string;projectId:string;revision:number;profile:CreativeProfile;guidance:Guidance[];history:{action:string;actor:string;at:string;revision:number}[]};
// This collection is already included in encrypted backups and restore inventory verification.
// Distinct IDs keep profiles separate from the company provider credentials record.
const records=()=>db().collection<Stored>('content_studio_settings');
const key=(projectId:string)=>'creative:'+projectId;
const marketing='6b0edcdd63642319d8242c9b';
const mutate=<T>(projectId:string,work:()=>Promise<T>)=>projectId===marketing?withEditorialMutation(projectId,work):withWrite(work);
function initial(projectId:string,title:string):Stored{return {_id:key(projectId),projectId,revision:0,profile:{brand:{name:projectId===marketing?'Maple Studios':title,voice:'Clear, useful and measured. Preserve factual qualifiers; avoid hype.',website:projectId===marketing?'https://maplestudios.ai':'',assets:[]},defaults:{format:'carousel',slideCount:5,captionLength:'short',imageTreatment:'photographic',styleId:'maple-retro-editorial',imageCount:0,reuseFirst:true,imageSize:'square',imageQuality:'low'},learningEnabled:true},guidance:[],history:[]};}
async function project(req:PolicyRequest,projectId:string,action='read',write=false,resource='generation'){
 projectIdInput.parse(projectId);await assertPermission(req,resource,action,{projectId});
 const p=await Project.findOne({_id:projectId,deleted:{$ne:true}}).select('title status');if(!p)throw AppError.notFound('Project not found.');
 if(write&&['archived','completed'].includes(p.status))throw AppError.conflict('Reopen the project before changing creative settings.');return p;
}
async function current(projectId:string,title:string){return await records().findOne({_id:key(projectId),projectId})??initial(projectId,title);}
async function wire(req:PolicyRequest,row:Stored){
 const projectId=row.projectId;
 const permissions:Record<string,boolean>={};for(const [resource,action] of [['generation','read'],['generation','update'],['generation','run'],['generation','costs'],['learning','read'],['learning','propose'],['learning','activate'],['content','update'],['content','submit'],['content','review'],['content','publish']] as const)permissions[resource+'.'+action]=await can(req,resource,action,{projectId,ownerId:req.admin!.id});
 return {projectId,revision:row.revision,profile:row.profile,guidance:permissions['learning.read']?row.guidance:[],history:permissions['generation.update']?row.history:[],capabilities:permissions,generationAvailable:projectId===marketing};
}
export async function creativeProjects(req:PolicyRequest){
 const filter=await scopeFilter(req,'generation','read',{project:'_id'});
 const rows=await Project.find({$and:[{deleted:{$ne:true}},filter]}).select('title status clientId').sort({title:1}).limit(200);
 return {projects:rows.map(p=>({id:String(p._id),title:p.title,status:p.status,generationAvailable:String(p._id)===marketing}))};
}
export async function readCreativeSettings(req:PolicyRequest,projectId:string){const p=await project(req,projectId);return wire(req,await current(projectId,p.title));}
async function commit(req:PolicyRequest,old:Stored,next:Stored,action:string){
 next.revision=old.revision+1;next.history=[...old.history,{action,actor:req.admin!.id,at:new Date().toISOString(),revision:next.revision}].slice(-50);
 if(old.revision===0){try{await records().insertOne(next);}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code===11000)throw AppError.conflict('Creative settings changed. Reload first.');throw e;}}
 else if(!(await records().replaceOne({_id:old._id,projectId:old.projectId,revision:old.revision},next)).modifiedCount)throw AppError.conflict('Creative settings changed. Reload first.');
 return wire(req,next);
}
export async function saveCreativeSettings(req:PolicyRequest,projectId:string,value:unknown){
 const input=z.object({revision,profile:creativeProfileInput}).strict().parse(value);
 await project(req,projectId,'update',true);
 return mutate(projectId,async()=>{const p=await project(req,projectId,'update',true),old=await current(projectId,p.title);if(old.revision!==input.revision)throw AppError.conflict('Creative settings changed. Reload first.');
 // Validate the selected style without using credentials or making provider calls.
 await resolveStudioStyle(req,projectId,input.profile.defaults.styleId,'update');
 await project(req,projectId,'update',true);return commit(req,old,{...old,profile:{...input.profile,planning:input.profile.planning??old.profile.planning}},'profile_saved');});
}
export async function proposeCreativeGuidance(req:PolicyRequest,projectId:string,value:unknown){
 const reason=z.string().trim().min(1).max(600);
 const input=z.union([z.object({revision,text:z.string().trim().min(5).max(600),reason}).strict(),z.object({revision,look:lookInput,reason}).strict()]).parse(value);
 await project(req,projectId,'propose',true,'learning');await assertPermission(req,'generation','read',{projectId});
 return mutate(projectId,async()=>{const p=await project(req,projectId,'propose',true,'learning');await assertPermission(req,'generation','read',{projectId});const old=await current(projectId,p.title);if(input.revision!==old.revision)throw AppError.conflict('Creative settings changed. Reload first.');
 if(old.guidance.filter(r=>r.status!=='suspended').length>=50)throw AppError.conflict('Review or dismiss existing proposals before adding more guidance.');
 const look='look' in input?{...input.look,brand:old.profile.brand.name}:undefined;
 if(look&&!old.profile.learningEnabled)throw AppError.conflict("Enable brand learning first.");
 const rule:Guidance={id:randomUUID(),...('text' in input?{text:input.text}:{look,text:describeLook(look!)}),reason:input.reason,status:'proposed',createdBy:req.admin!.id,createdAt:new Date().toISOString()};
 await project(req,projectId,'propose',true,'learning');return commit(req,old,{...old,guidance:[...old.guidance.filter(r=>r.status!=='suspended'),...old.guidance.filter(r=>r.status==='suspended').slice(-49),rule]},'guidance_proposed');});
}
export async function decideCreativeGuidance(req:PolicyRequest,projectId:string,ruleId:string,value:unknown){
 z.string().uuid().parse(ruleId);const input=z.object({revision,status:z.enum(['active','suspended'])}).strict().parse(value);
 await project(req,projectId,'activate',true,'learning');await assertPermission(req,'generation','read',{projectId});await assertPermission(req,'learning','read',{projectId});
 return mutate(projectId,async()=>{const p=await project(req,projectId,'activate',true,'learning');await assertPermission(req,'generation','read',{projectId});await assertPermission(req,'learning','read',{projectId});const old=await current(projectId,p.title);if(input.revision!==old.revision)throw AppError.conflict('Creative settings changed. Reload first.');const rule=old.guidance.find(r=>r.id===ruleId);if(!rule)throw AppError.notFound('Guidance not found.');
 if(input.status==='active'&&rule.status==='active')throw AppError.conflict('Guidance is already active.');
 if(input.status==='active'&&rule.look&&(!old.profile.learningEnabled||rule.look.brand!==old.profile.brand.name))throw AppError.conflict('Check the current brand and learning settings first.');
 const conflicts=(r:Guidance)=>input.status==='active'&&r.status==='active'&&r.look&&rule.look&&replacesLook(rule.look,r.look);
 if(input.status==='active'&&old.guidance.filter(r=>r.status==='active'&&!conflicts(r)).length>=20)throw AppError.conflict('Suspend an active preference before approving another.');
 await project(req,projectId,'activate',true,'learning');return commit(req,old,{...old,guidance:old.guidance.map(r=>r.id===ruleId||conflicts(r)?{...r,status:r.id===ruleId?input.status:'suspended' as const,decidedBy:req.admin!.id,decidedAt:new Date().toISOString()}:r)},'guidance_'+input.status);});
}
export async function creativeGenerationContext(req:PolicyRequest,projectId:string){
 const p=await project(req,projectId,'run'),row=await current(projectId,p.title);
 if(['archived','completed'].includes(p.status))throw AppError.conflict('Reopen the project before generating.');
 return {revision:row.revision,profile:row.profile,guidance:row.profile.learningEnabled&&await can(req,'learning','read',{projectId})?row.guidance.filter(r=>r.status==='active'&&(!r.look||r.look.brand===row.profile.brand.name)).map(({id,text})=>({id,text})):[]};
}
