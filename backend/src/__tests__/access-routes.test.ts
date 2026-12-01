import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole, AccessAudit } from '../modules/access/model.js';
import { signAccessToken } from '../middleware/auth.js';
const app=createApp(); let owner:string, member:string, memberId:string, second:string, secondId:string;
const auth=(id:string,role:'owner'|'member')=>signAccessToken({sub:id,email:id+'@example.test',role,ver:0});
beforeEach(async()=>{for(const [name,role] of [['owner','owner'],['member','member'],['second','owner']] as const){const a=await AdminUser.create({name,email:name+'@example.test',passwordHash:'unused',role,accessVersion:1});const t=auth(a.id,role);if(name==='owner')owner=t;else if(name==='member'){member=t;memberId=a.id;}else{second=t;secondId=a.id;}}});
const call=(method:'get'|'post'|'patch'|'delete',p:string,t=owner)=>request(app)[method]('/api/v1/access'+p).auth(t,{type:'bearer'});
const body={name:'Project editor',description:'Editing only',grants:[{resource:'content',action:'read',scope:'project'},{resource:'content',action:'update',scope:'own'}]};
it('keeps role and assignment administration Owner only and validates grants',async()=>{
  expect((await call('get','/roles',member)).status).toBe(403);
  expect((await call('post','/roles',member).send(body)).status).toBe(403);
  expect((await call('post','/roles').send({...body,grants:[{resource:'content',action:'*',scope:'all'}]})).status).toBe(400);
});
it('creates, replaces with CAS, duplicates, archives and audits roles',async()=>{
  const c=await call('post','/roles').send(body);expect(c.status,JSON.stringify(c.body)).toBe(201);const id=c.body.item.id;
  const u=await call('patch','/roles/'+id).send({...body,name:'Changed',revision:0});expect(u.status).toBe(200);
  expect((await call('patch','/roles/'+id).send({...body,revision:0})).status).toBe(409);
  const d=await call('post','/roles/'+id+'/duplicate').send({name:'Duplicate'});expect(d.status).toBe(201);
  expect((await call('delete','/roles/'+id).send({revision:1})).status).toBe(200);
  expect((await AccessRole.findById(id))!.status).toBe('archived');
  expect(await AccessAudit.countDocuments({status:'applied'})).toBe(4);
});
it('rejects assigned-role archive and invalid binding; revokes replaced roles immediately',async()=>{
  const r=await call('post','/roles').send({...body,grants:[{resource:'payroll',action:'read',scope:'all'}]});const id=r.body.item.id;
  expect((await call('patch','/accounts/'+memberId+'/roles').send({revision:1,assignments:[{roleId:id,projectIds:['a00000000000000000000001']}]})).status).toBe(400);
  const a=await call('patch','/accounts/'+memberId+'/roles').send({revision:1,assignments:[{roleId:id,projectIds:null}]});expect(a.status,JSON.stringify(a.body)).toBe(200);
  expect((await call('delete','/roles/'+id).send({revision:0})).status).toBe(409);
  expect((await request(app).post('/api/v1/access/authorize').auth(member,{type:'bearer'}).send({resource:'payroll',action:'read'})).status).toBe(200);
  expect((await call('patch','/accounts/'+memberId+'/roles').send({revision:2,assignments:[]})).status).toBe(200);
  expect((await request(app).post('/api/v1/access/authorize').auth(member,{type:'bearer'}).send({resource:'payroll',action:'read'})).status).toBe(403);
});
it('serializes concurrent owner changes without removing all active owners',async()=>{
  const first=await AdminUser.findOne({name:'owner'});
  const result=await Promise.all([request(app).patch('/api/v1/auth/admins/'+secondId).auth(owner,{type:'bearer'}).send({active:false}),request(app).patch('/api/v1/auth/admins/'+first!.id).auth(second,{type:'bearer'}).send({active:false})]);
  expect(result.filter(r=>r.status===200)).toHaveLength(1);
  expect(await AdminUser.countDocuments({role:'owner',active:true})).toBe(1);
});
it('lets the owner clear pending invitation bindings without granting new access',async()=>{
 const role=await AccessRole.create({name:'Pending baseline',grants:[{resource:'directory',action:'read',scope:'all'}]});
 await AdminUser.updateOne({_id:memberId},{$set:{setupPending:true,accessRoles:[{roleId:role.id,projectIds:null}]}});
 expect((await call('patch','/accounts/'+memberId+'/roles').send({revision:1,assignments:[{roleId:role.id,projectIds:null}]})).status).toBe(409);
 expect((await call('patch','/accounts/'+memberId+'/roles').send({revision:1,assignments:[]})).status).toBe(200);
 expect((await call('delete','/roles/'+role.id).send({revision:0})).status).toBe(200);
});
