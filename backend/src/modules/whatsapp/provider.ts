import { AppError } from '../../lib/AppError.js';
import { hmac } from '../../lib/crypto.js';
import { config,requireConfigured } from './config.js';
import { healthKey } from './ingest.js';
import { WhatsappHealth } from './model.js';
export const credentialFingerprint=()=>{const c=config();return hmac(`${c.account}:${c.phone}:${c.accessToken}:${c.secret}`,64);};
export async function providerRequest(path:string,body?:unknown){
 const c=config();
 if(!c.accessToken)throw AppError.unavailable('WhatsApp credentials are missing.');
 const response=await fetch(`https://graph.facebook.com/${c.version}/${path}`,{method:body?'POST':'GET',headers:{authorization:`Bearer ${c.accessToken}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});
 const reader=response.body?.getReader();const chunks:Uint8Array[]=[];let size=0;
 if(!reader)throw new Error('Empty provider response');
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>128*1024){await reader.cancel();throw new Error('Provider response too large');}chunks.push(value);}}finally{reader.releaseLock();}
 const data:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 return {ok:response.ok,status:response.status,data};
}
export async function checkProvider(){
 const c=requireConfigured();let ok=false;
 try{
  const r=await providerRequest(`${c.account}/phone_numbers?fields=id,display_phone_number&limit=100`);
  const data=r.data as {data?:Array<{id?:string}>};
  ok=r.ok&&Array.isArray(data.data)&&data.data.some(p=>p.id===c.phone);
 }catch{ /* Never disclose provider response or credentials. */ }
 await WhatsappHealth.updateOne({key:healthKey()},{$set:{providerOk:ok,checkedAt:new Date(),fingerprint:ok?credentialFingerprint():null}},{upsert:true});
 if(!ok)throw new AppError(502,'PROVIDER_CHECK_FAILED','Unable to verify the configured WhatsApp account and phone.');
 return {ok:true,checkedAt:new Date()};
}
