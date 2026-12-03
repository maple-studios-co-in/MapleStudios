import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import type {Request} from 'express';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {db,items} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {saveConnectorConfig,connectorStatus,beginCanva,completeCanva,disconnectCanva,saveHandoff,readHandoffs,createCanvaDesign,startCanvaExport,canvaExportStatus,designLink} from '../modules/content/creative-connectors.js';
const owner='100000000000000000000001',member='100000000000000000000002',project='200000000000000000000001',other='200000000000000000000002';
const req={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}} as Request;
let itemId:string;const fetchMock=vi.fn();
const settings={revision:0,canvaClientId:'client-id',canvaClientSecret:'test-secret-value',adobeClientId:'',adobeAppName:'Maple Studios',adobeEnabled:false};
beforeEach(async()=>{for(const c of await db().collections())await c.deleteMany({});vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:member,name:'Member',email:'member@test.com',role:'member',passwordHash:'unused'}]);await Project.create([{_id:project,title:'Marketing',status:'draft'},{_id:other,title:'Other',status:'draft'}]);itemId=(await items().insertOne(createItem(project,{title:'Creative',channels:['instagram']},owner))).insertedId.toHexString();});
afterEach(()=>vi.unstubAllGlobals());
async function connect(){await saveConnectorConfig(req,settings);const start=await beginCanva(req,project);fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600})));await completeCanva(req,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});}
it('keeps credentials encrypted and accepts changes only from a current owner',async()=>{await saveConnectorConfig(req,settings);const wire=await connectorStatus(req,project);expect(wire.canva).toMatchObject({configured:true,connected:false});expect(JSON.stringify(wire)).not.toContain('test-secret-value');expect(JSON.stringify(await db().collection('content_studio_settings').findOne({_id:'creative-connectors' as never}))).not.toContain('test-secret-value');await expect(saveConnectorConfig({...req,admin:{...req.admin!,id:member}} as Request,{...settings,revision:1})).rejects.toThrow();await expect(saveConnectorConfig(req,settings)).rejects.toThrow(/changed/);});
it('uses PKCE, binds one-time state to the current actor and never exposes tokens',async()=>{await saveConnectorConfig(req,settings);const start=await beginCanva(req,project),url=new URL(start.url),state=url.searchParams.get('state');expect(url.searchParams.get('code_challenge')).toHaveLength(43);expect(url.searchParams.get('code_challenge_method')).toBe('s256');await expect(completeCanva({...req,admin:{...req.admin!,id:member}} as Request,{state,code:'code'})).rejects.toThrow(/expired/);expect(fetchMock).not.toHaveBeenCalled();fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600})));expect(await completeCanva(req,{state,code:'code'})).toMatchObject({connected:true,projectId:project});await expect(completeCanva(req,{state,code:'code'})).rejects.toThrow(/expired/);expect(JSON.stringify(await connectorStatus(req,project))).not.toContain('access-secret');await disconnectCanva(req);expect((await connectorStatus(req,project)).canva.connected).toBe(false);});
it('rejects expired OAuth state and configuration changes before exchange',async()=>{await saveConnectorConfig(req,settings);const start=await beginCanva(req,project);await db().collection('content_studio_settings').updateMany({_id:{$regex:'^canva-oauth:'} as never},{$set:{expiresAt:0}});await expect(completeCanva(req,{state:new URL(start.url).searchParams.get('state'),code:'code'})).rejects.toThrow(/expired/);expect(fetchMock).not.toHaveBeenCalled();});
it('validates design hosts and keeps linked files scoped and revision-aware',async()=>{for(const url of ['https://canva.com.evil.test/design/a','https://user:pass@canva.com/design/a','http://canva.com/design/a','https://canva.com:8443/design/a'])expect(()=>designLink('canva',url)).toThrow();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});expect((await readHandoffs(req,project,itemId)).links[0]).toMatchObject({provider:'canva',stale:false});await expect(readHandoffs(req,other,itemId)).rejects.toThrow();await expect(saveHandoff(req,project,itemId,{revision:9,provider:'figma',url:'https://figma.com/design/abc'})).rejects.toThrow(/changed/);await Project.updateOne({_id:project},{$set:{status:'archived'}});await expect(saveHandoff(req,project,itemId,{revision:0,provider:'figma',url:'https://figma.com/design/abc'})).rejects.toThrow(/Reopen/);});
it('does not repeat uncertain design creation and rejects stale items before remote calls',async()=>{await connect();fetchMock.mockRejectedValueOnce(new Error('Socket lost'));const input={revision:0,requestId:crypto.randomUUID()};await expect(createCanvaDesign(req,project,itemId,input)).rejects.toThrow(/Check your Canva/);const calls=fetchMock.mock.calls.length;await expect(createCanvaDesign(req,project,itemId,input)).rejects.toThrow(/already sent/);await expect(createCanvaDesign(req,project,itemId,{...input,revision:99})).rejects.toThrow(/changed/);expect(fetchMock).toHaveBeenCalledTimes(calls);});
it('creates a tracked blank design and binds export polling to actor and item',async()=>{await connect();fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({design:{id:'DA123',urls:{edit_url:'https://www.canva.com/design/DA123/edit'}}})));const links=await createCanvaDesign(req,project,itemId,{revision:0,requestId:crypto.randomUUID()});expect(links.links[0]).toMatchObject({designId:'DA123',sourceRevision:0});fetchMock.mockResolvedValueOnce(Response.json({formats:{png:{}}}));fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({job:{id:'EX123'}})));expect(await startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1})).toEqual({jobId:'EX123'});await expect(canvaExportStatus(req,project,itemId,'wrong')).rejects.toThrow();fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({job:{id:'EX123',status:'success',urls:['https://export.canva.com/file.png']}})));expect(await canvaExportStatus(req,project,itemId,'EX123')).toMatchObject({status:'success'});fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({job:{id:'EX123',status:'success',urls:['https://evil.test/file.png']}})));await expect(canvaExportStatus(req,project,itemId,'EX123')).rejects.toThrow(/unexpected/);});
it('routes require authentication and never expose provider credentials',async()=>{const request=(await import('supertest')).default;const {createApp}=await import('../app.js');const {signAccessToken}=await import('../middleware/auth.js');const app=createApp();expect((await request(app).get(`/api/v1/content/projects/${project}/connectors`)).status).toBe(401);const token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0});const response=await request(app).get(`/api/v1/content/projects/${project}/connectors`).auth(token,{type:'bearer'});expect(response.status).toBe(200);expect(response.body.canva.configured).toBe(false);});
it('does not restore a connection disconnected during the OAuth token exchange',async()=>{
 await saveConnectorConfig(req,settings);const start=await beginCanva(req,project);
 fetchMock.mockImplementationOnce(async()=>{await disconnectCanva(req);return Response.json({access_token:'late-access',refresh_token:'late-refresh',expires_in:3600});});
 await expect(completeCanva(req,{state:new URL(start.url).searchParams.get('state'),code:'code'})).rejects.toThrow(/cancelled|replaced/);
 expect((await connectorStatus(req,project)).canva.connected).toBe(false);
});
it('stops a refresh when company connector settings change during token exchange',async()=>{
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 await db().collection('content_studio_settings').updateOne({_id:('canva-user:'+owner) as never},{$set:{expiresAt:0}});
 fetchMock.mockImplementationOnce(async()=>{await saveConnectorConfig(req,{...settings,revision:1});return Response.json({access_token:'late-access',refresh_token:'late-refresh',expires_in:3600});});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'SHOULD_NOT_SEND'}}));
 await expect(startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1})).rejects.toThrow(/changed|Reconnect/);
 expect(fetchMock).toHaveBeenCalledTimes(2);expect((await connectorStatus(req,project)).canva.connected).toBe(false);
});
it('does not exchange a stale refresh snapshot or delete the newer connection',async()=>{
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 const {encrypt,decrypt}=await import('../lib/crypto.js'),key='canva-user:'+owner;
 await db().collection('content_studio_settings').updateOne({_id:key as never},{$set:{expiresAt:0}});
 const prototype=Object.getPrototypeOf(db().collection('content_studio_settings')),original=prototype.findOne;let changed=false;
 const spy=vi.spyOn(prototype,'findOne').mockImplementation(async function(this:unknown,...args:unknown[]){
  const result=await Reflect.apply(original,this,args);
  if(!changed&&(args[0] as {_id?:string})?._id===key&&result?.refreshEnc){changed=true;await db().collection('content_studio_settings').updateOne({_id:key as never},{$set:{accessEnc:encrypt('new-access'),refreshEnc:encrypt('new-refresh'),expiresAt:Date.now()+3600000}});}
  return result;
 });
 fetchMock.mockResolvedValueOnce(Response.json({access_token:'stale-exchange',refresh_token:'stale-refresh',expires_in:3600}));
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'SHOULD_NOT_SEND'}}));
 try{await expect(startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1})).rejects.toThrow(/changed|reconnecting/);expect(fetchMock).toHaveBeenCalledTimes(1);const saved=await db().collection('content_studio_settings').findOne({_id:key as never});expect(decrypt(saved!.refreshEnc)).toBe('new-refresh');}finally{spy.mockRestore();}
});
it('lets an ordinary member connect privately without generation or project grants',async()=>{
 await saveConnectorConfig(req,settings);
 const staff={admin:{id:member,email:'member@test.com',role:'member',tokenVersion:0}} as Request;
 const status=await connectorStatus(staff);
 expect(status.manage).toBe(false);expect(status.canva.clientId).toBeUndefined();
 const start=await beginCanva(staff);
 fetchMock.mockResolvedValueOnce(Response.json({access_token:'member-access',refresh_token:'member-refresh',expires_in:3600}));
 await completeCanva(staff,{state:new URL(start.url).searchParams.get('state'),code:'member-code'});
 expect((await connectorStatus(staff)).canva.connected).toBe(true);
 expect((await connectorStatus(req)).canva.connected).toBe(false);
 await expect(saveConnectorConfig(staff,{...settings,revision:1})).rejects.toThrow();
 await expect(createCanvaDesign(staff,project,itemId,{revision:0,requestId:crypto.randomUUID()})).rejects.toThrow();
 await disconnectCanva(req);expect((await connectorStatus(staff)).canva.connected).toBe(true);
 await disconnectCanva(staff);expect((await connectorStatus(staff)).canva.connected).toBe(false);
});
it('rejects a callback from another member and an inactive personal account',async()=>{
 await saveConnectorConfig(req,settings);const start=await beginCanva(req);
 const staff={admin:{id:member,email:'member@test.com',role:'member',tokenVersion:0}} as Request;
 await expect(completeCanva(staff,{state:new URL(start.url).searchParams.get('state'),code:'wrong-actor'})).rejects.toThrow();
 expect(fetchMock).not.toHaveBeenCalled();
 await AdminUser.updateOne({_id:member},{$set:{active:false}});
 await expect(connectorStatus(staff)).rejects.toThrow();await expect(beginCanva(staff)).rejects.toThrow();
});

it('requires actual design paths and never saves temporary Canva return URLs',async()=>{
 for(const value of ['https://canva.com/','https://canva.com/api/design/opaque/edit'])expect(()=>designLink('canva',value)).toThrow(/design/);
 expect(()=>designLink('figma','https://figma.com/community')).toThrow(/file/);
 await connect();fetchMock.mockResolvedValueOnce(Response.json({design:{id:'DA123',urls:{edit_url:'https://www.canva.com/api/design/private-return-token/edit'}}}));
 expect((await createCanvaDesign(req,project,itemId,{revision:0,requestId:crypto.randomUUID()})).links[0]?.url).toBe('https://www.canva.com/design/DA123/edit');
});
it('checks only the linked Canva design and returns private, minimal metadata',async()=>{
 const {inspectCanvaDesign}=await import('../modules/content/creative-connectors.js');
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 fetchMock.mockResolvedValueOnce(Response.json({design:{id:'DA123',title:'Private title',updated_at:1700000000,page_count:3,owner:{email:'secret@example.com'},urls:{edit_url:'private'}}}));
 expect(await inspectCanvaDesign(req,project,itemId)).toEqual({designId:'DA123',title:'Private title',updatedAt:1700000000,pageCount:3});
 expect(fetchMock.mock.calls[1]![0]).toBe('https://api.canva.com/rest/v1/designs/DA123');
 expect(JSON.stringify(await readHandoffs(req,project,itemId))).not.toContain('Private title');
 fetchMock.mockImplementationOnce(async()=>{await disconnectCanva(req);return Response.json({design:{id:'DA123',title:'Private'}});});
 await expect(inspectCanvaDesign(req,project,itemId)).rejects.toThrow(/changed/);
});
it('preflights whole-design formats before starting and resumes only own current exports',async()=>{
 const {recentCanvaExport}=await import('../modules/content/creative-connectors.js');
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 fetchMock.mockResolvedValueOnce(Response.json({formats:{png:{page_numbers:[1]},pdf:{}}}));
 await expect(startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1})).rejects.toThrow(/all pages/);
 fetchMock.mockResolvedValueOnce(Response.json({formats:{png:{},pdf:{}}}));fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXNEW'}}));
 await startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1});
 expect((await recentCanvaExport(req,project,itemId)).job).toMatchObject({jobId:'EXNEW',format:'png'});
 await AdminUser.updateOne({_id:member},{$set:{role:'owner'}});const second={admin:{id:member,role:'owner',tokenVersion:0}} as Request;
 expect((await recentCanvaExport(second,project,itemId)).job).toBeNull();
 await expect(canvaExportStatus(second,project,itemId,'EXNEW')).rejects.toThrow();
 await saveHandoff(req,project,itemId,{revision:0,linkVersion:1,provider:'canva',url:'https://www.canva.com/design/DA456/edit'});
 expect((await recentCanvaExport(req,project,itemId)).job).toBeNull();
 await expect(canvaExportStatus(req,project,itemId,'EXNEW')).rejects.toThrow(/changed/);
});
it('expires resumed exports and reports provider failures without returning provider messages',async()=>{
 const {recentCanvaExport}=await import('../modules/content/creative-connectors.js');
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 fetchMock.mockResolvedValueOnce(Response.json({formats:{png:{}}}));fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXFAIL'}}));await startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1});
 fetchMock.mockResolvedValueOnce(Response.json({job:{id:'EXFAIL',status:'failed',error:{code:'approval_required',message:'secret details'}}}));
 const result=await canvaExportStatus(req,project,itemId,'EXFAIL');expect(result.message).toMatch(/approval/);expect(JSON.stringify(result)).not.toContain('secret details');
 await db().collection('content_studio_settings').updateOne({_id:`canva-export:${owner}:EXFAIL` as never},{$set:{createdAt:new Date(Date.now()-25*3600000).toISOString()}});
 expect((await recentCanvaExport(req,project,itemId)).job).toBeNull();await expect(canvaExportStatus(req,project,itemId,'EXFAIL')).rejects.toThrow(/expired/);
});

it('blocks stale export requests and rechecks permissions and linkage during provider calls',async()=>{
 const {inspectCanvaDesign}=await import('../modules/content/creative-connectors.js');
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 fetchMock.mockClear();await expect(startCanvaExport(req,project,itemId,{format:'png',revision:9,linkVersion:1})).rejects.toThrow(/changed/);expect(fetchMock).not.toHaveBeenCalled();
 fetchMock.mockImplementationOnce(async()=>{await saveHandoff(req,project,itemId,{revision:0,provider:'canva',linkVersion:1,url:'https://www.canva.com/design/DA456/edit'});return Response.json({formats:{png:{}}});});
 await expect(startCanvaExport(req,project,itemId,{format:'png',revision:0,linkVersion:1})).rejects.toThrow(/changed/);expect(fetchMock).toHaveBeenCalledTimes(1);
 fetchMock.mockImplementationOnce(async()=>{await AdminUser.updateOne({_id:owner},{$set:{active:false}});return Response.json({design:{id:'DA456',title:'Private'}});});
 await expect(inspectCanvaDesign(req,project,itemId)).rejects.toThrow(/session/);
});
