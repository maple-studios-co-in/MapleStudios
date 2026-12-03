import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { signAccessToken } from '../middleware/auth.js';
import { Lead } from '../modules/leads/lead.model.js';
const app=createApp(); let ownerToken:string;
const token=(a:{id:string;email:string;role:'owner'|'admin'|'member'})=>signAccessToken({sub:a.id,email:a.email,role:a.role,ver:0});
const call=(method:'get'|'post'|'patch',path:string,auth=ownerToken)=>request(app)[method]('/api/v1/admin'+path).auth(auth,{type:'bearer'});
const csv=(text:string,query:Record<string,string>={})=>call('post','/leads/import').query(query).set('content-type','text/csv').send(text);
async function account(name:string,actions:string[]=['read','update'],options:{scope?:'own'|'all';status?:'active'|'archived';active?:boolean;setupPending?:boolean;projectIds?:string[]|null}={}) {
  const role=await AccessRole.create({name,status:options.status??'active',grants:actions.map(action=>({resource:'leads',action,scope:options.scope??'own'}))});
  return AdminUser.create({name,email:`${name}@example.test`,passwordHash:'unused',role:'member',active:options.active??true,setupPending:options.setupPending??false,accessRoles:[{roleId:role.id,projectIds:options.projectIds??null}]});
}
beforeEach(async()=>{ownerToken=token(await AdminUser.create({name:'Owner',email:'owner@example.test',passwordHash:'unused',role:'owner'}));});
it('lists only effective self-assigned read/update accounts and validates every new assignment entry point',async()=>{
 const ready=await account('ready'),all=await account('all',['read','update'],{scope:'all'});
 const rejected=await Promise.all([account('none',[]),account('readonly',['read']),account('writeonly',['update']),account('inactive',['read','update'],{active:false}),account('pending',['read','update'],{setupPending:true}),account('archived',['read','update'],{status:'archived'}),account('projectbound',['read','update'],{projectIds:['aaaaaaaaaaaaaaaaaaaaaaaa']})]);
 const listed=await call('get','/leads/assignees');expect(listed.status).toBe(200);
 expect(listed.body.items.map((a:{id:string})=>a.id)).toEqual(expect.arrayContaining([ready.id,all.id]));
 for(const a of rejected){
  expect(listed.body.items.map((x:{id:string})=>x.id)).not.toContain(a.id);
  const lead=await Lead.create({firstName:'Existing',email:`lead-${a.email}`});
  expect((await call('post','/leads').send({firstName:'New',email:`new-${a.email}`,ownerId:a.id})).status).toBe(400);
  expect((await call('patch',`/leads/${lead.id}`).send({ownerId:a.id})).status).toBe(400);
  expect((await call('post','/leads/bulk').send({ids:[lead.id],set:{ownerId:a.id}})).status).toBe(400);
  expect((await csv(`name,email\nImport,import-${a.email}`,{ownerId:a.id})).status).toBe(400);
  expect((await Lead.findById(lead.id))?.ownerId).toBeUndefined();
 }
});
it('assigned users can actually read/update their lead; readiness is rechecked while existing assignments remain',async()=>{
 const ready=await account('ready'),auth=token(ready);
 const saved=await call('post','/leads').send({firstName:'Assigned',email:'assigned@example.test',ownerId:ready.id});expect(saved.status).toBe(201);const id=saved.body.item.id;
 expect((await call('get',`/leads/${id}`,auth)).status).toBe(200);
 expect((await call('patch',`/leads/${id}`,auth).send({company:'Updated by assignee'})).status).toBe(200);
 const foreign=await Lead.create({firstName:'Foreign',email:'foreign@example.test'});
 expect((await call('get',`/leads/${foreign.id}`,auth)).status).toBe(404);
 await AdminUser.updateOne({_id:ready.id},{$set:{accessRoles:[]}});
 expect((await call('patch',`/leads/${foreign.id}`).send({ownerId:ready.id})).status).toBe(400);
 expect((await call('patch',`/leads/${id}`).send({company:'Owner correction',ownerId:ready.id})).status).toBe(200);
 expect((await Lead.findById(id))?.ownerId).toBe(ready.id);
 expect((await call('patch',`/leads/${id}`).send({ownerId:null})).status).toBe(200);
});
it('retains purpose per applied batch without overwriting history or inferring interest/consent',async()=>{
 const first=await csv('name,email\nProspect,prospect@example.test',{purpose:'  Research website fit; no confirmed buying interest  '});expect(first.status).toBe(200);
 const second=await csv('name,email,company\nProspect,prospect@example.test,Company',{dedupe:'update',purpose:'Review public company details'});expect(second.status).toBe(200);
 const lead=await Lead.findOne({email:'prospect@example.test'});
 expect(lead?.activities.map(a=>({ref:a.ref,purpose:a.importPurpose}))).toEqual([{ref:first.body.batchId,purpose:'Research website fit; no confirmed buying interest'},{ref:second.body.batchId,purpose:'Review public company details'}]);
 expect(lead?.stage).toBe('new');expect(lead?.acquisitionStoppedAt).toBeNull();expect(lead?.suppressed).toBe(false);expect(lead?.lastContactedAt).toBeNull();
 expect((await call('get',`/leads/${lead!.id}`)).body.item.activities[0].importPurpose).toBe('Research website fit; no confirmed buying interest');
 const skipped=await csv('name,email\nProspect,prospect@example.test',{purpose:'Another list'});expect(skipped.body.skipped).toBe(1);expect((await Lead.findById(lead!.id))?.activities).toHaveLength(2);
});
it('keeps legacy imports compatible and rejects invalid purpose before writes',async()=>{
 expect((await csv('name,email\nLegacy,legacy@example.test')).status).toBe(200);
 const legacy=await Lead.findOne({email:'legacy@example.test'});expect(legacy!.activities[0].importPurpose).toBeUndefined();
 for(const purpose of ['   ','x'.repeat(1001)])expect((await csv('name,email\nInvalid,invalid@example.test',{purpose})).status).toBe(400);
 expect(await Lead.countDocuments({email:'invalid@example.test'})).toBe(0);
});
