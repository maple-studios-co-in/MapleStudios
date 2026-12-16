import {Router} from 'express';
import mongoose from 'mongoose';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission} from '../access/policy.js';
import {AccessAudit} from '../access/model.js';
import {AdminUser} from '../auth/admin.model.js';
import {Employee,Attendance,Leave,Payroll} from './team.model.js';
import {TeamOffer} from './offers.model.js';
const oid=z.string().regex(/^[a-f0-9]{24}$/i),revision=z.number().int().nonnegative();
export const teamLifecycleRoutes=Router();
for(const [resource,collectionName] of [['employees',Employee.collection.name],['attendance',Attendance.collection.name],['leave',Leave.collection.name],['payroll',Payroll.collection.name]] as const){
 const actions=resource==='employees'?['delete','archive','restore']:resource==='payroll'?['delete','void']:['delete'];
 for(const action of actions)teamLifecycleRoutes[action==='delete'?'delete':'post']('/'+resource+'/:id'+(action==='delete'?'':'/'+action),async(req,res)=>{
  const id=oid.parse(req.params.id);const input=z.object({revision,reason:z.string().trim().min(1).max(1000).optional()}).strict().parse(req.body);const c=mongoose.connection.db!.collection<{_id:mongoose.mongo.ObjectId;revision?:number;employeeId?:string;email?:string;status?:string;history?:{action:string;actor:string;at:Date;reason?:string}[];deleted?:boolean;updatedAt?:Date}>(collectionName);const row=await c.findOne({_id:new mongoose.mongo.ObjectId(id)});if(!row)throw AppError.notFound();
  const ctx={employeeId:resource==='employees'?id:String(row.employeeId)};await assertPermission(req,resource,action,ctx);
  if(row.deleted&&action!=='restore')throw AppError.conflict('Deleted records require restore permission.');
  if(action==='restore'&&!row.deleted&&row.status!=='inactive')throw AppError.conflict('This employee is not inactive.');
  if((row.revision||0)!==input.revision)throw AppError.conflict('Record changed. Refresh before continuing.');
  if(resource==='payroll'&&(row.status==='paid'||action==='delete'&&row.status!=='draft'||action==='void'&&row.status!=='approved'))throw AppError.conflict('Paid payroll is immutable. Only drafts can be deleted and approved unpaid payroll can be voided.');
  if(action==='void'&&!input.reason)throw AppError.badRequest('Give the reason for voiding payroll.');
  if(resource==='leave'&&row.status!=='pending')throw AppError.conflict('Reviewed leave history cannot be deleted.');
  if(resource==='employees'&&action==='delete'&&(await AdminUser.exists({email:row.email})||await TeamOffer.exists({employeeId:id})||await Payroll.exists({employeeId:id})||await Attendance.exists({employeeId:id})||await Leave.exists({employeeId:id})))throw AppError.conflict('This employee has account or employment history. Deactivate instead.');
  if(resource==='employees'&&action==='delete'&&await Employee.exists({managerId:id,deleted:{$ne:true}}))throw AppError.conflict('People report to this employee. Choose a new manager for them first.');
  const next={deleted:action==='delete',...(resource==='employees'?{status:action==='restore'?'onboarding':'inactive'}:{}),...(action==='void'?{status:'void'}:{})};
  const audit=await AccessAudit.create({actor:req.admin!.id,operation:resource+'.'+action,target:id,before:{revision:input.revision,status:row.status},after:{...next,reason:input.reason},status:'pending'});
  await assertPermission(req,resource,action,ctx);
  const updated=await c.updateOne({_id:row._id,...(row.revision===undefined?{revision:{$exists:false}}:{revision:input.revision})},{$set:{...next,updatedAt:new Date()},$inc:{revision:1},...(action==='void'?{$push:{history:{action:'void',actor:req.admin!.email,at:new Date(),reason:input.reason}}}:{})});
  if(!updated.modifiedCount){await AccessAudit.updateOne({_id:audit._id},{$set:{status:'failed',error:'Revision conflict'}});throw AppError.conflict('Record changed.');}await AccessAudit.updateOne({_id:audit._id},{$set:{status:'applied'}});res.json({ok:true,revision:input.revision+1,...next});
 });
}
teamLifecycleRoutes.patch('/leave/:id',async(req,res)=>{
 const input=z.object({revision,reason:z.string().trim().min(1).max(1000)}).strict().parse(req.body);const row=await Leave.findOne({_id:oid.parse(req.params.id),deleted:{$ne:true}});if(!row)throw AppError.notFound();await assertPermission(req,'leave','update',{employeeId:row.employeeId});if(row.status!=='pending')throw AppError.conflict('Reviewed leave is immutable.');const result=await Leave.findOneAndUpdate({_id:row._id,revision:input.revision,status:'pending'},{$set:{reason:input.reason},$inc:{revision:1}},{new:true});if(!result)throw AppError.conflict('Leave changed.');res.json({item:result});
});
