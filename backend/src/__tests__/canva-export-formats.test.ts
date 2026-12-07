import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import type {Request} from 'express';
import request from 'supertest';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {db,items} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {saveConnectorConfig,beginCanva,completeCanva,disconnectCanva,saveHandoff,canvaExportFormats} from '../modules/content/creative-connectors.js';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';

// The read-only check that says whether Canva will export the linked design as PowerPoint.
const owner='100000000000000000000001',member='100000000000000000000002',project='200000000000000000000001';
const req={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}} as Request;
const settings={revision:0,canvaClientId:'client-id',canvaClientSecret:'test-secret-value',adobeClientId:'',adobeAppName:'Maple Studios',adobeEnabled:false};
let itemId:string;const fetchMock=vi.fn();
async function connect(){await saveConnectorConfig(req,settings);const start=await beginCanva(req,project);fetchMock.mockResolvedValueOnce(Response.json({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600}));await completeCanva(req,{state:new URL(start.url).searchParams.get('state'),code:'auth-code'});}
beforeEach(async()=>{for(const c of await db().collections())await c.deleteMany({});vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:member,name:'Member',email:'member@test.com',role:'member',passwordHash:'unused'}]);await Project.create([{_id:project,title:'Marketing',status:'draft'}]);itemId=(await items().insertOne(createItem(project,{title:'Synthetic deck',channels:['instagram']},owner))).insertedId.toHexString();});
afterEach(()=>vi.unstubAllGlobals());

it('reports the formats Canva offers for the linked design and whether PowerPoint covers every page',async()=>{
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 fetchMock.mockResolvedValueOnce(Response.json({formats:{pdf:{},png:{},pptx:{},mp4:{page_numbers:[2]},'bad key':{}}}));
 expect(await canvaExportFormats(req,project,itemId)).toEqual({designId:'DA123',pptx:'all_pages',formats:[{type:'pdf',allPages:true},{type:'png',allPages:true},{type:'pptx',allPages:true},{type:'mp4',allPages:false,pages:1}]});
 const [url,init]=fetchMock.mock.calls.at(-1)! as [string,RequestInit];
 expect(url).toBe('https://api.canva.com/rest/v1/designs/DA123/export-formats');expect(init.method).toBe('GET');
 fetchMock.mockResolvedValueOnce(Response.json({formats:{pdf:{},png:{}}}));
 expect((await canvaExportFormats(req,project,itemId)).pptx).toBe('not_offered');
 fetchMock.mockResolvedValueOnce(Response.json({formats:{pptx:{page_numbers:[1,3]}}}));
 expect((await canvaExportFormats(req,project,itemId)).pptx).toBe('some_pages');
 // Nothing is saved: no export record, and the link is untouched.
 expect(await db().collection('content_studio_settings').countDocuments({_id:{$regex:'^canva-export:'} as never})).toBe(0);
});
it('needs a linked design, the caller\'s own connection and read access to the item',async()=>{
 await connect();
 await expect(canvaExportFormats(req,project,itemId)).rejects.toThrow(/Link a Canva/);
 await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 // A connection removed while Canva is answering is not trusted.
 fetchMock.mockImplementationOnce(async()=>{await disconnectCanva(req);return Response.json({formats:{pptx:{}}});});
 await expect(canvaExportFormats(req,project,itemId)).rejects.toThrow(/changed/);
 const calls=fetchMock.mock.calls.length;
 await expect(canvaExportFormats(req,project,itemId)).rejects.toThrow(/Connect your own Canva account/);
 // A member without a role on the project is refused before Canva is called.
 const second={admin:{id:member,email:'member@test.com',role:'member',tokenVersion:0}} as Request;
 await expect(canvaExportFormats(second,project,itemId)).rejects.toThrow();
 expect(fetchMock.mock.calls.length).toBe(calls);
});
it('is served on its own route, signed in only',async()=>{
 await connect();await saveHandoff(req,project,itemId,{revision:0,provider:'canva',url:'https://www.canva.com/design/DA123/edit'});
 const app=createApp(),path=`/api/v1/content/projects/${project}/items/${itemId}/canva/export-formats`;
 expect((await request(app).get(path)).status).toBe(401);
 fetchMock.mockResolvedValueOnce(Response.json({formats:{pptx:{}}}));
 const response=await request(app).get(path).set('Authorization','Bearer '+signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}));
 expect(response.status).toBe(200);expect(response.body).toMatchObject({designId:'DA123',pptx:'all_pages'});expect(JSON.stringify(response.body)).not.toContain('access-secret');
});
