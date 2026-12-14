import request from 'supertest';
import {beforeAll,afterAll,beforeEach,expect,it} from 'vitest';
import type {Server} from 'node:http';
import {createApp} from '../app.js';
import {AdminUser,hashPassword} from '../modules/auth/admin.model.js';
import {AccessAudit} from '../modules/access/model.js';
import {signAccessToken} from '../middleware/auth.js';
import {env} from '../config/env.js';
import {POST as resetProxy} from '../../../src/app/api/account/reset/route';
const app=createApp();
const oldPassword='the-password-they-forgot-1';const newPassword='a-new-long-password-456';
let owner:string;let ownerId:string;let person:{id:string;email:string};
beforeEach(async()=>{
 const a=await AdminUser.create({name:'Owner',email:'owner@example.com',role:'owner',passwordHash:await hashPassword('the-owner-password-000')});ownerId=a.id;owner=signAccessToken({sub:a.id,email:a.email,role:'owner',ver:0});
 const p=await AdminUser.create({name:'Person',email:'person@example.com',role:'member',passwordHash:await hashPassword(oldPassword)});person={id:p.id,email:p.email};
});
const issue=(id:string,token=owner)=>request(app).post(`/api/v1/auth/admins/${id}/password-reset`).auth(token,{type:'bearer'}).send({});
const use=(token:string,password=newPassword)=>request(app).post('/api/v1/auth/password-reset').send({token,password});
const login=(password:string,email=person.email)=>request(app).post('/api/v1/auth/login').send({email,password});
const linkToken=(body:{resetUrl:string})=>new URL(body.resetUrl).hash.slice(1);

it('gives an owner a link that changes the password once and ends the sessions the account had',async()=>{
 const before=await login(oldPassword);expect(before.status).toBe(200);
 const made=await issue(person.id);expect(made.status).toBe(201);expect(made.headers['cache-control']).toBe('no-store');
 expect(made.body).toMatchObject({name:'Person',email:person.email});expect(Object.keys(made.body).sort()).toEqual(['email','expiresAt','name','resetUrl']);expect(new URL(made.body.resetUrl).pathname).toBe('/account/reset');
 const hours=(new Date(made.body.expiresAt).getTime()-Date.now())/3600000;expect(hours).toBeGreaterThan(23.9);expect(hours).toBeLessThanOrEqual(24);
 const token=linkToken(made.body);expect(token).toMatch(/^[a-f0-9]{64}$/);
 // A link that was made but not used locks nobody out.
 expect((await login(oldPassword)).status).toBe(200);
 // Neither the account nor the record of the change holds the link, and the list of accounts shows nothing of it.
 const stored=await AdminUser.findById(person.id).select('+resetTokenHash').lean();expect(stored?.resetTokenHash).toBeTruthy();expect(JSON.stringify(stored)).not.toContain(token);expect(stored?.resetIssuedBy).toBe('owner@example.com');expect(stored?.resetIssuedById).toBe(ownerId);
 const listed=await request(app).get('/api/v1/auth/admins').auth(owner,{type:'bearer'});expect(listed.status).toBe(200);expect(JSON.stringify(listed.body)).not.toMatch(/reset|[a-f0-9]{64}/i);
 const audits=await AccessAudit.find({operation:'account.password-reset'}).lean();expect(audits).toHaveLength(1);expect(audits[0]).toMatchObject({actor:ownerId,target:person.id,status:'applied'});expect(JSON.stringify(audits)).not.toContain(token);
 const results=await Promise.all([1,2].map(()=>use(token)));expect(results.map(r=>r.status).sort()).toEqual([200,400]);
 expect(results.find(r=>r.status===200)!.headers['cache-control']).toBe('no-store');
 expect((await login(oldPassword)).status).toBe(401);expect((await login(newPassword)).status).toBe(200);
 expect((await request(app).post('/api/v1/auth/refresh').send({refreshToken:before.body.refreshToken})).status).toBe(401);
 expect((await request(app).get('/api/v1/auth/me').auth(before.body.token,{type:'bearer'})).status).toBe(401);
 expect((await use(token,'another-long-password-789')).status).toBe(400);
 const after=await AdminUser.findById(person.id).select('+resetTokenHash').lean();expect(after?.resetTokenHash).toBeUndefined();expect(after?.resetExpiresAt).toBeUndefined();expect(after?.resetIssuedBy).toBeUndefined();expect(after?.resetIssuedById).toBeUndefined();expect(after?.passwordResetAt).toBeTruthy();expect(after?.role).toBe('member');expect(after?.active).toBe(true);
 // The use is on record too, once, in the person's own name.
 const used=await AccessAudit.find({operation:'account.password-reset-used',status:'applied'}).lean();expect(used).toHaveLength(1);expect(used[0]).toMatchObject({actor:person.id,target:person.id,after:{passwordChanged:true,linkMadeBy:ownerId}});expect(JSON.stringify(await AccessAudit.find().lean())).not.toContain(token);
});

it('makes a link only for an owner, only for someone else, and only for an account that can sign in',async()=>{
 const member=signAccessToken({sub:person.id,email:person.email,role:'member',ver:0});
 expect((await issue(ownerId,member)).status).toBe(403);expect((await issue(person.id,member)).status).toBe(403);
 expect((await request(app).post(`/api/v1/auth/admins/${person.id}/password-reset`).send({})).status).toBe(401);
 expect((await issue(ownerId)).status).toBe(409);
 expect((await issue('not-an-id')).status).toBe(400);
 expect((await issue('0123456789abcdef01234567')).status).toBe(404);
 expect((await request(app).post(`/api/v1/auth/admins/${person.id}/password-reset`).auth(owner,{type:'bearer'}).send({password:newPassword})).status).toBe(400);
 await AdminUser.updateOne({_id:person.id},{$set:{active:false}});expect((await issue(person.id)).status).toBe(409);
 await AdminUser.updateOne({_id:person.id},{$set:{setupPending:true}});expect((await issue(person.id)).status).toBe(409);
 expect(await AdminUser.countDocuments({resetExpiresAt:{$exists:true}})).toBe(0);
 await AdminUser.updateOne({_id:person.id},{$set:{active:true,setupPending:false}});
 // An admin is not an owner.
 const admin=await AdminUser.create({name:'Admin',email:'admin@example.com',role:'admin',passwordHash:'unused'});
 expect((await issue(person.id,signAccessToken({sub:admin.id,email:admin.email,role:'admin',ver:0}))).status).toBe(403);
 // The shared legacy key acts for nobody in particular, so it cannot make one.
 const testEnv=env as {legacyAdminKey?:string};const prior=testEnv.legacyAdminKey;testEnv.legacyAdminKey='test-legacy-reset';
 try{expect((await request(app).post(`/api/v1/auth/admins/${person.id}/password-reset`).set('x-admin-key','test-legacy-reset').send({})).status).toBe(403);}finally{testEnv.legacyAdminKey=prior;}
 // An owner who signed out, was disabled or was demoted after signing in cannot make one either, though their token still reads "owner".
 await AdminUser.updateOne({_id:ownerId},{$inc:{tokenVersion:1}});expect([401,403]).toContain((await issue(person.id)).status);
 await AdminUser.updateOne({_id:ownerId},{$set:{tokenVersion:0,active:false}});expect([401,403]).toContain((await issue(person.id)).status);
 await AdminUser.updateOne({_id:ownerId},{$set:{active:true,role:'member'}});expect((await issue(person.id)).status).toBe(403);
 expect(await AdminUser.countDocuments({resetExpiresAt:{$exists:true}})).toBe(0);
 await AdminUser.updateOne({_id:ownerId},{$set:{role:'owner'}});expect((await issue(person.id)).status).toBe(201);
});

it('refuses a weak password, an expired link, a replaced link and a link for an account since disabled',async()=>{
 const first=linkToken((await issue(person.id)).body);
 expect((await use(first,'short')).status).toBe(400);
 // A link cut short, or pasted with a full stop after it, gets the same sentence as any other that does not work.
 for(const broken of ['z'.repeat(64),'0'.repeat(64),first+'.',first.slice(0,40),first.toUpperCase()]){const r=await use(broken);expect(r.status).toBe(400);expect(r.body.error).toMatch(/invalid or expired/);expect(r.body.details).toBeUndefined();}
 expect((await request(app).post('/api/v1/auth/password-reset').send({token:first,password:newPassword,role:'owner'})).status).toBe(400);
 const second=linkToken((await issue(person.id)).body);expect(second).not.toBe(first);
 expect((await use(first)).status).toBe(400);
 await AdminUser.updateOne({_id:person.id},{$set:{resetExpiresAt:new Date(Date.now()-1000)}});
 const expired=await use(second);expect(expired.status).toBe(400);expect(expired.body.error).toMatch(/invalid or expired/);
 const third=linkToken((await issue(person.id)).body);
 await AdminUser.updateOne({_id:person.id},{$set:{active:false}});expect((await use(third)).status).toBe(400);
 await AdminUser.updateOne({_id:person.id},{$set:{active:true}});
 expect((await login(oldPassword)).status).toBe(200);expect((await login(newPassword)).status).toBe(401);
});

it('withdraws a waiting link when an owner changes the access or the person changes their own password',async()=>{
 const patch=(body:object)=>request(app).patch(`/api/v1/auth/admins/${person.id}`).auth(owner,{type:'bearer'}).send(body);
 const waiting=()=>AdminUser.countDocuments({_id:person.id,$or:['resetTokenHash','resetExpiresAt','resetIssuedBy','resetIssuedById'].map(field=>({[field]:{$exists:true}}))});
 let token=linkToken((await issue(person.id)).body);expect(await waiting()).toBe(1);
 expect((await patch({active:false})).status).toBe(200);expect(await waiting()).toBe(0);
 expect((await patch({active:true})).status).toBe(200);expect((await use(token)).status).toBe(400);
 token=linkToken((await issue(person.id)).body);
 expect((await patch({role:'admin'})).status).toBe(200);expect(await waiting()).toBe(0);expect((await use(token)).status).toBe(400);
 token=linkToken((await issue(person.id)).body);
 const session=await login(oldPassword);
 expect((await request(app).post('/api/v1/auth/password').auth(session.body.token,{type:'bearer'}).send({currentPassword:oldPassword,password:'they-remembered-it-after-all-1'})).status).toBe(200);
 expect(await waiting()).toBe(0);expect((await use(token)).status).toBe(400);
 expect((await login('they-remembered-it-after-all-1')).status).toBe(200);
});

it('lets one owner make a link for another, who is still an owner afterwards',async()=>{
 const other=await AdminUser.create({name:'Second',email:'second@example.com',role:'owner',passwordHash:await hashPassword(oldPassword)});
 const token=linkToken((await issue(other.id)).body);expect((await use(token)).status).toBe(200);
 expect((await login(newPassword,'second@example.com')).body.admin.role).toBe('owner');
});

it('stops a link working once the owner who made it is disabled, demoted, or has a new password',async()=>{
 // Three owners: the first makes links for the second, and the third takes the first's access away.
 const second=await AdminUser.create({name:'Second',email:'second@example.com',role:'owner',passwordHash:await hashPassword(oldPassword)});
 const third=await AdminUser.create({name:'Third',email:'third@example.com',role:'owner',passwordHash:'unused'});
 const thirdToken=signAccessToken({sub:third.id,email:third.email,role:'owner',ver:0});
 const patchFirst=(body:object)=>request(app).patch(`/api/v1/auth/admins/${ownerId}`).auth(thirdToken,{type:'bearer'}).send(body);
 const made=()=>AdminUser.countDocuments({resetIssuedById:ownerId});
 const fresh=async()=>{const r=await issue(second.id,signAccessToken({sub:ownerId,email:'owner@example.com',role:'owner',ver:(await AdminUser.findById(ownerId))!.tokenVersion}));expect(r.status).toBe(201);expect(await made()).toBe(1);return linkToken(r.body);};
 let token=await fresh();
 expect((await patchFirst({active:false})).status).toBe(200);expect(await made()).toBe(0);expect((await use(token)).status).toBe(400);
 expect((await patchFirst({active:true})).status).toBe(200);expect((await use(token)).status).toBe(400);
 token=await fresh();
 expect((await patchFirst({role:'member'})).status).toBe(200);expect(await made()).toBe(0);expect((await use(token)).status).toBe(400);
 expect((await patchFirst({role:'owner'})).status).toBe(200);
 // The first owner changes their own password: links they made before it go.
 token=await fresh();
 const session=await login('the-owner-password-000','owner@example.com');
 expect((await request(app).post('/api/v1/auth/password').auth(session.body.token,{type:'bearer'}).send({currentPassword:'the-owner-password-000',password:'the-owner-password-111'})).status).toBe(200);
 expect(await made()).toBe(0);expect((await use(token)).status).toBe(400);
 // The first owner's password is reset by the third: links the first made before it go.
 token=await fresh();
 const forFirst=linkToken((await issue(ownerId,thirdToken)).body);expect((await use(forFirst,'the-owner-password-222')).status).toBe(200);
 expect(await made()).toBe(0);expect((await use(token)).status).toBe(400);
 // Even with the link still stored, it is refused while its maker cannot act as an owner, and works again only for a maker who can.
 token=await fresh();
 await AdminUser.updateOne({_id:ownerId},{$set:{active:false}});expect((await use(token)).status).toBe(400);
 await AdminUser.updateOne({_id:ownerId},{$set:{active:true,role:'admin'}});expect((await use(token)).status).toBe(400);
 await AdminUser.updateOne({_id:second.id},{$unset:{resetIssuedById:1}});await AdminUser.updateOne({_id:ownerId},{$set:{role:'owner'}});expect((await use(token)).status).toBe(400);
 expect((await login(oldPassword,'second@example.com')).status).toBe(200);
 await AdminUser.updateOne({_id:second.id},{$set:{resetIssuedById:ownerId}});expect((await use(token)).status).toBe(200);
 expect((await login(newPassword,'second@example.com')).status).toBe(200);
});

let server:Server;let oldOrigin:string|undefined;
beforeAll(async()=>{oldOrigin=process.env.GROWTH_API_ORIGIN;await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});const address=server.address();if(!address||typeof address==='string')throw Error('missing server');process.env.GROWTH_API_ORIGIN=`http://127.0.0.1:${address.port}`;});
afterAll(async()=>{if(oldOrigin===undefined)delete process.env.GROWTH_API_ORIGIN;else process.env.GROWTH_API_ORIGIN=oldOrigin;await new Promise<void>(resolve=>server.close(()=>resolve()));});
it('holds the reset page\'s request to this site, to JSON and to a small size, and reaches the real API',async()=>{
 const token=linkToken((await issue(person.id)).body);
 const make=(origin:string,body:string,type='application/json')=>new Request('http://localhost/api/account/reset',{method:'POST',headers:{origin,'content-type':type},body});
 const data=JSON.stringify({token,password:newPassword});
 expect((await resetProxy(make('https://foreign.example',data))).status).toBe(403);
 expect((await resetProxy(make('http://localhost',data,'text/plain'))).status).toBe(415);
 expect((await resetProxy(make('http://localhost','x'.repeat(4097)))).status).toBe(413);
 expect((await login(oldPassword)).status).toBe(200);
 const done=await resetProxy(make('http://localhost',data));expect(done.status).toBe(200);expect(done.headers.get('cache-control')).toBe('no-store');expect(await done.json()).toEqual({ok:true});
 expect((await login(newPassword)).status).toBe(200);
 const again=await resetProxy(make('http://localhost',data));expect(again.status).toBe(400);expect((await again.json()).error).toMatch(/invalid or expired/);
});
