import crypto from 'node:crypto';
import request from 'supertest';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {signAccessToken} from '../middleware/auth.js';
import {WhatsappMessage,WhatsappReceipt} from '../modules/whatsapp/model.js';
const app=createApp(),base='/api/v1/admin/whatsapp',hook='/api/v1/webhooks/whatsapp',secret='test-whatsapp-app-secret';let token:string,conversation:string;
const api=(path:string,data:unknown={})=>request(app).post(base+path).auth(token,{type:'bearer'}).send(data);
const inbound=async(extra={})=>{const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{id:'111',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'222'},messages:[{id:'in1',from_user_id:'US.123',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'hello'},...extra}]}}]}]});return request(app).post(hook).type('json').set('x-hub-signature-256','sha256='+crypto.createHmac('sha256',secret).update(raw).digest('hex')).send(raw);};
beforeEach(async()=>{
 for(const [k,v] of Object.entries({WHATSAPP_ENABLED:'true',WHATSAPP_SEND_ENABLED:'true',WHATSAPP_PUBLISHED:'true',WHATSAPP_APP_SECRET:secret,WHATSAPP_VERIFY_TOKEN:'v'.repeat(32),WHATSAPP_ACCESS_TOKEN:'test-provider-token',WHATSAPP_PHONE_NUMBER_ID:'222',WHATSAPP_BUSINESS_ACCOUNT_ID:'111'}))vi.stubEnv(k,v);
 const u=await AdminUser.create({name:'Owner',email:'owner@example.com',role:'owner',passwordHash:'unused'});token=signAccessToken({sub:u.id,email:u.email,role:'owner',ver:0});
 await inbound();const list=await request(app).get(base+'/conversations').auth(token,{type:'bearer'});conversation=list.body.items[0].id;
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({data:[{id:'222',display_phone_number:'+919211079534'}]}),{status:200})));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});
const reply=(key=crypto.randomUUID(),text='Hello back')=>api('/conversations/'+conversation+'/replies',{text,idempotencyKey:key});
it('provider health checks identity without sending and fails closed on wrong phone',async()=>{
 expect((await api('/check')).status).toBe(200);
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({data:[{id:'wrong'}]}),{status:200})));
 expect((await api('/check')).status).toBe(502);
 const status=await request(app).get(base+'/status').auth(token,{type:'bearer'});expect(status.body.providerOk).toBe(false);expect(JSON.stringify(status.body)).not.toContain('test-provider-token');
});
it('sends once across concurrent retries and rejects reusing a key for different text',async()=>{
 await api('/check');let sends=0;
 vi.stubGlobal('fetch',vi.fn(async(url,options)=>{expect(String(url)).toBe('https://graph.facebook.com/v27.0/222/messages');const data=JSON.parse(String(options?.body));expect(data.recipient).toBe('US.123');expect(data.to).toBeUndefined();expect(data.text.preview_url).toBe(false);sends++;return new Response(JSON.stringify({messages:[{id:'out1'}]}),{status:200});}));
 const key=crypto.randomUUID();const results=await Promise.all([reply(key),reply(key)]);expect(results.map(r=>r.status)).toEqual([200,200]);expect(sends).toBe(1);expect(await WhatsappMessage.countDocuments({direction:'outbound'})).toBe(1);
 expect((await reply(key)).body.item.state).toBe('accepted');expect(sends).toBe(1);expect((await reply(key,'Changed')).status).toBe(409);
});
it('blocks expired windows, disabled sends, missing health and revoked owners',async()=>{
 expect((await reply()).status).toBe(503);await api('/check');
 vi.stubEnv('WHATSAPP_SEND_ENABLED','false');expect((await reply()).status).toBe(503);vi.stubEnv('WHATSAPP_SEND_ENABLED','true');
 await WhatsappMessage.updateMany({direction:'inbound'},{$set:{occurredAt:new Date(Date.now()-86400001)}});expect((await reply()).status).toBe(409);
 await AdminUser.updateOne({email:'owner@example.com'},{$inc:{tokenVersion:1}});expect((await reply()).status).toBe(401);
});
it('records unknown send results without retrying and redacts provider failures',async()=>{
 await api('/check');let sends=0;vi.stubGlobal('fetch',vi.fn(async()=>{sends++;throw new Error('timeout secret');}));
 const key=crypto.randomUUID();const first=await reply(key);expect(first.status).toBe(200);expect(first.body.item.state).toBe('unknown');expect((await reply(key)).body.item.state).toBe('unknown');expect(sends).toBe(1);
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({error:{code:131047,message:'private-provider-value'}}),{status:400})));
 const failed=await reply();expect(failed.body.item.state).toBe('failed');expect(failed.body.item.errorCode).toBe('131047');expect(JSON.stringify(failed.body)).not.toContain('private-provider-value');
});
it('reconciles early and out-of-order delivery receipts without regressing read',async()=>{
 await api('/check');
 await WhatsappReceipt.create({eventKey:'early',account:'111',phone:'222',providerId:'out1',state:'read',occurredAt:new Date(),expiresAt:new Date(Date.now()+86400000)});
 await WhatsappReceipt.create({eventKey:'later',account:'111',phone:'222',providerId:'out1',state:'sent',occurredAt:new Date(Date.now()+100),expiresAt:new Date(Date.now()+86400000)});
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({messages:[{id:'out1'}]}),{status:200})));
 expect((await reply()).body.item.state).toBe('read');
});
it('returns durable unknown when the provider result cannot be saved',async()=>{
 await api('/check');let sends=0;
 vi.stubGlobal('fetch',vi.fn(async()=>{sends++;vi.spyOn(WhatsappMessage.prototype,'save').mockRejectedValueOnce(new Error('write unavailable'));return new Response(JSON.stringify({messages:[{id:'out1'}]}),{status:200});}));
 const key=crypto.randomUUID();const response=await reply(key);expect(response.body.item.state).toBe('unknown');expect((await WhatsappMessage.findOne({direction:'outbound'}))?.state).toBe('unknown');
 expect((await reply(key)).body.item.state).toBe('unknown');expect(sends).toBe(1);
});
it('keeps confirmed read status after shorter-lived receipts expire',async()=>{
 await api('/check');vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({messages:[{id:'out1'}]}),{status:200})));
 await reply();
 const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{id:'111',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'222'},statuses:[{id:'out1',status:'read',timestamp:String(Math.floor(Date.now()/1000))}]}}]}]});
 expect((await request(app).post(hook).type('json').set('x-hub-signature-256','sha256='+crypto.createHmac('sha256',secret).update(raw).digest('hex')).send(raw)).status).toBe(200);
 await WhatsappReceipt.updateMany({},{$set:{expiresAt:new Date(0)}});
 const result=await request(app).get(base+'/conversations/'+conversation+'/messages').auth(token,{type:'bearer'});
 expect(result.body.items.find((m:{direction:string})=>m.direction==='outbound').state).toBe('read');
});

it.each(['revoked','suspended','setup','demoted'])('cancels before provider dispatch when the owner is %s after intent persistence',async(reason)=>{
 await api('/check');let sends=0;
 vi.stubGlobal('fetch',vi.fn(async()=>{sends++;return new Response(JSON.stringify({messages:[{id:'must-not-send'}]}),{status:200});}));
 const create=WhatsappMessage.create.bind(WhatsappMessage);
 vi.spyOn(WhatsappMessage,'create').mockImplementationOnce((async(...args:unknown[])=>{
  const item=await (create as (...args:unknown[])=>Promise<unknown>)(...args);
  const update=reason==='revoked'?{$inc:{tokenVersion:1}}:{$set:reason==='suspended'?{active:false}:reason==='setup'?{setupPending:true}:{role:'admin'}};
  await AdminUser.updateOne({email:'owner@example.com'},update);
  return item;
 }) as typeof WhatsappMessage.create);
 const result=await reply();expect(result.status).toBe(403);expect(sends).toBe(0);
 const stored=await WhatsappMessage.findOne({direction:'outbound'});expect(stored?.state).toBe('cancelled');expect(stored?.providerId).toBeUndefined();
});

it.each([{status:408,error:{code:1}},{status:400,error:{code:2,is_transient:true}}])('retains unknown for ambiguous provider response $status',async({status,error})=>{
 await api('/check');let sends=0;
 vi.stubGlobal('fetch',vi.fn(async()=>{sends++;return new Response(JSON.stringify({error}),{status});}));
 const key=crypto.randomUUID();
 expect((await reply(key)).body.item.state).toBe('unknown');
 expect((await reply(key)).body.item.state).toBe('unknown');
 expect(sends).toBe(1);
});
