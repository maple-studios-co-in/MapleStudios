import {expect,it} from 'vitest';
import request from 'supertest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project,Client,Deliverable} from '../modules/business/business.model.js';
import {Work} from '../modules/business/work.routes.js';
import {signAccessToken} from '../middleware/auth.js';
const app=createApp();
async function owner(){const a=await AdminUser.create({name:'Owner',email:'owner@example.test',role:'owner',passwordHash:'unused'});return signAccessToken({sub:a.id,email:a.email,role:'owner',ver:0});}
it('protects project dependencies and restores a mutable task without erasing its history',async()=>{
 const token=await owner();const p=await Project.create({title:'Test',kind:'internal'});const w=await Work.create({projectId:p.id,kind:'tasks',title:'Draft',status:'backlog',history:[{action:'created',actor:'Owner',at:new Date()}]});
 expect((await request(app).delete('/api/v1/business/projects/'+p.id).auth(token,{type:'bearer'}).send({revision:0})).status).toBe(409);
 const path='/api/v1/business/projects/'+p.id+'/tasks/'+w.id;
 expect((await request(app).delete(path).auth(token,{type:'bearer'}).send({revision:0})).status).toBe(200);
 expect((await request(app).get('/api/v1/business/projects/'+p.id+'/tasks').auth(token,{type:'bearer'})).body.items).toHaveLength(0);
 expect((await request(app).post(path+'/restore').auth(token,{type:'bearer'}).send({revision:1})).status).toBe(200);
 expect((await Work.findById(w.id))!.history[0]!.action).toBe('created');
});
it('cannot delete approved deliverables or a client with projects',async()=>{
 const token=await owner();const c=await Client.create({name:'Client'});const p=await Project.create({title:'Client project',clientId:c.id});const d=await Deliverable.create({projectId:p.id,title:'Approved',dueDate:'2026-12-01',status:'approved'});
 expect((await request(app).delete('/api/v1/business/clients/'+c.id).auth(token,{type:'bearer'}).send({revision:0})).status).toBe(409);
 expect((await request(app).delete('/api/v1/business/deliverables/'+d.id).auth(token,{type:'bearer'}).send({revision:0})).status).toBe(409);
});
it('keeps paid payroll immutable and voids approved payroll with an audit reason',async()=>{
 const token=await owner();const {Employee,Payroll}=await import('../modules/team/team.model.js');const e=await Employee.create({name:'Person',email:'p@example.test',contractStart:'2026-12-01'});
 const p=await Payroll.create({employeeId:e.id,employeeName:e.name,period:'2026-12',base:100,net:100,status:'paid'});
 expect((await request(app).delete('/api/v1/team/payroll/'+p.id).auth(token,{type:'bearer'}).send({revision:0})).status).toBe(409);
 expect((await request(app).post('/api/v1/team/payroll/'+p.id+'/void').auth(token,{type:'bearer'}).send({revision:0,reason:'Correction'})).status).toBe(409);
 await Payroll.updateOne({_id:p.id},{$set:{status:'approved'}});
 expect((await request(app).post('/api/v1/team/payroll/'+p.id+'/void').auth(token,{type:'bearer'}).send({revision:0,reason:'Correct the duplicate draft'})).status).toBe(200);
 expect((await Payroll.findById(p.id))!.status).toBe('void');
});
it('does not let archive resurrect deleted records or restore reset active records',async()=>{
 const token=await owner();const client=await Client.create({name:'Deleted',deleted:true,revision:1});
 expect((await request(app).post('/api/v1/business/clients/'+client.id+'/archive').auth(token,{type:'bearer'}).send({revision:1})).status).toBe(409);
 expect((await Client.findById(client.id))!.deleted).toBe(true);
 const p=await Project.create({title:'Active',status:'active'});
 expect((await request(app).post('/api/v1/business/projects/'+p.id+'/restore').auth(token,{type:'bearer'}).send({revision:0})).status).toBe(409);
 expect((await Project.findById(p.id))!.status).toBe('active');
 const {Employee}=await import('../modules/team/team.model.js');const e=await Employee.create({name:'Deleted employee',email:'deleted@example.test',deleted:true,status:'inactive'});
 expect((await request(app).post('/api/v1/team/employees/'+e.id+'/archive').auth(token,{type:'bearer'}).send({revision:0})).status).toBe(409);
 expect((await Employee.findById(e.id))!.deleted).toBe(true);
});
