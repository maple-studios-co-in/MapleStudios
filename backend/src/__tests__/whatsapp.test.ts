import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { signAccessToken } from '../middleware/auth.js';
import { env } from '../config/env.js';
const app=createApp(),hook='/api/v1/webhooks/whatsapp',admin='/api/v1/admin/whatsapp',secret='test-whatsapp-app-secret',verify='test-verification-string-32-characters';
const tokens:Record<string,string>={};
const msg=(id='msg-1',extra={})=>({id,from:'919999999999',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Private hello'},...extra});
const fixture=(messages:unknown[]=[msg()])=>({object:'whatsapp_business_account',entry:[{id:'1464492421801425',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'1495089777018666'},messages}}]}]});
const post=(payload:unknown,signature?:string)=>{const raw=typeof payload==='string'?payload:JSON.stringify(payload);return request(app).post(hook).type('json').set('X-Hub-Signature-256',signature??'sha256='+crypto.createHmac('sha256',secret).update(raw).digest('hex')).send(raw);};
const get=(path:string,role='owner')=>request(app).get(admin+path).auth(tokens[role],{type:'bearer'});
beforeEach(async()=>{
 for(const [k,v] of Object.entries({WHATSAPP_ENABLED:'true',WHATSAPP_APP_SECRET:secret,WHATSAPP_VERIFY_TOKEN:verify,WHATSAPP_PHONE_NUMBER_ID:'1495089777018666',WHATSAPP_BUSINESS_ACCOUNT_ID:'1464492421801425',WHATSAPP_RETENTION_DAYS:'30'}))vi.stubEnv(k,v);
 for(const role of ['owner','admin','member'] as const){const u=await AdminUser.create({email:role+'@example.com',name:role,role,passwordHash:'unused'});tokens[role]=signAccessToken({sub:u.id,email:u.email,role,ver:0});}
});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
it('validates challenge and fails closed',async()=>{
 expect((await request(app).get(hook).query({'hub.mode':'subscribe','hub.verify_token':verify,'hub.challenge':'12345'})).text).toBe('12345');
 expect((await request(app).get(hook).query({'hub.mode':'subscribe','hub.verify_token':'bad','hub.challenge':'12345'})).status).toBe(403);
 expect((await request(app).get(hook).query({'hub.mode':'subscribe','hub.verify_token':verify,'hub.challenge':['x','y']})).status).toBe(400);
 vi.stubEnv('WHATSAPP_ENABLED','false');expect((await post(fixture())).status).toBe(503);
 vi.stubEnv('WHATSAPP_ENABLED','true');vi.stubEnv('WHATSAPP_APP_SECRET','');expect((await post(fixture())).status).toBe(503);
});
it('authenticates raw bytes and bounds input',async()=>{
 expect((await post(JSON.stringify(fixture(),null,2))).status).toBe(200);
 expect((await post(fixture(),'sha256='+'0'.repeat(64))).status).toBe(401);
 expect((await request(app).post(hook).type('json').send(fixture())).status).toBe(401);
 expect((await post('{bad')).status).toBe(400);
 expect((await request(app).post(hook).type('json').set('content-encoding','gzip').send('bad')).status).toBe(415);
 expect((await post(' '.repeat(3*1024*1024+1))).status).toBe(413);
});
it('deduplicates encrypted messages and enforces individual owner access',async()=>{
 expect((await post(fixture())).status).toBe(200);expect((await post(fixture())).status).toBe(200);
 const list=await get('/conversations');expect(list.status).toBe(200);expect(list.body.items).toHaveLength(1);
 const messages=await get('/conversations/'+list.body.items[0].id+'/messages');expect(messages.body.items).toHaveLength(1);expect(messages.body.items[0].text).toBe('Private hello');
 const raw=await mongoose.connection.collection('whatsappmessages').find({}).toArray();expect(raw).toHaveLength(1);expect(JSON.stringify(raw)).not.toContain('Private hello');expect(JSON.stringify(raw)).not.toContain('919999999999');
 expect((await request(app).get(admin+'/conversations')).status).toBe(401);
 for(const role of ['admin','member'])expect((await get('/conversations',role)).status).toBe(403);
 const legacy=env as {legacyAdminKey?:string};const old=legacy.legacyAdminKey;legacy.legacyAdminKey='test-key';try{expect((await request(app).get(admin+'/status').set('x-admin-key','test-key')).status).toBe(403);}finally{legacy.legacyAdminKey=old;}
 await AdminUser.updateOne({email:'owner@example.com'},{$inc:{tokenVersion:1}});expect((await get('/conversations')).status).toBe(401);
});
it('ignores valid events for another account or phone without activity',async()=>{
 const wrong=fixture();wrong.entry[0].id='other';expect((await post(wrong)).status).toBe(200);
 const wrongPhone=fixture();wrongPhone.entry[0].changes[0].value.metadata.phone_number_id='other';expect((await post(wrongPhone)).status).toBe(200);
 expect((await get('/conversations')).body.items).toEqual([]);expect((await get('/status')).body.lastEventAt).toBeNull();
});
it('rejects malformed envelopes and accepts BSUID-only unsupported-media markers',async()=>{
 expect((await post({object:'whatsapp_business_account',entry:'bad'})).status).toBe(400);
 expect((await post(fixture([msg('bsuid',{from:undefined,from_user_id:'US.123456',type:'image',text:undefined})]))).status).toBe(200);
 const list=await get('/conversations');expect(list.body.items).toHaveLength(1);expect(list.body.items[0].peer).toBe('US.123456');
 const messages=await get('/conversations/'+list.body.items[0].id+'/messages');expect(messages.body.items[0].type).toBe('image');expect(messages.body.items[0].text).toBeNull();
});
it('hides expired data and refuses future timestamps',async()=>{
 await post(fixture());const list=await get('/conversations');
 await mongoose.connection.collection('whatsappmessages').updateMany({},{$set:{expiresAt:new Date(0)}});
 expect((await get('/conversations/'+list.body.items[0].id+'/messages')).body.items).toEqual([]);expect((await get('/conversations')).body.items).toEqual([]);
 expect((await post(fixture([msg('future',{timestamp:String(Math.floor(Date.now()/1000)+86400)})]))).status).toBe(400);
});
it('retries partial persistence without duplicate messages',async()=>{
 const model=mongoose.models.WhatsappMessage;expect(model).toBeDefined();const original=model.updateOne.bind(model);let count=0;
 vi.spyOn(model,'updateOne').mockImplementation(((...args:Parameters<typeof model.updateOne>)=>{if(++count===2)throw new Error('DB unavailable');return original(...args);}) as typeof model.updateOne);
 const payload=fixture([msg('a'),msg('b')]);expect((await post(payload)).status).toBe(503);vi.restoreAllMocks();expect((await post(payload)).status).toBe(200);
 const list=await get('/conversations');expect((await get('/conversations/'+list.body.items[0].id+'/messages')).body.items).toHaveLength(2);
});
it('rejects empty text and malformed in-scope envelopes without poisoning the inbox',async()=>{
 expect((await post(fixture([msg('empty',{text:{body:''}})]))).status).toBe(400);
 expect((await get('/conversations')).body.items).toEqual([]);
 expect((await post({object:'whatsapp_business_account',entry:[]})).status).toBe(400);
 expect((await post({object:'whatsapp_business_account',entry:[{id:'1464492421801425',changes:[]}]})).status).toBe(400);
 expect((await post({object:'whatsapp_business_account',entry:[{id:'1464492421801425',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'1495089777018666'}}}]}]})).status).toBe(400);
});
it('retains an encrypted phone alias alongside the preferred BSUID',async()=>{
 await post(fixture([msg('both',{from_user_id:'US.123456'})]));
 const raw=await mongoose.connection.collection('whatsappmessages').findOne({});
 expect(raw?.phoneAliasCipher).toEqual(expect.any(String));expect(JSON.stringify(raw)).not.toContain('919999999999');
 const {decrypt}=await import('../lib/crypto.js');expect(decrypt(raw!.phoneAliasCipher)).toBe('919999999999');
 expect((await get('/conversations')).body.items[0].peer).toBe('US.123456');
});

it('denies all owner endpoints after account suspension or setup reset',async()=>{
 const id='a'.repeat(64);
 const endpoints:[string,string][]=[['get','/status'],['get','/conversations'],['get',`/conversations/${id}/messages`],['post','/check'],['post',`/conversations/${id}/replies`]];
 for(const update of [{setupPending:true},{setupPending:false,active:false}]){
  await AdminUser.updateOne({email:'owner@example.com'},{$set:update});
  for(const [method,path] of endpoints){
   const call=method==='get'?request(app).get(admin+path):request(app).post(admin+path).send({text:'Must not send',idempotencyKey:crypto.randomUUID()});
   expect([401,403],method+' '+path).toContain((await call.auth(tokens.owner,{type:'bearer'})).status);
  }
 }
});
