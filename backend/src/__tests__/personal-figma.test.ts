import {beforeEach, afterEach, it, expect, vi} from 'vitest';
import type {Request} from 'express';
import {createHash} from 'node:crypto';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {db, items} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {decrypt,encrypt} from '../lib/crypto.js';
import {figmaStatus,saveFigmaConfig,beginFigma,completeFigma,disconnectFigma,inspectFigmaFile,figmaRedirectUri} from '../modules/content/personal-figma.js';
const owner='100000000000000000000001',member='100000000000000000000002',project='200000000000000000000001';
const req={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}} as Request;
const memberReq={admin:{id:member,email:'member@test.com',role:'member',tokenVersion:0}} as Request;
const settings={revision:0,clientId:'figma-app',clientSecret:'test-client-secret'};
const fetchMock=vi.fn();let itemId:string;
beforeEach(async()=>{
 for(const c of await db().collections())await c.deleteMany({});vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:member,name:'Member',email:'member@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create({_id:project,title:'Marketing',status:'draft'});
 itemId=(await items().insertOne(createItem(project,{title:'Creative',channels:['instagram']},owner))).insertedId.toHexString();
});
afterEach(()=>vi.unstubAllGlobals());
const token=(access='access-secret')=>({access_token:access,refresh_token:'refresh-secret',expires_in:3600,user_id_string:'123456789012345678901'});
async function connect(who=req){
 await saveFigmaConfig(req,settings);const start=await beginFigma(who);fetchMock.mockResolvedValueOnce(Response.json(token()));
 await completeFigma(who,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});
}
async function link(){await db().collection<{_id:string}>('content_studio_settings').insertOne({_id:`design-handoff:${itemId}:figma`,projectId:project,itemId,url:'https://www.figma.com/design/ABC123/Maple',version:1} as {_id:string});}
it('allows any current individual to connect personally and never reveals another account or app secrets',async()=>{
 await connect(memberReq);
 expect(await figmaStatus(memberReq)).toMatchObject({connected:true,manage:false,accountId:'123456789012345678901',scopes:['file_metadata:read']});
 expect(JSON.stringify(await figmaStatus(memberReq))).not.toMatch(/clientId|test-client-secret|access-secret|refresh-secret/);
 expect((await figmaStatus(req)).connected).toBe(false);
 const row=await db().collection<{_id:string;accessEnc:string}>('content_studio_settings').findOne({_id:'figma-user:'+member});
 expect(row!.accessEnc).not.toBe('access-secret');expect(decrypt(row!.accessEnc)).toBe('access-secret');
 await expect(saveFigmaConfig(memberReq,{...settings,revision:1})).rejects.toThrow();
});
it('uses PKCE and actor-bound, single-use state; sends secrets only to the fixed token endpoint',async()=>{
 await saveFigmaConfig(req,settings);const start=await beginFigma(memberReq),url=new URL(start.url),state=url.searchParams.get('state')!;
 expect(url.origin+url.pathname).toBe('https://www.figma.com/oauth');expect(url.searchParams.get('redirect_uri')).toBe(figmaRedirectUri);expect(url.searchParams.get('code_challenge_method')).toBe('S256');
 await expect(completeFigma(req,{state,code:'auth-code'})).rejects.toThrow(/expired/);expect(fetchMock).not.toHaveBeenCalled();
 fetchMock.mockResolvedValueOnce(Response.json(token()));await completeFigma(memberReq,{state,code:'auth-code'});
 const [destination,options]=fetchMock.mock.calls[0]!;expect(destination).toBe('https://api.figma.com/v1/oauth/token');
 expect(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url')).toBe(url.searchParams.get('code_challenge'));
 await expect(completeFigma(memberReq,{state,code:'auth-code'})).rejects.toThrow(/expired|used/);expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('denies legacy, inactive, setup-pending and revoked sessions',async()=>{
 await expect(figmaStatus({admin:{...req.admin,legacy:true}} as Request)).rejects.toThrow();
 await AdminUser.updateOne({_id:member},{$set:{active:false}});await expect(beginFigma(memberReq)).rejects.toThrow(/active/);
 await AdminUser.updateOne({_id:member},{$set:{active:true,setupPending:true}});await expect(figmaStatus(memberReq)).rejects.toThrow(/active/);
 await AdminUser.updateOne({_id:member},{$set:{setupPending:false,tokenVersion:1}});await expect(disconnectFigma(memberReq)).rejects.toThrow(/active/);
});
it('does not resurrect a disconnected account after code exchange returns',async()=>{
 await saveFigmaConfig(req,settings);const start=await beginFigma(memberReq);
 fetchMock.mockImplementationOnce(async()=>{await disconnectFigma(memberReq);return Response.json(token());});
 await expect(completeFigma(memberReq,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'})).rejects.toThrow(/cancelled|replaced/);
 expect((await figmaStatus(memberReq)).connected).toBe(false);
});
it('rejects stale app settings and ungranted permissions on callback',async()=>{
 await saveFigmaConfig(req,settings);const start=await beginFigma(memberReq);
 await saveFigmaConfig(req,{revision:1,clientId:'different-app'});
 await expect(completeFigma(memberReq,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'})).rejects.toThrow(/settings changed/);
 expect(fetchMock).not.toHaveBeenCalled();const next=await beginFigma(memberReq);
 fetchMock.mockResolvedValueOnce(Response.json({...token(),scope:'current_user:read'}));
 await expect(completeFigma(memberReq,{state:new URL(next.url).searchParams.get('state'),code:'code'})).rejects.toThrow(/did not grant/);
});
it('cannot use a personal connection to bypass Maple item access',async()=>{
 await connect(memberReq);await link();fetchMock.mockClear();
 await expect(inspectFigmaFile(memberReq,project,itemId)).rejects.toThrow(/permission/);expect(fetchMock).not.toHaveBeenCalled();
});
it('reads only the saved linked file with own token and returns bounded metadata without sharing it',async()=>{
 await connect();await link();fetchMock.mockResolvedValueOnce(Response.json({file:{name:'Maple design',last_touched_at:'2026-12-03T10:00:00Z',editorType:'figma',version:'42',creator:{email:'private@example.com'},thumbnail_url:'https://private.example.com'}}));
 expect(await inspectFigmaFile(req,project,itemId)).toEqual({fileKey:'ABC123',name:'Maple design',lastModified:'2026-12-03T10:00:00Z',editorType:'figma',version:'42',url:'https://www.figma.com/design/ABC123/Maple'});
 expect(fetchMock.mock.calls[1]![0]).toBe('https://api.figma.com/v1/files/ABC123/meta');expect(fetchMock.mock.calls[1]![1].headers.Authorization).toBe('Bearer access-secret');
 expect(await db().collection('content_studio_settings').countDocuments({name:'Maple design'})).toBe(0);
});
it('refreshes through modern token endpoint, retaining the existing refresh token when omitted',async()=>{
 await connect();await link();await db().collection<{_id:string}>('content_studio_settings').updateOne({_id:'figma-user:'+owner},{$set:{expiresAt:0}});
 fetchMock.mockResolvedValueOnce(Response.json({access_token:'new-access',expires_in:3600}));fetchMock.mockResolvedValueOnce(Response.json({file:{name:'Refreshed'}}));
 await inspectFigmaFile(req,project,itemId);expect(fetchMock.mock.calls[1]![0]).toBe('https://api.figma.com/v1/oauth/token');expect(fetchMock.mock.calls[1]![1].body.get('grant_type')).toBe('refresh_token');expect(fetchMock.mock.calls[2]![1].headers.Authorization).toBe('Bearer new-access');
 const row=await db().collection<{_id:string;refreshEnc:string}>('content_studio_settings').findOne({_id:'figma-user:'+owner});expect(decrypt(row!.refreshEnc)).toBe('refresh-secret');
});
it('does not return private metadata after access is revoked mid-request',async()=>{
 await connect();await link();fetchMock.mockImplementationOnce(async()=>{await AdminUser.updateOne({_id:owner},{$set:{active:false}});return Response.json({file:{name:'Private'}});});
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/active/);
});
it('refuses metadata after disconnect or a changed linked file',async()=>{
 await connect();await link();fetchMock.mockImplementationOnce(async()=>{await disconnectFigma(req);return Response.json({file:{name:'Private'}});});
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/changed/);
});
it('bounds provider responses and never echoes provider error bodies',async()=>{
 await connect();await link();fetchMock.mockResolvedValueOnce(new Response('secret body',{status:403}));
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/could not access/);
 fetchMock.mockResolvedValueOnce(new Response('x'.repeat(256*1024+1)));
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/oversized/);
});
it('cannot overwrite a newer connection after an in-flight refresh',async()=>{
 await connect();await link();const collection=db().collection<{_id:string;accessEnc:string}>('content_studio_settings');
 await collection.updateOne({_id:'figma-user:'+owner},{$set:{expiresAt:0}});
 fetchMock.mockImplementationOnce(async()=>{await collection.updateOne({_id:'figma-user:'+owner},{$set:{accessEnc:encrypt('newer-access'),refreshEnc:encrypt('newer-refresh')},$unset:{refreshLock:'',refreshUntil:''}});return Response.json({access_token:'old-result',expires_in:3600});});
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/changed/);
 expect(decrypt((await collection.findOne({_id:'figma-user:'+owner}))!.accessEnc)).toBe('newer-access');
});
it('expires OAuth state without contacting Figma',async()=>{
 await saveFigmaConfig(req,settings);const start=await beginFigma(memberReq),state=new URL(start.url).searchParams.get('state')!;
 await db().collection<{_id:string}>('content_studio_settings').updateOne({_id:'figma-oauth:'+createHash('sha256').update(state).digest('hex')},{$set:{expiresAt:Date.now()-1}});
 await expect(completeFigma(memberReq,{state,code:'code'})).rejects.toThrow(/expired/);expect(fetchMock).not.toHaveBeenCalled();
});
it('blocks refresh results when owner changes app configuration and never calls the file API',async()=>{
 await connect();await link();await db().collection<{_id:string}>('content_studio_settings').updateOne({_id:'figma-user:'+owner},{$set:{expiresAt:0}});
 fetchMock.mockImplementationOnce(async()=>{await saveFigmaConfig(req,{revision:1,clientId:'replacement-app'});return Response.json({access_token:'stale',expires_in:3600});});
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/settings changed/);expect(fetchMock).toHaveBeenCalledTimes(2);
 expect((await figmaStatus(req)).connected).toBe(false);
});
it('does not return metadata after the saved handoff changes during the request',async()=>{
 await connect();await link();fetchMock.mockImplementationOnce(async()=>{await db().collection<{_id:string}>('content_studio_settings').updateOne({_id:`design-handoff:${itemId}:figma`},{$set:{version:2,url:'https://www.figma.com/design/DIFFERENT/new'}});return Response.json({file:{name:'Old private design'}});});
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/linked file changed/);
});
// Figma keeps one live grant per Figma user and app: authorizing the same Figma identity from a
// second Maple account invalidates the first account's token. These are the responses Figma
// gives a dead token (observed 4 December 2026).
const reconnect=async(who=req)=>{const start=await beginFigma(who);fetchMock.mockResolvedValueOnce(Response.json(token('fresh-access')));await completeFigma(who,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});};
it('marks a connection as needing reconnection when Figma rejects its token, and clears it on reconnect',async()=>{
 await connect();await link();await reconnect(memberReq);
 for(const refusal of [Response.json({status:401,err:'Invalid token'},{status:401}),Response.json({status:403,err:'Invalid token'},{status:403})]){
  fetchMock.mockResolvedValueOnce(refusal);
  await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/no longer accepts this connection/);
  const status=await figmaStatus(req);expect(status).toMatchObject({configured:true,connected:false,reconnect:true});
  expect(JSON.stringify(status)).not.toMatch(/Invalid token|access-secret/);
  // No further request is sent with a token Figma has refused.
  fetchMock.mockClear();await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/Reconnect your Figma account/);expect(fetchMock).not.toHaveBeenCalled();
  // Another person's connection is unaffected.
  expect(await figmaStatus(memberReq)).toMatchObject({connected:true});expect(await figmaStatus(memberReq)).not.toHaveProperty('reconnect');
  await reconnect();
  const restored=await figmaStatus(req);expect(restored.connected).toBe(true);expect(restored).not.toHaveProperty('reconnect');
  fetchMock.mockResolvedValueOnce(Response.json({file:{name:'Back again'}}));expect((await inspectFigmaFile(req,project,itemId)).name).toBe('Back again');
  expect(fetchMock.mock.calls.at(-1)![1].headers.Authorization).toBe('Bearer fresh-access');
 }
});
it('keeps a connection when the refusal is about the file or scope, or the token was replaced meanwhile',async()=>{
 await connect();await link();
 for(const refusal of [Response.json({status:404,err:'Not found'},{status:404}),Response.json({status:403,err:'Invalid scope(s): file_metadata:read'},{status:403}),new Response('Forbidden',{status:403}),new Response('slow down',{status:429})]){
  fetchMock.mockResolvedValueOnce(refusal);
  await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/could not access|rate limit/);
  const status=await figmaStatus(req);expect(status.connected).toBe(true);expect(status).not.toHaveProperty('reconnect');
 }
 const collection=db().collection<{_id:string;accessEnc:string}>('content_studio_settings');
 fetchMock.mockImplementationOnce(async()=>{await collection.updateOne({_id:'figma-user:'+owner},{$set:{accessEnc:encrypt('newer-access')}});return Response.json({status:401,err:'Invalid token'},{status:401});});
 await expect(inspectFigmaFile(req,project,itemId)).rejects.toThrow(/no longer accepts/);
 expect((await figmaStatus(req)).connected).toBe(true);
});
it('keeps the metadata-only scope and an unchanged status while frame rendering is off',async()=>{
 await saveFigmaConfig(req,settings);const start=await beginFigma(req);
 expect(new URL(start.url).searchParams.get('scope')).toBe('file_metadata:read');
 fetchMock.mockResolvedValueOnce(Response.json(token()));await completeFigma(req,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});
 expect(Object.keys(await figmaStatus(req)).sort()).toEqual(['accountId','clientId','configured','connected','manage','redirectUri','revision','scopes']);
 expect((await figmaStatus(req)).scopes).toEqual(['file_metadata:read']);
});
