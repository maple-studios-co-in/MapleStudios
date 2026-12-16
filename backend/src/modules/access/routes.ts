import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { AppError } from '../../lib/AppError.js';
import { AdminUser, adminWire } from '../auth/admin.model.js';
import { Project } from '../business/business.model.js';
import { AccessRole, AccessAudit, AccessLock } from './model.js';
import { assertPermission, permissionsSummary } from './policy.js';
import { catalog, validateGrant, validateBinding } from './catalog.js';
import { assertOwner, withAccessMutation } from './mutations.js';
const oid=z.string().regex(/^[a-f0-9]{24}$/i), revision=z.number().int().nonnegative();
const grants=z.array(z.object({resource:z.string(),action:z.string(),scope:z.enum(['all','project','own'])}).strict()).max(500).transform(gs=>gs.map(validateGrant));
const roleInput=z.object({name:z.string().trim().min(1).max(100),description:z.string().max(1000).default(''),grants,status:z.enum(['active','disabled']).default('active')}).strict();
const wire=(r:{_id:unknown;toObject:()=>object})=>({...r.toObject(),id:String(r._id)});
// Settings sends these straight back when it saves, so they carry only what the strict input accepts: no stored row ids.
const bindings=(rows?:{roleId:string;projectIds:string[]|null}[])=>(rows??[]).map(b=>({roleId:b.roleId,projectIds:b.projectIds?[...b.projectIds]:null}));
export const accessRoutes=Router();accessRoutes.use(authenticate);
accessRoutes.post('/authorize',async(req,res)=>{const p=z.object({resource:z.string(),action:z.string()}).strict().parse(req.body);await assertPermission(req,p.resource,p.action);res.json({allowed:true});});
accessRoutes.get('/audit/export',async(req,res)=>{await assertPermission(req,'audit','read');await assertPermission(req,'audit','export');res.setHeader('Content-Disposition','attachment; filename="access-audit.json"');res.json({items:await AccessAudit.find().sort({createdAt:-1}).limit(5000)});});
accessRoutes.get('/audit',async(req,res)=>{await assertPermission(req,'audit','read');res.json({items:await AccessAudit.find().sort({createdAt:-1}).limit(200),...(req.admin!.role==='owner'?{lock:await AccessLock.findById('access-mutation')}: {})});});
accessRoutes.get('/integrations',async(req,res)=>{await assertPermission(req,'integrations','read');res.json({items:[{name:'Resend',configured:!!process.env.RESEND_API_KEY},{name:'Anthropic',configured:!!process.env.ANTHROPIC_API_KEY},{name:'OpenAI',configured:!!process.env.OPENAI_API_KEY},{name:'xAI',configured:!!process.env.XAI_API_KEY},{name:'X OAuth',configured:!!process.env.X_CLIENT_ID},{name:'LinkedIn OAuth',configured:!!process.env.LINKEDIN_CLIENT_ID}],configuration:'Provider credentials are managed by the server operator.'});});
accessRoutes.use(async(req,_res,next)=>{try{await assertOwner(req);next();}catch(e){next(e);}});
accessRoutes.get('/catalog',(_req,res)=>res.json({catalog}));
accessRoutes.get('/roles',async(_req,res)=>{const roles=await AccessRole.find().sort({name:1});const accounts=await AdminUser.find().select('name email role accessRoles accessVersion active setupPending');res.json({items:roles.map(r=>({...wire(r),assignedAccounts:accounts.filter(a=>a.accessRoles?.some(b=>b.roleId===String(r._id))).map(a=>({id:String(a._id),name:a.name}))})),accounts:accounts.map(a=>({...adminWire(a),assignments:bindings(a.accessRoles),revision:a.accessVersion||0}))});});
accessRoutes.post('/roles',async(req,res)=>{const input=roleInput.parse(req.body);const item=await withAccessMutation(req,'role.create','new',async record=>{await record(null,input);return AccessRole.create({...input,createdBy:req.admin!.id,updatedBy:req.admin!.id});});res.status(201).json({item:wire(item)});});
accessRoutes.patch('/roles/:id',async(req,res)=>{const id=oid.parse(req.params.id);const {revision:rev,...input}=roleInput.extend({revision}).parse(req.body);const item=await withAccessMutation(req,'role.update',id,async record=>{
 const previous=await AccessRole.findById(id);if(!previous||previous.status==='archived')throw AppError.notFound();if(previous.revision!==rev)throw AppError.conflict('Role changed. Refresh before saving.');
 for(const a of await AdminUser.find({'accessRoles.roleId':id}))for(const b of a.accessRoles||[])if(b.roleId===id)validateBinding(input.grants,b.projectIds);
 await record(previous.toObject(),input);const updated=await AccessRole.findOneAndUpdate({_id:id,revision:rev},{$set:{...input,updatedBy:req.admin!.id},$inc:{revision:1}},{new:true});if(!updated)throw AppError.conflict('Role changed.');return updated;
 });res.json({item:wire(item)});});
accessRoutes.post('/roles/:id/duplicate',async(req,res)=>{const id=oid.parse(req.params.id),{name}=z.object({name:z.string().trim().min(1).max(100)}).strict().parse(req.body);const item=await withAccessMutation(req,'role.duplicate',id,async record=>{const p=await AccessRole.findById(id);if(!p)throw AppError.notFound();const input={name,description:p.description,grants:p.grants.map(g=>({resource:g.resource,action:g.action,scope:g.scope})),status:'active' as const,createdBy:req.admin!.id,updatedBy:req.admin!.id};await record(null,input);return AccessRole.create(input);});res.status(201).json({item:wire(item)});});
accessRoutes.delete('/roles/:id',async(req,res)=>{const id=oid.parse(req.params.id),{revision:rev}=z.object({revision}).strict().parse(req.body);await withAccessMutation(req,'role.archive',id,async record=>{const p=await AccessRole.findById(id);if(!p)throw AppError.notFound();if(p.revision!==rev)throw AppError.conflict('Role changed.');if(await AdminUser.exists({'accessRoles.roleId':id}))throw AppError.conflict('Reassign all accounts before archiving this role.');await record(p.toObject(),{status:'archived'});await AccessRole.updateOne({_id:id,revision:rev},{$set:{status:'archived',updatedBy:req.admin!.id},$inc:{revision:1}});});res.json({ok:true});});
accessRoutes.patch('/accounts/:id/roles',async(req,res)=>{const id=oid.parse(req.params.id),input=z.object({revision,assignments:z.array(z.object({roleId:oid,projectIds:z.array(oid).max(200).nullable()}).strict()).max(50)}).strict().parse(req.body);const a=await withAccessMutation(req,'account.assign',id,async record=>{
 const p=await AdminUser.findById(id);if(!p)throw AppError.notFound();if(p.setupPending&&input.assignments.length)throw AppError.conflict('Complete password setup before granting access. Pending assignments may be cleared.');if((p.accessVersion||0)!==input.revision)throw AppError.conflict('Account access changed. Refresh before saving.');
 for(const b of input.assignments){const r=await AccessRole.findById(b.roleId);if(!r||r.status==='archived')throw AppError.badRequest('Choose an available role.');validateBinding(r.grants,b.projectIds);if(b.projectIds && await Project.countDocuments({_id:{$in:b.projectIds}})!==new Set(b.projectIds).size)throw AppError.badRequest('Choose existing projects.');}
 await record(p.accessRoles,input.assignments);const updated=await AdminUser.findOneAndUpdate({_id:id,accessVersion:input.revision},{$set:{accessRoles:input.assignments},$inc:{accessVersion:1}},{new:true});if(!updated)throw AppError.conflict('Account changed.');return updated;
 });res.json({item:{...adminWire(a),assignments:bindings(a.accessRoles),revision:a.accessVersion}});});
accessRoutes.get('/accounts/:id/effective',async(req,res)=>{const a=await AdminUser.findById(oid.parse(req.params.id));if(!a)throw AppError.notFound();res.json({account:adminWire(a),permissions:await permissionsSummary({admin:{id:String(a._id),email:a.email,role:a.role}}),assignments:bindings(a.accessRoles)});});

