import { reconcileDelivery } from './delivery.js';
import { checkProvider,credentialFingerprint } from './provider.js';
import { reply } from './reply.js';
import crypto from 'node:crypto';
import express,{Router} from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/AppError.js';
import { decrypt,safeEqual } from '../../lib/crypto.js';
import { authenticate,requireRole } from '../../middleware/auth.js';
import { config,configured,requireConfigured,active } from './config.js';
import { ingest,healthKey } from './ingest.js';
import { WhatsappMessage,WhatsappHealth } from './model.js';
export const whatsappWebhook=Router();
whatsappWebhook.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
whatsappWebhook.use(rateLimit({windowMs:60000,limit:600,skip:()=>env.isTest,standardHeaders:true,legacyHeaders:false}));
whatsappWebhook.get('/',async(req,res)=>{
 const c=requireConfigured();const q=z.object({'hub.mode':z.literal('subscribe'),'hub.verify_token':z.string().max(512),'hub.challenge':z.string().min(1).max(512)}).parse(req.query);
 if(!safeEqual(q['hub.verify_token'],c.verifyToken))throw AppError.forbidden('Verification failed.');
 await WhatsappHealth.updateOne({key:healthKey()},{$set:{verifiedAt:new Date()}},{upsert:true});
 res.type('text/plain').send(q['hub.challenge']);
});
whatsappWebhook.post('/',(req,_res,next)=>{
 try{requireConfigured();if(req.get('content-encoding')&&req.get('content-encoding')!=='identity')throw new AppError(415,'UNSUPPORTED_MEDIA_TYPE','Compressed webhooks are not accepted.');if(!req.is('application/json'))throw new AppError(415,'UNSUPPORTED_MEDIA_TYPE','Use application/json.');next();}catch(e){next(e);}
},express.raw({type:'application/json',limit:3*1024*1024,inflate:false}),async(req,res)=>{
 const c=requireConfigured(),sig=req.get('x-hub-signature-256');
 if(!Buffer.isBuffer(req.body)||!sig||!/^sha256=[a-f0-9]{64}$/.test(sig)||!safeEqual(sig.slice(7),crypto.createHmac('sha256',c.secret).update(req.body).digest('hex')))throw AppError.unauthorized('Signature verification failed.');
 let payload:unknown;try{payload=JSON.parse(req.body.toString('utf8'));}catch{throw AppError.badRequest('Invalid JSON.');}
 res.json({ok:true,...await ingest(payload)});
});
export const whatsappAdmin=Router();
whatsappAdmin.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
whatsappAdmin.use(authenticate,requireRole('owner'),(req,_res,next)=>{if(req.admin?.legacy)return next(AppError.forbidden('Use an individual owner account.'));next();});
whatsappAdmin.get('/status',async(_req,res)=>{
 const c=config(),h=await WhatsappHealth.findOne({key:healthKey()}).lean();
 res.json({enabled:c.enabled,configured:configured(c),sendEnabled:c.sendEnabled,published:c.published,credentialsPresent:!!c.accessToken,account:c.account,phone:c.phone,retentionDays:c.retentionDays,verifiedAt:h?.verifiedAt??null,lastEventAt:h?.lastEventAt??null,checkedAt:h?.checkedAt??null,providerOk:!!(h?.providerOk&&h.fingerprint===credentialFingerprint()&&h.checkedAt&&h.checkedAt.getTime()>Date.now()-86400000)});
});
const paging=z.object({page:z.coerce.number().int().min(1).max(10000).default(1)});
const conversationId=z.string().regex(/^[a-f0-9]{64}$/);
whatsappAdmin.get('/conversations',async(req,res)=>{
 const {page}=paging.parse(req.query);
 const items=await WhatsappMessage.aggregate([{$match:active()},{$sort:{occurredAt:-1,_id:-1}},{$group:{_id:'$conversation',peerCipher:{$first:'$peerCipher'},lastAt:{$first:'$occurredAt'},lastInboundAt:{$max:{$cond:[{$eq:['$direction','inbound']},'$occurredAt',null]}}}},{$sort:{lastAt:-1,_id:1}},{$skip:(page-1)*30},{$limit:31}]);
 res.json({items:items.slice(0,30).map(x=>({id:x._id,peer:decrypt(x.peerCipher),lastAt:x.lastAt,lastInboundAt:x.lastInboundAt})),hasMore:items.length>30,page});
});
export async function messageDto(m:InstanceType<typeof WhatsappMessage>){
 if(m.providerId){await reconcileDelivery(m.providerId);m=await WhatsappMessage.findById(m._id)??m;}
 const rank=m.deliveryRank??0;
 let state=m.state??'unknown',errorCode=m.errorCode??null;
 if(rank>=2){state=rank>=3?'read':'delivered';errorCode=null;}
 else if(m.deliveryFailedAt&&(!m.deliverySentAt||m.deliveryFailedAt>=m.deliverySentAt)){state='failed';errorCode=m.deliveryErrorCode??null;}
 else if(rank===1){state='sent';errorCode=null;}
 return {id:String(m._id),direction:m.direction,text:m.textCipher?decrypt(m.textCipher):null,type:m.type,state,errorCode,occurredAt:m.occurredAt};
}
whatsappAdmin.get('/conversations/:id/messages',async(req,res)=>{
 const id=conversationId.parse(req.params.id),{page}=paging.parse(req.query);
 const items=await WhatsappMessage.find({...active(),conversation:id}).sort({occurredAt:-1,_id:-1}).skip((page-1)*50).limit(51);
 res.json({items:await Promise.all(items.slice(0,50).map(messageDto)),hasMore:items.length>50,page});
});

whatsappAdmin.post('/check',async(_req,res)=>{res.json(await checkProvider());});
whatsappAdmin.post('/conversations/:id/replies',async(req,res)=>{
 const id=conversationId.parse(req.params.id);
 const item=await reply(id,req.body,req.admin!.id,req.admin!.tokenVersion!);
 res.json({item:await messageDto(item)});
});
