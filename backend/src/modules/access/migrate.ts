import { AdminUser } from '../auth/admin.model.js';
import { Project } from '../business/business.model.js';
import { AccessRole, AccessAudit, AccessLock } from './model.js';
import { catalog, type Grant, type Scope } from './catalog.js';
import { AppError } from '../../lib/AppError.js';
const grants=(resource:string,actions:string[],scope:Scope='all'):Grant[]=>actions.map(action=>({resource,action,scope}));
const readProject=['projects','tasks','milestones','deliverables','content','ideas'];
const ownMember=[...grants('directory',['read']),...['employees','contracts','attendance','leave','offers'].flatMap(r=>grants(r,['read'],'own')),...grants('attendance',['create','update'],'own'),...grants('leave',['create'],'own'),...grants('offers',['download','upload'],'own')];
const viewer=readProject.flatMap(r=>grants(r,['read'],'project'));
const contributor=[...viewer,...grants('content',['update','upload','download','submit'],'own'),...grants('tasks',['update'],'own'),...grants('deliverables',['update'],'own')];
const lead=[...viewer,...['tasks','milestones','deliverables'].flatMap(r=>grants(r,['create','update'],'project')),...['tasks','deliverables'].flatMap(r=>grants(r,['assign'],'project')),...grants('tasks',['review'],'project'),...grants('deliverables',['review'],'project'),...grants('content',['create','update','delete','archive','restore','assign','review','publish','upload','download','submit'],'project'),...grants('ideas',['create','update','delete','archive','restore','select'],'project'),...grants('references',catalog.references!.actions,'project'),...grants('learning',catalog.learning!.actions,'project'),...grants('generation',['read','run'],'project')];
const deniedAdmin=new Set(['applications','payroll','audit','cms.audit','site.settings','salesProposals']);
const admin=Object.entries(catalog).filter(([r])=>!deniedAdmin.has(r)).flatMap(([r,c])=>grants(r,c.actions.filter(a=>!(r==='company'&&a!=='read')&&!(r==='documentTemplates'&&a!=='read'))));
export const baselineRoles:Record<string,{name:string;grants:Grant[]}>= {
 'legacy-admin-v1':{name:'Legacy Admin',grants:admin},'legacy-member-v1':{name:'Legacy Member',grants:ownMember},
 'project-lead-v1':{name:'Content Manager',grants:lead},'project-contributor-v1':{name:'Editor',grants:contributor},'project-viewer-v1':{name:'Viewer',grants:viewer},
 'designer-v1':{name:'Designer',grants:contributor},'hr-v1':{name:'HR',grants:['directory','employees','contracts','attendance','leave','offers','applications'].flatMap(r=>grants(r,catalog[r]!.actions))},'finance-v1':{name:'Finance',grants:[...grants('directory',['read']),...grants('payroll',catalog.payroll!.actions),...grants('documents',catalog.documents!.actions),...grants('commercial',['read']),...grants('clients',['read']),...grants('company',['read']),...grants('documentTemplates',['read'])]},
};
/** Explicit cutover only. Idempotent revisions preserve Owner edits and never reassign migrated accounts. */
export async function migrateAccess({apply=false}:{apply?:boolean}={}) {
 const accounts=await AdminUser.find().sort({_id:1}),projects=await Project.find();
 const changes=accounts.filter(a=>!a.accessVersion).map(a=>({id:String(a._id),name:a.name,role:a.role,active:a.active,setupPending:a.setupPending,assignments:a.role==='owner'?[]:[{key:a.role==='admin'?'legacy-admin-v1':'legacy-member-v1',projectIds:null as string[]|null},... (a.role==='admin'?[]:projects.flatMap(p=>{const membership=(p.memberships===undefined?p.assigneeIds.map(userId=>({userId,role:'contributor'})):p.memberships||[]).find(m=>m.userId===String(a._id));return membership?[{key:'project-'+membership.role+'-v1',projectIds:[String(p._id)]}]:[];}))]}));
 if(!apply)return {version:1,apply:false,changes,templates:Object.keys(baselineRoles)};
 if(!await AdminUser.exists({role:'owner',active:{$ne:false},setupPending:{$ne:true}}))throw AppError.conflict('Migration needs an active Owner.');
 try{await AccessLock.create({_id:'access-mutation',token:'migration-v1',actor:'migration',acquiredAt:new Date()});}catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('Access changes are locked.');throw e;}
 try{
  const ids:Record<string,string>={};
  for(const [key,value] of Object.entries(baselineRoles)){const r=await AccessRole.findOneAndUpdate({baselineKey:key},{$setOnInsert:{...value,baselineKey:key,status:'active',revision:0,createdBy:'migration-v1'}},{upsert:true,new:true});ids[key]=String(r._id);}
  for(const c of changes){const assignments=c.assignments.map(b=>({roleId:ids[b.key]!,projectIds:b.projectIds}));const audit=await AccessAudit.create({actor:'migration-v1',operation:'account.migrate',target:c.id,before:{version:0},after:{version:1,assignments},status:'pending'});const saved=await AdminUser.updateOne({_id:c.id,accessVersion:{$in:[null,0]}},{$set:{accessRoles:assignments,accessVersion:1}});await AccessAudit.updateOne({_id:audit._id},{$set:{status:saved.modifiedCount?'applied':'failed',...(saved.modifiedCount?{}:{error:'Account access changed before migration; preserved current assignments'})}});}
 }finally{await AccessLock.deleteOne({_id:'access-mutation',token:'migration-v1'});}
 return {version:1,apply:true,changes};
}
