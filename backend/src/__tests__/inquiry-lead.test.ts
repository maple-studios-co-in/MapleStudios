import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { signAccessToken } from '../middleware/auth.js';
import { Inquiry } from '../modules/inquiries/inquiry.model.js';
import { Lead } from '../modules/leads/lead.model.js';
import { Suppression } from '../modules/campaigns/suppression.model.js';
import { linkInquiryToLead } from '../modules/inquiries/inquiry-lead.js';

const app = createApp();
let token: string;
beforeEach(async () => {
  const owner = await AdminUser.create({ name: 'Owner', email: 'owner@example.test', passwordHash: 'unused', role: 'owner' });
  token = signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
});
const enquiry = () => Inquiry.create({name:'Asha Rao',email:'asha@example.test',company:'Asha Studio',service:'Website',budget:'Discuss',message:'Please discuss our website project.'});
const link = (id:string, credential=token) => request(app).post(`/api/v1/admin/inquiries/${id}/lead`).auth(credential,{type:'bearer'}).send({});

it('preserves repeated enquiries and retries while creating only one email identity', async () => {
  const first = await enquiry(), second = await enquiry();
  const results = await Promise.all([link(first.id),link(first.id.toUpperCase()),link(second.id)]);
  expect(results.map(r=>r.status)).toEqual([200,200,200]);
  expect(new Set(results.map(r=>r.body.leadId)).size).toBe(1);
  expect(await Lead.countDocuments()).toBe(1);
  const lead = await Lead.findOne();
  expect(lead?.activities).toHaveLength(2);
  expect(lead?.acquisitionStoppedAt).toBeTruthy();
  expect(lead?.ownerId).toBeUndefined();
  expect(await Inquiry.countDocuments()).toBe(2);
  const saved = await Inquiry.findById(first.id);
  expect(saved?.message).toBe(first.message);expect(saved?.status).toBe('new');
  expect(saved?.leadId).toBe(lead?.id);
});

it('reuses an existing opted-out identity without replacing its owner, fields or preferences', async () => {
  const existing = await Lead.create({firstName:'Existing name',email:'asha@example.test',company:'Existing company',ownerId:'000000000000000000000001',stage:'unsubscribed',suppressed:true,unsubscribedAt:new Date()});
  await Suppression.create({email:'asha@example.test',reason:'unsubscribe'});
  const row = await enquiry();
  expect((await link(row.id)).body.leadId).toBe(existing.id);
  const saved = await Lead.findById(existing.id);
  expect(saved?.firstName).toBe('Existing name');expect(saved?.company).toBe('Existing company');
  expect(saved?.ownerId).toBe(existing.ownerId);expect(saved?.stage).toBe('unsubscribed');expect(saved?.suppressed).toBe(true);
  expect(await Suppression.countDocuments()).toBe(1);
});

it('fails closed on missing linked leads instead of silently creating replacements', async () => {
  const row = await enquiry();
  await Inquiry.updateOne({_id:row.id},{$set:{leadId:'000000000000000000000099'}});
  expect((await link(row.id)).status).toBe(409);expect(await Lead.countDocuments()).toBe(0);
});

it('denies unauthenticated and assigned-only accounts, even with enquiry and create grants', async () => {
  const row = await enquiry();
  expect((await request(app).post(`/api/v1/admin/inquiries/${row.id}/lead`).send({})).status).toBe(401);
  const role=await AccessRole.create({name:'Restricted intake',grants:[
    {resource:'inquiries',action:'read',scope:'all'},{resource:'inquiries',action:'update',scope:'all'},
    {resource:'leads',action:'read',scope:'own'},{resource:'leads',action:'update',scope:'own'},{resource:'leads',action:'create',scope:'all'},
  ]});
  const rep=await AdminUser.create({name:'Rep',email:'rep@example.test',passwordHash:'unused',role:'member',accessRoles:[{roleId:role.id,projectIds:null}]});
  const credential=signAccessToken({sub:rep.id,email:rep.email,role:'member',ver:0});
  expect((await link(row.id,credential)).status).toBe(403);expect(await Lead.countDocuments()).toBe(0);
  const caps = await request(app).get('/api/v1/admin/inquiries/link-capabilities').auth(credential,{type:'bearer'});
  expect(caps.status).toBe(200);expect(caps.body.canLink).toBe(false);
  const ownerCaps = await request(app).get('/api/v1/admin/inquiries/link-capabilities').auth(token,{type:'bearer'});
  expect(ownerCaps.body.canLink).toBe(true);
});

it('returns missing enquiry cleanly and rejects malformed ids', async () => {
  expect((await link('000000000000000000000099')).status).toBe(404);
  expect((await link('bad')).status).toBe(400);
  await expect(linkInquiryToLead('000000000000000000000099')).rejects.toThrow('no longer exists');
});
