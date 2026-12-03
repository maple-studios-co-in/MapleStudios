import request from 'supertest';
import mongoose from 'mongoose';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { migrateAccess } from '../modules/access/migrate.js';
import { validateGrant } from '../modules/access/catalog.js';
import { signAccessToken } from '../middleware/auth.js';
import { SalesProposal } from '../modules/leads/proposal.model.js';
import { Lead } from '../modules/leads/lead.model.js';
import { Client, Project } from '../modules/business/business.model.js';

const app = createApp();
afterEach(async()=>{await mongoose.connection.db?.collection("content_control").deleteMany({});});
let repId: string, otherId: string, repToken: string, ownerToken: string;
beforeEach(async () => {
  const role = await AccessRole.create({name:'Assigned proposal author',grants:[
    ...['read','update'].map(action=>({resource:'leads',action,scope:'own'})),
    ...['read','create','update'].map(action=>({resource:'salesProposals',action,scope:'own'})),
  ]});
  const rep = await AdminUser.create({name:'Sales',email:'sales@example.test',passwordHash:'unused',role:'member',accessRoles:[{roleId:role.id,projectIds:null}]});
  const other = await AdminUser.create({name:'Other',email:'other@example.test',passwordHash:'unused',role:'member'});
  const owner = await AdminUser.create({name:'Owner',email:'owner@example.test',passwordHash:'unused',role:'owner'});
  repId=rep.id;otherId=other.id;
  repToken=signAccessToken({sub:rep.id,email:rep.email,role:'member',ver:0});ownerToken=signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
});
const call=(method:'get'|'post'|'patch',leadId:string,path='',token=repToken)=>request(app)[method](`/api/v1/admin/leads/${leadId}/proposals${path}`).auth(token,{type:'bearer'});
const input={title:'Website proposal',scope:'Five approved pages',commercialTerms:'Terms supplied by the salesperson for this customer.'};
const makeLead=(ownerId=repId)=>Lead.create({firstName:'Asha',email:'asha@example.test',company:'Example company',ownerId,stage:'proposal'});
async function draft(leadId:string) { const result=await call('post',leadId).send(input);expect(result.status).toBe(201);return result.body.item; }
async function issue(leadId:string,id:string,revision:number) { const result=await call('post',leadId,`/${id}/issue`,ownerToken).send({revision});expect(result.status,JSON.stringify(result.body)).toBe(200);return result.body.item; }
async function accept(leadId:string,id:string,revision:number,version=1) { const result=await call('post',leadId,`/${id}/accept`,ownerToken).send({revision,version,evidence:'Client acceptance email dated 2026-01-02',acceptedAt:'2026-01-02T10:00:00Z'});expect(result.status,JSON.stringify(result.body)).toBe(200);return result.body.item; }

it('lets an assigned author draft without client, project or company/commercial grants',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);
  expect(item.status).toBe('draft');expect(item.revision).toBe(0);expect(item.draft).toMatchObject(input);
  expect((await call('get',lead.id)).body.items.map((p:{id:string})=>p.id)).toEqual([item.id]);
  expect(await Client.countDocuments()).toBe(0);expect(await Project.countDocuments()).toBe(0);
});
it('checks current lead ownership on list, detail, edits, issue, acceptance and export',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);
  const issued=await issue(lead.id,item.id,item.revision);
  await Lead.updateOne({_id:lead.id},{$set:{ownerId:otherId}});
  for(const [method,path,body] of [
    ['get','',undefined],['get',`/${item.id}`,undefined],['patch',`/${item.id}`,{revision:issued.revision,...input}],
  ] as const) expect((await call(method,lead.id,path).send(body)).status).toBe(404);
  for(const path of [`/${item.id}/issue`,`/${item.id}/accept`]) expect((await call('post',lead.id,path).send({revision:issued.revision,version:1,evidence:'Forged',acceptedAt:'2026-01-02T10:00:00Z'})).status).toBe(403);
  expect((await call('get',lead.id,`/${item.id}/versions/1/export?format=html`)).status).toBe(403);
  expect((await call('get',lead.id,`/${item.id}`,ownerToken)).status).toBe(200);
});
it('keeps issuing, accepting and export separate from draft editing and rejects own privileged grants',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);
  for(const action of ['issue','accept','export'])expect(()=>validateGrant({resource:'salesProposals',action,scope:'own'})).toThrow();
  expect((await call('post',lead.id,`/${item.id}/issue`).send({revision:0})).status).toBe(403);
  await issue(lead.id,item.id,0);
  expect((await call('post',lead.id,`/${item.id}/accept`).send({revision:1,version:1,evidence:'Email',acceptedAt:'2026-01-02T10:00:00Z'})).status).toBe(403);
  expect((await call('get',lead.id,`/${item.id}/versions/1/export?format=html`)).status).toBe(403);
});
it('uses revision checks to reject stale edits without losing another writers draft',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);
  const results=await Promise.all(['First scope','Second scope'].map(scope=>call('patch',lead.id,`/${item.id}`).send({revision:0,...input,scope})));
  expect(results.map(r=>r.status).sort()).toEqual([200,409]);
  const saved=(await call('get',lead.id,`/${item.id}`)).body.item;
  expect(saved.revision).toBe(1);expect(saved.draft.scope).toBe(results.find(r=>r.status===200)!.body.item.draft.scope);
  expect((await call('post',lead.id,`/${item.id}/issue`,ownerToken).send({revision:0})).status).toBe(409);
});
it('freezes supplied text and contact source at issue, exports historical versions after later edits',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);const issued=await issue(lead.id,item.id,0);
  expect(issued.versions[0]).toMatchObject({version:1,...input,recipient:{name:'Asha',company:'Example company'}});
  expect(issued.versions[0].contentHash).toMatch(/^[a-f0-9]{64}$/);
  await Lead.updateOne({_id:lead.id},{$set:{company:'Changed company'}});
  const edited=await call('patch',lead.id,`/${item.id}`).send({revision:issued.revision,...input,scope:'Different scope'});
  expect(edited.status).toBe(200);
  const html=await call('get',lead.id,`/${item.id}/versions/1/export?format=html`,ownerToken);
  expect(html.status).toBe(200);expect(html.text).toContain('Five approved pages');expect(html.text).toContain('Example company');expect(html.text).not.toContain('Changed company');expect(html.text).not.toContain('Different scope');expect(html.text).toContain('Issued version');
  expect(html.headers['content-disposition']).toContain('-v1.html');
  const docx=await call('get',lead.id,`/${item.id}/versions/1/export?format=docx`,ownerToken);
  expect(docx.status).toBe(200);expect(docx.headers['content-type']).toContain('wordprocessingml');expect(docx.headers['content-disposition']).toContain('-v1.docx');
});
it('blocks issuance with missing supplied terms or unresolved template fields',async()=>{
  const lead=await makeLead();
  const created=await call('post',lead.id).send({...input,commercialTerms:'',scope:'Scope: {{client.scope}}'});expect(created.status).toBe(201);
  expect((await call('post',lead.id,`/${created.body.item.id}/issue`,ownerToken).send({revision:0})).status).toBe(400);
  expect((await call('get',lead.id,`/${created.body.item.id}/versions/1/export?format=html`,ownerToken)).status).toBe(404);
});
it('accepts only the latest issued version, locks accepted content and records evidence without sending',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);const first=await issue(lead.id,item.id,0);
  const edited=await call('patch',lead.id,`/${item.id}`).send({revision:first.revision,...input,scope:'Version two scope'});
  expect((await call('post',lead.id,`/${item.id}/accept`,ownerToken).send({revision:edited.body.item.revision,version:1,evidence:'Email',acceptedAt:'2026-01-02T10:00:00Z'})).status).toBe(409);
  const second=await issue(lead.id,item.id,edited.body.item.revision);
  expect((await call('post',lead.id,`/${item.id}/accept`,ownerToken).send({revision:second.revision,version:1,evidence:'Email',acceptedAt:'2026-01-02T10:00:00Z'})).status).toBe(409);
  const accepted=await accept(lead.id,item.id,second.revision,2);
  expect(accepted.acceptance.version).toBe(2);expect(accepted.acceptance.recordedBy).toBe('owner@example.test');expect(accepted.status).toBe('accepted');
  expect((await call('patch',lead.id,`/${item.id}`).send({revision:accepted.revision,...input})).status).toBe(409);
  expect((await Lead.findById(lead.id))?.acquisitionStoppedAt).toBeTruthy();
  expect((await Lead.findById(lead.id))?.activities.some(a=>a.type==='email_sent')).toBe(false);
});
it('makes concurrent issue and identical acceptance retries idempotent',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);
  const issued=await Promise.all([issue(lead.id,item.id,0),issue(lead.id,item.id,0)]);
  expect(issued.every(p=>p.versions.length===1)).toBe(true);
  const accepted=await Promise.all([accept(lead.id,item.id,issued[0].revision),accept(lead.id,item.id,issued[0].revision)]);
  expect(accepted.every(p=>p.status==='accepted')).toBe(true);expect(accepted[0].acceptance).toEqual(accepted[1].acceptance);
});
it('converts only an accepted proposal on the same lead using server scope and terms',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);const issued=await issue(lead.id,item.id,0);
  const convert=(body:unknown)=>request(app).post(`/api/v1/admin/leads/${lead.id.toUpperCase()}/convert`).auth(ownerToken,{type:'bearer'}).send(body);
  const payload={mode:'new',clientName:'New client',proposalId:item.id,proposalVersion:1};
  await Lead.updateOne({_id:lead.id},{$set:{stage:'won'}});
  expect((await convert(payload)).status).toBe(409);
  await accept(lead.id,item.id,issued.revision);
  expect((await convert({...payload,acceptedScope:'Forged scope',approvalReference:'Forged approval'})).status).toBe(400);
  const saved=await convert(payload);expect(saved.status).toBe(200);expect(saved.body.item.handoff.acceptedScope).toBe('Five approved pages');expect(saved.body.item.handoff.proposalId).toBe(item.id);
  const client=await Client.findById(saved.body.item.handoff.clientId);expect(client?.notes).toContain(input.commercialTerms);expect(client?.notes).toContain(input.scope);
  expect((await convert(payload)).body.item.handoff.clientId).toBe(client!.id);expect(await Client.countDocuments()).toBe(1);
  const other=await Lead.create({firstName:'Other lead',email:'second@example.test',ownerId:repId,stage:'won'});
  expect((await request(app).post(`/api/v1/admin/leads/${other.id}/convert`).auth(ownerToken,{type:'bearer'}).send(payload)).status).toBe(404);
});
it('escapes supplied text in exports and cannot inject a fake actor or issued version',async()=>{
  const lead=await makeLead();
  expect((await call('post',lead.id).send({...input,issuedBy:'fake',versions:[{scope:'fake'}]})).status).toBe(400);
  const created=await call('post',lead.id).send({...input,title:'<script>alert(1)</script>',commercialTerms:'Customer supplied <terms> & conditions'});expect(created.status).toBe(201);
  await issue(lead.id,created.body.item.id,0);
  const result=await call('get',lead.id,`/${created.body.item.id}/versions/1/export?format=html`,ownerToken);
  expect(result.status).toBe(200);expect(result.text).not.toContain('<script>');expect(result.text).toContain('&lt;script&gt;');expect(result.text).toContain('&lt;terms&gt; &amp; conditions');
});

it('reserves lead history before creating a proposal so interrupted creation cannot lose its parent',async()=>{
  const lead=await makeLead();
  const fail=vi.spyOn(SalesProposal,'create').mockImplementationOnce(()=>{throw new Error('Database write interrupted');});
  const failed=await call('post',lead.id).send(input);fail.mockRestore();expect(failed.status).toBe(500);
  const deleted=await request(app).delete(`/api/v1/admin/leads/${lead.id}`).auth(ownerToken,{type:'bearer'});
  expect(deleted.status).toBe(409);expect(await Lead.exists({_id:lead.id})).toBeTruthy();
  expect((await call('post',lead.id).send(input)).status).toBe(201);
});
it('global proposal privileges never override assigned lead read restrictions',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);await issue(lead.id,item.id,0);
  const role=await AccessRole.create({name:'Explicit proposal privileges',grants:['issue','accept','export'].map(action=>({resource:'salesProposals',action,scope:'all'}))});
  await AdminUser.updateOne({_id:repId},{$push:{accessRoles:{roleId:role.id,projectIds:null}}});
  await Lead.updateOne({_id:lead.id},{$set:{ownerId:otherId}});
  expect((await call('post',lead.id,`/${item.id}/issue`).send({revision:0})).status).toBe(404);
  expect((await call('post',lead.id,`/${item.id}/accept`).send({revision:1,version:1,evidence:'Client email',acceptedAt:'2026-01-02T10:00:00Z'})).status).toBe(404);
  expect((await call('get',lead.id,`/${item.id}/versions/1/export?format=html`)).status).toBe(404);
});
it('does not mutate proposals while the encrypted backup gate is paused',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);
  const {db}=await import('../modules/content/storage.js');
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{pauseUntil:new Date('2999-01-01')}});
  expect((await call('patch',lead.id,`/${item.id}`).send({revision:0,...input,scope:'Paused edit'})).status).toBe(503);
  expect((await call('post',lead.id,`/${item.id}/issue`,ownerToken).send({revision:0})).status).toBe(503);
  expect((await call('get',lead.id,`/${item.id}`)).body.item.draft.scope).toBe(input.scope);
});

it('does not grant proposal authority through legacy account migration',async()=>{
  const admin=await AdminUser.create({name:'Legacy admin',email:'legacy@example.test',passwordHash:'unused',role:'admin'});
  await migrateAccess({apply:true});
  const token=signAccessToken({sub:admin.id,email:admin.email,role:'admin',ver:0});const lead=await makeLead();
  expect((await call('post',lead.id,'',token).send(input)).status).toBe(403);
});
it('does not record acceptance if the durable engagement stop fails',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);const issued=await issue(lead.id,item.id,0);
  const fail=vi.spyOn(Lead,'updateOne').mockImplementationOnce(()=>{throw new Error('Engagement write interrupted');});
  const response=await call('post',lead.id,`/${item.id}/accept`,ownerToken).send({revision:issued.revision,version:1,evidence:'Client email',acceptedAt:'2026-01-02T10:00:00Z'});
  fail.mockRestore();expect(response.status).toBe(500);
  expect((await SalesProposal.findById(item.id))?.status).toBe('issued');
  const accepted=await accept(lead.id,item.id,issued.revision);
  expect(accepted.status).toBe('accepted');expect((await Lead.findById(lead.id))?.acquisitionStoppedAt).toBeTruthy();
});
it('does not offer acceptance to an account lacking lead update rights',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);await issue(lead.id,item.id,0);
  const role=await AccessRole.create({name:'Proposal acceptance without engagement write',grants:[{resource:'leads',action:'read',scope:'own'},{resource:'salesProposals',action:'read',scope:'own'},{resource:'salesProposals',action:'accept',scope:'all'}]});
  await AdminUser.updateOne({_id:repId},{$set:{accessRoles:[{roleId:role.id,projectIds:null}]}});
  expect((await call('get',lead.id,`/${item.id}`)).body.item.capabilities.accept).toBe(false);
});
it('refuses acceptance when the scoped engagement-stop query matches no lead',async()=>{
  const lead=await makeLead();const item=await draft(lead.id);const issued=await issue(lead.id,item.id,0);
  const noMatch=vi.spyOn(Lead,'updateOne').mockReturnValueOnce(Promise.resolve({acknowledged:true,matchedCount:0,modifiedCount:0,upsertedCount:0,upsertedId:null}) as unknown as ReturnType<typeof Lead.updateOne>);
  const response=await call('post',lead.id,`/${item.id}/accept`,ownerToken).send({revision:issued.revision,version:1,evidence:'Client email',acceptedAt:'2026-01-02T10:00:00Z'});
  noMatch.mockRestore();expect(response.status).toBe(404);expect((await SalesProposal.findById(item.id))?.status).toBe('issued');
});
