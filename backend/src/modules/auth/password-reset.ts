import {createHash,randomBytes} from 'node:crypto';
import {Router} from 'express';
import {z} from 'zod';
import {AdminUser,hashPassword} from './admin.model.js';
import {withAccessMutation} from '../access/mutations.js';
import {AccessAudit} from '../access/model.js';
import {authenticate,requireRole} from '../../middleware/auth.js';
import {requestRecovery, withdrawRecovery} from './email-recovery.js';
import {resetLinkLimiter} from '../../middleware/rateLimit.js';
import {AppError} from '../../lib/AppError.js';
import {env} from '../../config/env.js';

/**
 * Owner-assisted recovery is a separate fallback to email recovery.
 * Nothing is sent by email. The old password keeps working until the link is used, so a link made by mistake locks
 * nobody out. Only the link's digest is kept; the link itself is shown once, to the owner who made it.
 *
 * A link is only as good as the owner who made it. It stops working when that owner is disabled, stops being an owner,
 * changes their password or has it reset, so that taking an owner's access away also takes away what they left behind.
 */
export const resetLinkHours=24;
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
// One answer for every way a link can fail, so the answer tells nobody which accounts have a link waiting.
const invalid=()=>AppError.badRequest('This reset link is invalid or expired. Request a new link or ask another owner for help.');
/** The fields of a waiting link. Removed when the person changes their own password or an owner changes their access. */
const withdrawOwnerLink={resetTokenHash:1,resetExpiresAt:1,resetIssuedBy:1,resetIssuedById:1} as const;
export const withdrawReset={...withdrawOwnerLink,...withdrawRecovery} as const;
// An account that can sign in today: enabled, and past its first setup.
const usable={active:{$ne:false},setupPending:{$ne:true}};
/** Takes away every waiting link this account made for other people. */
export const withdrawResetsMadeBy=(accountId:string)=>AdminUser.updateMany({resetIssuedById:accountId},{$unset:withdrawOwnerLink});

export async function issuePasswordReset(accountId:string,actor:{id:string;email:string}){
 const token=randomBytes(32).toString('hex');const expiresAt=new Date(Date.now()+resetLinkHours*60*60*1000);
 // A second link replaces the first: there is one digest, so the earlier link stops working.
 const account=await AdminUser.findOneAndUpdate({_id:accountId,...usable},{$set:{resetTokenHash:digest(token),resetExpiresAt:expiresAt,resetIssuedBy:actor.email,resetIssuedById:actor.id}},{new:true});
 if(!account){
  const found=await AdminUser.findById(accountId);
  if(!found)throw AppError.notFound('Account not found.');
  throw AppError.conflict(found.setupPending?'This person has not set up their account yet. Create a new setup link instead.':'This account is disabled. Enable it before making a reset link.');
 }
 return {name:account.name,email:account.email,expiresAt,resetUrl:`${new URL(env.PUBLIC_BASE_URL).origin}/account/reset#${token}`};
}

export async function completePasswordReset(token:string,password:string){
 const hash=digest(token);
 const found=await AdminUser.findOne({...usable,$or:[
  {resetTokenHash:hash,resetExpiresAt:{$gt:new Date()}},
  {recoveryTokenHash:hash,recoveryExpiresAt:{$gt:new Date()}}
 ]}).select('resetIssuedById email +recoveryTokenHash +recoveryEmail');
 if(!found)throw invalid();
 const byEmail=found.recoveryTokenHash===hash;
 if(byEmail){
  if(found.recoveryEmail!==found.email)throw invalid();
 }else if(!found.resetIssuedById||!await AdminUser.exists({_id:found.resetIssuedById,role:'owner',...usable}))throw invalid();
 const id=String(found._id);
 const passwordHash=await hashPassword(password);
 const audit=await AccessAudit.create({actor:id,operation:'account.password-reset-used',target:id,before:null,
  after:{passwordChanged:true,...(byEmail?{via:'email'}:{linkMadeBy:found.resetIssuedById})},status:'pending'});
 // Recheck expiry and the recipient after hashing. A successful change retires both link types at once.
 const waiting=byEmail
  ? {recoveryTokenHash:hash,recoveryExpiresAt:{$gt:new Date()},email:found.email,recoveryEmail:found.email}
  : {resetTokenHash:hash,resetExpiresAt:{$gt:new Date()},resetIssuedById:found.resetIssuedById};
 const account=await AdminUser.findOneAndUpdate({...waiting,_id:found._id,...usable},{$set:{passwordHash,passwordResetAt:new Date()},$unset:withdrawReset,$inc:{tokenVersion:1}});
 if(!account){await AccessAudit.updateOne({_id:audit._id},{$set:{status:'failed',error:'The link was used or withdrawn first.'}});throw invalid();}
 await AccessAudit.updateOne({_id:audit._id},{$set:{status:'applied'}});
 // If this account was an owner's, the links it made go too: whoever knew the old password may have made them.
 await withdrawResetsMadeBy(id);
 return {ok:true};
}

export const passwordResetRoutes=Router();
passwordResetRoutes.post('/password-reset/request', ...requestRecovery);
passwordResetRoutes.post('/admins/:id/password-reset',authenticate,requireRole('owner'),async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(req.admin?.legacy)throw AppError.forbidden('Use your individual owner account.');
 z.object({}).strict().parse(req.body??{});
 const id=String(req.params.id);
 if(!/^[a-f0-9]{24}$/i.test(id))throw AppError.badRequest('Invalid account id.');
 if(id===req.admin?.id)throw AppError.conflict('Change your own password under Settings. If you cannot sign in, ask another owner for a reset link.');
 // The record says that a link was made, for whom and for how long. It never holds the link.
 const result=await withAccessMutation(req,'account.password-reset',id,async record=>{await record(null,{resetLinkIssued:true,validHours:resetLinkHours});return issuePasswordReset(id,{id:req.admin!.id,email:req.admin!.email});});
 res.status(201).json(result);
});
passwordResetRoutes.post('/password-reset',resetLinkLimiter,async(req,res)=>{
 res.set('Cache-Control','no-store');
 const {token,password}=z.object({token:z.string().min(1).max(200),password:z.string().min(12).max(200)}).strict().parse(req.body);
 // A link cut short or pasted with a stray character gets the same answer as any other link that does not work.
 if(!/^[a-f0-9]{64}$/.test(token))throw invalid();
 res.json(await completePasswordReset(token,password));
});
