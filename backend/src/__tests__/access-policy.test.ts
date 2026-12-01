import { beforeEach, describe, expect, it } from 'vitest';
import type { Request } from 'express';
import { AdminUser } from '../modules/auth/admin.model.js';
import { Project } from '../modules/business/business.model.js';
import { Employee } from '../modules/team/team.model.js';
import { AccessRole } from '../modules/access/model.js';
import { can, canAny } from '../modules/access/policy.js';
import { validateGrant, validateBinding } from '../modules/access/catalog.js';
const userId = 'a00000000000000000000001', p1 = 'b00000000000000000000001', p2 = 'b00000000000000000000002';
const req = {admin: {id:userId, email:'editor@example.test',role:'member'}} as Request;
async function grant(grants: unknown[], projects: string[] | null = null) {
  const role = await AccessRole.create({name:'Test role '+Math.random(), grants, status:'active', revision:0});
  await AdminUser.updateOne({_id:userId},{$push:{accessRoles:{roleId:String(role._id),projectIds:projects}}});
  return role;
}
beforeEach(async()=>{
  await AdminUser.create({_id:userId,name:'Editor',email:req.admin!.email,role:'member',passwordHash:'unused',accessRoles:[],accessVersion:1});
  await Employee.create({name:'Editor',email:req.admin!.email,status:'active'});
  for(const id of [p1,p2]) await Project.create({_id:id,title:'Project',kind:'internal',memberships:[{userId,role:'viewer'}]});
});
describe('current action scoped authorization',()=>{
  it('does not inherit project lead or admin privileges without grants',async()=>{
    expect(await can(req,'content','update',{projectId:p1,ownerId:userId})).toBe(false);
    await AdminUser.updateOne({_id:userId},{$set:{role:'admin'}});
    expect(await can(req,'content','update',{projectId:p1})).toBe(false);
  });
  it('unions by action without broad read widening narrow write',async()=>{
    await grant([{resource:'content',action:'read',scope:'all'},{resource:'content',action:'update',scope:'own'}]);
    expect(await can(req,'content','read',{projectId:p2})).toBe(true);
    expect(await can(req,'content','update',{projectId:p2,ownerId:'other'})).toBe(false);
    expect(await can(req,'content','update',{projectId:p2,ownerId:userId})).toBe(true);
  });
  it('caps all and own grants by named project binding',async()=>{
    await grant([{resource:'content',action:'read',scope:'all'},{resource:'content',action:'update',scope:'own'}],[p1]);
    expect(await can(req,'content','read',{projectId:p1})).toBe(true);
    expect(await can(req,'content','read',{projectId:p2})).toBe(false);
    expect(await can(req,'content','update',{projectId:p2,ownerId:userId})).toBe(false);
    expect(await can(req,'content','read')).toBe(false);
    expect(await canAny(req,'content','read')).toBe(true);
  });
  it('requires current membership for project grants and revokes mid request',async()=>{
    const role=await grant([{resource:'content',action:'read',scope:'project'}],[p1]);
    expect(await can(req,'content','read',{projectId:p1})).toBe(true);
    await Project.updateOne({_id:p1},{$set:{memberships:[]}});
    expect(await can(req,'content','read',{projectId:p1})).toBe(false);
    await AccessRole.updateOne({_id:role._id},{$set:{status:'disabled'}});
    expect(await canAny(req,'content','read')).toBe(false);
  });
  it('revokes disabled accounts and never trusts stale owner claims',async()=>{
    await grant([{resource:'content',action:'read',scope:'all'}]);
    expect(await can(req,'content','read')).toBe(true);
    await AdminUser.updateOne({_id:userId},{$set:{active:false}});
    expect(await can(req,'content','read')).toBe(false);
    expect(await can({...req,admin:{...req.admin!,role:'owner'}} as Request,'content','read')).toBe(false);
  });
  it('matches own employee context to current authenticated employee',async()=>{
    const e=await Employee.findOne({email:req.admin!.email});
    await grant([{resource:'attendance',action:'read',scope:'own'}]);
    expect(await can(req,'attendance','read',{employeeId:String(e!._id)})).toBe(true);
    expect(await can(req,'attendance','read',{employeeId:userId})).toBe(false);
  });
  it('rejects unknown actions, unsupported scopes, and named bindings on nonproject resources',()=>{
    expect(()=>validateGrant({resource:'content',action:'*',scope:'all'})).toThrow();
    expect(()=>validateGrant({resource:'payroll',action:'read',scope:'project'})).toThrow();
    expect(()=>validateBinding([{resource:'payroll',action:'read',scope:'all'}],[p1])).toThrow();
    expect(()=>validateBinding([{resource:'content',action:'read',scope:'all'}],[p1])).not.toThrow();
  });
});
