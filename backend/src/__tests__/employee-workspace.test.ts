import { migrateAccess } from "../modules/access/migrate.js";
import request from 'supertest';
import {beforeAll,afterAll,beforeEach,expect,it} from 'vitest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Employee} from '../modules/team/team.model.js';
import {TeamOffer} from '../modules/team/offers.model.js';
import {signAccessToken} from '../middleware/auth.js';
const app=createApp();
let owner:string;
beforeEach(async()=>{const a=await AdminUser.create({name:'Owner',email:'owner@example.com',role:'owner',passwordHash:'unused'});owner=signAccessToken({sub:a.id,email:a.email,role:'owner',ver:0});});
const auth=(path:string)=>request(app).post('/api/v1/auth'+path).auth(owner,{type:'bearer'});
async function invite(email='person@example.com'){
 const e=await Employee.create({name:'Person',email,title:'Designer',contractStart:'2026-12-01'});
 const r=await auth('/employee-invitations').send({employeeId:e.id});expect(r.status).toBe(201);return {e,token:new URL(r.body.setupUrl).hash.slice(1)};
}
it('uses an expiring single-use invitation without granting admin access',async()=>{
 const {e,token}=await invite();
 const pending=await AdminUser.findOne({email:e.email});expect(pending?.active).toBe(false);
 const results=await Promise.all([1,2].map(()=>request(app).post('/api/v1/auth/employee-setup').send({token,password:'a-long-unique-password-123'})));
 expect(results.map(r=>r.status).sort()).toEqual([200,400]);
 const user=await AdminUser.findOne({email:e.email});expect(user?.role).toBe('member');expect(user?.active).toBe(true);
 expect((await auth('/employee-invitations').send({employeeId:e.id})).status).toBe(409);
 expect((await request(app).post('/api/v1/auth/login').send({email:e.email,password:'a-long-unique-password-123'})).status).toBe(200);
});
it('rejects expired, reissued, weak-password and inactive-employee invitations',async()=>{
 const {e,token}=await invite();
 expect((await request(app).post('/api/v1/auth/employee-setup').send({token,password:'weak'})).status).toBe(400);
 const re=await auth('/employee-invitations').send({employeeId:e.id});expect(re.status).toBe(201);
 expect((await request(app).post('/api/v1/auth/employee-setup').send({token,password:'a-long-unique-password-123'})).status).toBe(400);
 const next=new URL(re.body.setupUrl).hash.slice(1);
 await AdminUser.updateOne({email:e.email},{$set:{setupExpiresAt:new Date(0)}});
 expect((await request(app).post('/api/v1/auth/employee-setup').send({token:next,password:'a-long-unique-password-123'})).status).toBe(400);
 const re2=await auth('/employee-invitations').send({employeeId:e.id});
 await Employee.updateOne({_id:e.id},{$set:{status:'inactive'}});
 expect((await request(app).post('/api/v1/auth/employee-setup').send({token:new URL(re2.body.setupUrl).hash.slice(1),password:'a-long-unique-password-123'})).status).toBe(400);
});
it('scopes self documents and returned uploads without exposing manager notes or accepting offers',async()=>{
 const e=await Employee.create({name:'Member',email:'m@example.com',title:'Intern',contractStart:'2026-12-01',status:'active'});
 const a=await AdminUser.create({name:'Member',email:e.email,role:'member',passwordHash:'unused'});
 const token=signAccessToken({sub:a.id,email:a.email,role:'member',ver:0});
 const pdf=Buffer.from('%PDF-1.4\nexample\n%%EOF\n');
 const offer=await TeamOffer.create({reference:'MS/SELF/1',employeeId:e.id,employeeName:e.name,workEmail:e.email,terms:{title:'Intern',monthlyPaise:1500000},status:'sent',notes:'PRIVATE MANAGER NOTE',history:[{action:'created',actor:'owner',at:new Date(),note:'PRIVATE HISTORY'}],issuedPdf:pdf,issued:{sha256:'sample',bytes:pdf.length,at:new Date(),by:'owner',templateVersion:0}});
 const other=await TeamOffer.create({reference:'MS/OTHER/1',employeeId:'000000000000000000000001',employeeName:'Other',workEmail:'other@example.com',terms:{title:'Other'},status:'approved',issuedPdf:pdf});
 await migrateAccess({apply:true});
 const self=await request(app).get('/api/v1/team/self').auth(token,{type:'bearer'});expect(self.status).toBe(200);expect(self.body.offers).toHaveLength(1);expect(JSON.stringify(self.body)).not.toContain('PRIVATE');
 expect((await request(app).get(`/api/v1/team/self/offers/${offer.id}/pdf`).auth(token,{type:'bearer'})).status).toBe(200);
 expect((await request(app).get(`/api/v1/team/self/offers/${other.id}/pdf`).auth(token,{type:'bearer'})).status).toBe(404);
 expect((await request(app).put(`/api/v1/team/self/offers/${other.id}/signed?revision=0`).auth(token,{type:'bearer'}).set('Content-Type','application/pdf').send(pdf)).status).toBe(404);
 expect((await request(app).put(`/api/v1/team/self/offers/${offer.id}/signed?revision=0`).auth(token,{type:'bearer'}).set('Content-Type','application/pdf').send(pdf)).status).toBe(200);
 expect((await TeamOffer.findById(offer.id))?.status).toBe('sent');
 expect((await auth('/employee-invitations').auth(token,{type:'bearer'}).send({employeeId:e.id})).status).toBe(403);
 await Employee.updateOne({_id:e.id},{$set:{status:'inactive'}});
 expect((await request(app).get('/api/v1/team/self').auth(token,{type:'bearer'})).status).toBe(403);
});
it('lets an owner revoke a pending invitation and prevents activation without password setup',async()=>{
 const {e,token}=await invite();const user=await AdminUser.findOne({email:e.email});
 expect((await request(app).patch(`/api/v1/auth/admins/${user!.id}`).auth(owner,{type:'bearer'}).send({active:true})).status).toBe(409);
 expect((await request(app).patch(`/api/v1/auth/admins/${user!.id}`).auth(owner,{type:'bearer'}).send({active:false})).status).toBe(200);
 expect((await request(app).post('/api/v1/auth/employee-setup').send({token,password:'a-long-unique-password-123'})).status).toBe(400);
 expect((await auth('/employee-invitations').send({employeeId:e.id})).status).toBe(201);
});

import {GET as proxyGet,PUT as proxyPut} from '../../../src/app/api/v2/[...path]/route';
import {POST as setupProxy} from '../../../src/app/api/account/setup/route';
import type {Server} from 'node:http';
let server:Server;let oldOrigin:string|undefined;
beforeAll(async()=>{oldOrigin=process.env.GROWTH_API_ORIGIN;await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});const address=server.address();if(!address||typeof address==='string')throw Error('missing server');process.env.GROWTH_API_ORIGIN=`http://127.0.0.1:${address.port}`;});
afterAll(async()=>{if(oldOrigin===undefined)delete process.env.GROWTH_API_ORIGIN;else process.env.GROWTH_API_ORIGIN=oldOrigin;await new Promise<void>(resolve=>server.close(()=>resolve()));});
it('rejects mixed-case personal uploads before consuming an unauthenticated body',async()=>{
 const req=new Request('http://localhost/api/v2/team/self/OFFERS/000000000000000000000001/SIGNED',{method:'PUT',headers:{'content-type':'application/pdf'},body:new Uint8Array(10)});
 const response=await proxyPut(req,{params:Promise.resolve({path:['team','self','OFFERS','000000000000000000000001','SIGNED']})});
 expect(response.status).toBe(401);expect(req.bodyUsed).toBe(false);
});
it('preserves sandbox and nosniff headers on personal PDF downloads',async()=>{
 const e=await Employee.create({name:'Member',email:'p@example.com',title:'Designer',contractStart:'2026-12-01',status:'active'});
 const a=await AdminUser.create({name:e.name,email:e.email,role:'member',passwordHash:'unused'});const token=signAccessToken({sub:a.id,email:a.email,role:'member',ver:0});
 const pdf=Buffer.from('%PDF-1.4\nexample\n%%EOF\n');const o=await TeamOffer.create({reference:'SELF/PDF',employeeId:e.id,employeeName:e.name,workEmail:e.email,terms:{title:'Designer'},status:'sent',issuedPdf:pdf,issued:{sha256:'sample',bytes:pdf.length,at:new Date(),by:'owner',templateVersion:0}});
 await migrateAccess({apply:true});
 const response=await proxyGet(new Request(`http://localhost/api/v2/team/self/offers/${o.id}/pdf`,{headers:{authorization:`Bearer ${token}`}}),{params:Promise.resolve({path:['team','self','offers',o.id,'pdf']})});
 expect(response.status).toBe(200);expect(response.headers.get('x-content-type-options')).toBe('nosniff');expect(response.headers.get('content-security-policy')).toContain('sandbox');expect(Buffer.from(await response.arrayBuffer())).toEqual(pdf);
});
it('enforces setup proxy origin and size limits and activates through the real backend',async()=>{
 const {token}=await invite();const make=(origin:string,body:string)=>new Request('http://localhost/api/account/setup',{method:'POST',headers:{origin,'content-type':'application/json'},body});
 const data=JSON.stringify({token,password:'a-long-unique-password-123'});
 expect((await setupProxy(make('https://foreign.example',data))).status).toBe(403);
 expect((await setupProxy(make('http://localhost','x'.repeat(4097)))).status).toBe(413);
 expect((await setupProxy(make('http://localhost',data))).status).toBe(200);
});
import {Project,Deliverable} from '../modules/business/business.model.js';
import {Work} from '../modules/business/work.routes.js';
it('includes only assigned tasks and deliverables in current project memberships and removes revoked work',async()=>{
 const e=await Employee.create({name:'Member',email:'work@example.com',title:'Designer',contractStart:'2026-12-01',status:'active'});
 const a=await AdminUser.create({name:e.name,email:e.email,role:'member',passwordHash:'unused'});const token=signAccessToken({sub:a.id,email:a.email,role:'member',ver:0});
 const p=await Project.create({kind:'internal',title:'Scoped',memberships:[{userId:a.id,role:'contributor'}],status:'draft'});
 const task=await Work.create({projectId:p.id,kind:'tasks',title:'Own task',assigneeId:a.id,status:'backlog'});
 const deliverable=await Deliverable.create({projectId:p.id,title:'Own deliverable',assigneeId:a.id,dueDate:'2026-12-31'});
 await Deliverable.create({projectId:p.id,title:'Someone else',assigneeId:'000000000000000000000001',dueDate:'2026-12-31'});
 await migrateAccess({apply:true});
 const get=()=>request(app).get('/api/v1/team/self').auth(token,{type:'bearer'});
 const response=await get();expect(response.body.tasks.map((x:{id:string})=>x.id)).toEqual([task.id]);expect(response.body.deliverables.map((x:{id:string})=>x.id)).toEqual([deliverable.id]);
 await Project.updateOne({_id:p.id},{$set:{memberships:[]}});const revoked=await get();expect(revoked.body.tasks).toEqual([]);expect(revoked.body.deliverables).toEqual([]);
});
it('can invite a content manager without inventing contract dates',async()=>{
 const e=await Employee.create({name:'Content Manager',email:'content-manager@example.com',title:'Content Manager',status:'onboarding'});
 expect(e.contractStart).toBe('');
 const r=await auth('/employee-invitations').send({employeeId:e.id});expect(r.status).toBe(201);
});
it('can deactivate an access-only employee without inventing a contract date',async()=>{
 const e=await Employee.create({name:'Access only',email:'access@example.com',status:'onboarding'});
 const changed=await request(app).patch('/api/v1/team/employees/'+e.id).auth(owner,{type:'bearer'}).send({name:e.name,title:'Content Manager',contractStart:'',contractStatus:'draft',contractReference:'',status:'inactive'});
 expect(changed.status,JSON.stringify(changed.body)).toBe(200);expect((await Employee.findById(e.id))?.contractStart).toBe('');
});
