import request from 'supertest';
import {beforeEach,expect,it} from 'vitest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Employee} from '../modules/team/team.model.js';
import {Client,Project} from '../modules/business/business.model.js';
import {AccessRole} from '../modules/access/model.js';
import {signAccessToken} from '../middleware/auth.js';
const app=createApp();let token:string,userId:string,p1:string,p2:string;
const call=(path:string)=>request(app).get('/api/v1'+path).auth(token,{type:'bearer'});
async function grant(resource:string,action:string,scope='all',projectIds:string[]|null=null){const r=await AccessRole.create({name:resource+action,grants:[{resource,action,scope}]});await AdminUser.updateOne({_id:userId},{$push:{accessRoles:{roleId:r.id,projectIds}}});}
beforeEach(async()=>{const a=await AdminUser.create({name:'Reader',email:'reader@example.test',role:'member',passwordHash:'unused',accessVersion:1});userId=a.id;token=signAccessToken({sub:a.id,email:a.email,role:'member',ver:0});await Employee.create({name:a.name,email:a.email,status:'active',contractReference:'secret-contract'});for(const title of ['Marketing','Other']){const p=await Project.create({title,kind:'internal',memberships:[{userId,role:'lead'}]});if(title==='Marketing')p1=p.id;else p2=p.id;}});
it('denies missing reads across team, business, content and file-backed permission check',async()=>{
 for(const path of ['/team/employees','/business/projects','/business/clients','/content/projects/'+p1+'/items']) expect((await call(path)).status,path).toBe(403);
 expect((await request(app).post('/api/v1/access/authorize').auth(token,{type:'bearer'}).send({resource:'website.blog',action:'read'})).status).toBe(403);
});
it('allows a custom client read role without granting writes or HR data',async()=>{
 await grant('clients','read');expect((await call('/business/clients')).status).toBe(200);
 expect((await request(app).post('/api/v1/business/clients').auth(token,{type:'bearer'}).send({name:'Forbidden'})).status).toBe(403);
 expect((await call('/team/payroll')).status).toBe(403);
});
it('filters project rows and counts before pagination and denies direct foreign project URL',async()=>{
 await grant('projects','read','all',[p1]);const r=await call('/business/projects');expect(r.status,JSON.stringify(r.body)).toBe(200);expect(r.body.items.map((v:{id:string})=>v.id)).toEqual([p1]);expect(r.body.meta.total).toBe(1);expect((await call('/business/projects/'+p2)).status).toBe(404);
});
it('directory grants omit contract and employment status fields without employee access',async()=>{
 await grant('directory','read');const r=await call('/team/employees');expect(r.status).toBe(200);expect(r.body.items[0]).not.toHaveProperty('contractReference');expect(r.body.items[0]).not.toHaveProperty('status');
});
it('requires assignment and membership actions independently of project update',async()=>{
 await grant('projects','read','all',[p1]);await grant('projects','update','all',[p1]);
 const r=await request(app).patch('/api/v1/business/projects/'+p1).auth(token,{type:'bearer'}).send({revision:0,memberships:[]});expect(r.status).toBe(403);
});

it('requires client update and separate archive/restore permissions',async()=>{
 const client=await Client.create({name:'Original'});
 const patch=(body:object)=>request(app).patch('/api/v1/business/clients/'+client.id).auth(token,{type:'bearer'}).send({revision:0,...body});
 expect((await patch({name:'Denied'})).status).toBe(403);
 await grant('clients','update');expect((await patch({status:'archived'})).status).toBe(403);
 expect((await patch({name:'Allowed'})).status).toBe(200);
});
it('redacts contracts from employee mutation responses and requires contract writes on create',async()=>{
 await grant('employees','update');const employee=await Employee.findOne({email:'reader@example.test'});
 const changed=await request(app).patch('/api/v1/team/employees/'+employee!.id).auth(token,{type:'bearer'}).send({title:'Updated'});
 expect(changed.status).toBe(200);expect(changed.body.item).not.toHaveProperty('contractReference');
 await grant('employees','create');expect((await request(app).post('/api/v1/team/employees').auth(token,{type:'bearer'}).send({name:'Other',email:'other@example.test',contractReference:'sensitive'})).status).toBe(403);
});
it('requires employee archive and restore separately from ordinary edits',async()=>{
 await grant('employees','update');const employee=await Employee.findOne({email:'reader@example.test'});
 const patch=(status:string)=>request(app).patch('/api/v1/team/employees/'+employee!.id).auth(token,{type:'bearer'}).send({status});
 expect((await patch('inactive')).status).toBe(403);
 await Employee.updateOne({_id:employee!._id},{$set:{status:'inactive'}});
 expect((await patch('active')).status).toBe(403);
});
it('omits inaccessible deliverables from generated document snapshots',async()=>{
 const {Deliverable}=await import('../modules/business/business.model.js');
 const client=await Client.create({name:'Client'});await Project.updateOne({_id:p1},{$set:{kind:'client',clientId:client.id}});
 await Deliverable.create({projectId:p1,title:'Hidden teammate evidence',description:'Sensitive',dueDate:'2026-12-10',assigneeId:'a'.repeat(24)});
 for(const [resource,action] of [['projects','read'],['clients','read'],['company','read'],['commercial','read'],['documents','create'],['documents','generate']])await grant(resource!,action!);
 const result=await request(app).post('/api/v1/business/drafts').auth(token,{type:'bearer'}).send({kind:'onboarding',projectId:p1,reference:'DRAFT-1'});
 expect(result.status,JSON.stringify(result.body)).toBe(201);expect(JSON.stringify(result.body)).not.toContain('Hidden teammate evidence');
});
