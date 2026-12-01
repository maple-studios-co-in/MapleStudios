import { defaultAccountAccess } from "../access/policy.js";
import { withAccessMutation } from "../access/mutations.js";
import {createHash,randomBytes} from 'node:crypto';
import {Router} from 'express';
import {z} from 'zod';
import {AdminUser,hashPassword} from './admin.model.js';
import {Employee} from '../team/team.model.js';
import {authenticate,requireRole} from '../../middleware/auth.js';
import {loginLimiter} from '../../middleware/rateLimit.js';
import {AppError} from '../../lib/AppError.js';
import {env} from '../../config/env.js';
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
const invalid=()=>AppError.badRequest('This setup link is invalid or expired. Ask your administrator for a new link.');
export async function issueEmployeeInvitation(employeeId:string,actor:string){
 const employee=await Employee.findOne({_id:employeeId,status:{$ne:'inactive'}});
 if(!employee)throw AppError.notFound('Available employee not found.');
 let account=await AdminUser.findOne({email:employee.email});
 if(account&&(!account.setupPending||account.active||account.role!=='member'))throw AppError.conflict('An account already exists. Use account settings; its password has not been changed.');
 const token=randomBytes(32).toString('hex');const expiresAt=new Date(Date.now()+48*60*60*1000);
 if(!account){
  try{account=await AdminUser.create({...await defaultAccountAccess(),name:employee.name,email:employee.email,role:'member',active:false,setupPending:true,passwordHash:await hashPassword(randomBytes(48).toString('hex')),setupTokenHash:digest(token),setupExpiresAt:expiresAt,setupIssuedBy:actor});}
  catch(error){if((error as {code?:number}).code===11000)throw AppError.conflict('Account changed. Refresh before issuing another invitation.');throw error;}
 }else{
  account=await AdminUser.findOneAndUpdate({_id:account._id,active:false,setupPending:true,role:'member',tokenVersion:account.tokenVersion},{$set:{setupTokenHash:digest(token),setupExpiresAt:expiresAt,setupIssuedBy:actor},$inc:{tokenVersion:1}},{new:true});
  if(!account)throw AppError.conflict('Account changed. Refresh before issuing another invitation.');
 }
 const origin=new URL(env.PUBLIC_BASE_URL).origin;
 return {email:employee.email,name:employee.name,expiresAt,setupUrl:`${origin}/account/setup#${token}`};
}
export async function completeEmployeeSetup(token:string,password:string){
 const hash=digest(token);
 const pending=await AdminUser.findOne({setupTokenHash:hash,setupPending:true,active:false,role:'member',setupExpiresAt:{$gt:new Date()}});
 if(!pending)throw invalid();
 const employee=await Employee.findOne({email:pending.email,status:{$ne:'inactive'}});
 if(!employee)throw invalid();
 const passwordHash=await hashPassword(password);
 const account=await AdminUser.findOneAndUpdate({_id:pending._id,setupTokenHash:hash,setupPending:true,active:false,role:'member',setupExpiresAt:{$gt:new Date()},tokenVersion:pending.tokenVersion},{$set:{passwordHash,active:true,setupPending:false,setupCompletedAt:new Date()},$unset:{setupTokenHash:1,setupExpiresAt:1},$inc:{tokenVersion:1}},{new:true});
 if(!account)throw invalid();
 const enabled=await Employee.updateOne({_id:employee._id,status:{$ne:'inactive'}},{$set:{status:'active',updatedBy:employee.email}});
 if(!enabled.matchedCount){await AdminUser.updateOne({_id:account._id},{$set:{active:false},$inc:{tokenVersion:1}});throw invalid();}
 return {ok:true};
}
export const employeeSetupRoutes=Router();
employeeSetupRoutes.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
employeeSetupRoutes.post('/employee-invitations',authenticate,requireRole('owner'),async(req,res)=>{
 if(req.admin?.legacy)throw AppError.forbidden('Use your individual owner account.');
 const {employeeId}=z.object({employeeId:z.string().regex(/^[a-f0-9]{24}$/i)}).strict().parse(req.body);
 const result=await withAccessMutation(req,"account.invite",employeeId,async record=>{await record(null,{employeeId,setupPending:true});return issueEmployeeInvitation(employeeId,req.admin!.email);});
 res.status(201).json(result);
});
employeeSetupRoutes.post('/employee-setup',loginLimiter,async(req,res)=>{
 const {token,password}=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:z.string().min(12).max(200)}).strict().parse(req.body);
 res.json(await completeEmployeeSetup(token,password));
});
