import {beforeEach,describe,it,expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Employee} from '../modules/team/team.model.js';
import {Project} from '../modules/business/business.model.js';
import {migrateAccess} from '../modules/access/migrate.js';
import {signAccessToken} from '../middleware/auth.js';
const app=createApp(),owner='100000000000000000000001',member='100000000000000000000002',foreign='100000000000000000000003';
const auth=(id=owner)=>'Bearer '+signAccessToken({sub:id,email:id+'@test.com',role:id===owner?'owner':'member',ver:0});
let base:string,itemId:string,projectId:string;
const slide=(id:string)=>({id,type:'image',heading:'A clear point',body:'Evidence-backed supporting copy.',visualPrompt:'An editorial illustration',background:'#faf8f9',textColor:'#202024',locked:false});
beforeEach(async()=>{
 for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});
 for(const id of [owner,member,foreign]){await AdminUser.create({_id:id,name:id,email:id+'@test.com',passwordHash:'unused',role:id===owner?'owner':'member'});if(id!==owner)await Employee.create({name:id,email:id+'@test.com',status:'active',contractStart:'2026-12-01'});}
 const p=await Project.create({title:'Studio test',kind:'internal',status:'draft',memberships:[{userId:member,role:'contributor'}]});projectId=p.id;await migrateAccess({apply:true});
 const created=await request(app).post('/api/v1/content/projects/'+projectId+'/items').set('Authorization',auth()).send({title:'Carousel test',format:'carousel',ownerId:member,channels:['instagram']});
 itemId=created.body.item.id;base='/api/v1/content/projects/'+projectId+'/items/'+itemId+'/studio';
});
describe('content studio authorization and revisions',()=>{
 it('creates an editable deck',async()=>{const r=await request(app).put(base).set('Authorization',auth(member)).send({revision:0,slides:[slide('one'),slide('two')]});expect(r.status,JSON.stringify(r.body)).toBe(200);expect(r.body.deck.slides).toHaveLength(2);expect(r.body.deck.revision).toBe(1);const saved=await request(app).get(base).set('Authorization',auth(member));expect(saved.body.deck.slides[0].heading).toBe('A clear point');});
 it('rejects nonmembers and stale revisions',async()=>{expect((await request(app).get(base).set('Authorization',auth(foreign))).status).toBe(403);await request(app).put(base).set('Authorization',auth()).send({revision:0,slides:[slide('one'),slide('two')]});expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,slides:[slide('three'),slide('four')]})).status).toBe(409);});
 it('rejects duplicate IDs, foreign assets and invalid colors',async()=>{for(const slides of [[slide('one'),slide('one')],[{...slide('one'),assetId:new mongoose.mongo.ObjectId().toHexString()},slide('two')],[{...slide('one'),background:'url(https://evil.test)'},slide('two')]]){const r=await request(app).put(base).set('Authorization',auth()).send({revision:0,slides});expect([400,404]).toContain(r.status);}});
 it('exports manifests and rejects stale Figma returns',async()=>{await request(app).put(base).set('Authorization',auth()).send({revision:0,slides:[slide('one'),slide('two')]});const exported=await request(app).get(base+'/export').set('Authorization',auth());expect(exported.status).toBe(200);expect(exported.body.deckId).toBe(itemId);expect(exported.body.schemaVersion).toBe(1);const r=await request(app).post(base+'/figma').set('Authorization',auth()).send({schemaVersion:1,deckId:itemId,revision:0,fileKey:'company-file',frames:[{slideId:'one',...slide('one')},{slideId:'two',...slide('two')}]});expect(r.status).toBe(409);});
 it('retains bounded prior drafts without exporting private history to Figma',async()=>{for(let revision=0;revision<12;revision++){const r=await request(app).put(base).set('Authorization',auth()).send({revision,slides:[{...slide('one'),heading:'Version '+revision},slide('two')]});expect(r.status).toBe(200);}const saved=await request(app).get(base).set('Authorization',auth());expect(saved.body.deck.versions).toHaveLength(10);expect(saved.body.deck.versions[0].revision).toBe(2);expect(saved.body.deck.versions.at(-1).slides[0].heading).toBe('Version 10');const exported=await request(app).get(base+'/export').set('Authorization',auth());expect(exported.body).not.toHaveProperty('versions');});
 it('records returned Figma node provenance and protects the imported slides',async()=>{await request(app).put(base).set('Authorization',auth()).send({revision:0,slides:[slide('one'),slide('two')]});const r=await request(app).post(base+'/figma').set('Authorization',auth()).send({schemaVersion:1,deckId:itemId,revision:1,fileKey:'company-file',frames:['one','two'].map((slideId,i)=>({...slide(slideId),slideId,nodeId:'12:'+i}))});expect(r.status).toBe(200);expect(r.body.deck.figma.nodes).toHaveLength(2);expect(r.body.deck.slides.every((s:{locked:boolean})=>s.locked)).toBe(true);});
 it('keeps settings owner-only and secrets out of responses',async()=>{const url='/api/v1/content/studio/settings';expect((await request(app).get(url).set('Authorization',auth(member))).status).toBe(403);const r=await request(app).put(url).set('Authorization',auth()).send({revision:0,imageEnabled:false,imageModel:'gpt-image-2.5-flare',openaiKey:'sk-private-test-not-a-real-key-123456'});expect(r.status,JSON.stringify(r.body)).toBe(200);expect(JSON.stringify(r.body)).not.toContain('sk-private');expect(r.body.openaiConfigured).toBe(true);});
 it('does not queue jobs outside the configured marketing project',async()=>{const r=await request(app).post(base+'/jobs').set('Authorization',auth()).send({revision:0,eventId:crypto.randomUUID(),kind:'storyboard'});expect(r.status).toBe(403);});
});
