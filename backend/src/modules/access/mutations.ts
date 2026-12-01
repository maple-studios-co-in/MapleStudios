import crypto from 'node:crypto';
import { AppError } from '../../lib/AppError.js';
import { AdminUser } from '../auth/admin.model.js';
import { AccessAudit, AccessLock } from './model.js';
import type { PolicyRequest } from './policy.js';
export async function assertOwner(req:PolicyRequest) {
  if(req.admin?.legacy) throw AppError.forbidden('Use an individual Owner account.');
  const actor=req.admin && await AdminUser.findById(req.admin.id);
  if(!actor || actor.active===false || actor.setupPending || actor.role!=='owner' || (req.admin?.tokenVersion!==undefined && actor.tokenVersion!==req.admin.tokenVersion)) throw AppError.forbidden('Only an active Owner can manage access.');
  return actor;
}
/** No expiring lease: a delayed writer must never resume after a second writer acquired its lock. */
export async function withAccessMutation<T>(req:PolicyRequest, operation:string, target:string, change:(record:(before:unknown,after:unknown)=>Promise<void>)=>Promise<T>) {
  await assertOwner(req);
  const token=crypto.randomUUID();
  try {await AccessLock.create({_id:'access-mutation',token,actor:req.admin!.id,acquiredAt:new Date()});}
  catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('Another access change is in progress. Retry after it completes.');throw e;}
  let audit:InstanceType<typeof AccessAudit>|undefined;
  try {
    await assertOwner(req); // revocation while waiting/acquiring must take effect
    const result=await change(async(before,after)=>{if(audit)throw new Error('Access mutation already journaled');audit=await AccessAudit.create({actor:req.admin!.id,operation,target,before,after,status:'pending'});});
    if(!audit) throw new Error('Access mutation omitted its durable audit');
    await AccessAudit.updateOne({_id:audit._id},{$set:{status:'applied'}});
    return result;
  }catch(e){if(audit)await AccessAudit.updateOne({_id:audit._id},{$set:{status:'failed',error:e instanceof AppError?e.message:'Mutation requires reconciliation'}});throw e;}
  finally {await AccessLock.deleteOne({_id:'access-mutation',token});}
}
