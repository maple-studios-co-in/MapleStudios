import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import type {ReadableStream as WebStream} from 'node:stream/web';
import type {Request} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {encrypt,decrypt} from '../../lib/crypto.js';
import {assertPermission,can} from '../access/policy.js';
import {ownerSettings} from './studio-settings.js';
import {db,withWrite} from './storage.js';
import {readStudio,saveDeck,type Slide,type StudioItem} from './studio.js';
import {Project} from '../business/business.model.js';
import {AdminUser} from '../auth/admin.model.js';
import {id,revision,type Asset} from './workflow.js';
import {imageBytes,upload} from './assets.js';
import {carouselDeckPdf,DECK_IMAGE_BUDGET_BYTES} from './carousel-deck-pdf.js';
import {readPptx,PPTX_LIMITS} from './pptx-read.js';
import {mapCanvaReturn,placedAsSent} from './canva-return.js';
import {collageSources} from '../../../../shared/carousel-layout.mjs';

// All durable records use the existing encrypted-backup inventory collection.
type Config={_id:string;revision:number;canvaClientId:string;canvaSecretEnc?:string;adobeClientId:string;adobeAppName:string;adobeEnabled:boolean;updatedBy?:string};
type Connection={_id:string;actor:string;configRevision:number;accessEnc:string;refreshEnc:string;expiresAt:number;refreshLock?:string;refreshUntil?:number;authorizationId?:string};
type OAuth={_id:string;actor:string;projectId?:string;configRevision:number;verifierEnc:string;expiresAt:number;authorizationId:string};
type Handoff={_id:string;projectId:string;itemId:string;provider:'canva'|'figma'|'adobe';url:string;designId?:string;actor:string;sourceRevision:number;updatedAt:string;version:number};
type Export={_id:string;actor:string;projectId:string;itemId:string;designId:string;jobId:string;createdAt:string;format?:'png'|'jpg'|'mp4'|'pdf';sourceRevision?:number;linkVersion?:number;attachedAt?:string};
type Import={_id:string;actor:string;projectId:string;itemId:string;jobId:string;sourceRevision:number;linkVersion:number;createdAt:string;state:'pending'|'linked'|'failed';notes:string[];message?:string;designs?:number};
const importLifetimeMs=60*60*1000;
const exportLifetimeMs=24*60*60*1000;
const configRows=()=>db().collection<Config>('content_studio_settings');
const connections=()=>db().collection<Connection>('content_studio_settings');
const states=()=>db().collection<OAuth>('content_studio_settings');
const handoffs=()=>db().collection<Handoff>('content_studio_settings');
const exports=()=>db().collection<Export>('content_studio_settings');
const imports=()=>db().collection<Import>('content_studio_settings');
const remoteId=z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
export const canvaRedirectUri='https://maplestudios.ai/admin/content/connectors/canva';
const scopes='design:content:read design:content:write design:meta:read';
const config=async():Promise<Config>=>await configRows().findOne({_id:'creative-connectors'})??{_id:'creative-connectors',revision:0,canvaClientId:'',adobeClientId:'',adobeAppName:'Maple Studios',adobeEnabled:false};
async function projectAccess(req:Request,projectId:string){id.parse(projectId);await assertPermission(req,'generation','read',{projectId});if(!await Project.exists({_id:projectId,deleted:{$ne:true}}))throw AppError.notFound();}
async function personalAccess(req:Request){
 const a=req.admin;
 if(!a||a.legacy||!/^[a-f0-9]{24}$/i.test(a.id))throw AppError.unauthorized();
 const user=await AdminUser.findById(a.id);
 if(!user||user.active===false||user.setupPending||a.tokenVersion!==user.tokenVersion)throw AppError.unauthorized('Your session changed. Sign in again.');
}
export async function connectorStatus(req:Request,projectId?:string){
 await personalAccess(req);if(projectId)await projectAccess(req,projectId);const c=await config();const connection=await connections().findOne({_id:'canva-user:'+req.admin!.id,configRevision:c.revision});
 let manage=false;try{await ownerSettings(req);manage=true;}catch{/* Credentials are owner-only. */}
 return {revision:c.revision,manage,canva:{configured:!!(c.canvaClientId&&c.canvaSecretEnc),connected:!!(connection?.accessEnc&&connection?.refreshEnc),redirectUri:canvaRedirectUri,...(canvaReturnEnabled()?{editableReturn:true}:{}),...(manage?{clientId:c.canvaClientId}:{})},adobe:{clientId:c.adobeClientId,appName:c.adobeAppName,enabled:c.adobeEnabled},figma:{mode:'plugin-handoff',download:'/downloads/maple-content-figma.zip'}};
}
export async function saveConnectorConfig(req:Request,value:unknown){
 await ownerSettings(req);const input=z.object({revision,canvaClientId:z.string().trim().max(160),canvaClientSecret:z.string().trim().min(8).max(512).optional(),clearCanvaSecret:z.boolean().optional(),adobeClientId:z.string().trim().max(160),adobeAppName:z.string().trim().min(1).max(100),adobeEnabled:z.boolean()}).strict().parse(value);
 if(input.canvaClientSecret&&input.clearCanvaSecret)throw AppError.badRequest('Replace or clear the secret, not both.');
 if(input.adobeEnabled&&!input.adobeClientId)throw AppError.badRequest('Add the Adobe Embed SDK client ID first.');
 return withWrite(async()=>{const old=await config();if(old.revision!==input.revision)throw AppError.conflict('Connector settings changed. Reload first.');
 const secret=input.clearCanvaSecret?undefined:input.canvaClientSecret?encrypt(input.canvaClientSecret):old.canvaSecretEnc;
 const next:Config={_id:old._id,revision:old.revision+1,canvaClientId:input.canvaClientId,...(secret?{canvaSecretEnc:secret}:{}),adobeClientId:input.adobeClientId,adobeAppName:input.adobeAppName,adobeEnabled:input.adobeEnabled,updatedBy:req.admin!.id};
 await ownerSettings(req);try{if(old.revision===0)await configRows().insertOne(next);else if(!(await configRows().replaceOne({_id:old._id,revision:old.revision},next)).modifiedCount)throw AppError.conflict('Connector settings changed.');}catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('Connector settings changed.');throw e;}
 return {saved:true,revision:next.revision};});
}
export async function beginCanva(req:Request,projectId?:string){
 await personalAccess(req);if(projectId)await projectAccess(req,projectId);const c=await config();if(!c.canvaClientId||!c.canvaSecretEnc)throw AppError.conflict('An owner must configure the Canva developer app first.');
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url'),authorizationId=randomUUID();
 await withWrite(async()=>{await states().deleteMany({actor:req.admin!.id,_id:{$regex:'^canva-oauth:'}});await states().insertOne({_id:'canva-oauth:'+createHash('sha256').update(state).digest('hex'),actor:req.admin!.id,projectId,configRevision:c.revision,verifierEnc:encrypt(verifier),expiresAt:Date.now()+600000,authorizationId});await connections().replaceOne({_id:'canva-user:'+req.admin!.id},{actor:req.admin!.id,configRevision:c.revision,accessEnc:'',refreshEnc:'',expiresAt:0,authorizationId},{upsert:true});});
 const url=new URL('https://www.canva.com/api/oauth/authorize');url.search=new URLSearchParams({client_id:c.canvaClientId,response_type:'code',redirect_uri:canvaRedirectUri,scope:scopes,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'s256'}).toString();return {url:url.href};
}
async function boundedJSON(response:Response){
 const reader=response.body?.getReader();if(!reader)throw AppError.unavailable('The design provider returned no response.');let bytes=0,text='';const decoder=new TextDecoder();try{for(;;){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.length;if(bytes>1024*1024){await reader.cancel();throw AppError.unavailable('The design provider returned an oversized response.');}text+=decoder.decode(chunk.value,{stream:true});}}finally{reader.releaseLock();}
 if(!response.ok){const messages:Record<number,string>={401:'The design connection expired. Reconnect Canva.',403:'Your Canva account cannot access this design or operation. Check its sharing and your permissions.',404:'Canva could not find this design or the export has expired. Open the design or request a new export.',429:'Canva is receiving too many requests. Wait a minute before retrying.'};throw AppError.unavailable(messages[response.status]??`Canva could not complete this request (${response.status}). Retry shortly.`);}
 try{return JSON.parse(text+decoder.decode()) as unknown;}catch{throw AppError.unavailable('The design provider returned an invalid response.');}
}
async function tokenRequest(c:Config,body:Record<string,string>){
 if(!c.canvaClientId||!c.canvaSecretEnc)throw AppError.conflict('Configure Canva first.');
 const response=await fetch('https://api.canva.com/rest/v1/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Basic '+Buffer.from(c.canvaClientId+':'+decrypt(c.canvaSecretEnc)).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body)});
 return z.object({access_token:z.string().min(1).max(16000),refresh_token:z.string().min(1).max(16000),expires_in:z.number().positive().max(31536000),scope:z.string().optional()}).parse(await boundedJSON(response));
}
export async function completeCanva(req:Request,value:unknown){
 const input=z.object({state:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:z.string().min(1).max(4000)}).strict().parse(value);
 return withWrite(async()=>{const key='canva-oauth:'+createHash('sha256').update(input.state).digest('hex');const state=await states().findOne({_id:key,actor:req.admin!.id});if(!state||state.expiresAt<Date.now())throw AppError.conflict('This connection request expired. Start again.');await personalAccess(req);if(state.projectId)await projectAccess(req,state.projectId);const c=await config();if(c.revision!==state.configRevision)throw AppError.conflict('Connector settings changed. Start again.');
 if(!(await states().deleteOne({_id:key,actor:req.admin!.id})).deletedCount)throw AppError.conflict('This connection request was already used.');
 const token=await tokenRequest(c,{grant_type:'authorization_code',code:input.code,code_verifier:decrypt(state.verifierEnc),redirect_uri:canvaRedirectUri});
 if(token.scope&&scopes.split(' ').some(s=>!token.scope!.split(' ').includes(s)))throw AppError.conflict('Canva did not grant the required design permissions. Reconnect with all requested scopes.');
 await personalAccess(req);if(state.projectId)await projectAccess(req,state.projectId);if((await config()).revision!==c.revision)throw AppError.conflict('Connector settings changed. Reconnect.');
 if(!(await connections().updateOne({_id:'canva-user:'+req.admin!.id,authorizationId:state.authorizationId,configRevision:c.revision},{$set:{accessEnc:encrypt(token.access_token),refreshEnc:encrypt(token.refresh_token),expiresAt:Date.now()+token.expires_in*1000},$unset:{authorizationId:''}})).modifiedCount)throw AppError.conflict('The connection was cancelled or replaced. Start again.');return {connected:true,projectId:state.projectId};});
}
export async function disconnectCanva(req:Request){await personalAccess(req);return withWrite(async()=>{await connections().deleteOne({_id:'canva-user:'+req.admin!.id});await states().deleteMany({actor:req.admin!.id,_id:{$regex:'^canva-oauth:'}});return {disconnected:true};});}
async function accessToken(req:Request){
 await personalAccess(req);return withWrite(async()=>{
  const c=await config(),key='canva-user:'+req.admin!.id;
  let row=await connections().findOne({_id:key,configRevision:c.revision});
  if(!row?.accessEnc||!row.refreshEnc)throw AppError.conflict('Connect your own Canva account in My connections first.');
  const current=async(record:Connection)=>{
   if((await config()).revision!==c.revision||!await connections().findOne({_id:key,configRevision:c.revision,accessEnc:record.accessEnc,refreshEnc:record.refreshEnc}))throw AppError.conflict('The connection or connector settings changed. Reconnect Canva.');
   return {token:decrypt(record.accessEnc),configRevision:c.revision,accessEnc:record.accessEnc,refreshEnc:record.refreshEnc};
  };
  if(row.expiresAt>Date.now()+60000)return current(row);
  const lock=randomUUID();
  // Match the token snapshot as well as the lock. A competing completed refresh
  // must not be followed by an exchange of its now-invalid predecessor token.
  const claimed=await connections().updateOne({_id:key,configRevision:c.revision,accessEnc:row.accessEnc,refreshEnc:row.refreshEnc,$or:[{refreshUntil:{$exists:false}},{refreshUntil:{$lt:Date.now()}}]},{$set:{refreshLock:lock,refreshUntil:Date.now()+30000}});
  if(!claimed.modifiedCount)throw AppError.conflict('Canva is reconnecting or the connection changed. Retry shortly.');
  try{
   if((await config()).revision!==c.revision)throw AppError.conflict('Connector settings changed. Reconnect Canva.');
   const token=await tokenRequest(c,{grant_type:'refresh_token',refresh_token:decrypt(row.refreshEnc)});
   if((await config()).revision!==c.revision)throw AppError.conflict('Connector settings changed. Reconnect Canva.');
   const next={accessEnc:encrypt(token.access_token),refreshEnc:encrypt(token.refresh_token),expiresAt:Date.now()+token.expires_in*1000};
   if(!(await connections().updateOne({_id:key,configRevision:c.revision,refreshLock:lock,accessEnc:row.accessEnc,refreshEnc:row.refreshEnc},{$set:next,$unset:{refreshLock:'',refreshUntil:''}})).modifiedCount)throw AppError.conflict('The connection changed. Reconnect Canva.');
   row={...row,...next};return current(row);
  }catch(e){await connections().deleteOne({_id:key,configRevision:c.revision,refreshLock:lock});throw e;}
 });
}
type RawBody={body:Buffer;headers:Record<string,string>};
async function canva(req:Request,path:string,body?:unknown,beforeSend?:()=>Promise<void>,raw?:RawBody){
 const access=await accessToken(req);
 // Recheck at the external-call boundary, including for unexpired access tokens.
 if((await config()).revision!==access.configRevision||!await connections().findOne({_id:'canva-user:'+req.admin!.id,configRevision:access.configRevision,accessEnc:access.accessEnc,refreshEnc:access.refreshEnc}))throw AppError.conflict('The connection or connector settings changed. Reconnect Canva.');
 await beforeSend?.();
 const result=await boundedJSON(await fetch('https://api.canva.com/rest/v1'+path,{method:body===undefined&&!raw?'GET':'POST',redirect:'error',signal:AbortSignal.timeout(raw?60000:25000),headers:{Authorization:'Bearer '+access.token,...(raw?raw.headers:{'Content-Type':'application/json'})},...(raw?{body:raw.body}:body===undefined?{}:{body:JSON.stringify(body)})}));
 await personalAccess(req);
 if((await config()).revision!==access.configRevision||!await connections().findOne({_id:'canva-user:'+req.admin!.id,configRevision:access.configRevision,accessEnc:access.accessEnc,refreshEnc:access.refreshEnc}))throw AppError.conflict('The Canva connection changed. Reconnect.');
 return result;
}
export function designLink(provider:Handoff['provider'],value:string){const url=new URL(value);const hosts={canva:['www.canva.com','canva.com'],figma:['www.figma.com','figma.com'],adobe:['express.adobe.com','new.express.adobe.com']};if(url.protocol!=='https:'||url.username||url.password||url.port||!hosts[provider].includes(url.hostname))throw AppError.badRequest('Use an HTTPS design link from the selected provider.');if(provider==='canva'&&!/^\/design\/[A-Za-z0-9_-]{1,160}(?:\/|$)/.test(url.pathname))throw AppError.badRequest('Paste a Canva /design/ link from the editor, not a temporary return link.');if(provider==='figma'&&!/^\/(?:design|file|board|slides|buzz|make|proto)\/[A-Za-z0-9_-]{1,160}(?:\/|$)/.test(url.pathname))throw AppError.badRequest('Paste a Figma file link from the editor.');return url.href;}
export async function readHandoffs(req:Request,projectId:string,itemId:string){const item=await readStudio(req,projectId,itemId);const rows=await handoffs().find({projectId,itemId,_id:{$regex:'^design-handoff:'}}).toArray();return {revision:item.revision,canDownload:await can(req,'content','download',{projectId,ownerId:item.contributorIds.includes(req.admin!.id)?req.admin!.id:item.ownerId||undefined}),links:rows.map(({_id,...row})=>({...row,stale:row.sourceRevision!==item.revision})),canEdit:await can(req,'content','update',{projectId,ownerId:item.contributorIds.includes(req.admin!.id)?req.admin!.id:item.ownerId||undefined})};}
async function writeHandoff(row:Handoff,expected:number){
 if(expected===0){try{await handoffs().insertOne(row);}catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('The linked design changed. Reload before replacing it.');throw e;}}
 else{const {_id,...replacement}=row;if(!(await handoffs().replaceOne({_id,version:expected},replacement)).modifiedCount)throw AppError.conflict('The linked design changed. Reload before replacing it.');}
}
export async function saveHandoff(req:Request,projectId:string,itemId:string,value:unknown){const input=z.object({revision,linkVersion:revision.default(0),provider:z.enum(['canva','figma','adobe']),url:z.string().url().max(4000)}).strict().parse(value);return withWrite(async()=>{const item=await readStudio(req,projectId,itemId,'update');if(item.revision!==input.revision)throw AppError.conflict('This creative changed. Reload first.');const url=designLink(input.provider,input.url);const match=input.provider==='canva'?new URL(url).pathname.match(/^\/design\/([A-Za-z0-9_-]+)(?:\/|$)/):null;await writeHandoff({_id:`design-handoff:${itemId}:${input.provider}`,projectId,itemId,provider:input.provider,url,...(match?{designId:match[1]}:{}),actor:req.admin!.id,sourceRevision:item.revision,updatedAt:new Date().toISOString(),version:input.linkVersion+1},input.linkVersion);return readHandoffs(req,projectId,itemId);});}
export async function createCanvaDesign(req:Request,projectId:string,itemId:string,value:unknown){const input=z.object({revision,requestId:z.string().uuid()}).strict().parse(value);return withWrite(async()=>{
 const item=await readStudio(req,projectId,itemId,'update');if(item.revision!==input.revision)throw AppError.conflict('This creative changed. Reload first.');await accessToken(req);const previousLink=await handoffs().findOne({_id:`design-handoff:${itemId}:canva`});
 const attemptKey=`canva-create:${req.admin!.id}:${input.requestId}`;const attempts=db().collection<{_id:string;state:string;projectId:string;itemId:string}>('content_studio_settings');try{await attempts.insertOne({_id:attemptKey,state:'pending',projectId,itemId});}catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('This request was already sent. Check Canva before creating another design.');throw e;}
 try{const raw=await canva(req,'/designs',{design_type:{type:'custom',width:1080,height:['reel','story'].includes(item.format)?1920:1350},title:item.title.slice(0,255)},async()=>{if((await readStudio(req,projectId,itemId,'update')).revision!==input.revision)throw AppError.conflict('This creative changed before Canva was called.');});const result=z.object({design:z.object({id:remoteId,urls:z.object({edit_url:z.string().url().max(4000)})})}).parse(raw);const url=designLink('canva',`https://www.canva.com/design/${result.design.id}/edit`);if((await readStudio(req,projectId,itemId,'update')).revision!==input.revision)throw AppError.conflict('This creative changed while Canva was creating the design.');await writeHandoff({_id:`design-handoff:${itemId}:canva`,projectId,itemId,provider:'canva',url,designId:result.design.id,actor:req.admin!.id,sourceRevision:item.revision,updatedAt:new Date().toISOString(),version:(previousLink?.version??0)+1},previousLink?.version??0);await attempts.updateOne({_id:attemptKey},{$set:{state:'complete'}});return readHandoffs(req,projectId,itemId);}catch(e){await attempts.updateOne({_id:attemptKey},{$set:{state:'uncertain'}});void e;throw AppError.unavailable('Canva did not confirm a saved design link. Check your Canva designs before creating another one.');}
 });}
async function linkedCanva(req:Request,projectId:string,itemId:string,action='read'){
 const item=await readStudio(req,projectId,itemId,action);
 const link=await handoffs().findOne({_id:`design-handoff:${itemId}:canva`,projectId,itemId});
 if(!link?.designId)throw AppError.conflict('Link a Canva /design/ URL or create a design first.');
 remoteId.parse(link.designId);return {item,link};
}
async function assertLinkedCanva(req:Request,projectId:string,itemId:string,link:Handoff,sourceRevision:number,action='read'){
 const current=await linkedCanva(req,projectId,itemId,action);
 if(current.item.revision!==sourceRevision||current.link.version!==link.version||current.link.designId!==link.designId)throw AppError.conflict('The creative or linked design changed. Reload first.');
}
export async function inspectCanvaDesign(req:Request,projectId:string,itemId:string){
 const {item,link}=await linkedCanva(req,projectId,itemId);
 const raw=await canva(req,'/designs/'+encodeURIComponent(link.designId!),undefined,()=>assertLinkedCanva(req,projectId,itemId,link,item.revision));
 await assertLinkedCanva(req,projectId,itemId,link,item.revision);
 const design=z.object({design:z.object({id:remoteId,title:z.string().max(1000).optional(),updated_at:z.number().int().nonnegative().max(253402300799).optional(),page_count:z.number().int().nonnegative().max(10000).optional()})}).parse(raw).design;
 if(design.id!==link.designId)throw AppError.unavailable('Canva returned a different design. Retry.');
 // Only the caller sees this response; no titles, thumbnails, owners or provider URLs are persisted.
 return {designId:design.id,...(design.title?{title:design.title}:{}),...(design.updated_at!==undefined?{updatedAt:design.updated_at}:{}),...(design.page_count!==undefined?{pageCount:design.page_count}:{})};
}
const exportFormats=z.object({formats:z.record(z.object({page_numbers:z.array(z.number().int().positive()).max(10000).optional()}))});
/** Which export formats Canva offers for the linked design, and whether each covers every page. Read with the caller's own connection; nothing is saved. */
export async function canvaExportFormats(req:Request,projectId:string,itemId:string){
 const {item,link}=await linkedCanva(req,projectId,itemId);
 const guard=()=>assertLinkedCanva(req,projectId,itemId,link,item.revision);
 const raw=exportFormats.parse(await canva(req,'/designs/'+encodeURIComponent(link.designId!)+'/export-formats',undefined,guard)).formats;
 await guard();
 const formats=Object.entries(raw).filter(([type])=>/^[a-z0-9_]{1,32}$/.test(type)).slice(0,32).map(([type,value])=>({type,allPages:!value.page_numbers,...(value.page_numbers?{pages:value.page_numbers.length}:{})}));
 return {designId:link.designId!,formats,pptx:!raw.pptx?'not_offered' as const:raw.pptx.page_numbers?'some_pages' as const:'all_pages' as const};
}
export async function startCanvaExport(req:Request,projectId:string,itemId:string,value:unknown){
 const input=z.object({format:z.enum(['png','jpg','mp4','pdf']),revision,linkVersion:revision}).strict().parse(value);
 return withWrite(async()=>{
  const {item,link}=await linkedCanva(req,projectId,itemId,'download');
  if(item.revision!==input.revision||link.version!==input.linkVersion)throw AppError.conflict('The creative or linked design changed. Reload before exporting.');
  const guard=()=>assertLinkedCanva(req,projectId,itemId,link,item.revision,'download');
  const options=exportFormats.parse(await canva(req,'/designs/'+encodeURIComponent(link.designId!)+'/export-formats',undefined,guard));
  const selected=options.formats[input.format];
  if(!selected||selected.page_numbers)throw AppError.conflict('This format is not available for all pages. Choose another format or export selected pages in Canva.');
  const result=z.object({job:z.object({id:remoteId})}).parse(await canva(req,'/exports',{design_id:link.designId,format:{type:input.format,export_quality:'regular',...(input.format==='mp4'?{quality:'vertical_1080p'}:input.format==='jpg'?{quality:90}:{})}},guard));
  await guard();
  await exports().insertOne({_id:`canva-export:${req.admin!.id}:${result.job.id}`,actor:req.admin!.id,projectId,itemId,designId:link.designId!,jobId:result.job.id,format:input.format,sourceRevision:item.revision,linkVersion:link.version,createdAt:new Date().toISOString()});
  return {jobId:result.job.id};
 });
}
export async function recentCanvaExport(req:Request,projectId:string,itemId:string){
 await personalAccess(req);const {item,link}=await linkedCanva(req,projectId,itemId,'download');
 const row=await exports().findOne({actor:req.admin!.id,projectId,itemId,designId:link.designId,sourceRevision:item.revision,linkVersion:link.version,_id:{$regex:'^canva-export:'},createdAt:{$gt:new Date(Date.now()-exportLifetimeMs).toISOString()}},{sort:{createdAt:-1}});
 return {job:row?{jobId:row.jobId,format:row.format,createdAt:row.createdAt}:null};
}
function canvaDownloadUrl(value:string){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!(u.hostname.endsWith('.canva.com')||u.hostname.endsWith('.canvausercontent.com')))throw AppError.unavailable('Canva returned an unexpected download host.');return u.href;}
const exportFailures:Record<string,string>={license_required:'Canva requires a license for an element. Replace premium elements in Canva and try again.',approval_required:'This design needs approval in Canva before it can be exported.',internal_failure:'Canva could not finish the export. Try a new export shortly.'};
const exportJob=z.object({job:z.object({id:remoteId,status:z.enum(['in_progress','success','failed']),urls:z.array(z.string().url().max(16000)).max(100).optional(),error:z.object({code:z.string().max(100)}).optional()})});
export async function canvaExportStatus(req:Request,projectId:string,itemId:string,jobId:string){
 return withWrite(async()=>{
  remoteId.parse(jobId);await personalAccess(req);await readStudio(req,projectId,itemId,'download');
  const row=await exports().findOne({_id:`canva-export:${req.admin!.id}:${jobId}`,actor:req.admin!.id,projectId,itemId});
  if(!row)throw AppError.notFound();
  if(!Number.isFinite(Date.parse(row.createdAt))||Date.parse(row.createdAt)<=Date.now()-exportLifetimeMs)throw AppError.conflict('This export has expired. Request a new export.');
  const guard=async()=>{const {item,link}=await linkedCanva(req,projectId,itemId,'download');if(link.designId!==row.designId||link.version!==row.linkVersion||item.revision!==row.sourceRevision)throw AppError.conflict('The creative or linked design changed. Request a new export.');};
  await guard();
  const result=exportJob.parse(await canva(req,'/exports/'+encodeURIComponent(jobId),undefined,guard));
  if(result.job.id!==jobId)throw AppError.unavailable('Canva returned a different export. Retry.');
  const urls=(result.job.status==='success'?result.job.urls??[]:[]).map(canvaDownloadUrl);
  await guard();
  return {status:result.job.status,urls,...(result.job.status==='failed'?{message:exportFailures[result.job.error?.code??'']??'Canva could not export this design. Open it in Canva to check its content, then retry.'}:{})};
 });
}

// --- Send the saved deck to Canva as an editable design -------------------------------------
// The deck leaves Maple only on this explicit request, through the caller's own Canva
// connection. Canva builds the design asynchronously, so the link is saved by the status call.
const importFailures:Record<string,string>={invalid_file:'Canva could not read the deck file. Check the slides in the carousel designer, then send the deck again.',duplicate_import:'Canva already received this deck. Check your Canva designs before sending it again.',design_creation_throttled:'Canva is limiting new designs for your account. Wait a few minutes, then send the deck again.',design_import_throttled:'Canva is limiting imports for your account. Wait a few minutes, then send the deck again.',fetch_failed:'Canva could not receive the deck file. Send the deck again.',internal_error:'Canva could not finish the import. Send the deck again shortly.'};
const importJob=z.object({job:z.object({id:remoteId,status:z.enum(['in_progress','success','failed']),result:z.object({designs:z.array(z.object({id:remoteId})).max(100)}).optional(),error:z.object({code:z.string().max(100)}).optional()})});
function importTitle(title:string){let out='';for(const char of title.trim()||'Maple carousel'){if(out.length+char.length>50)break;out+=char;}return out;}
export async function startCanvaImport(req:Request,projectId:string,itemId:string,value:unknown){const input=z.object({revision,requestId:z.string().uuid()}).strict().parse(value);return withWrite(async()=>{
 const actor=req.admin!.id,item=await readStudio(req,projectId,itemId,'update');if(item.revision!==input.revision)throw AppError.conflict('This creative changed. Reload first.');
 const slides=item.studio?.slides??[];if(slides.length<2)throw AppError.conflict('Create and save at least two carousel slides before sending the deck to Canva.');
 await accessToken(req);const previousLink=await handoffs().findOne({_id:`design-handoff:${itemId}:canva`});
 if(await imports().findOne({actor,projectId,itemId,state:'pending',_id:{$regex:'^canva-import:'},createdAt:{$gt:new Date(Date.now()-2*60*1000).toISOString()}}))throw AppError.conflict('A deck import for this draft is still running. Check it before sending the deck again.');
 const images=new Map<string,{mime:string;bytes:Buffer}>();let budget=DECK_IMAGE_BUDGET_BYTES;
 for(const slide of slides){if(!slide.assetId||slide.type!=='image'||images.has(slide.assetId))continue;const image=await imageBytes(projectId,itemId,slide.assetId,budget);if(image){images.set(slide.assetId,image);budget-=image.bytes.length;}}
 const deck=await carouselDeckPdf({title:item.title,slides,images});
 const attemptKey=`canva-import-request:${actor}:${input.requestId}`,attempts=db().collection<{_id:string;state:string;projectId:string;itemId:string}>('content_studio_settings');
 try{await attempts.insertOne({_id:attemptKey,state:'pending',projectId,itemId});}catch(e){if((e as {code?:number}).code===11000)throw AppError.conflict('This request was already sent. Check your Canva designs before sending the deck again.');throw e;}
 let sent=false;
 try{
  const raw=await canva(req,'/imports',undefined,async()=>{if((await readStudio(req,projectId,itemId,'update')).revision!==input.revision)throw AppError.conflict('This creative changed before Canva was called.');sent=true;},{body:deck.bytes,headers:{'Content-Type':'application/octet-stream','Import-Metadata':JSON.stringify({title_base64:Buffer.from(importTitle(item.title)).toString('base64'),mime_type:'application/pdf'})}});
  const job=importJob.parse(raw).job;
  if(job.status==='failed'){await attempts.updateOne({_id:attemptKey},{$set:{state:'failed'}});throw AppError.conflict(importFailures[job.error?.code??'']??'Canva could not import this deck. Send the deck again shortly.');}
  await imports().insertOne({_id:`canva-import:${actor}:${job.id}`,actor,projectId,itemId,jobId:job.id,sourceRevision:item.revision,linkVersion:previousLink?.version??0,createdAt:new Date().toISOString(),state:'pending',notes:deck.notes});
  await attempts.updateOne({_id:attemptKey},{$set:{state:'complete'}});
  return {jobId:job.id,pages:deck.pages,notes:deck.notes};
 }catch(e){
  // Nothing left Maple: the same request may be retried. After that, a clear answer from Canva is
  // passed on, and silence is recorded as uncertain so the same request is never sent twice.
  if(!sent){await attempts.deleteOne({_id:attemptKey});throw e;}
  if(e instanceof AppError){await attempts.updateOne({_id:attemptKey,state:'pending'},{$set:{state:'failed'}});throw e;}
  await attempts.updateOne({_id:attemptKey},{$set:{state:'uncertain'}});
  throw AppError.unavailable('Canva did not confirm the import. Check your Canva designs before sending the deck again.');
 }
});}
export async function recentCanvaImport(req:Request,projectId:string,itemId:string){
 await personalAccess(req);const item=await readStudio(req,projectId,itemId);
 if(!await can(req,'content','update',{projectId,ownerId:item.contributorIds.includes(req.admin!.id)?req.admin!.id:item.ownerId||undefined}))return {job:null};
 const row=await imports().findOne({actor:req.admin!.id,projectId,itemId,state:'pending',_id:{$regex:'^canva-import:'},createdAt:{$gt:new Date(Date.now()-importLifetimeMs).toISOString()}},{sort:{createdAt:-1}});
 return {job:row?{jobId:row.jobId,createdAt:row.createdAt}:null};
}
export async function canvaImportStatus(req:Request,projectId:string,itemId:string,jobId:string){return withWrite(async()=>{
 remoteId.parse(jobId);await personalAccess(req);await readStudio(req,projectId,itemId,'update');
 const key=`canva-import:${req.admin!.id}:${jobId}`,row=await imports().findOne({_id:key,actor:req.admin!.id,projectId,itemId});
 if(!row)throw AppError.notFound();
 const linked=async(current:Import)=>({status:'success' as const,notes:current.notes,...(current.designs&&current.designs>1?{designs:current.designs}:{}),...(await readHandoffs(req,projectId,itemId))});
 if(row.state==='linked')return linked(row);
 if(row.state==='failed')return {status:'failed' as const,message:row.message??'Canva could not import this deck. Send the deck again.'};
 if(!Number.isFinite(Date.parse(row.createdAt))||Date.parse(row.createdAt)<=Date.now()-importLifetimeMs)throw AppError.conflict('This import has expired. Check your Canva designs, then send the deck again if you still need it.');
 const job=importJob.parse(await canva(req,'/imports/'+encodeURIComponent(jobId),undefined,async()=>{await readStudio(req,projectId,itemId,'update');})).job;
 if(job.id!==jobId)throw AppError.unavailable('Canva returned a different import. Retry.');
 if(job.status==='in_progress')return {status:'in_progress' as const};
 const fail=async(message:string)=>{await imports().updateOne({_id:key,state:'pending'},{$set:{state:'failed',message}});return {status:'failed' as const,message};};
 if(job.status==='failed')return fail(importFailures[job.error?.code??'']??'Canva could not import this deck. Send the deck again shortly.');
 const designs=job.result?.designs??[];
 if(!designs.length)throw AppError.unavailable('Canva reported a finished import without a design. Check your Canva designs.');
 await readStudio(req,projectId,itemId,'update');
 const previous=await handoffs().findOne({_id:`design-handoff:${itemId}:canva`});
 // Never replace a link somebody saved while Canva was working.
 if((previous?.version??0)!==row.linkVersion)return fail('The linked Canva design changed while this import was running. The imported design is in your Canva account; paste its link here if you want to use it.');
 const url=designLink('canva',`https://www.canva.com/design/${designs[0]!.id}/edit`);
 // The link records the revision that was sent, so a draft edited meanwhile shows as changed since linking.
 await writeHandoff({_id:`design-handoff:${itemId}:canva`,projectId,itemId,provider:'canva',url,designId:designs[0]!.id,actor:req.admin!.id,sourceRevision:row.sourceRevision,updatedAt:new Date().toISOString(),version:row.linkVersion+1},row.linkVersion);
 await imports().updateOne({_id:key},{$set:{state:'linked',designs:designs.length}});
 return linked({...row,state:'linked',designs:designs.length});
});}
// --- Bring a finished Canva export into Maple as review files --------------------------------
// Runs only on an explicit request by the person who requested the export. The files pass
// through the same private upload path, limits and signature checks as a manual upload.
const attachable:Record<string,string>={png:'image/png',jpg:'image/jpeg',pdf:'application/pdf'};
async function canvaDownload(url:string,gone='Canva no longer serves this export. Request a new export, then attach it.'){
 let current=canvaDownloadUrl(url);
 for(let hop=0;hop<3;hop++){
  const response=await fetch(current,{redirect:'manual',signal:AbortSignal.timeout(60000)});
  if(response.status>=300&&response.status<400){const next=response.headers.get('location');await response.body?.cancel();if(!next)break;current=canvaDownloadUrl(new URL(next,current).href);continue;}
  if(!response.ok||!response.body){await response.body?.cancel();throw AppError.unavailable(gone);}
  return response;
 }
 throw AppError.unavailable('Canva redirected this download too many times. Request a new export.');
}
export async function uploadCanvaExport(req:Request,projectId:string,itemId:string,jobId:string,room:number,recheck:()=>Promise<void>):Promise<Asset[]>{
 remoteId.parse(jobId);await personalAccess(req);await readStudio(req,projectId,itemId,'download');
 const key=`canva-export:${req.admin!.id}:${jobId}`,row=await exports().findOne({_id:key,actor:req.admin!.id,projectId,itemId});
 if(!row)throw AppError.notFound();
 if(!Number.isFinite(Date.parse(row.createdAt))||Date.parse(row.createdAt)<=Date.now()-exportLifetimeMs)throw AppError.conflict('This export has expired. Request a new export.');
 const mime=attachable[row.format??''];
 if(!mime)throw AppError.conflict(row.format==='mp4'?'Download the MP4 and upload it to the draft; video uses the resumable uploader.':'Request a new PNG, JPG or PDF export before attaching it.');
 if(row.attachedAt)throw AppError.conflict('This export was already attached. Request a new export to attach the design again.');
 const guard=async()=>{const {item,link}=await linkedCanva(req,projectId,itemId,'download');if(link.designId!==row.designId||link.version!==row.linkVersion||item.revision!==row.sourceRevision)throw AppError.conflict('The creative or linked design changed. Request a new export.');};
 await guard();
 const result=exportJob.parse(await canva(req,'/exports/'+encodeURIComponent(jobId),undefined,guard));
 if(result.job.id!==jobId)throw AppError.unavailable('Canva returned a different export. Retry.');
 if(result.job.status!=='success')throw AppError.conflict(result.job.status==='failed'?'Canva could not export this design. Request a new export.':'Canva is still exporting. Check again shortly.');
 const urls=(result.job.urls??[]).map(canvaDownloadUrl);
 if(!urls.length)throw AppError.conflict('Canva returned no files for this export. Request a new export.');
 if(urls.length>room)throw AppError.conflict(`This export has ${urls.length} files, but the draft has room for ${Math.max(room,0)}. Remove attachments or export fewer pages in Canva.`);
 if(!(await exports().updateOne({_id:key,attachedAt:{$exists:false}},{$set:{attachedAt:new Date().toISOString()}})).modifiedCount)throw AppError.conflict('This export is already being attached.');
 const uploaded:Asset[]=[];
 try{
  for(const url of urls){
   await guard();
   const response=await canvaDownload(url),length=response.headers.get('content-encoding')?null:response.headers.get('content-length');
   const stream=Readable.fromWeb(response.body as unknown as WebStream<Uint8Array>) as unknown as Request;
   stream.get=((name:string)=>name==='content-type'?mime:name==='content-length'?length??undefined:undefined) as Request['get'];
   uploaded.push(await upload(stream,projectId,itemId,async()=>{await recheck();await guard();}));
  }
  return uploaded;
 }catch(e){await exports().updateOne({_id:key},{$unset:{attachedAt:''}});throw e;}
}
export async function releaseCanvaExport(req:Request,jobId:string){await exports().updateOne({_id:`canva-export:${req.admin!.id}:${remoteId.parse(jobId)}`},{$unset:{attachedAt:''}});}

// --- Bring text edited in Canva back into the saved deck -------------------------------------
// Off unless the deployment sets CANVA_EDITABLE_RETURN_ENABLED=true: none of this has been run
// against real Canva. On an explicit request Maple asks Canva for a PowerPoint export of the
// linked design, reads its text boxes and, after the person has seen the changes, applies the
// edited text to the saved deck through the same save the Figma return uses. Only text comes back.
export const canvaReturnEnabled=()=>process.env.CANVA_EDITABLE_RETURN_ENABLED==='true';
type Return={_id:string;actor:string;projectId:string;itemId:string;designId:string;jobId:string;sourceRevision:number;linkVersion:number;createdAt:string;appliedAt?:string};
const returns=()=>db().collection<Return>('content_studio_settings');
const assertReturnEnabled=()=>{if(!canvaReturnEnabled())throw AppError.notFound();};
// What a slide sends to Canva that decides which text is where: a change to any of it after the deck was sent means the design no longer matches the deck.
// A collage cover is drawn from the other slides' pictures, and as a plain headline when there are fewer than two, so where its text sits
// depends on them: whether it had its pictures is part of what was sent.
const travels=(slides:Slide[])=>JSON.stringify(slides.map((s,i)=>[s.id,s.layout??'',s.heading,s.body,s.footer??null,s.spec??null,s.button??null,s.headingCase??'',!!s.assetId,s.type,s.layout==='collage'&&collageSources(slides,i).length>=2]));
/** The slides as they stood at an item revision, or null when the ten saved versions no longer reach back that far. */
function deckAt(item:StudioItem,at:number):Slide[]|null{
 const versions=item.studio?.versions??[],later=versions.filter(version=>version.revision>=at).sort((a,b)=>a.revision-b.revision);
 if(!later.length)return item.studio?.slides??[];
 // If no kept version is older than the one asked for, the one that held those slides may already have been dropped.
 if(versions.length>=10&&!versions.some(version=>version.revision<at))return null;
 return later[0]!.slides;
}
/**
 * The saved slides, once it is certain that the text Canva holds is the text they hold now, and the slides as they
 * were when the deck file was sent (null when that version is gone), which say where Canva's boxes are.
 */
async function returnableDeck(item:StudioItem,link:Handoff){
 // Only a design Canva built from Maple's own deck file has its text where Maple drew it.
 if(!await imports().findOne({projectId:link.projectId,itemId:link.itemId,state:'linked',linkVersion:link.version-1,_id:{$regex:'^canva-import:'}}))throw AppError.conflict('This Canva design was not made by sending the saved deck, so its text cannot be matched to the slides. Use “Send saved deck to Canva”, then edit the design it creates.');
 const slides=item.studio?.slides??[];
 if(slides.length<2)throw AppError.conflict('This draft has no saved carousel slides to bring text back to.');
 // The deck and the design last agreed when the deck was sent, or when text was last brought back from this design.
 const agreed=item.studio?.canva&&item.studio.canva.designId===link.designId&&item.studio.canva.revision>link.sourceRevision?item.studio.canva.revision:link.sourceRevision;
 const then=deckAt(item,agreed);
 if(!then)throw AppError.conflict('The deck has been saved too many times since it was sent to Canva for Maple to compare the two. Send the saved deck to Canva again and edit the new design.');
 if(travels(then)!==travels(slides)){
  const sameSlides=then.length===slides.length&&then.every((slide,i)=>slide.id===slides[i]!.id),at=sameSlides?slides.findIndex((slide,i)=>travels([slide])!==travels([then[i]!])):-1;
  throw AppError.conflict(`The deck was edited in Maple after it was sent to Canva${at>=0?` (slide ${at+1})`:sameSlides?' (the pictures its collage cover is made from changed)':' (slides were added, removed or reordered)'}. Bringing text back now would overwrite those edits. Send the saved deck to Canva again and edit the new design.`);
 }
 // Between the send and now only returns from this design changed the text, so the sent slides are the same slides in the same order.
 const sent=agreed===link.sourceRevision?then:deckAt(item,link.sourceRevision);
 return {slides,sent:sent&&sent.length===slides.length&&sent.every((slide,i)=>slide.id===slides[i]!.id&&slide.layout===slides[i]!.layout)?sent:null};
}
export async function startCanvaReturn(req:Request,projectId:string,itemId:string,value:unknown){
 assertReturnEnabled();const input=z.object({revision,linkVersion:revision}).strict().parse(value);
 return withWrite(async()=>{
  const {item,link}=await linkedCanva(req,projectId,itemId,'update');
  if(item.revision!==input.revision||link.version!==input.linkVersion)throw AppError.conflict('The creative or linked design changed. Reload first.');
  // Refused before Canva is asked for anything.
  await returnableDeck(item,link);
  const guard=()=>assertLinkedCanva(req,projectId,itemId,link,item.revision,'update');
  const pptx=exportFormats.parse(await canva(req,'/designs/'+encodeURIComponent(link.designId!)+'/export-formats',undefined,guard)).formats.pptx;
  if(!pptx||pptx.page_numbers)throw AppError.conflict('Canva does not offer a PowerPoint export for every page of this design, so its text cannot be read back. Edit the text in Maple instead.');
  const result=z.object({job:z.object({id:remoteId})}).parse(await canva(req,'/exports',{design_id:link.designId,format:{type:'pptx'}},guard));
  await guard();
  await returns().insertOne({_id:`canva-return:${req.admin!.id}:${result.job.id}`,actor:req.admin!.id,projectId,itemId,designId:link.designId!,jobId:result.job.id,sourceRevision:item.revision,linkVersion:link.version,createdAt:new Date().toISOString()});
  return {jobId:result.job.id};
 });
}
/**
 * Downloads one export file into memory, refusing anything larger than `limit` before or while it arrives.
 * When Canva states the length the file is written into one buffer of that size, so it is held once, not twice.
 */
async function canvaFile(url:string,limit:number){
 const tooLarge=()=>AppError.conflict(`The PowerPoint file Canva produced is larger than Maple reads (${Math.round(limit/(1024*1024))} MB). Remove large images or video from the design in Canva, or edit the text in Maple. Nothing was changed.`);
 const response=await canvaDownload(url,'Canva no longer serves this file. Read the text from Canva again.');
 const stated=response.headers.get('content-encoding')?NaN:Number(response.headers.get('content-length')??NaN);
 if(stated>limit){await response.body?.cancel();throw tooLarge();}
 const reader=response.body!.getReader(),whole=Number.isInteger(stated)&&stated>0?Buffer.allocUnsafe(stated):null,chunks:Uint8Array[]=[];let size=0;
 try{for(;;){
  const chunk=await reader.read();if(chunk.done)break;
  if(size+chunk.value.length>limit){await reader.cancel();throw tooLarge();}
  // More than the stated length: stop trusting it and keep the pieces instead.
  if(whole&&size+chunk.value.length<=whole.length)whole.set(chunk.value,size);else chunks.push(chunk.value);
  size+=chunk.value.length;
 }}finally{reader.releaseLock();}
 return whole&&!chunks.length?whole.subarray(0,size):Buffer.concat([...(whole?[whole.subarray(0,size-chunks.reduce((sum,chunk)=>sum+chunk.length,0))]:[]),...chunks]);
}
// One file at a time for each person in this process: repeated or parallel checks by one editor do not each hold a file.
const readingReturn=new Set<string>();
/** What bringing the text back would change. Reads Canva's file again on every call and saves nothing. */
async function canvaReturnPlan(req:Request,projectId:string,itemId:string,jobId:string,expected?:number){
 assertReturnEnabled();remoteId.parse(jobId);await personalAccess(req);await readStudio(req,projectId,itemId,'update');
 const key=`canva-return:${req.admin!.id}:${jobId}`,row=await returns().findOne({_id:key,actor:req.admin!.id,projectId,itemId});
 if(!row)throw AppError.notFound();
 if(!Number.isFinite(Date.parse(row.createdAt))||Date.parse(row.createdAt)<=Date.now()-exportLifetimeMs)throw AppError.conflict('This request has expired. Read the text from Canva again.');
 if(row.appliedAt)throw AppError.conflict('These edits were already brought back. Read the text from Canva again to bring back newer ones.');
 const current=async()=>{const {item,link}=await linkedCanva(req,projectId,itemId,'update');if(link.designId!==row.designId||link.version!==row.linkVersion||item.revision!==row.sourceRevision)throw AppError.conflict('The creative or linked design changed. Read the text from Canva again.');return {item,link};};
 // The revision the person is looking at is checked before Canva is asked for anything.
 if((await current()).item.revision!==(expected??row.sourceRevision))throw AppError.conflict('This creative changed. Reload first.');
 const job=exportJob.parse(await canva(req,'/exports/'+encodeURIComponent(jobId),undefined,async()=>{await current();})).job;
 if(job.id!==jobId)throw AppError.unavailable('Canva returned a different export. Retry.');
 if(job.status==='in_progress')return {status:'in_progress' as const};
 if(job.status==='failed')return {status:'failed' as const,message:exportFailures[job.error?.code??'']??'Canva could not export this design. Open it in Canva to check its content, then read the text again.'};
 const urls=(job.urls??[]).map(canvaDownloadUrl);
 if(urls.length!==1)throw AppError.conflict(`Canva returned ${urls.length?'more than one file':'no file'} for this design, so its text cannot be read. Nothing was changed.`);
 // Checked again on each side of the download: a link or draft that changed meanwhile is not read against.
 await current();
 const actor=req.admin!.id;
 if(readingReturn.has(actor))throw AppError.conflict('Maple is already reading text from a Canva design for you, here or in another tab. It reads one at a time. Wait a moment, then check again.');
 readingReturn.add(actor);
 try{
  const deck=readPptx(await canvaFile(urls[0]!,PPTX_LIMITS.bytes));
  const {item,link}=await current(),{slides,sent}=await returnableDeck(item,link);
  // What each piece of text says now, and where the deck file that Canva imported drew it. Images are not needed for either.
  const drawn=async(deckSlides:Slide[])=>(await carouselDeckPdf({title:item.title,slides:deckSlides,images:new Map()})).texts;
  const texts=placedAsSent(await drawn(slides),sent&&sent!==slides?await drawn(sent).catch(()=>null):null);
  const mapped=mapCanvaReturn(slides,texts,deck);
  return {status:'ready' as const,row,item,...mapped,digest:createHash('sha256').update(JSON.stringify(mapped.changes)).digest('hex')};
 }finally{readingReturn.delete(actor);}
}
export async function canvaReturnStatus(req:Request,projectId:string,itemId:string,jobId:string){return withWrite(async()=>{
 const plan=await canvaReturnPlan(req,projectId,itemId,jobId);
 return plan.status==='ready'?{status:plan.status,changes:plan.changes,notes:plan.notes,digest:plan.digest}:plan;
});}
export async function applyCanvaReturn(req:Request,projectId:string,itemId:string,jobId:string,value:unknown){
 assertReturnEnabled();const input=z.object({revision,digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(value);
 return withWrite(async()=>{
  const plan=await canvaReturnPlan(req,projectId,itemId,jobId,input.revision);
  if(plan.status!=='ready')throw AppError.conflict(plan.status==='failed'?plan.message:'Canva is still preparing the file. Check again shortly.');
  // What is saved is exactly what the person was shown.
  if(plan.digest!==input.digest)throw AppError.conflict('The text Canva returned is not what was shown. Read the text from Canva again before applying it.');
  if(!plan.changes.length)throw AppError.conflict('The text in Canva matches the saved deck. There is nothing to bring back.');
  if(!(await returns().updateOne({_id:plan.row._id,appliedAt:{$exists:false}},{$set:{appliedAt:new Date().toISOString()}})).modifiedCount)throw AppError.conflict('These edits are already being brought back.');
  try{
   const saved=await saveDeck(req,projectId,itemId,plan.row.sourceRevision,plan.slides,'studio_canva_import',{canva:{designId:plan.row.designId,revision:plan.row.sourceRevision+1,importedAt:new Date().toISOString()}});
   return {...saved,applied:plan.changes.length,notes:plan.notes};
  }catch(e){await returns().updateOne({_id:plan.row._id},{$unset:{appliedAt:''}});throw e;}
 });
}
