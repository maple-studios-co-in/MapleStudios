import request from 'supertest';
import { beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { signAccessToken } from '../middleware/auth.js';
import { Lead } from '../modules/leads/lead.model.js';
import { Client, Project } from '../modules/business/business.model.js';
const app = createApp();
let repId: string, otherId: string, repToken: string, ownerToken: string;
beforeEach(async () => {
  const role = await AccessRole.create({name:'Assigned sales',grants:[{resource:'leads',action:'read',scope:'own'},{resource:'leads',action:'update',scope:'own'}]});
  const rep = await AdminUser.create({name:'Sales',email:'sales@example.test',passwordHash:'unused',role:'member',accessRoles:[{roleId:role.id,projectIds:null}]});
  const other = await AdminUser.create({name:'Other',email:'other@example.test',passwordHash:'unused',role:'member'});
  const owner = await AdminUser.create({name:'Owner',email:'owner@example.test',passwordHash:'unused',role:'owner'});
  repId=rep.id; otherId=other.id;
  repToken=signAccessToken({sub:rep.id,email:rep.email,role:'member',ver:0});
  ownerToken=signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
});
const post=(id:string,action:string,token=repToken)=>request(app).post(`/api/v1/admin/leads/${id}/${action}`).auth(token,{type:'bearer'});
const createLead=(ownerId=repId)=>Lead.create({firstName:'Asha',lastName:'Rao',company:'Example business',email:'asha@example.test',ownerId,stage:'won',source:'Website enquiry',custom:{source_url:'https://example.test/contact'}});
const conversion = {mode:'new',clientName:'Example business',proposalReference:'Proposal 2026-17 v2',acceptedScope:'Website design: five pages, approved scope.',approvalReference:'Client acceptance email 2026-12-03'};
async function grant(actions:string[]) {
  const role=await AccessRole.create({name:'Handoff permissions',grants:actions.map(value=>{const [resource,action]=value.split('.');return {resource,action,scope:'all'};})});
  await AdminUser.updateOne({_id:repId},{$push:{accessRoles:{roleId:role.id,projectIds:null}}});
}
it('logs an attributed manual outcome and next action without sending or changing consent',async()=>{
  const lead=await createLead();
  const result=await post(lead.id,'follow-ups').send({channel:'call',outcome:'connected',summary:'Discussed scope',occurredAt:'2026-01-01T10:00:00Z',nextAction:{at:'2026-12-10T10:00:00Z',note:'Send revised proposal'}});
  expect(result.status).toBe(200);
  expect(result.body.item.followUps[0]).toMatchObject({channel:'call',outcome:'connected',summary:'Discussed scope',by:'sales@example.test',ownerId:repId});
  expect(result.body.item.nextAction.note).toBe('Send revised proposal');
  expect(result.body.item.activities.at(-1).summary).toContain('Manually logged');
  expect(result.body.item.suppressed).toBe(false);expect(result.body.item.stage).toBe('won');
  expect(result.body.item.activities.some((a:{type:string})=>a.type==='email_sent')).toBe(false);
});
it('denies foreign follow-ups and rejects forged actor or incomplete outcomes',async()=>{
  const lead=await createLead(otherId);
  const input={channel:'email',outcome:'waiting',summary:'Awaiting reply',occurredAt:'2026-01-01T10:00:00Z',nextAction:null};
  expect((await post(lead.id,'follow-ups').send(input)).status).toBe(404);
  expect((await post(lead.id,'follow-ups',ownerToken).send({...input,by:'fake'})).status).toBe(400);
  expect((await post(lead.id,'follow-ups',ownerToken).send({...input,summary:''})).status).toBe(400);
  expect((await Lead.findById(lead.id))?.activities).toHaveLength(0);
});
it('creates one client under concurrent repeat conversion and retains onboarding evidence',async()=>{
  const lead=await createLead();
  const results=await Promise.all(Array.from({length:4},()=>post(lead.id,'convert',ownerToken).send(conversion)));
  expect(results.map(r=>r.status)).toEqual([200,200,200,200]);
  const ids=results.map(r=>r.body.item.handoff.clientId);expect(new Set(ids).size).toBe(1);expect(await Client.countDocuments()).toBe(1);
  const client=await Client.findById(ids[0]);
  expect(client?.contacts[0]).toMatchObject({name:'Asha Rao',email:'asha@example.test',primary:true});
  expect(client?.checklist.length).toBeGreaterThan(0);expect(client?.notes).toContain('Proposal 2026-17 v2');
  expect(client?.notes).toContain('Website design: five pages');expect(client?.notes).toContain(`/admin/leads?lead=${lead.id}`);
  expect(await Project.countDocuments()).toBe(0);
  const saved=await Lead.findById(lead.id);expect(saved?.activities.filter(a=>String(a.type)==='conversion')).toHaveLength(1);expect(saved?.ownerId).toBe(repId);
});
it('resumes after client creation failure without allocating another client',async()=>{
  const lead=await createLead();
  const failure=vi.spyOn(Client,'findOneAndUpdate').mockImplementationOnce(()=>{throw new Error('Temporary database failure');});
  const first=await post(lead.id,'convert',ownerToken).send(conversion);failure.mockRestore();expect(first.status).toBe(500);
  const pending=(await Lead.findById(lead.id))?.toObject() as unknown as {handoff:{clientId:string;completedAt?:Date}};
  expect(pending.handoff.clientId).toBeTruthy();expect(pending.handoff.completedAt).toBeFalsy();
  const retry=await post(lead.id,'convert',ownerToken).send(conversion);expect(retry.status).toBe(200);expect(retry.body.item.handoff.clientId).toBe(pending.handoff.clientId);expect(await Client.countDocuments()).toBe(1);
});
it('refuses changed payloads and requires won stage plus explicit acceptance evidence',async()=>{
  const lead=await createLead();await Lead.updateOne({_id:lead.id},{$set:{stage:'proposal'}});
  expect((await post(lead.id,'convert',ownerToken).send(conversion)).status).toBe(409);
  await Lead.updateOne({_id:lead.id},{$set:{stage:'won'}});
  expect((await post(lead.id,'convert',ownerToken).send({...conversion,approvalReference:''})).status).toBe(400);
  expect((await post(lead.id,'convert',ownerToken).send(conversion)).status).toBe(200);
  expect((await post(lead.id,'convert',ownerToken).send({...conversion,clientName:'Different'})).status).toBe(409);expect(await Client.countDocuments()).toBe(1);
});
it('links an existing client without overwriting its contacts or commercial notes',async()=>{
  const lead=await createLead();const client=await Client.create({name:'Existing',notes:'Retain contract',contacts:[{name:'Existing contact',primary:true}]});
  const result=await post(lead.id,'convert',ownerToken).send({...conversion,mode:'existing',clientId:client.id,clientName:undefined});
  expect(result.status).toBe(200);expect(result.body.item.handoff.clientId).toBe(client.id);expect(result.body.item.handoff.acceptedScope).toBe(conversion.acceptedScope);
  expect((await Client.findById(client.id))?.notes).toBe('Retain contract');expect((await Client.findById(client.id))?.contacts).toHaveLength(1);expect(await Client.countDocuments()).toBe(1);
});
it('enforces separate conversion, client and commercial grants plus assigned row scope',async()=>{
  const lead=await createLead();expect((await post(lead.id,'convert').send(conversion)).status).toBe(403);
  await grant(['leads.convert','clients.read','clients.create']);expect((await post(lead.id,'convert').send(conversion)).status).toBe(403);
  await grant(['commercial.update']);expect((await post(lead.id,'convert').send(conversion)).status).toBe(200);
  await Lead.updateOne({_id:lead.id},{$set:{ownerId:otherId}});expect((await post(lead.id,'convert').send(conversion)).status).toBe(404);expect(await Client.countDocuments()).toBe(1);
});
it('refuses archived existing clients',async()=>{
  const lead=await createLead();const client=await Client.create({name:'Archived',status:'archived'});
  expect((await post(lead.id,'convert',ownerToken).send({...conversion,mode:'existing',clientId:client.id,clientName:undefined})).status).toBe(400);expect(await Client.countDocuments()).toBe(1);
});
it('resumes after client insertion without overwriting subsequent client edits',async()=>{
  const lead=await createLead();
  const originalUpdate=Lead.updateOne.bind(Lead);
  const failure=vi.spyOn(Lead,'updateOne').mockImplementation(((...args:Parameters<typeof Lead.updateOne>)=>{if(JSON.stringify(args[1]).includes('handoff.completedAt'))throw new Error('Completion acknowledgement failed');return originalUpdate(...args);}) as typeof Lead.updateOne);
  const first=await post(lead.id,'convert',ownerToken).send(conversion);failure.mockRestore();
  expect(first.status).toBe(500);expect(await Client.countDocuments()).toBe(1);
  const client=await Client.findOne();await Client.updateOne({_id:client!._id},{$set:{notes:'Delivery staff amended this',name:'Renamed by delivery'}});
  const retry=await post(lead.id,'convert',ownerToken).send(conversion);
  expect(retry.status).toBe(200);expect(retry.body.item.handoff.clientId).toBe(client!.id);
  expect((await Client.findById(client!._id))?.notes).toBe('Delivery staff amended this');expect(await Client.countDocuments()).toBe(1);
});
it('requires existing-client update permission without granting project creation',async()=>{
  const lead=await createLead();const client=await Client.create({name:'Existing'});
  await grant(['leads.convert','clients.read']);
  const input={...conversion,mode:'existing',clientId:client.id,clientName:undefined};
  expect((await post(lead.id,'convert').send(input)).status).toBe(403);
  await grant(['clients.update']);expect((await post(lead.id,'convert').send(input)).status).toBe(200);
  expect(await Project.countDocuments()).toBe(0);
});
it('does not clear a newer contact timestamp when logging an older outcome',async()=>{
  const lead=await createLead();await Lead.updateOne({_id:lead.id},{$set:{lastContactedAt:new Date('2026-02-01T10:00:00Z'),nextAction:{at:new Date('2026-12-10T10:00:00Z'),note:'Old reminder'}}});
  const result=await post(lead.id,'follow-ups').send({channel:'call',outcome:'no_answer',summary:'Earlier call attempt',occurredAt:'2026-01-01T10:00:00Z',nextAction:null});
  expect(result.status).toBe(200);expect(result.body.item.nextAction).toBeNull();expect(result.body.item.lastContactedAt).toBe('2026-02-01T10:00:00.000Z');
});
it('stops acquisition after a manually confirmed discussion and preserves the first stop',async()=>{
  const lead=await createLead();await Lead.updateOne({_id:lead.id},{$set:{stage:'new'}});
  const input={channel:'call',outcome:'no_answer',summary:'Attempted call',occurredAt:'2026-01-01T10:00:00Z',nextAction:null};
  const missed=await post(lead.id,'follow-ups').send(input);expect(missed.body.item.acquisitionStoppedAt).toBeNull();
  const waiting=await post(lead.id,'follow-ups').send({...input,outcome:'waiting'});expect(waiting.body.item.acquisitionStoppedAt).toBeNull();
  const connected=await post(lead.id,'follow-ups').send({...input,outcome:'connected',summary:'Discussed requirements'});
  expect(connected.status).toBe(200);expect(connected.body.item.acquisitionStoppedAt).toBeTruthy();expect(connected.body.item.stage).toBe('new');
  const retry=await post(lead.id,'follow-ups').send({...input,outcome:'connected'});expect(retry.body.item.acquisitionStoppedAt).toBe(connected.body.item.acquisitionStoppedAt);
});
