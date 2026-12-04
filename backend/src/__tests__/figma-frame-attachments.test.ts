// Returning finished Figma frames to a draft. The feature is off unless the deployment sets
// FIGMA_FRAME_RENDER_ENABLED=true, because it needs Figma's file_content:read scope.
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import type {Request} from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {db,items,assets} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {figmaStatus,saveFigmaConfig,beginFigma,completeFigma,inspectFigmaFile} from '../modules/content/personal-figma.js';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';
const owner='100000000000000000000001',member='100000000000000000000002',project='200000000000000000000001';
const req={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}} as Request;
const png=readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url));
const fetchMock=vi.fn();let itemId:string,path:string;
const app=createApp(),bearer=(id=owner)=>signAccessToken({sub:id,email:id===owner?'owner@test.com':'member@test.com',role:id===owner?'owner':'member',ver:0});
const slide=(id:string,type:'image'|'video'='image')=>({id,type,heading:'Heading',body:'Body',visualPrompt:'',sourceIds:[],background:'#ffffff',textColor:'#112233',locked:true});
const settingsRows=()=>db().collection<{_id:string;[key:string]:unknown}>('content_studio_settings');
const item=()=>items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});
async function authorize(access:string){const start=await beginFigma(req);fetchMock.mockResolvedValueOnce(Response.json({access_token:access,refresh_token:'refresh-secret',expires_in:3600,user_id_string:'42'}));await completeFigma(req,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});return new URL(start.url);}
const returnedFrom=(fileKey:string,slides=[slide('s1'),slide('clip','video'),slide('s2')])=>items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{studio:{slides,updatedAt:new Date().toISOString(),updatedBy:owner,storyboardApproved:false,figma:{fileKey,importedAt:new Date().toISOString(),nodes:[{slideId:'s1',nodeId:'1:2'},{slideId:'clip',nodeId:'1:3'},{slideId:'s2',nodeId:'1:4'}]}}}} as never);
const attach=(body:Record<string,unknown>={},who=owner)=>request(app).post(path).auth(bearer(who),{type:'bearer'}).send({revision:0,channel:'instagram',format:'png',...body});
const file=(bytes:Buffer)=>new Response(new Uint8Array(bytes),{headers:{'content-length':String(bytes.length)}});
const renders={images:{'1:2':'https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/one','1:4':'https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/two'}};
beforeEach(async()=>{
 for(const c of await db().collections())await c.deleteMany({});vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:member,name:'Member',email:'member@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create({_id:project,title:'Marketing',status:'draft'});
 itemId=(await items().insertOne(createItem(project,{title:'Creative',channels:['instagram']},owner))).insertedId.toHexString();
 path=`/api/v1/content/projects/${project}/items/${itemId}/figma-frame-attachments`;
 await settingsRows().insertOne({_id:`design-handoff:${itemId}:figma`,projectId:project,itemId,url:'https://www.figma.com/design/ABC123/Maple',version:1});
 await saveFigmaConfig(req,{revision:0,clientId:'figma-app',clientSecret:'test-client-secret'});
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('while frame rendering is off (the default)',()=>{
 it('asks Figma for metadata only and the attachment route does not exist',async()=>{
  expect((await authorize('access-secret')).searchParams.get('scope')).toBe('file_metadata:read');
  await returnedFrom('ABC123');fetchMock.mockClear();
  expect((await request(app).post(path).send({revision:0,channel:'instagram'})).status).toBe(401);
  const response=await attach();expect(response.status).toBe(404);
  expect(fetchMock).not.toHaveBeenCalled();expect(await assets().countDocuments({})).toBe(0);expect((await item())!.revision).toBe(0);
  expect(await figmaStatus(req)).not.toHaveProperty('frameRender');
 });
});
describe('with FIGMA_FRAME_RENDER_ENABLED=true',()=>{
 beforeEach(()=>{vi.stubEnv('FIGMA_FRAME_RENDER_ENABLED','true');});
 it('leaves an existing metadata-only connection working and asks it to reconnect before rendering',async()=>{
  vi.stubEnv('FIGMA_FRAME_RENDER_ENABLED','false');await authorize('access-secret');vi.stubEnv('FIGMA_FRAME_RENDER_ENABLED','true');
  await returnedFrom('ABC123');
  expect(await figmaStatus(req)).toMatchObject({connected:true,scopes:['file_metadata:read','file_content:read'],frameRender:{enabled:true,granted:false}});
  fetchMock.mockResolvedValueOnce(Response.json({file:{name:'Still readable'}}));expect((await inspectFigmaFile(req,project,itemId)).name).toBe('Still readable');
  fetchMock.mockClear();const response=await attach();
  expect(response.status).toBe(409);expect(JSON.stringify(response.body)).toMatch(/Reconnect your Figma account/);expect(fetchMock).not.toHaveBeenCalled();
 });
 it('renders the returned slide frames with the caller\'s own token and attaches them through the upload path',async()=>{
  const url=await authorize('content-access');expect(url.searchParams.get('scope')).toBe('file_metadata:read file_content:read');
  expect((await figmaStatus(req)).frameRender).toEqual({enabled:true,granted:true});
  await returnedFrom('ABC123');fetchMock.mockClear();
  fetchMock.mockResolvedValueOnce(Response.json({err:null,...renders}));fetchMock.mockResolvedValueOnce(file(png));fetchMock.mockResolvedValueOnce(file(png));
  const response=await attach();
  expect(response.status,JSON.stringify(response.body)).toBe(201);expect(response.body).toMatchObject({attached:2,skippedVideo:1});
  const [render,first,second]=fetchMock.mock.calls as [string,RequestInit][];
  // Only the image slides' frames are requested, in slide order, at their native size.
  expect(render![0]).toBe('https://api.figma.com/v1/images/ABC123?ids=1%3A2%2C1%3A4&format=png&scale=1');
  expect((render![1].headers as Record<string,string>).Authorization).toBe('Bearer content-access');
  expect([first![0],second![0]]).toEqual(Object.values(renders.images));
  for(const [,init] of [first!,second!]){expect(init.redirect).toBe('error');expect(JSON.stringify(init)).not.toContain('content-access');}
  const saved=await item(),variant=saved!.variants.find(v=>v.channel==='instagram')!;
  expect(saved!.revision).toBe(1);expect(variant.assets).toHaveLength(2);expect(variant.assets.every(a=>a.mime==='image/png'&&a.size===png.length)).toBe(true);
  expect(await assets().countDocuments({projectId:project,itemId})).toBe(2);
  // The same request again is stale: nothing is rendered or stored twice.
  fetchMock.mockClear();expect((await attach()).status).toBe(409);expect(fetchMock).not.toHaveBeenCalled();expect(await assets().countDocuments({})).toBe(2);
 });
 it('refuses when Maple cannot tell which frames are the slides',async()=>{
  await authorize('content-access');fetchMock.mockClear();
  expect(JSON.stringify((await attach()).body)).toMatch(/Return the deck from Figma/);
  await returnedFrom('OTHERFILE');expect(JSON.stringify((await attach()).body)).toMatch(/different Figma file/);
  await returnedFrom('ABC123',[slide('s1'),slide('new-slide')]);expect(JSON.stringify((await attach()).body)).toMatch(/slides changed since/);
  await settingsRows().deleteOne({_id:`design-handoff:${itemId}:figma`});await returnedFrom('ABC123');
  const unlinked=await attach();expect(unlinked.status).toBe(409);expect(JSON.stringify(unlinked.body)).toMatch(/Link a Figma file/);
  expect(fetchMock).not.toHaveBeenCalled();expect(await assets().countDocuments({})).toBe(0);
 });
 it('refuses failed renders, unexpected hosts, mismatched bytes and a full draft without attaching anything',async()=>{
  await authorize('content-access');await returnedFrom('ABC123');
  fetchMock.mockResolvedValueOnce(Response.json({err:null,images:{'1:2':renders.images['1:2'],'1:4':null}}));
  const failed=await attach();expect(failed.status).toBe(409);expect(JSON.stringify(failed.body)).toMatch(/could not render slide 3/);
  fetchMock.mockResolvedValueOnce(Response.json({err:'Something went wrong',status:500,images:null}));
  expect(JSON.stringify((await attach()).body)).toMatch(/invalid response/);
  for(const bad of ['https://evil.example/images/one','http://figma-alpha-api.s3.us-west-2.amazonaws.com/images/one','https://figma-alpha-api.s3.us-west-2.amazonaws.com.evil.example/x','https://user:pw@figma-alpha-api.s3.us-west-2.amazonaws.com/images/one','https://169.254.169.254/latest/meta-data']){
   const before=fetchMock.mock.calls.length;fetchMock.mockResolvedValueOnce(Response.json({err:null,images:{'1:2':bad,'1:4':renders.images['1:4']}}));
   const response=await attach();expect(response.status,bad).toBeGreaterThanOrEqual(400);expect(fetchMock).toHaveBeenCalledTimes(before+1);
  }
  // JPEG was requested, so PNG bytes fail the upload path's signature check.
  fetchMock.mockResolvedValueOnce(Response.json({err:null,...renders}));fetchMock.mockResolvedValueOnce(file(png));
  expect((await attach({format:'jpg'})).status).toBeGreaterThanOrEqual(400);
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.assets':Array.from({length:9},(_,i)=>({id:String(i).padStart(24,'0'),size:1,sha256:'0'.repeat(64),mime:'image/png'}))}} as never);
  const before=fetchMock.mock.calls.length,full=await attach();
  expect(full.status).toBe(409);expect(JSON.stringify(full.body)).toMatch(/room for 1/);expect(fetchMock).toHaveBeenCalledTimes(before);
  expect(await assets().countDocuments({})).toBe(0);expect((await item())!.revision).toBe(0);
 });
 it('requires Maple upload permission on the item and marks a token Figma rejects',async()=>{
  await authorize('content-access');await returnedFrom('ABC123');fetchMock.mockClear();
  expect([403,404]).toContain((await attach({},member)).status);expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValueOnce(Response.json({status:403,err:'Invalid token'},{status:403}));
  const response=await attach();expect(response.status).toBe(409);expect(JSON.stringify(response.body)).toMatch(/no longer accepts this connection/);
  expect(await figmaStatus(req)).toMatchObject({connected:false,reconnect:true});expect(await assets().countDocuments({})).toBe(0);
 });
});
