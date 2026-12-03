import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { Project } from '../modules/business/business.model.js';
import { Work } from '../modules/business/work.routes.js';
import { signAccessToken } from '../middleware/auth.js';

const app = createApp();
let token: string;
beforeEach(async () => {
  const owner = await AdminUser.create({name:'Owner',email:'owner@example.com',role:'owner',passwordHash:'unused'});
  token = signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
});
const get = (query = {}) => request(app).get('/api/v1/team/tasks').auth(token,{type:'bearer'}).query(query);

it('shows owners all project tasks without an employee record or project membership', async () => {
  const p = await Project.create({kind:'internal',title:'Keeri',status:'draft',memberships:[]});
  const archived = await Project.create({kind:'internal',title:'Earlier project',status:'archived',memberships:[]});
  await Work.create([
    {projectId:p.id,kind:'tasks',title:'Assigned',assigneeId:'000000000000000000000001',status:'ready'},
    {projectId:p.id,kind:'tasks',title:'Unassigned',status:'backlog'},
    {projectId:archived.id,kind:'tasks',title:'Completed task',status:'done',archived:true},
    {projectId:p.id,kind:'tasks',title:'Deleted',status:'backlog',deleted:true},
    {projectId:p.id,kind:'milestones',title:'Milestone',status:'planned'},
  ]);
  const response = await get();
  expect(response.status).toBe(200);
  expect(response.body.items.map((t:{title:string})=>t.title).sort()).toEqual(['Assigned','Completed task','Unassigned']);
  expect(response.body.projects.map((p:{title:string})=>p.title).sort()).toEqual(['Earlier project','Keeri']);
});

it('paginates past 200 tasks and filters before counts and pagination', async () => {
  const p = await Project.create({kind:'internal',title:'Keeri',status:'draft'});
  await Work.insertMany(Array.from({length:205},(_,i)=>({projectId:p.id,kind:'tasks',title:`Task ${String(i).padStart(3,'0')}`,assigneeId:i===204?'':'000000000000000000000001',status:i===204?'blocked':'ready'})));
  const last = await get({page:3,limit:100});
  expect(last.status).toBe(200); expect(last.body.items).toHaveLength(5); expect(last.body.meta.total).toBe(205);
  const filtered = await get({projectId:p.id,assigneeId:'unassigned',status:'blocked',q:'Task 204'});
  expect(filtered.body.meta.total).toBe(1); expect(filtered.body.items[0].title).toBe('Task 204');
});

it('denies members, admins, anonymous users and revoked owners', async () => {
  expect((await request(app).get('/api/v1/team/tasks')).status).toBe(401);
  for(const role of ['member','admin'] as const) {
    const a=await AdminUser.create({name:role,email:`${role}@example.com`,role,passwordHash:'unused'});
    const t=signAccessToken({sub:a.id,email:a.email,role,ver:0});
    expect((await request(app).get('/api/v1/team/tasks').auth(t,{type:'bearer'})).status).toBe(403);
  }
  await AdminUser.updateOne({email:'owner@example.com'},{$set:{role:'member'}});
  expect((await get()).status).toBe(403);
});
