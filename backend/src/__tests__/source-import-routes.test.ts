import { beforeEach, afterEach, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { signAccessToken } from '../middleware/auth.js';
import { AdminUser } from '../modules/auth/admin.model.js';
import { AccessRole } from '../modules/access/model.js';
import { Project } from '../modules/business/business.model.js';
import { db } from '../modules/content/storage.js';
import { marketingProject as projectId } from '../modules/content/automation.js';
const app=createApp();
afterEach(async()=>{for(const name of ['content_source_imports','content_ideas','content_idea_history','content_control','content_media.files','content_media.chunks','content_assets'])await db().collection(name).deleteMany({});});
let token:string,actor:string;
const base=`/api/v1/content/projects/${projectId}`;
const call=(method:'post'|'get',path:string,auth=token)=>request(app)[method](base+path).auth(auth,{type:'bearer'});
beforeEach(async()=>{for(const name of ['content_source_imports','content_ideas','content_idea_history','content_control','content_media.files','content_media.chunks','content_assets'])await db().collection(name).deleteMany({});const user=await AdminUser.create({name:'Owner',email:'import@example.test',role:'owner',passwordHash:'unused'});actor=user.id;token=signAccessToken({sub:user.id,email:user.email,role:'owner',ver:0});await Project.create({_id:projectId,kind:'internal',title:'Marketing',status:'draft'});});
async function preview(){const r=await call('post','/source-imports/file').set('Content-Type','application/octet-stream').set('X-Source-Mime','text/plain').set('X-Source-Name','brief.txt').set('X-Source-Metadata',encodeURIComponent(JSON.stringify({purpose:'factual_evidence',owner:'Uploader',rightsDeclaration:'Reference only'}))).send(Buffer.from('Source facts.\n\nSecond paragraph.'));expect(r.status,JSON.stringify(r.body)).toBe(201);return r.body.source;}
it('keeps extraction private until explicit visibility confirmation and preserves provenance',async()=>{
 const source=await preview();expect(await db().collection('content_ideas').countDocuments()).toBe(0);
 const payload={revision:1,title:'A researched topic',angle:'Use source facts.',shareWithProject:true};
 expect((await call('post',`/source-imports/${source._id}/confirm`).send({...payload,shareWithProject:false})).status).toBe(400);
 expect((await call('post',`/source-imports/${source._id}/confirm`).send({...payload,revision:0})).status).toBe(409);
 const done=await call('post',`/source-imports/${source._id}/confirm`).send(payload);expect(done.status,JSON.stringify(done.body)).toBe(201);
 expect(done.body.idea.sourceImportIds).toEqual([source._id]);expect(done.body.idea.provenance.provider).toBe('manual');
 const stored=await db().collection('content_source_imports').findOne({_id:source._id});expect(stored?.actorId).toBe(actor);expect(stored?.sections[1].locator).toBe('Paragraph 2');
 expect((await call('post',`/source-imports/${source._id}/confirm`).send(payload)).status).toBe(200);
 expect(await db().collection('content_ideas').countDocuments()).toBe(1);
});
it('reauthorizes previews after grant revocation and hides them from another actor',async()=>{
 const source=await preview();const other=await AdminUser.create({name:'Other',email:'other@example.test',role:'owner',passwordHash:'unused'});
 const otherToken=signAccessToken({sub:other.id,email:other.email,role:'owner',ver:0});
 expect((await call('get',`/source-imports/${source._id}`,otherToken)).status).toBe(404);
 await AdminUser.updateOne({_id:actor},{$set:{active:false}});
 expect([401,403]).toContain((await call('get',`/source-imports/${source._id}`)).status);
});
it('denies create without current ideas permission and denies other project scope',async()=>{
 const role=await AccessRole.create({name:'Reader',key:'source-reader',status:'active',grants:[{resource:'ideas',action:'read',scope:'all'}]});
 await AdminUser.updateOne({_id:actor},{$set:{role:'staff',accessRoles:[{roleId:String(role._id),projectIds:null}]}});
 expect((await call('post','/source-imports/file').set('Content-Type','application/octet-stream').set('X-Source-Mime','text/plain').set('X-Source-Name','brief.txt').set('X-Source-Metadata',encodeURIComponent(JSON.stringify({purpose:'factual_evidence',owner:'Uploader',rightsDeclaration:'Reference only'}))).send(Buffer.from('Secret'))).status).toBe(403);
 expect((await request(app).get('/api/v1/content/projects/000000000000000000000001/source-imports/000000000000000000000002').auth(token,{type:'bearer'})).status).toBe(403);
});
it('enforces shared storage quota before retaining an extraction',async()=>{
 await db().collection('content_control').insertOne({_id:'quota' as never,bytes:Number(process.env.CONTENT_QUOTA_BYTES??1024**3)});
 const r=await call('post','/source-imports/file').set('Content-Type','application/octet-stream').set('X-Source-Mime','text/plain').set('X-Source-Name','brief.txt').set('X-Source-Metadata',encodeURIComponent(JSON.stringify({purpose:'factual_evidence',owner:'Uploader',rightsDeclaration:'Reference only'}))).send(Buffer.from('Facts'));
 expect(r.status).toBe(413);expect(await db().collection('content_source_imports').countDocuments()).toBe(0);
});
it('stores a private reference-only visual, rejects stale writes, and rechecks download access',async()=>{
 const source=await preview();const done=await call('post',`/source-imports/${source._id}/confirm`).send({revision:1,title:'Visual topic',angle:'Use this reference',shareWithProject:true});
 const idea=done.body.idea;
 const png=Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001','hex');
 const post=(rev:number)=>call('post',`/ideas/${idea._id}/references`).set('Content-Type','image/png').set('X-Source-Name','example.png').set('X-Topic-Revision',String(rev)).set('X-Source-Metadata',encodeURIComponent(JSON.stringify({purpose:'visual_inspiration',owner:'Client',rightsDeclaration:'Reference only, no republishing permission'}))).send(png);
 expect((await post(0)).status).toBe(409);
 const r=await post(1);expect(r.status,JSON.stringify(r.body)).toBe(201);expect(r.body.reference.referenceOnly).toBe(true);expect(r.body.idea.revision).toBe(2);
 expect((await call('get',`/ideas/${idea._id}/references`)).body.references).toHaveLength(2);
 const asset=await call('get',`/source-imports/${r.body.reference._id}/asset`);expect(asset.status).toBe(200);expect(asset.headers['cache-control']).toBe('private, no-store');
 expect(await db().collection('content_items').countDocuments({projectId})).toBe(0);
 await AdminUser.updateOne({_id:actor},{$set:{active:false}});
 expect([401,403]).toContain((await call('get',`/source-imports/${r.body.reference._id}/asset`)).status);
});
it('does not expose imported sources when their topic is removed',async()=>{
 const source=await preview();await call('post',`/source-imports/${source._id}/confirm`).send({revision:1,title:'Topic',angle:'Brief',shareWithProject:true});
 await db().collection('content_ideas').updateOne({_id:source._id},{$set:{deleted:true}});
 expect((await call('get',`/source-imports/${source._id}`)).status).toBe(404);
});
it('retrieves only attached confirmed document text with bounded provider context',async()=>{
 const {topicSourceContext}=await import('../modules/content/source-import-context.js');
 const source=await preview();await call('post',`/source-imports/${source._id}/confirm`).send({revision:1,title:'Topic',angle:'Brief',shareWithProject:true});
 await db().collection('content_source_imports').updateOne({_id:source._id},{$set:{sections:[{id:'one',locator:'Page 1',text:'a'.repeat(30000)}]}});
 const context=await topicSourceContext({admin:{id:actor,email:'import@example.test',role:'owner'}},projectId,source._id);
 expect(context).toHaveLength(1);expect(context[0].sections[0].text).toHaveLength(24000);expect(context[0].sections[0].locator).toBe('Page 1');expect(context[0].sha256).toMatch(/^[a-f0-9]{64}$/);
 await db().collection('content_source_imports').updateOne({_id:source._id},{$unset:{topicId:''}});
 expect(await topicSourceContext({admin:{id:actor,email:'import@example.test',role:'owner'}},projectId,source._id)).toEqual([]);
});
it('blocks context after current access is revoked or topic archived',async()=>{
 const {topicSourceContext}=await import('../modules/content/source-import-context.js');
 const source=await preview();await call('post',`/source-imports/${source._id}/confirm`).send({revision:1,title:'Topic',angle:'Brief',shareWithProject:true});
 const req={admin:{id:actor,email:'import@example.test',role:'owner'}};
 await db().collection('content_ideas').updateOne({_id:source._id},{$set:{archived:true}});
 await expect(topicSourceContext(req,projectId,source._id)).rejects.toThrow();
 await db().collection('content_ideas').updateOne({_id:source._id},{$set:{archived:false}});await AdminUser.updateOne({_id:actor},{$set:{active:false}});
 await expect(topicSourceContext(req,projectId,source._id)).rejects.toThrow();
});
it('uses a private source parent compatible with the existing R2 object-key validator',async()=>{
 const {mediaObjectKey}=await import('../lib/r2.js');
 const source=await preview();await call('post',`/source-imports/${source._id}/confirm`).send({revision:1,title:'R2 reference',angle:'Source',shareWithProject:true});
 const r=await call('post',`/ideas/${source._id}/references`).set('Content-Type','image/png').set('X-Source-Name','reference.png').set('X-Topic-Revision','1').set('X-Source-Metadata',encodeURIComponent(JSON.stringify({purpose:'visual_inspiration',owner:'Client',rightsDeclaration:'Reference only'}))).send(Buffer.from('89504e470d0a1a0a0000000d49484452','hex'));
 expect(r.status).toBe(201);const asset=await db().collection('content_assets').findOne({_id:new (await import('mongoose')).default.mongo.ObjectId(r.body.reference.asset.id)});
 expect(()=>mediaObjectKey(projectId,asset!.itemId,String(asset!._id))).not.toThrow();expect(asset!.itemId).toBe(r.body.reference._id);
});
it('lists and adds references on a generated topic, whose id is not a database id',async()=>{
 const _id=projectId+':ideas:2026-12-06:0';
 await db().collection('content_ideas').insertOne({_id,projectId,title:'A generated topic',angle:'An angle',sources:[],createdAt:new Date().toISOString(),managerId:actor,state:'new',revision:1,provenance:{provider:'anthropic',model:'test',runId:'test'}} as never);
 const path=`/ideas/${encodeURIComponent(_id)}/references`;
 const listed=await call('get',path);expect(listed.status,JSON.stringify(listed.body)).toBe(200);expect(listed.body.references).toEqual([]);
 const png=Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001','hex');
 const added=await call('post',path).set('Content-Type','image/png').set('X-Source-Name','example.png').set('X-Topic-Revision','1').set('X-Source-Metadata',encodeURIComponent(JSON.stringify({purpose:'visual_inspiration',owner:'Client',rightsDeclaration:'Reference only, no republishing permission'}))).send(png);
 expect(added.status,JSON.stringify(added.body)).toBe(201);expect(added.body.idea.revision).toBe(2);
 expect((await call('get',path)).body.references).toHaveLength(1);
 // A topic of another project, or none, is still not found; an empty or oversized id is refused.
 expect((await call('get',`/ideas/${encodeURIComponent('another:ideas:2026-12-06:0')}/references`)).status).toBe(404);
 expect((await call('get',`/ideas/${'x'.repeat(251)}/references`)).status).toBe(400);
});

