import {randomUUID} from 'node:crypto';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {Employee} from '../modules/team/team.model.js';
import {signAccessToken} from '../middleware/auth.js';
import {db,items} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
const app=createApp(),oid=()=>new mongoose.Types.ObjectId().toHexString();
const fetchMock=vi.fn(()=>{throw Error('Provider calls are forbidden in reviewer access tests');});
let reviewer:string,projectId:string,otherProjectId:string,itemId:string,otherItemId:string,base:string,token:string;
const call=(method:'get'|'post'|'put'|'patch'|'delete',path:string)=>request(app)[method]('/api/v1'+path).auth(token,{type:'bearer'});
const slides=[1,2].map(n=>({id:'slide-'+n,type:'image' as const,heading:'Synthetic slide '+n,body:'No customer data',visualPrompt:'',background:'#ffffff',textColor:'#111111',locked:false,sourceIds:[]}));
beforeEach(async()=>{
 vi.stubGlobal('fetch',fetchMock);fetchMock.mockClear();
 projectId=oid();otherProjectId=oid();reviewer=oid();const creator=oid();
 await Project.create([{_id:projectId,kind:'internal',title:'Synthetic vendor review',status:'draft',memberships:[],assigneeIds:[]},{_id:otherProjectId,kind:'internal',title:'Private unrelated project',status:'draft',memberships:[],assigneeIds:[]}]);
 const role=await AccessRole.create({name:'Restricted vendor reviewer',grants:[{resource:'projects',action:'read',scope:'all'},...['read','update','upload','download'].map(action=>({resource:'content',action,scope:'all'}))]});
 await AdminUser.create({_id:reviewer,name:'Synthetic reviewer',email:'reviewer@example.test',role:'member',active:true,setupPending:false,passwordHash:'unused',accessRoles:[{roleId:role.id,projectIds:[projectId]}]});
 token=signAccessToken({sub:reviewer,email:'reviewer@example.test',role:'member',ver:0});
 const make=(project:string)=>({...createItem(project,{title:'Pre-created synthetic carousel',format:'carousel',channels:['instagram']},creator),studio:{slides,updatedAt:new Date().toISOString(),updatedBy:creator,storyboardApproved:false}});
 itemId=(await items().insertOne(make(projectId))).insertedId.toHexString();otherItemId=(await items().insertOne(make(otherProjectId))).insertedId.toHexString();base=`/content/projects/${projectId}/items/${itemId}`;
});
afterEach(()=>{expect(fetchMock).not.toHaveBeenCalled();vi.unstubAllGlobals();});
it('lists and edits only the bound project without an Employee, membership or item assignment',async()=>{
 expect(await Employee.countDocuments()).toBe(0);expect((await Project.findById(projectId))?.memberships).toHaveLength(0);
 const projects=await call('get','/business/projects');expect(projects.status).toBe(200);expect(projects.body.items.map((p:{id:string})=>p.id)).toEqual([projectId]);
 expect((await call('get',`/business/projects/${projectId}`)).status).toBe(200);expect((await call('get',`/business/projects/${otherProjectId}`)).status).toBe(404);
 const list=await call('get',`/content/projects/${projectId}/items`);expect(list.status).toBe(200);expect(list.body.items.map((i:{id:string})=>i.id)).toEqual([itemId]);
 const detail=await call('get',base);expect(detail.status).toBe(200);expect(detail.body.item.capabilities).toMatchObject({update:true,upload:true,download:true,assign:false,submit:false,review:false,publish:false,archive:false,delete:false});
 const edited=await call('put',base+'/variants/instagram').send({revision:0,variantRevision:0,script:'Synthetic review edit'});expect(edited.status,JSON.stringify(edited.body)).toBe(200);
 expect((await call('get',base)).body.item.variants[0].script).toBe('Synthetic review edit');
 for(const path of [`/content/projects/${otherProjectId}/items`,`/content/projects/${otherProjectId}/items/${otherItemId}`,`/content/projects/${projectId}/items/${otherItemId}`])expect((await call('get',path)).status,path).toBe(404);
 expect((await call('patch',`/content/projects/${otherProjectId}/items/${otherItemId}`).send({revision:0,title:'Unauthorized edit'})).status).toBe(404);
 expect((await items().findOne({_id:new mongoose.Types.ObjectId(otherItemId)}))?.title).toBe('Pre-created synthetic carousel');
});
it('uses editable deck export, saved design links and personal status without generation grants',async()=>{
 const studio=await call('get',base+'/studio');expect(studio.status).toBe(200);expect(studio.body.capabilities).toEqual({edit:true,export:true,generate:false});
 const deck=await call('get',base+'/studio/export');expect(deck.status).toBe(200);expect(deck.body.slides).toHaveLength(2);
 const saved=await call('put',base+'/studio').send({revision:0,slides:slides.map(s=>({...s,heading:s.heading+' edited'}))});expect(saved.status,JSON.stringify(saved.body)).toBe(200);
 for(const [provider,url] of [['canva','https://www.canva.com/design/SYNTHETIC/edit'],['figma','https://www.figma.com/design/SYNTHETIC/review']])expect((await call('put',base+'/handoffs').send({revision:1,provider,url,linkVersion:0})).status).toBe(200);
 const handoffs=await call('get',base+'/handoffs');expect(handoffs.status).toBe(200);expect(handoffs.body.links).toHaveLength(2);expect(handoffs.body).toMatchObject({canEdit:true,canDownload:true});
 const exports=await call('get',base+'/canva/exports');expect(exports.status).toBe(200);expect(exports.body.job).toBeNull();
 await db().collection('content_studio_settings').insertMany([{_id:('canva-user:'+oid()) as never,configRevision:0,accessEnc:'foreign-canva-secret',refreshEnc:'foreign-refresh'},{_id:('figma-user:'+oid()) as never,configRevision:0,accessEnc:'foreign-figma-secret',refreshEnc:'foreign-refresh',accountId:'foreign-private-account'}]);
 const canva=await call('get','/content/studio/connectors'),figma=await call('get','/content/studio/connectors/figma');expect(canva.status).toBe(200);expect(canva.body).toMatchObject({manage:false,canva:{connected:false}});expect(figma.status).toBe(200);expect(figma.body).toMatchObject({manage:false,connected:false});expect(JSON.stringify([canva.body,figma.body])).not.toMatch(/foreign-|secretEnc|accessEnc|refreshEnc/);
 // The legacy project settings endpoint needs generation.read; the handoff UI
 // uses the personal /studio/connectors endpoint tested above instead.
 expect((await call('get',`/content/projects/${projectId}/connectors`)).status).toBe(403);
 expect((await call('get',`/content/projects/${otherProjectId}/items/${otherItemId}/handoffs`)).status).toBe(403);
 expect((await call('put',`/content/projects/${otherProjectId}/items/${otherItemId}/handoffs`).send({revision:0,provider:'figma',url:'https://www.figma.com/design/SYNTHETIC/review',linkVersion:0})).status).toBe(403);
});
it('uploads and downloads local synthetic media without granting other-project media access',async()=>{
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)]);
 const upload=await call('post',base+'/assets').set('Content-Type','image/png').send(png);expect(upload.status,JSON.stringify(upload.body)).toBe(201);
 const asset=upload.body.asset.id;expect((await call('get',`/content/projects/${projectId}/assets/${asset}`)).body).toEqual(png);
 expect((await call('get',`/content/projects/${otherProjectId}/assets/${asset}`)).status).toBe(404);
 expect((await call('post',`/content/projects/${otherProjectId}/items/${otherItemId}/assets`).set('Content-Type','image/png').send(png)).status).toBe(404);
});
it('denies HR, payroll, directory, clients, sales and settings routes',async()=>{
 for(const path of ['/team/employees','/team/payroll','/business/people','/business/clients','/admin/leads','/admin/inquiries','/access/roles','/access/accounts','/content/studio/settings',`/content/projects/${projectId}/creative-settings`,`/content/projects/${projectId}/automation`])expect((await call('get',path)).status,path).toBe(403);
 for(const path of ['/content/studio/connectors','/content/studio/connectors/figma','/content/studio/settings'])expect((await call('put',path).send({})).status,path).toBe(403);
});
it('denies creation, assignment, generation, review and publishing mutations',async()=>{
 expect((await call('post',`/content/projects/${projectId}/items`).send({title:'Not allowed',channels:['instagram']})).status).toBe(403);
 expect((await call('patch',base).send({revision:0,ownerId:reviewer})).status).toBe(403);
 for(const action of ['submit','approve','publish'])expect((await call('post',base+'/variants/instagram/'+action).send({revision:0,variantRevision:0,publishedUrl:'https://example.test/synthetic'})).status,action).toBe(403);
 expect((await call('post',`/content/projects/${projectId}/automation/run`).send({})).status).toBe(403);
 expect((await call('post',base+'/copywriting').send({revision:0,variantRevision:0,channel:'instagram',prompt:'Synthetic test',currentScript:'',eventId:randomUUID(),contextToken:'0'.repeat(64)})).status).toBe(403);
 expect((await call('post',base+'/publishing').send({})).status).toBe(403);
 expect(await db().collection('content_ai_jobs').countDocuments()).toBe(0);expect(await db().collection('content_studio_jobs').countDocuments()).toBe(0);expect(await db().collection('content_publishing_jobs').countDocuments()).toBe(0);
});
