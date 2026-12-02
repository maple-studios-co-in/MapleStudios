import { projectReceipt } from './delivery.js';
import { z } from 'zod';
import { encrypt,hmac } from '../../lib/crypto.js';
import { AppError } from '../../lib/AppError.js';
import { config } from './config.js';
import { WhatsappMessage,WhatsappReceipt,WhatsappHealth } from './model.js';
const str=z.string().min(1).max(512);
const envelope=z.object({object:z.literal('whatsapp_business_account'),entry:z.array(z.object({id:str,changes:z.array(z.object({field:str,value:z.unknown()})).min(1).max(1000)})).min(1).max(1000)});
const valueSchema=z.object({messaging_product:z.literal('whatsapp'),metadata:z.object({phone_number_id:str}),messages:z.array(z.unknown()).max(1000).optional(),statuses:z.array(z.unknown()).max(1000).optional()});
const messageSchema=z.object({id:str,from:z.string().regex(/^\d{5,20}$/).optional(),from_user_id:str.optional(),timestamp:z.string().regex(/^\d{1,12}$/),type:z.string().min(1).max(50),text:z.object({body:z.string().min(1).max(4096)}).optional()});
const statusSchema=z.object({id:str,status:z.enum(['sent','delivered','read','failed','deleted']),timestamp:z.string().regex(/^\d{1,12}$/),errors:z.array(z.object({code:z.number().int()})).max(20).optional()});
export const healthKey=()=>{const c=config();return `${c.account}:${c.phone}`;};
function time(s:string){const ms=Number(s)*1000;if(ms<=0||ms>Date.now()+300000)throw AppError.badRequest('Invalid event timestamp.');return new Date(Math.min(ms,Date.now()));}
export async function ingest(payload:unknown){
 const e=envelope.parse(payload),c=config();let count=0;
 // Validate every relevant event before any write. Database interruptions are
 // still safe: each independent insert is idempotent on redelivery.
 const pending:Array<()=>Promise<unknown>>=[];
 for(const entry of e.entry){
  if(entry.id!==c.account)continue;
  for(const change of entry.changes){
   if(change.field!=='messages')continue;
   const value=valueSchema.parse(change.value);if(value.metadata.phone_number_id!==c.phone)continue;
   if(!(value.messages?.length||value.statuses?.length))throw AppError.badRequest('No supported message events.');
   for(const raw of value.messages??[]){
    if(++count>1000)throw AppError.badRequest('Too many updates.');
    const m=messageSchema.parse(raw),peer=m.from_user_id??m.from;
    if(!peer||m.type==='text'&&!m.text)throw AppError.badRequest('Incomplete message.');
    const occurredAt=time(m.timestamp),expiresAt=new Date(occurredAt.getTime()+c.retentionDays*86400000);
    if(expiresAt.getTime()<=Date.now())continue;
    const peerType=m.from_user_id?'bsuid':'phone';
    const conversation=hmac(`${c.account}:${c.phone}:${peerType}:${peer}`,64);
    const eventKey=hmac(`${c.account}:${c.phone}:in:${m.id}`,64);
    const data={account:c.account,phone:c.phone,eventKey,conversation,peerCipher:encrypt(peer),peerType,phoneAliasCipher:m.from_user_id&&m.from?encrypt(m.from):undefined,textCipher:m.type==='text'?encrypt(m.text!.body):undefined,type:m.type,direction:'inbound',providerId:m.id,occurredAt,expiresAt,state:'received'};
    pending.push(()=>WhatsappMessage.updateOne({eventKey},{$setOnInsert:data},{upsert:true}).exec());
   }
   for(const raw of value.statuses??[]){
    if(++count>1000)throw AppError.badRequest('Too many updates.');
    const s=statusSchema.parse(raw),occurredAt=time(s.timestamp),expiresAt=new Date(occurredAt.getTime()+c.retentionDays*86400000);
    if(expiresAt.getTime()<=Date.now())continue;
    const eventKey=hmac(`${c.account}:${c.phone}:status:${s.id}:${s.status}:${s.timestamp}`,64);
    const receipt={eventKey,account:c.account,phone:c.phone,providerId:s.id,state:s.status,errorCode:s.errors?.[0]?.code.toString(),occurredAt,expiresAt};
    pending.push(async()=>{await WhatsappReceipt.updateOne({eventKey},{$setOnInsert:receipt},{upsert:true});await projectReceipt(receipt);});
   }
  }
 }
 try{
  for(const write of pending){try{await write();}catch(error){if((error as {code?:number}).code!==11000)throw error;}}
  if(pending.length)await WhatsappHealth.updateOne({key:healthKey()},{$set:{lastEventAt:new Date()}},{upsert:true});
 }catch{throw AppError.unavailable('WhatsApp event storage is temporarily unavailable.');}
 return {accepted:pending.length};
}
