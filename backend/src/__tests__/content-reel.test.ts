import {beforeEach,describe,it,expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {Work} from '../modules/business/work.routes.js';
import {Employee} from '../modules/team/team.model.js';
import {migrateAccess} from '../modules/access/migrate.js';
import {signAccessToken} from '../middleware/auth.js';
const app=createApp(),owner='100000000000000000000001',member='100000000000000000000002',foreign='100000000000000000000003';
const auth=(id=owner)=>'Bearer '+signAccessToken({sub:id,email:id+'@test.com',role:id===owner?'owner':'member',ver:0});
let base:string,itemId:string;
const scene=(id='one',durationMs=4000)=>({id,durationMs,onScreenText:'A clear point',narration:'Hello world',visualDirection:'An editorial illustration'});
beforeEach(async()=>{
 for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});
 for(const id of [owner,member,foreign]){await AdminUser.create({_id:id,name:id,email:id+'@test.com',passwordHash:'unused',role:id===owner?'owner':'member'});if(id!==owner)await Employee.create({name:id,email:id+'@test.com',status:'active',contractStart:'2026-12-01'});}
 const p=await Project.create({title:'Reel test',kind:'internal',status:'draft',memberships:[{userId:member,role:'contributor'}]});await migrateAccess({apply:true});
 const created=await request(app).post('/api/v1/content/projects/'+p.id+'/items').set('Authorization',auth()).send({title:'Reel test',format:'reel',ownerId:member,channels:['instagram','facebook']});
 itemId=created.body.item.id;base='/api/v1/content/projects/'+p.id+'/items/'+itemId+'/reel/instagram';
});
describe('reel production workflow',()=>{
 it('saves scoped scenes, rejects stale edits, and restores immutable saved versions',async()=>{
  const first=await request(app).put(base).set('Authorization',auth(member)).send({revision:0,scenes:[scene()]});expect(first.status,JSON.stringify(first.body)).toBe(200);expect(first.body.reel.revision).toBe(1);
  expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[scene()]})).status).toBe(409);
  await request(app).put(base).set('Authorization',auth()).send({revision:1,scenes:[{...scene(),narration:'Changed'}]});
  const restored=await request(app).post(base+'/restore').set('Authorization',auth()).send({revision:2,restoreRevision:1});expect(restored.status).toBe(200);expect(restored.body.reel.scenes[0].narration).toBe('Hello world');expect(restored.body.reel.versions).toHaveLength(2);
  const other=await request(app).get(base.replace('instagram','facebook')).set('Authorization',auth());expect(other.body.reel.scenes).toEqual([]);
 });
 it('denies nonmembers and publication-locked mutations',async()=>{
  expect((await request(app).get(base).set('Authorization',auth(foreign))).status).toBe(403);
  expect((await request(app).get(base+'/export').set('Authorization',auth(foreign))).status).toBe(403);
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{publishingLock:'job'}});
  expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[scene()]})).status).toBe(409);
 });
 it('rejects invalid/excessive timing and duplicate scene IDs',async()=>{
  for(const scenes of [[scene('a',0)],[scene('a',Number.MAX_SAFE_INTEGER)],[scene('a'),scene('a')],Array.from({length:20},(_,i)=>scene(String(i),10000))])expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes})).status).toBe(400);
 });
 it('exports cumulative captions without history, user IDs or video claims',async()=>{
  await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[scene('one',4250),{...scene('two',2000),narration:'<b>Second</b>\n\n --> cue'}]});
  const r=await request(app).get(base+'/export').set('Authorization',auth());expect(r.status).toBe(200);expect(r.body.package.durationMs).toBe(6250);expect(r.body.package.scenes[1].startMs).toBe(4250);expect(r.body.captionsSrt).toContain('00:00:04,250 --> 00:00:06,250');expect(r.body.captionsSrt).toContain('Second → cue');expect(r.body.package).not.toHaveProperty('versions');expect(JSON.stringify(r.body)).not.toContain(owner);expect(r.body.package.outputKind).toBe('production_plan');
 });
 it('drafts saved script without writing and rejects stale source revisions',async()=>{
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.script':'First scene.\n\nSecond scene.'}});
  const r=await request(app).post(base+'/draft').set('Authorization',auth()).send({revision:0});expect(r.status).toBe(200);expect(r.body.scenes.map((s:{narration:string})=>s.narration).join('\n\n')).toBe('First scene.\n\nSecond scene.');
  const saved=await request(app).get(base).set('Authorization',auth());expect(saved.body.reel.scenes).toEqual([]);expect(saved.body.reel.revision).toBe(0);
  expect((await request(app).post(base+'/draft').set('Authorization',auth()).send({revision:1})).status).toBe(409);
 });
 it('keeps ten prior versions and detects later script changes',async()=>{
  for(let revision=0;revision<12;revision++)expect((await request(app).put(base).set('Authorization',auth()).send({revision,scenes:[{...scene(),onScreenText:'Draft '+revision}]})).status).toBe(200);
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.script':'New script'}});
  const r=await request(app).get(base).set('Authorization',auth());expect(r.body.reel.versions).toHaveLength(10);expect(r.body.reel.versions[0].revision).toBe(2);expect(r.body.reel.sourceChanged).toBe(true);
 });
 it('preserves the whole long script within bounded scene count and rejects extra executable fields',async()=>{
  const script='Example '.repeat(2500);
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.script':script}});
  const r=await request(app).post(base+'/draft').set('Authorization',auth()).send({revision:0});expect(r.status).toBe(200);expect(r.body.scenes).toHaveLength(20);expect(r.body.scenes.map((s:{narration:string})=>s.narration).join('')).toBe(script.trim());
  expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[{...scene(),code:'process.exit()'}]})).status).toBe(400);
 });
 it('keeps another channel review intact when editing this channel storyboard',async()=>{
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.1.status':'approved','variants.1.snapshot':{script:'Facebook approved'},'variants.1.approvedBy':owner}});
  expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[scene()]})).status).toBe(200);
  const item=await mongoose.connection.db!.collection('content_items').findOne({_id:new mongoose.mongo.ObjectId(itemId)});expect(item!.variants[1].status).toBe('approved');expect(item!.variants[1].snapshot.script).toBe('Facebook approved');
 });
 it('reopens the linked production task after a storyboard edit',async()=>{
  const item=await mongoose.connection.db!.collection('content_items').findOne({_id:new mongoose.mongo.ObjectId(itemId)});
  const task=await Work.create({projectId:item!.projectId,kind:'tasks',title:'Reel production',status:'done',contentItemId:itemId,assigneeId:member});
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{productionTaskId:task.id,'variants.0.status':'approved','variants.1.status':'approved'}});
  expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[scene()]})).status).toBe(200);
  expect((await Work.findById(task.id))!.status).toBe('in-progress');
 });
 it('reopens review and preserves publication history',async()=>{
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.status':'approved','variants.0.snapshot':{script:'Approved'},'variants.0.approvedBy':owner,'variants.0.publications':[{publishedUrl:'https://example.com/post'}]}});
  expect((await request(app).put(base).set('Authorization',auth()).send({revision:0,scenes:[scene()]})).status).toBe(200);
  const item=await mongoose.connection.db!.collection('content_items').findOne({_id:new mongoose.mongo.ObjectId(itemId)});expect(item!.variants[0].status).toBe('in_production');expect(item!.variants[0].snapshot).toBeNull();expect(item!.variants[0].publications).toHaveLength(1);
 });
});
