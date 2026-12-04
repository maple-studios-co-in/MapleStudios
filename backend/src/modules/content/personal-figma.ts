import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import type {ReadableStream as WebStream} from 'node:stream/web';
import type {Request} from 'express';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {encrypt, decrypt} from '../../lib/crypto.js';
import {AdminUser} from '../auth/admin.model.js';
import {ownerSettings} from './studio-settings.js';
import {db, withWrite} from './storage.js';
import {readStudio} from './studio.js';
import {revision, type Asset} from './workflow.js';
import {upload} from './assets.js';

type Config = {_id:string; revision:number; clientId:string; secretEnc?:string};
type Connection = {_id:string; actor:string; configRevision:number; accessEnc:string; refreshEnc:string; expiresAt:number; accountId?:string; authorizationId?:string; refreshLock?:string; refreshUntil?:number; scopes?:string[]; invalidAt?:string};
type State = {_id:string; actor:string; configRevision:number; verifierEnc:string; expiresAt:number; authorizationId:string; scopes?:string[]};
type Handoff = {_id:string; projectId:string; itemId:string; url:string; version:number};
const configs=()=>db().collection<Config>('content_studio_settings');
const connections=()=>db().collection<Connection>('content_studio_settings');
const states=()=>db().collection<State>('content_studio_settings');
export const figmaRedirectUri='https://maplestudios.ai/admin/content/connectors/figma';
export const figmaScopes=['file_metadata:read'];
// Rendering frames reads file content, which is wider than the published metadata-only
// commitment. It stays off unless the deployment sets FIGMA_FRAME_RENDER_ENABLED=true; see
// docs/platform/figma-frame-render-decision.md for everything that has to change first.
export const figmaFrameScope='file_content:read';
export const figmaFrameRenderEnabled=()=>process.env.FIGMA_FRAME_RENDER_ENABLED==='true';
const requestedScopes=()=>figmaFrameRenderEnabled()?[...figmaScopes,figmaFrameScope]:figmaScopes;
// Connections made before scopes were recorded were all granted the metadata scope only.
const grantedScopes=(row:Pick<Connection,'scopes'>)=>row.scopes??figmaScopes;
const reconnectMessage='Figma no longer accepts this connection. Reconnect your Figma account in My connections.';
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
 const held=!!(row?.accessEnc&&row.refreshEnc),usable=held&&!row?.invalidAt;
 return {revision:c.revision,manage,configured:!!(c.clientId&&c.secretEnc),connected:usable,...(held&&!usable?{reconnect:true}:{}),redirectUri:figmaRedirectUri,scopes:requestedScopes(),...(figmaFrameRenderEnabled()?{frameRender:{enabled:true,granted:usable&&grantedScopes(row!).includes(figmaFrameScope)}}:{}),...(row?.accessEnc&&row.accountId?{accountId:row.accountId}:{}),...(manage?{clientId:c.clientId}:{})};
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
 const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url'),authorizationId=randomUUID(),scopes=requestedScopes();
 await withWrite(async()=>{
  await actor(req);if((await config()).revision!==c.revision)throw AppError.conflict('Figma settings changed. Retry.');
  await states().deleteMany({actor:who,_id:{$regex:'^figma-oauth:'}});
  await states().insertOne({_id:stateKey(state),actor:who,configRevision:c.revision,verifierEnc:encrypt(verifier),expiresAt:Date.now()+600000,authorizationId,scopes});
  await connections().replaceOne({_id:connectionKey(who)},{actor:who,configRevision:c.revision,accessEnc:'',refreshEnc:'',expiresAt:0,authorizationId},{upsert:true});
 });
 const url=new URL('https://www.figma.com/oauth');
 url.search=new URLSearchParams({client_id:c.clientId,redirect_uri:figmaRedirectUri,scope:scopes.join(' '),state,response_type:'code',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'}).toString();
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
  // The scopes asked for when this request began, so a configuration change mid-flow cannot widen or narrow it.
  const asked=state.scopes??figmaScopes,granted=token.scope?token.scope.split(/[ ,]+/).filter(Boolean):asked;
  if(!granted.includes('file_metadata:read'))throw AppError.conflict('Figma did not grant file metadata access. Reconnect with the requested permission.');
  if(asked.some(scope=>!granted.includes(scope)))throw AppError.conflict('Figma did not grant every permission Maple asked for. Reconnect and approve the requested permissions.');
  await actor(req);if((await config()).revision!==c.revision)throw AppError.conflict('Figma settings changed. Reconnect.');
  if(!(await connections().updateOne({_id:connectionKey(who),authorizationId:state.authorizationId,configRevision:c.revision},{$set:{accessEnc:encrypt(token.access_token),refreshEnc:encrypt(token.refresh_token),expiresAt:Date.now()+token.expires_in*1000,scopes:asked.filter(scope=>granted.includes(scope)),...(token.user_id_string?{accountId:token.user_id_string}:{})},$unset:{authorizationId:'',invalidAt:''}})).modifiedCount)throw AppError.conflict('The Figma connection was cancelled or replaced. Start again.');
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
  if(row.invalidAt)throw AppError.conflict(reconnectMessage);
  const current=async(record:Connection)=>{
   await actor(req);
   if((await config()).revision!==c.revision||!await connections().findOne({_id:key,configRevision:c.revision,accessEnc:record.accessEnc,refreshEnc:record.refreshEnc}))throw AppError.conflict('The Figma connection changed. Reconnect.');
   return {token:decrypt(record.accessEnc),configRevision:c.revision,accessEnc:record.accessEnc,refreshEnc:record.refreshEnc,scopes:grantedScopes(record)};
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
type Access=Awaited<ReturnType<typeof accessToken>>;
/**
 * Figma keeps one live grant per Figma user and app, so authorizing the same Figma identity
 * from another Maple account silently invalidates this one. Figma answers a dead token with
 * 401, or 403 and "Invalid token" (observed 4 Dec 2026). Record that on the connection so Maple
 * stops showing it as connected. A 404, or a 403 for another reason, is a file or scope
 * problem and leaves the connection alone.
 */
async function figmaGet(req:Request,access:Access,url:string){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+access.token}});
 if(response.status!==401&&response.status!==403)return boundedJSON(response);
 let rejected=response.status===401;
 if(!rejected){
  // Read a bounded prefix only to classify the refusal; provider error text is never echoed.
  const reader=response.body?.getReader();let text='',bytes=0;const decoder=new TextDecoder();
  try{for(;reader&&bytes<4096;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;text+=decoder.decode(next.value,{stream:true});}}catch{/* An unreadable body is treated as an ordinary refusal. */}finally{await reader?.cancel().catch(()=>{});}
  rejected=/invalid token|token (?:has )?expired/i.test(text.slice(0,4096));
 }else await response.body?.cancel();
 if(!rejected)throw AppError.unavailable('Your Figma account could not access this resource. Check file sharing and reconnect if needed.');
 const who=await actor(req);
 // Only the exact token Figma refused is marked; a connection replaced meanwhile is untouched.
 await connections().updateOne({_id:connectionKey(who),configRevision:access.configRevision,accessEnc:access.accessEnc},{$set:{invalidAt:new Date().toISOString()}});
 throw AppError.conflict(reconnectMessage);
}
async function assertCurrent(req:Request,access:Access){
 const who=await actor(req);
 if((await config()).revision!==access.configRevision||!await connections().findOne({_id:connectionKey(who),configRevision:access.configRevision,accessEnc:access.accessEnc,refreshEnc:access.refreshEnc}))throw AppError.conflict('The Figma connection changed. Reconnect.');
}
const linked=()=>db().collection<Handoff>('content_studio_settings');
async function linkedFile(projectId:string,itemId:string){
 const link=await linked().findOne({_id:`design-handoff:${itemId}:figma`,projectId,itemId});
 if(!link)throw AppError.conflict('Link a Figma file to this creative first.');
 const url=new URL(link.url),match=url.pathname.match(/^\/(?:design|file|board|slides|buzz|make|proto)\/([A-Za-z0-9_-]{1,160})(?:\/|$)/);
 if(url.protocol!=='https:'||!['www.figma.com','figma.com'].includes(url.hostname)||url.username||url.password||url.port||!match)throw AppError.badRequest('The linked URL must identify a Figma file.');
 return {link,fileKey:match[1]!};
}
export async function inspectFigmaFile(req:Request,projectId:string,itemId:string){
 await actor(req);await readStudio(req,projectId,itemId);
 const {link,fileKey}=await linkedFile(projectId,itemId),access=await accessToken(req);
 await assertCurrent(req,access);await readStudio(req,projectId,itemId);
 const result=await figmaGet(req,access,'https://api.figma.com/v1/files/'+encodeURIComponent(fileKey)+'/meta');
 // Never persist metadata fetched through one person's private connection for
 // other members to read. Recheck both Maple and Figma linkage after the request.
 await assertCurrent(req,access);await readStudio(req,projectId,itemId);
 if(!await linked().findOne({_id:link._id,projectId,itemId,version:link.version,url:link.url}))throw AppError.conflict('The linked file changed. Reload first.');
 const file=z.object({file:z.object({name:z.string().max(1000),last_touched_at:z.string().max(100).optional(),editorType:z.string().max(100).optional(),version:z.string().max(160).optional()})}).parse(result).file;
 return {fileKey,name:file.name,...(file.last_touched_at?{lastModified:file.last_touched_at}:{}),...(file.editorType?{editorType:file.editorType}:{}),...(file.version?{version:file.version}:{}),url:link.url};
}

// --- Bring finished Figma frames into Maple as review files (off by default) -----------------
// Runs only on an explicit request, with the requester's own Figma connection, and only for the
// slide frames the plugin manifest returned to Maple. The rendered files pass through the same
// private upload path, type and size limits and signature checks as a manual upload.
const renderMime={jpg:'image/jpeg',png:'image/png'} as const;
export type FigmaFrameFormat=keyof typeof renderMime;
// Figma serves renders from its own S3 bucket. Anything else is refused rather than fetched.
function renderUrl(value:string){
 const u=new URL(value),bucket=/^figma-[a-z0-9-]+\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(u.hostname)||(/^s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(u.hostname)&&/^\/figma-[a-z0-9-]+\//.test(u.pathname));
 if(u.protocol!=='https:'||u.username||u.password||u.port||!bucket)throw AppError.unavailable('Figma returned an unexpected download host.');
 return u.href;
}
export async function uploadFigmaFrames(req:Request,projectId:string,itemId:string,format:FigmaFrameFormat,expectedRevision:number,room:number,recheck:()=>Promise<void>):Promise<{uploaded:Asset[];skippedVideo:number}>{
 if(!figmaFrameRenderEnabled())throw AppError.notFound();
 await actor(req);
 const item=await readStudio(req,projectId,itemId,'download'),{link,fileKey}=await linkedFile(projectId,itemId);
 // A video slide's frame is only a poster; the original clip is attached from Maple instead.
 const returned=item.studio?.figma,all=item.studio?.slides??[],slides=all.filter(slide=>slide.type==='image');
 if(!returned?.nodes?.length)throw AppError.conflict('Return the deck from Figma with the Maple Content plugin first, so Maple knows which frames are the slides.');
 if(returned.fileKey!==fileKey)throw AppError.conflict('The deck was returned from a different Figma file than the one linked here. Link that file, or return the deck again.');
 const nodes=slides.map(slide=>returned.nodes!.find(node=>node.slideId===slide.id)?.nodeId);
 if(!slides.length||nodes.some(node=>!node))throw AppError.conflict('The slides changed since the deck was returned from Figma. Return it again before attaching frames.');
 if(slides.length>room)throw AppError.conflict(`This deck has ${slides.length} image slides, but the draft has room for ${Math.max(room,0)}. Remove attachments first.`);
 const access=await accessToken(req);
 if(!access.scopes.includes(figmaFrameScope))throw AppError.conflict('Reconnect your Figma account in My connections to let Maple render frames from files you can access.');
 const guard=async()=>{
  await assertCurrent(req,access);
  if((await readStudio(req,projectId,itemId,'download')).revision!==expectedRevision||!await linked().findOne({_id:link._id,projectId,itemId,version:link.version,url:link.url}))throw AppError.conflict('The creative or linked file changed. Reload before attaching frames.');
 };
 await guard();
 const query=new URLSearchParams({ids:nodes.join(','),format,scale:'1'});
 const result=z.object({images:z.record(z.string().max(64),z.string().url().max(4000).nullable())}).safeParse(await figmaGet(req,access,'https://api.figma.com/v1/images/'+encodeURIComponent(fileKey)+'?'+query));
 if(!result.success)throw AppError.unavailable('Figma returned an invalid response.');
 // Figma reports a frame it could not render as null rather than failing the request.
 const urls=nodes.map((node,i)=>{const url=result.data.images[node!];if(!url)throw AppError.conflict(`Figma could not render slide ${all.indexOf(slides[i]!)+1}. Check that its frame still exists in the linked file, then return the deck again.`);return renderUrl(url);});
 const uploaded:Asset[]=[];
 for(const url of urls){
  await guard();
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!response.ok||!response.body){await response.body?.cancel();throw AppError.unavailable('Figma no longer serves this render. Try attaching the frames again.');}
  const length=response.headers.get('content-encoding')?null:response.headers.get('content-length');
  const stream=Readable.fromWeb(response.body as unknown as WebStream<Uint8Array>) as unknown as Request;
  stream.get=((name:string)=>name==='content-type'?renderMime[format]:name==='content-length'?length??undefined:undefined) as Request['get'];
  uploaded.push(await upload(stream,projectId,itemId,async()=>{await recheck();await guard();}));
 }
 return {uploaded,skippedVideo:all.length-slides.length};
}
