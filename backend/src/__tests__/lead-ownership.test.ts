import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { validateGrant } from '../modules/access/catalog.js';
import { signAccessToken } from '../middleware/auth.js';
import { Lead } from '../modules/leads/lead.model.js';
import { Segment } from '../modules/leads/segment.model.js';
import { OutreachTarget } from '../modules/outreach/outreach.model.js';
import { buildLeadQuery } from '../modules/leads/lead.service.js';

const app = createApp();
let repId: string, otherId: string, repToken: string, ownerToken: string;
beforeEach(async () => {
  const role = await AccessRole.create({name:'Assigned leads',grants:[{resource:'leads',action:'read',scope:'own'},{resource:'leads',action:'update',scope:'own'}]});
  const rep = await AdminUser.create({name:'Sales rep',email:'rep@example.test',passwordHash:'unused',role:'member',accessRoles:[{roleId:role.id,projectIds:null}]});
  const other = await AdminUser.create({name:'Other rep',email:'other@example.test',passwordHash:'unused',role:'member',accessRoles:[{roleId:role.id,projectIds:null}]});
  const owner = await AdminUser.create({name:'Owner',email:'owner@example.test',passwordHash:'unused',role:'owner'});
  repId=rep.id; otherId=other.id;
  repToken=signAccessToken({sub:rep.id,email:rep.email,role:'member',ver:0});
  ownerToken=signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
});
const call=(method:'get'|'post'|'patch'|'delete',path:string,token=repToken)=>request(app)[method]('/api/v1/admin'+path).auth(token,{type:'bearer'});
async function rows() {
  const own=await Lead.create({firstName:'Mine',email:'mine@example.test',ownerId:repId});
  const foreign=await Lead.create({firstName:'Other',email:'foreign@example.test',ownerId:otherId});
  const legacy=await Lead.create({firstName:'Legacy',email:'legacy@example.test',owner:'Sales rep'});
  return {own,foreign,legacy};
}
it('scopes list, totals and arbitrary owner filters to real account IDs',async()=>{
  const {own}=await rows();
  const result=await call('get','/leads?limit=1');
  expect(result.status).toBe(200); expect(result.body.meta.total).toBe(1);expect(result.body.items[0].id).toBe(own.id);
  const foreign=await call('get','/leads?ownerId='+otherId);expect(foreign.body.meta.total).toBe(0);
  expect((await call('get','/leads?followUp=unassigned')).body.meta.total).toBe(0);
  expect((await call('get','/leads',ownerToken)).body.meta.total).toBe(3);
});
it('denies cross-rep detail, notes, edits and reassignment while allowing own work',async()=>{
  const {own,foreign,legacy}=await rows();
  for(const row of [foreign,legacy]) {
    expect((await call('get','/leads/'+row.id)).status).toBe(404);
    expect((await call('patch','/leads/'+row.id).send({company:'Leaked'})).status).toBe(404);
    expect((await call('post','/leads/'+row.id+'/notes').send({text:'Leaked'})).status).toBe(404);
  }
  expect((await call('patch','/leads/'+own.id).send({ownerId:otherId})).status).toBe(403);
  expect((await call('patch','/leads/'+own.id).send({company:'Updated'})).status).toBe(200);
  expect((await call('post','/leads/'+own.id+'/notes').send({text:'Manually recorded call'})).status).toBe(200);
  expect((await Lead.findById(foreign.id))?.company).toBeUndefined();
});
it('bulk updates only matched assigned rows and returns no foreign count',async()=>{
  const {own,foreign,legacy}=await rows();
  const result=await call('post','/leads/bulk').send({ids:[own.id,foreign.id,legacy.id],set:{stage:'qualified'}});
  expect(result.status).toBe(200);expect(result.body.updated).toBe(1);
  expect((await Lead.findById(own.id))?.stage).toBe('qualified');expect((await Lead.findById(foreign.id))?.stage).toBe('new');
});
it('does not widen export, segment counts, campaign audiences, import or delete',async()=>{
  const {own}=await rows();const segment=await Segment.create({name:'All',filter:{}});
  const extra=await AccessRole.create({name:'Unrelated global tools',grants:[{resource:'leads',action:'export',scope:'all'},{resource:'segments',action:'read',scope:'all'},{resource:'campaigns',action:'read',scope:'all'},{resource:'leads',action:'import',scope:'all'}]});
  await AdminUser.updateOne({_id:repId},{$push:{accessRoles:{roleId:extra.id,projectIds:null}}});
  expect((await call('get','/leads.csv')).status).toBe(403);
  expect((await call('get','/segments/'+segment.id+'/count')).status).toBe(403);
  expect((await call('post','/campaigns/audience/count').send({filter:{}})).status).toBe(403);
  expect((await call('post','/leads/import').set('content-type','text/csv').send('name,email\nA,a@example.test')).status).toBe(403);
  expect((await call('delete','/leads/'+own.id)).status).toBe(403);
  expect((await call('get','/leads/assignees')).status).toBe(403);
});
it('rejects own scope for independently privileged actions',()=>{
  for(const action of ['create','delete','assign','consent','import','export']) expect(()=>validateGrant({resource:'leads',action,scope:'own'})).toThrow();
  expect(validateGrant({resource:'leads',action:'read',scope:'own'}).scope).toBe('own');
});
it('validates assignee accounts and preserves legacy owner labels',async()=>{
  const {legacy}=await rows();
  const inactive=await AdminUser.create({name:'Inactive',email:'inactive@example.test',passwordHash:'unused',active:false});
  for(const ownerId of [inactive.id,'aaaaaaaaaaaaaaaaaaaaaaaa']) expect((await call('patch','/leads/'+legacy.id,ownerToken).send({ownerId})).status).toBe(400);
  const saved=await call('patch','/leads/'+legacy.id,ownerToken).send({ownerId:repId.toUpperCase()});
  expect(saved.status).toBe(200);expect(saved.body.item.owner).toBe('Sales rep');expect(saved.body.item.ownerId).toBe(repId);
  expect((await call('get','/leads/'+legacy.id)).status).toBe(200);
  expect((await call('get','/leads?ownerId='+repId.toUpperCase())).body.meta.total).toBe(2);
  await call('patch','/leads/'+legacy.id,ownerToken).send({ownerId:null});
  expect((await call('get','/leads/'+legacy.id)).status).toBe(404);
  const options=await call('get','/leads/assignees',ownerToken);expect(options.body.items.map((a:{id:string})=>a.id)).not.toContain(inactive.id);
});
it('imports account assignments without overwriting existing assignments or interpreting owner labels',async()=>{
  const {own,legacy}=await rows();
  const csv='name,email,owner\nMine,mine@example.test,Old\nLegacy,legacy@example.test,Sales rep\nNew,new@example.test,Sales rep';
  const result=await call('post','/leads/import',ownerToken).query({dedupe:'update',ownerId:otherId}).set('content-type','text/csv').send(csv);
  expect(result.status).toBe(200);expect((await Lead.findById(own.id))?.ownerId).toBe(repId);expect((await Lead.findById(legacy.id))?.ownerId).toBe(otherId);
  expect((await Lead.findOne({email:'new@example.test'}))?.ownerId).toBe(otherId);
});
it('uses exact IST day boundaries and excludes closed leads from queues',async()=>{
  const now=new Date('2026-12-03T12:00:00Z');
  const times=['2026-12-02T18:29:59.999Z','2026-12-02T18:30:00Z','2026-12-03T18:29:59.999Z','2026-12-03T18:30:00Z'];
  for(let i=0;i<times.length;i++) await Lead.create({firstName:String(i),email:`date${i}@example.test`,ownerId:repId,nextAction:{at:new Date(times[i])}});
  await Lead.create({firstName:'Closed',email:'closed@example.test',stage:'won',nextAction:{at:new Date(times[1])}});
  await Lead.create({firstName:'Legacy',email:'text@example.test',owner:'Sales rep'});
  expect((await Lead.find(buildLeadQuery({followUp:'overdue'},now))).map(l=>l.firstName)).toEqual(['0']);
  expect((await Lead.find(buildLeadQuery({followUp:'today'},now))).map(l=>l.firstName).sort()).toEqual(['1','2']);
  expect((await Lead.find(buildLeadQuery({followUp:'upcoming'},now))).map(l=>l.firstName)).toEqual(['3']);
  expect((await Lead.find(buildLeadQuery({followUp:'unassigned'},now))).map(l=>l.firstName)).toEqual(['Legacy']);
});
it('sorts queue by date and records scheduling history without claiming sent messages',async()=>{
  const {own}=await rows();const start=DateTime.now().setZone('Asia/Kolkata').startOf('day');
  const at=start.plus({hours:10}).toISO();
  const saved=await call('patch','/leads/'+own.id).send({nextAction:{at,note:'Call client'}});expect(saved.status).toBe(200);
  expect(saved.body.item.activities.at(-1).type).toBe('follow_up');
  expect((await call('get','/leads?followUp=today&sort=nextAction')).body.items.map((l:{id:string})=>l.id)).toEqual([own.id]);
  const cleared=await call('patch','/leads/'+own.id).send({nextAction:null});expect(cleared.body.item.activities.at(-1).summary).toContain('Previous:');
});
it('cannot use global outreach advance to write another reps linked lead',async()=>{
  const {foreign}=await rows();
  const role=await AccessRole.create({name:'Outreach operator',grants:[{resource:'outreach',action:'advance',scope:'all'}]});
  await AdminUser.updateOne({_id:repId},{$push:{accessRoles:{roleId:role.id,projectIds:null}}});
  const target=await OutreachTarget.create({name:'Other',linkedinUrl:'https://linkedin.com/in/example',leadId:foreign.id});
  expect((await call('post','/outreach/'+target.id+'/advance').send({stage:'replied'})).status).toBe(403);
  expect((await Lead.findById(foreign.id))?.stage).toBe('new');
});
it('makes acquisition stops durable across later stage changes and bulk updates',async()=>{
  const {own,foreign}=await rows();
  const engaged=await call('patch','/leads/'+own.id).send({stage:'replied'});
  expect(engaged.body.item.acquisitionStoppedAt).toBeTruthy();
  const later=await call('patch','/leads/'+own.id).send({stage:'proposal'});
  expect(later.body.item.acquisitionStoppedAt).toBe(engaged.body.item.acquisitionStoppedAt);
  await call('post','/leads/bulk',ownerToken).send({ids:[foreign.id],set:{stage:'qualified'}});
  expect((await Lead.findById(foreign.id))?.acquisitionStoppedAt).toBeTruthy();
});

it('saved segments preserve account and queue restrictions',async()=>{
  const result=await call('post','/segments',ownerToken).send({name:'My overdue',filter:{ownerId:repId,followUp:'overdue'}});
  expect(result.status).toBe(201);expect(result.body.item.filter).toEqual({ownerId:repId,followUp:'overdue'});
});

it('waiting follows the latest appended manual outcome, including backdated log entries',async()=>{
  const {own}=await rows();
  expect((await call('get','/leads?followUp=waiting')).status).toBe(200);
  expect((await call('get','/leads?followUp=waiting')).body.meta.total).toBe(0);
  const logged=await call('post',`/leads/${own.id}/follow-ups`).send({channel:'email',outcome:'waiting',summary:'Awaiting client inputs',occurredAt:'2026-01-02T10:00:00Z',nextAction:null});
  expect(logged.status).toBe(200);
  expect((await call('get','/leads?followUp=waiting')).body.items.map((lead:{id:string})=>lead.id)).toEqual([own.id]);
  const laterLog=await call('post',`/leads/${own.id}/follow-ups`).send({channel:'call',outcome:'no_answer',summary:'Backdated call entered later',occurredAt:'2026-01-01T10:00:00Z',nextAction:null});
  expect(laterLog.status).toBe(200);
  expect((await call('get','/leads?followUp=waiting')).body.meta.total).toBe(0);
  expect((await Lead.findById(own.id))?.acquisitionStoppedAt).toBeNull();
});

it('waiting excludes closed leads and does not infer outcomes from notes, schedules or older history',async()=>{
  const at=new Date('2026-01-01T10:00:00Z');
  const outcome=(value:'waiting'|'completed')=>({at,occurredAt:at,by:'manual@example.test',channel:'call',outcome:value,summary:'Logged manually',nextAction:null});
  const waiting=await Lead.create({firstName:'Waiting',email:'waiting@example.test',ownerId:repId,stage:'qualified',followUps:[outcome('completed'),outcome('waiting')]});
  await Lead.create({firstName:'Completed',email:'completed@example.test',ownerId:repId,followUps:[outcome('waiting'),outcome('completed')]});
  await Lead.create({firstName:'Incomplete legacy outcome',email:'incomplete@example.test',ownerId:repId,followUps:[outcome('waiting'),{at,occurredAt:at,by:'legacy',summary:'No structured outcome'}]});
  await Lead.create({firstName:'Only schedule',email:'schedule@example.test',ownerId:repId,nextAction:{at,note:'Waiting for response'},activities:[{at,type:'email_sent',summary:'Waiting for reply'}]});
  const legacy=await Lead.create({firstName:'Legacy',email:'no-outcome@example.test',ownerId:repId});await Lead.updateOne({_id:legacy.id},{$unset:{followUps:1}});
  for(const stage of ['won','lost','unsubscribed'])await Lead.create({firstName:stage,email:`${stage}@example.test`,ownerId:repId,stage,followUps:[outcome('waiting')]});
  const result=await call('get','/leads?followUp=waiting');expect(result.status).toBe(200);expect(result.body.items.map((lead:{id:string})=>lead.id)).toEqual([waiting.id]);
  expect((await call('get','/leads?followUp=waiting&stage=won')).body.meta.total).toBe(0);
  expect((await call('get','/leads?followUp=waiting&stage=qualified')).body.meta.total).toBe(1);
});

it('waiting totals and pagination retain assigned scope and explicit owner filters',async()=>{
  const {own,foreign,legacy}=await rows();
  const second=await Lead.create({firstName:'Second',email:'second-waiting@example.test',ownerId:repId});
  for(const lead of [own,foreign,legacy,second])expect((await call('post',`/leads/${lead.id}/follow-ups`,ownerToken).send({channel:'meeting',outcome:'waiting',summary:'Awaiting scope confirmation',occurredAt:'2026-01-01T10:00:00Z',nextAction:null})).status).toBe(200);
  const firstPage=await call('get','/leads?followUp=waiting&limit=1&page=1');
  const secondPage=await call('get','/leads?followUp=waiting&limit=1&page=2');
  expect(firstPage.status).toBe(200);expect(firstPage.body.meta).toMatchObject({total:2,pages:2,limit:1});
  expect(new Set([...firstPage.body.items,...secondPage.body.items].map((lead:{id:string})=>lead.id))).toEqual(new Set([own.id,second.id]));
  expect((await call('get',`/leads?followUp=waiting&ownerId=${otherId}`)).body.meta.total).toBe(0);
  expect((await call('get','/leads?followUp=waiting',ownerToken)).body.meta.total).toBe(4);
  expect((await call('get',`/leads?followUp=waiting&ownerId=${otherId}`,ownerToken)).body.items.map((lead:{id:string})=>lead.id)).toEqual([foreign.id]);
});

it('saved waiting filters retain owner constraints and do not widen segment counts or export rights',async()=>{
  const {own,foreign}=await rows();
  for(const lead of [own,foreign])await call('post',`/leads/${lead.id}/follow-ups`,ownerToken).send({channel:'call',outcome:'waiting',summary:'Awaiting an answer',occurredAt:'2026-01-01T10:00:00Z',nextAction:null});
  const segment=await call('post','/segments',ownerToken).send({name:'Assigned waiting',filter:{ownerId:repId,followUp:'waiting'}});
  expect(segment.status).toBe(201);expect(segment.body.item.filter).toEqual({ownerId:repId,followUp:'waiting'});
  expect((await call('get',`/segments/${segment.body.item.id}/count`,ownerToken)).body.count).toBe(1);
  expect((await call('get',`/segments/${segment.body.item.id}/count`)).status).toBe(403);
  expect((await call('get','/leads.csv?followUp=waiting')).status).toBe(403);
  const csv=await call('get',`/leads.csv?followUp=waiting&ownerId=${repId}`,ownerToken);expect(csv.status).toBe(200);expect(csv.text).toContain('mine@example.test');expect(csv.text).not.toContain('foreign@example.test');
});
