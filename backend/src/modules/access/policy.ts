import type { Request, RequestHandler } from 'express';
import { AdminUser } from '../auth/admin.model.js';
import { Project } from '../business/business.model.js';
import { Employee } from '../team/team.model.js';
import { AppError } from '../../lib/AppError.js';
import { AccessRole } from './model.js';
import { catalog, type Binding } from './catalog.js';
export type PolicyRequest = Pick<Request,'admin'>;
export type PermissionContext = {projectId?:string;ownerId?:string;employeeId?:string};
async function current(req:PolicyRequest) {
  if(!req.admin || req.admin.legacy || !/^[a-f0-9]{24}$/i.test(req.admin.id)) return null;
  const a=await AdminUser.findById(req.admin.id);
  return a && a.active !== false && !a.setupPending && (req.admin.tokenVersion===undefined || req.admin.tokenVersion===a.tokenVersion) ? a : null;
}
async function grantsFor(a:NonNullable<Awaited<ReturnType<typeof current>>>) {
  const bindings:Binding[]=a.accessRoles || [];
  const roles=await AccessRole.find({_id:{$in:bindings.map(b=>b.roleId)},status:'active'});
  return bindings.flatMap(binding=>{const role=roles.find(r=>String(r._id)===binding.roleId);return role?role.grants.map(grant=>({grant,binding})):[];});
}
async function allowed(req:PolicyRequest,resource:string,action:string,ctx:PermissionContext,any:boolean) {
  if(!catalog[resource]?.actions.includes(action)) return false;
  const a=await current(req); if(!a) return false;
  if(a.role==='owner') return true;
  const all=await grantsFor(a);
  for(const {grant:g,binding:b} of all) {
    if(g.resource!==resource || g.action!==action || !catalog[resource].scopes.includes(g.scope)) continue;
    if(b.projectIds!==null && (!catalog[resource].project || !b.projectIds?.length)) continue;
    if(any) {if(g.scope==='project' && !await Employee.exists({email:a.email,status:'active'}))continue;if(g.scope==='project' || b.projectIds!==null) {
      const candidates = await Project.find({...(b.projectIds===null?{}:{_id:{$in:b.projectIds}}),...(g.scope==='project'?membershipFilter(String(a._id)):{})}).select('_id');
      if(!candidates.length) continue;
    } return true;}
    if(b.projectIds!==null && (!ctx.projectId || !b.projectIds.includes(ctx.projectId))) continue;
    if(g.scope==='all') return true;
    if(g.scope==='project' && ctx.projectId && await Employee.exists({email:a.email,status:'active'}) && await Project.exists({_id:ctx.projectId,...membershipFilter(String(a._id))})) return true;
    if(g.scope==='own' && (ctx.ownerId===String(a._id) || (ctx.employeeId && await Employee.exists({_id:ctx.employeeId,email:a.email,status:{$ne:'inactive'}})))) return true;
  }
  return false;
}
export const can=(req:PolicyRequest,resource:string,action:string,context:PermissionContext={})=>allowed(req,resource,action,context,false);
export const canAny=(req:PolicyRequest,resource:string,action:string)=>allowed(req,resource,action,{},true);
export async function assertPermission(req:PolicyRequest,resource:string,action:string,context:PermissionContext={}) {
  if(!await can(req,resource,action,context)) throw AppError.forbidden(`Missing permission: ${resource}.${action}.`);
}
export function requirePermission(resource:string,action:string):RequestHandler {return async(req,_res,next)=>{try{await assertPermission(req,resource,action);next();}catch(e){next(e);}};}
export const membershipFilter=(userId:string)=>({$or:[{'memberships.userId':userId},{memberships:{$exists:false},assigneeIds:userId}]});
export async function permissionsSummary(req:PolicyRequest):Promise<Record<string,string[]>> {
  const a=await current(req); if(!a) return {};
  if(a.role==='owner') return Object.fromEntries(Object.entries(catalog).map(([r,c])=>[r,c.actions]));
  const result:Record<string,string[]>={};
  for(const {grant:g} of await grantsFor(a)) if(catalog[g.resource]?.actions.includes(g.action) && await canAny(req,g.resource,g.action)) result[g.resource]=[...new Set([...(result[g.resource]||[]),g.action])];
  return result;
}
/** Query constraints apply before pagination/counts. Never use capabilities as a row filter. */
export async function scopeFilter(req:PolicyRequest,resource:string,action:string,fields:{project?:string;owner?:string|string[];employee?:string}={}) : Promise<Record<string,unknown>> {
  const a=await current(req); if(!a) return {_id:{$in:[]}};
  if(a.role==='owner') return {};
  const ors:Record<string,unknown>[]=[];
  for(const {grant:g,binding:b} of await grantsFor(a)) {
    if(g.resource!==resource||g.action!==action||!catalog[resource]?.scopes.includes(g.scope))continue;
    const ands:Record<string,unknown>[]=[];
    if(b.projectIds!==null){if(!fields.project||!catalog[resource].project||!b.projectIds?.length)continue;ands.push({[fields.project]:{$in:b.projectIds}});}
    if(g.scope==='project') {if(!fields.project || !await Employee.exists({email:a.email,status:'active'}))continue;const projects=await Project.find(membershipFilter(String(a._id))).select('_id');ands.push({[fields.project]:{$in:projects.map(p=>String(p._id))}});}
    if(g.scope==='own') {const own:Record<string,unknown>[]=[];if(fields.owner)for(const field of Array.isArray(fields.owner)?fields.owner:[fields.owner])own.push({[field]:String(a._id)});if(fields.employee){const employee=await Employee.findOne({email:a.email,status:{$ne:'inactive'}});if(employee)own.push({[fields.employee]:String(employee._id)});}if(!own.length)continue;ands.push({$or:own});}
    if(!ands.length)return {}; ors.push({$and:ands});
  }
  return ors.length?{$or:ors}:{_id:{$in:[]}};
}

export function requireAnyPermission(resource:string,action:string):RequestHandler {return async(req,_res,next)=>{try{if(!await canAny(req,resource,action))throw AppError.forbidden(`Missing permission: ${resource}.${action}.`);next();}catch(e){next(e);}};}

export async function defaultAccountAccess(){const role=await AccessRole.findOne({baselineKey:"legacy-member-v1",status:"active"});return role?{accessVersion:1,accessRoles:[{roleId:String(role._id),projectIds:null}]}:{accessVersion:0,accessRoles:[]};}
