import { AdminUser } from '../auth/admin.model.js';
import { z } from 'zod';
import { AppError } from '../../lib/AppError.js';
import { decrypt,encrypt,hmac } from '../../lib/crypto.js';
import { active,requireConfigured } from './config.js';
import { healthKey } from './ingest.js';
import { WhatsappHealth,WhatsappMessage } from './model.js';
import { providerRequest,credentialFingerprint } from './provider.js';
const input=z.object({text:z.string().trim().min(1).max(4096),idempotencyKey:z.string().uuid()}).strict();
export async function reply(conversation:string,body:unknown,actor:string,tokenVersion:number){
 const data=input.parse(body),c=requireConfigured();
 if(!c.sendEnabled||!c.published||!c.accessToken)throw AppError.unavailable('WhatsApp replies are not enabled.');
 const health=await WhatsappHealth.findOne({key:healthKey(),providerOk:true,fingerprint:credentialFingerprint(),checkedAt:{$gt:new Date(Date.now()-86400000)}});
 if(!health)throw AppError.unavailable('Check the provider connection before sending.');
 const eventKey=hmac(`${c.account}:${c.phone}:out:${data.idempotencyKey}`,64),requestHash=hmac(`${conversation}:${data.text}`,64);
 const previous=await WhatsappMessage.findOne({...active(),eventKey});
 if(previous){if(previous.requestHash!==requestHash)throw AppError.conflict('This send key belongs to another reply.');return previous;}
 const inbound=await WhatsappMessage.findOne({...active(),conversation,direction:'inbound'}).sort({occurredAt:-1});
 if(!inbound||inbound.occurredAt.getTime()>Date.now()||inbound.occurredAt.getTime()<=Date.now()-86400000)throw AppError.conflict('The 24-hour reply window has closed.');
 let item;
 try{
  // Durable unknown state precedes the external side effect. An interrupted
  // request must never be automatically resent, even after a process restart.
  item=await WhatsappMessage.create({account:c.account,phone:c.phone,eventKey,conversation,peerCipher:inbound.peerCipher,peerType:inbound.peerType,textCipher:encrypt(data.text),type:'text',direction:'outbound',occurredAt:new Date(),expiresAt:new Date(Date.now()+c.retentionDays*86400000),state:'unknown',actor,idempotencyKey:data.idempotencyKey,requestHash});
 }catch(error){
  if((error as {code?:number}).code!==11000)throw AppError.unavailable('Unable to record reply.');
  const existing=await WhatsappMessage.findOne({...active(),eventKey});
  if(!existing||existing.requestHash!==requestHash)throw AppError.conflict('This send key belongs to another reply.');
  return existing;
 }
 // A session can be revoked while the provider check or intent write is in flight.
 // Recheck the stored account immediately before the external side effect.
 const authorized=await AdminUser.exists({_id:actor,role:'owner',active:{$ne:false},setupPending:{$ne:true},tokenVersion});
 if(!authorized){
  item.state='cancelled';item.errorCode='ACCESS_REVOKED';
  await item.save();
  throw AppError.forbidden('Your access changed before this reply was sent.');
 }
 try{
  const peer=decrypt(inbound.peerCipher);
  const r=await providerRequest(`${c.phone}/messages`,{messaging_product:'whatsapp',recipient_type:'individual',...(inbound.peerType==='bsuid'?{recipient:peer}:{to:peer}),type:'text',text:{body:data.text,preview_url:false}});
  const response=r.data as {messages?:Array<{id?:unknown}>;error?:{code?:unknown;is_transient?:unknown}};
  const providerId=response.messages?.[0]?.id;
  if(r.ok&&typeof providerId==='string'&&providerId.length>0&&providerId.length<=512){item.state='accepted';item.providerId=providerId;}
  else if(r.status>=400&&r.status<500&&r.status!==408&&response.error?.is_transient!==true&&typeof response.error?.code==='number'){item.state='failed';item.errorCode=String(response.error.code);}
  await item.save();
 }catch{ /* The persisted unknown state requires operator reconciliation. */ }
 const persisted=await WhatsappMessage.findById(item._id).catch(()=>null);
 if(!persisted)throw AppError.unavailable('Unable to confirm the saved reply state. Retry the same send key.');
 return persisted;
}
