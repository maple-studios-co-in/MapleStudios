import {createHash, randomBytes, randomUUID} from 'node:crypto';
import type {Request} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {encrypt, decrypt} from '../../lib/crypto.js';
import {AdminUser} from '../auth/admin.model.js';
import {ownerSettings} from './studio-settings.js';
import {db, withWrite} from './storage.js';
import {readStudio} from './studio.js';
import {revision} from './workflow.js';

type Config = {_id:string; revision:number; clientId:string; secretEnc?:string};
type Connection = {_id:string; actor:string; configRevision:number; accessEnc:string; refreshEnc:string; expiresAt:number; accountId?:string; authorizationId?:string; refreshLock?:string; refreshUntil?:number};
type State = {_id:string; actor:string; configRevision:number; verifierEnc:string; expiresAt:number; authorizationId:string};
type Handoff = {_id:string; projectId:string; itemId:string; url:string; version:number};
const configs=()=>db().collection<Config>('content_studio_settings');
const connections=()=>db().collection<Connection>('content_studio_settings');
const states=()=>db().collection<State>('content_studio_settings');
export const figmaRedirectUri='https://maplestudios.ai/admin/content/connectors/figma';
export const figmaScopes=['file_metadata:read'];
const connectionKey=(actor:string)=>'figma-user:'+actor;
const stateKey=(state:string)=>'figma-oauth:'+createHash('sha256').update(state).digest('hex');
const config=async():Promise<Config>=>await configs().findOne({_id:'figma-connectors'})??{_id:'figma-connectors',revision:0,clientId:''};

// A personal connection is available without content/generation grants. Every
// operation still requires a current individual account; tokens grant no Maple access.
async function actor(req:Request){
 const a=req.admin;
 if(!a||a.legacy||!/^[a-f0-9]{24}$/i.test(a.id))throw AppError.forbidden('Sign in with your individual account.');
 const current=await AdminUser.findById(a.id);
 if(!current||current.active===false||current.setupPending||(a.tokenVersion!==undefined&&a.tokenVersion!==current.tokenVersion))throw AppError.forbidden('Your session is no longer active.');
 return a.id;
}
export async function figmaStatus(req:Request){
 const who=await actor(req),c=await config();
 const row=await connections().findOne({_id:connectionKey(who),configRevision:c.revision});
 let manage=false;try{await ownerSettings(req);manage=true;}catch{/* Developer app configuration stays owner-only. */}
 return {revision:c.revision,manage,configured:!!(c.clientId&&c.secretEnc),connected:!!(row?.accessEnc&&row.refreshEnc),redirectUri:figmaRedirectUri,scopes:figmaScopes,...(row?.accessEnc&&row.accountId?{accountId:row.accountId}:{}),...(manage?{clientId:c.clientId}:{})};
}
export async function saveFigmaConfig(req:Request,value:unknown){
 await ownerSettings(req);
 const input=z.object({revision,clientId:z.string().trim().max(160),clientSecret:z.string().trim().min(8).max(512).optional(),clearSecret:z.boolean().optional()}).strict().parse(value);
 if(input.clientSecret&&input.clearSecret)throw AppError.badRequest('Replace or clear the Figma secret, not both.');
 return withWrite(async()=>{
  const old=await config();if(old.revision!==input.revision)throw AppError.conflict('Figma settings changed. Reload first.');
  const secret=input.clearSecret?undefined:input.clientSecret?encrypt(input.clientSecret):old.secretEnc;
  const next:Config={_id:old._id,revision:old.revision+1,clientId:input.clientId,...(secret?{secretEnc:secret}:{})};
  await ownerSettings(req);
  try{if(old.revision===0)await configs().insertOne(next);else if(!(await configs().replaceOne({_id:old._id,revision:old.revision},next)).modifiedCount)throw AppError.conflict('Figma settings changed. Reload first.');}
  catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('Figma settings changed. Reload first.');throw e;}
  return {saved:true,revision:next.revision};
 });
}
export async function beginFigma(req:Request){
 const who=await actor(req),c=await config();if(!c.clientId||!c.secretEnc)throw AppError.conflict('An owner must configure the Figma developer app first.');
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url'),authorizationId=randomUUID();
 await withWrite(async()=>{
  await actor(req);if((await config()).revision!==c.revision)throw AppError.conflict('Figma settings changed. Retry.');
  await states().deleteMany({actor:who,_id:{$regex:'^figma-oauth:'}});
  await states().insertOne({_id:stateKey(state),actor:who,configRevision:c.revision,verifierEnc:encrypt(verifier),expiresAt:Date.now()+600000,authorizationId});
  await connections().replaceOne({_id:connectionKey(who)},{actor:who,configRevision:c.revision,accessEnc:'',refreshEnc:'',expiresAt:0,authorizationId},{upsert:true});
 });
 const url=new URL('https://www.figma.com/oauth');
 url.search=new URLSearchParams({client_id:c.clientId,redirect_uri:figmaRedirectUri,scope:figmaScopes.join(' '),state,response_type:'code',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
 return {url:url.href};
}
async function boundedJSON(response:Response){
 const reader=response.body?.getReader();if(!reader)throw AppError.unavailable('Figma returned no response.');
 let bytes=0,text='';const decoder=new TextDecoder();
 try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>256*1024){await reader.cancel();throw AppError.unavailable('Figma returned an oversized response.');}text+=decoder.decode(next.value,{stream:true});}}finally{reader.releaseLock();}
 if(!response.ok){
  if([401,403,404].includes(response.status))throw AppError.unavailable('Your Figma account could not access this resource. Check file sharing and reconnect if needed.');
  if(response.status===429)throw AppError.unavailable('Figma rate limit reached. Please retry later.');
  throw AppError.unavailable('Figma could not complete this request.');
 }
 try{return JSON.parse(text+decoder.decode()) as unknown;}catch{throw AppError.unavailable('Figma returned an invalid response.');}
}
const tokenSchema=z.object({access_token:z.string().min(1).max(16000),refresh_token:z.string().min(1).max(16000).optional(),expires_in:z.number().positive().max(31536000),user_id_string:z.string().max(160).optional(),scope:z.string().optional()});
async function tokenRequest(c:Config,body:Record<string,string>){
 if(!c.clientId||!c.secretEnc)throw AppError.conflict('Configure the Figma developer app first.');
 // The May 2025 API changelog supersedes the old /oauth/refresh example.
 const response=await fetch('https://api.figma.com/v1/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Basic '+Buffer.from(c.clientId+':'+decrypt(c.secretEnc)).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body)});
 return tokenSchema.parse(await boundedJSON(response));
}
export async function completeFigma(req:Request,value:unknown){
 const who=await actor(req),input=z.object({state:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:z.string().min(1).max(4000)}).strict().parse(value);
 return withWrite(async()=>{
  const key=stateKey(input.state),state=await states().findOne({_id:key,actor:who});
  if(!state||state.expiresAt<Date.now())throw AppError.conflict('This Figma connection request expired. Start again.');
  const c=await config();if(c.revision!==state.configRevision)throw AppError.conflict('Figma settings changed. Start again.');
  if(!(await states().deleteOne({_id:key,actor:who})).deletedCount)throw AppError.conflict('This Figma connection request was already used.');
  const token=await tokenRequest(c,{grant_type:'authorization_code',code:input.code,redirect_uri:figmaRedirectUri,code_verifier:decrypt(state.verifierEnc)});
  if(!token.refresh_token)throw AppError.unavailable('Figma did not return a refresh token. Reconnect.');
  if(token.scope&&!token.scope.split(/[ ,]+/).includes('file_metadata:read'))throw AppError.conflict('Figma did not grant file metadata access. Reconnect with the requested permission.');
  await actor(req);if((await config()).revision!==c.revision)throw AppError.conflict('Figma settings changed. Reconnect.');
  if(!(await connections().updateOne({_id:connectionKey(who),authorizationId:state.authorizationId,configRevision:c.revision},{$set:{accessEnc:encrypt(token.access_token),refreshEnc:encrypt(token.refresh_token),expiresAt:Date.now()+token.expires_in*1000,...(token.user_id_string?{accountId:token.user_id_string}:{})},$unset:{authorizationId:''}})).modifiedCount)throw AppError.conflict('The Figma connection was cancelled or replaced. Start again.');
  return {connected:true};
 });
}
export async function disconnectFigma(req:Request){
 const who=await actor(req);return withWrite(async()=>{await connections().deleteOne({_id:connectionKey(who)});await states().deleteMany({actor:who,_id:{$regex:'^figma-oauth:'}});return {disconnected:true};});
}
async function accessToken(req:Request){
 const who=await actor(req);
 return withWrite(async()=>{
  const c=await config(),key=connectionKey(who);let row=await connections().findOne({_id:key,configRevision:c.revision});
  if(!row?.accessEnc||!row.refreshEnc)throw AppError.conflict('Connect your own Figma account in My connections first.');
  const current=async(record:Connection)=>{
   await actor(req);
   if((await config()).revision!==c.revision||!await connections().findOne({_id:key,configRevision:c.revision,accessEnc:record.accessEnc,refreshEnc:record.refreshEnc}))throw AppError.conflict('The Figma connection changed. Reconnect.');
   return {token:decrypt(record.accessEnc),configRevision:c.revision,accessEnc:record.accessEnc,refreshEnc:record.refreshEnc};
  };
  if(row.expiresAt>Date.now()+60000)return current(row);
  const lock=randomUUID();
  if(!(await connections().updateOne({_id:key,configRevision:c.revision,accessEnc:row.accessEnc,refreshEnc:row.refreshEnc,$or:[{refreshUntil:{$exists:false}},{refreshUntil:{$lt:Date.now()}}]},{$set:{refreshLock:lock,refreshUntil:Date.now()+30000}})).modifiedCount)throw AppError.conflict('Figma is reconnecting or the connection changed. Retry shortly.');
  try{
   await actor(req);if((await config()).revision!==c.revision)throw AppError.conflict('Figma settings changed. Reconnect.');
   const token=await tokenRequest(c,{grant_type:'refresh_token',refresh_token:decrypt(row.refreshEnc)});
   await actor(req);if((await config()).revision!==c.revision)throw AppError.conflict('Figma settings changed. Reconnect.');
   const next={accessEnc:encrypt(token.access_token),refreshEnc:token.refresh_token?encrypt(token.refresh_token):row.refreshEnc,expiresAt:Date.now()+token.expires_in*1000};
   if(!(await connections().updateOne({_id:key,configRevision:c.revision,refreshLock:lock,accessEnc:row.accessEnc,refreshEnc:row.refreshEnc},{$set:next,$unset:{refreshLock:'',refreshUntil:''}})).modifiedCount)throw AppError.conflict('The Figma connection changed. Reconnect.');
   row={...row,...next};return current(row);
  }catch(e){await connections().deleteOne({_id:key,configRevision:c.revision,refreshLock:lock});throw e;}
 });
}
async function assertCurrent(req:Request,access:Awaited<ReturnType<typeof accessToken>>){
 const who=await actor(req);
 if((await config()).revision!==access.configRevision||!await connections().findOne({_id:connectionKey(who),configRevision:access.configRevision,accessEnc:access.accessEnc,refreshEnc:access.refreshEnc}))throw AppError.conflict('The Figma connection changed. Reconnect.');
}
export async function inspectFigmaFile(req:Request,projectId:string,itemId:string){
 await actor(req);await readStudio(req,projectId,itemId);
 const linked=db().collection<Handoff>('content_studio_settings');
 const link=await linked.findOne({_id:`design-handoff:${itemId}:figma`,projectId,itemId});
 if(!link)throw AppError.conflict('Link a Figma file to this creative first.');
 const url=new URL(link.url),match=url.pathname.match(/^\/(?:design|file|board|slides|buzz|make|proto)\/([A-Za-z0-9_-]{1,160})(?:\/|$)/);
 if(url.protocol!=='https:'||!['www.figma.com','figma.com'].includes(url.hostname)||url.username||url.password||url.port||!match)throw AppError.badRequest('The linked URL must identify a Figma file.');
 const fileKey=match[1]!,access=await accessToken(req);
 await assertCurrent(req,access);await readStudio(req,projectId,itemId);
 const result=await boundedJSON(await fetch('https://api.figma.com/v1/files/'+encodeURIComponent(fileKey)+'/meta',{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+access.token}}));
 // Never persist metadata fetched through one person's private connection for
 // other members to read. Recheck both Maple and Figma linkage after the request.
 await assertCurrent(req,access);await readStudio(req,projectId,itemId);
 if(!await linked.findOne({_id:link._id,projectId,itemId,version:link.version,url:link.url}))throw AppError.conflict('The linked file changed. Reload first.');
 const file=z.object({file:z.object({name:z.string().max(1000),last_touched_at:z.string().max(100).optional(),editorType:z.string().max(100).optional(),version:z.string().max(160).optional()})}).parse(result).file;
 return {fileKey,name:file.name,...(file.last_touched_at?{lastModified:file.last_touched_at}:{}),...(file.editorType?{editorType:file.editorType}:{}),...(file.version?{version:file.version}:{}),url:link.url};
}
