import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {Work} from '../modules/business/work.routes.js';
import {Employee} from '../modules/team/team.model.js';
import {migrateAccess} from '../modules/access/migrate.js';
import {signAccessToken} from '../middleware/auth.js';
// Keep the loopback listener for the whole sequence of uploads, edits and reviews.
let app: ReturnType<ReturnType<typeof createApp>['listen']>;
beforeAll(async()=>{
 app=createApp().listen(0,'127.0.0.1');
 await new Promise<void>((resolve,reject)=>app.once('listening',resolve).once('error',reject));
});
afterAll(()=>new Promise<void>(resolve=>app.close(()=>resolve())));
const owner='100000000000000000000001',member='100000000000000000000002',foreign='100000000000000000000003',lead='100000000000000000000004';
const auth=(id=owner)=>'Bearer '+signAccessToken({sub:id,email:id+'@test.com',role:id===owner?'owner':'member',ver:0});
let base:string,itemId:string,projectId:string;
const scene=(id='one',durationMs=4000)=>({id,durationMs,onScreenText:'A clear point',narration:'Hello world',visualDirection:'An editorial illustration'});
beforeEach(async()=>{
 for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});
 for(const id of [owner,member,foreign,lead]){await AdminUser.create({_id:id,name:id,email:id+'@test.com',passwordHash:'unused',role:id===owner?'owner':'member'});if(id!==owner)await Employee.create({name:id,email:id+'@test.com',status:'active',contractStart:'2026-12-01'});}
 const p=await Project.create({title:'Reel test',kind:'internal',status:'draft',memberships:[{userId:member,role:'contributor'},{userId:lead,role:'lead'}]});projectId=p.id;await migrateAccess({apply:true});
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
// Synthetic fixtures only: example.org sources, invented claims and credits.
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)]);
const mp4=Buffer.concat([Buffer.from('00000018','hex'),Buffer.from('ftypisom'),Buffer.alloc(20)]);
const send=(path:string,body:unknown,who=member,method:'post'|'put'='post')=>request(app)[method](base+path).set('Authorization',auth(who)).send(body as object);
const upload=async(bytes:Buffer,mime:string,who=member)=>{const r=await request(app).post(base.replace(/\/reel\/instagram$/,'/assets')).set('Authorization',auth(who)).set('Content-Type',mime).send(bytes);expect(r.status,JSON.stringify(r.body)).toBe(201);return r.body.asset.id as string;};
const wire=async(who=owner)=>{
 const response=await request(app).get(base).set('Authorization',auth(who));
 expect(response.status,JSON.stringify(response.body)).toBe(200);
 return response.body.reel;
};
const stored=async()=>(await mongoose.connection.db!.collection('content_items').findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!;
const claim=(id:string,status:string,extra:object={})=>({id,text:'Synthetic claim '+id,status,...extra});
const source={sourceUrl:'https://example.org/source',readOn:'2026-12-03'};
const planned=()=>[{...scene('one',4000),beatId:'hook',startsOn:'Aap',shots:[{id:'s2',startMs:2000,description:'Push in'},{id:'s1',startMs:0,description:'Phone on desk',startsOn:'code'}],claims:[claim('c1','verified',source),claim('c2','cut')]},{...scene('two',3000),beatId:'meet',claims:[claim('c3','attributed',{...source,attributedTo:'Example Vendor'})]}];
const beats=[{id:'hook',name:'Hook'},{id:'meet',name:'Meet the model'}];
const savePlan=async(scenes:unknown=planned())=>{const r=await send('',{revision:(await wire()).revision,scenes,beats},member,'put');expect(r.status,JSON.stringify(r.body)).toBe(200);return r.body.reel;};
const asset=(id:string,extra:object={})=>({id,description:'Server rack photo',sourceUrl:'https://example.org/photo',licence:'Creative Commons Attribution 2.0',licenceCode:'CC BY 2.0',credit:'Photo: A. Example',sceneIds:['one'],...extra});
describe('reel production record',()=>{
 it('saves beats, shots and starting words, and keeps older storyboards valid',async()=>{
  const reel=await savePlan();expect(reel.beats).toEqual(beats);expect(reel.scenes[0].shots).toHaveLength(2);expect(reel.scenes[0].startsOn).toBe('Aap');expect(reel.storyboardRevision).toBe(1);
  for(const scenes of [[{...scene(),beatId:'missing'}],[{...scene('a',1000),shots:[{id:'s',startMs:1000,description:''}]}],[{...scene(),shots:[{id:'s',startMs:0,description:''},{id:'s',startMs:1,description:''}]}],[{...scene(),shots:[{id:'s',startMs:0,description:'',run:'x'}]}]])expect((await send('',{revision:1,scenes,beats},member,'put')).status).toBe(400);
  expect((await send('',{revision:1,scenes:[scene()],beats:[{id:'a',name:'A'},{id:'a',name:'B'}]},member,'put')).status).toBe(400);
  // A client that predates beats sends scenes only; the saved beats stay.
  const plain=await send('',{revision:1,scenes:[{...scene(),beatId:'hook'}]},member,'put');expect(plain.status,JSON.stringify(plain.body)).toBe(200);expect(plain.body.reel.beats).toEqual(beats);
  const restored=await send('/restore',{revision:2,restoreRevision:1});expect(restored.status).toBe(200);expect(restored.body.reel.scenes[1].beatId).toBe('meet');expect(restored.body.reel.beats).toEqual(beats);
 });
 it('reads and exports a storyboard stored before this record existed without rewriting it',async()=>{
  const legacy={revision:1,scenes:[scene()],sourceScriptHash:'x',updatedAt:new Date().toISOString(),updatedBy:owner,versions:[]};
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{revision:1,'reels.instagram':legacy}});
  const reel=await wire();expect(reel.scenes).toEqual([scene()]);expect(reel.beats).toEqual([]);expect(reel.assets).toEqual([]);expect(reel.cues).toEqual([]);expect(reel.stills).toEqual({status:'none',rounds:[],assets:[]});expect(reel.flags).toEqual([]);
  const exported=await request(app).get(base+'/export').set('Authorization',auth());expect(exported.status).toBe(200);expect(exported.body.package.scenes[0].shots).toEqual([]);expect(exported.body.package.beats).toEqual([]);
  expect((await stored()).reels.instagram).toEqual(legacy);
 });
 it('requires a source and read date for checked claims and flags unverified ones',async()=>{
  for(const bad of [claim('c','verified'),claim('c','verified',{sourceUrl:'https://example.org/a'}),claim('c','attributed',source),claim('c','verified',{...source,readOn:'2999-01-01'}),claim('c','verified',{...source,readOn:'2026-02-30'}),claim('c','verified',{...source,sourceUrl:'http://example.org/a'}),claim('c','checked',source),{...claim('c','cut'),text:''}])expect((await send('',{revision:0,scenes:[{...scene(),claims:[bad]}]},member,'put')).status,JSON.stringify(bad)).toBe(400);
  const reel=await savePlan([{...scene(),claims:[claim('c1','unverified'),claim('c2','cut'),claim('c3','verified',source)]}]);
  expect(reel.flags).toEqual([expect.objectContaining({code:'claim_unverified',message:expect.stringContaining('Scene 1')})]);
  const exported=await request(app).get(base+'/export').set('Authorization',auth());expect(exported.body.package.scenes[0].claims.map((c:{id:string})=>c.id)).toEqual(['c1','c3']);expect(exported.body.warnings.join(' ')).toContain('is not verified');expect(JSON.stringify(exported.body)).not.toContain('Synthetic claim c2');
 });
 it('keeps an asset register, flags missing licences and builds the credits',async()=>{
  expect((await send('/record',{revision:0,assets:[asset('a1')]},member,'put')).status).toBe(409);
  await savePlan();
  expect((await send('/record',{revision:1,assets:[asset('a1',{sceneIds:['gone']})]},member,'put')).status).toBe(400);
  expect((await send('/record',{revision:1,assets:[asset('a1'),asset('a1')]},member,'put')).status).toBe(400);
  expect((await send('/record',{revision:1,assets:[asset('a1',{sourceUrl:'javascript:alert(1)'})]},member,'put')).status).toBe(400);
  expect((await send('/record',{revision:1},member,'put')).status).toBe(400);
  const saved=await send('/record',{revision:1,assets:[asset('a1'),asset('a2',{description:'Vendor logo',licence:'',licenceCode:'',credit:'',sourceUrl:'',sceneIds:[]})],styleNotes:'Cream and maroon grounds.'},member,'put');expect(saved.status,JSON.stringify(saved.body)).toBe(200);
  const reel=saved.body.reel;expect(reel.storyboardRevision).toBe(1);expect(reel.revision).toBe(2);expect(reel.styleNotes).toBe('Cream and maroon grounds.');
  expect(reel.flags.map((f:{code:string})=>f.code)).toEqual(['asset_no_licence','asset_no_credit']);
  expect(reel.credits.line).toBe('Credits: Photo: A. Example (CC BY 2.0); Vendor logo');expect(reel.credits.block).toBe('Credits\n- Photo: A. Example (CC BY 2.0) — https://example.org/photo\n- Vendor logo');
  // Removing a linked scene later is flagged rather than silently unlinked.
  const edited=await send('',{revision:2,scenes:[scene('two')],beats:[]},member,'put');expect(edited.body.reel.flags.map((f:{code:string})=>f.code)).toContain('asset_scene_missing');expect(edited.body.reel.assets).toHaveLength(2);
 });
 it('imports a bounded CSV cue sheet and refuses anything else',async()=>{
  await savePlan();
  const csv='\uFEFFtime,cue,bus,note\r\n3.73,"Drop, first cut",Music,"He said ""go"""\r\n0.33,Riser,sfx,\r\n\r\n6.5,Whoosh\r\n9,Late hit,sfx\r\n';
  const imported=await send('/cues/import',{revision:1,csv});expect(imported.status,JSON.stringify(imported.body)).toBe(200);
  expect(imported.body.reel.cues).toEqual([{timeMs:330,name:'Riser',bus:'sfx'},{timeMs:3730,name:'Drop, first cut',bus:'music',note:'He said "go"'},{timeMs:6500,name:'Whoosh'},{timeMs:9000,name:'Late hit',bus:'sfx'}]);
  expect(imported.body.reel.flags).toEqual([expect.objectContaining({code:'cue_after_end'})]);expect(imported.body.reel.storyboardRevision).toBe(1);
  const headless=await send('/cues/import',{revision:2,csv:'1.5,Tick\n0,Start,voice,Opening line'});expect(headless.body.reel.cues.map((c:{timeMs:number})=>c.timeMs)).toEqual([0,1500]);
  const bad:[string,RegExp][]=[['time,cue\n1,Ok\nlater,Bad',/Line 3: time/],['1,Ok,drums',/Line 1: bus/],['1,',/Line 1: the cue needs a name/],['181,Too late',/Line 1: time/],['1,Ok,sfx,note,extra',/too many columns/],['time,cue,volume\n1,Ok',/header/],['time,cue,constructor\n1,Ok,x',/header/],['time,cue,__proto__\n1,Ok,x',/header/],['cue,bus\nOk,sfx',/header/],['1,"open',/not closed/],['PK\u0003\u0004xl/workbook.xml',/header/],['time,cue\n',/no cues/],[Array.from({length:301},(_,i)=>i%180+',Cue').join('\n'),/300 cues/]];
  for(const [text,message] of bad){const r=await send('/cues/import',{revision:3,csv:text});expect(r.status,text.slice(0,40)).toBe(400);expect(r.body.error?.message??r.body.message??JSON.stringify(r.body)).toMatch(message);}
  expect((await send('/cues/import',{revision:3,csv:'1,'+'x'.repeat(60000)})).status).toBe(400);
  expect((await wire()).revision).toBe(3);
  const cleared=await send('/record',{revision:3,cues:[]},member,'put');expect(cleared.body.reel.cues).toEqual([]);
  expect((await send('/record',{revision:4,cues:[{timeMs:180001,name:'x'}]},member,'put')).status).toBe(400);
 });
 it('runs stills rounds: a maker requests, a reviewer returns or approves, and each round is kept',async()=>{
  await savePlan([{...scene(),claims:[claim('c1','unverified')]}]);
  const strip=await upload(png,'image/png'),video=await upload(mp4,'video/mp4');
  expect((await send('/stills',{revision:1,assetId:video})).status).toBe(400);
  expect((await send('/stills',{revision:1,assetId:'a'.repeat(24)})).status).toBe(404);
  const asked=await send('/stills',{revision:1,assetId:strip});expect(asked.status,JSON.stringify(asked.body)).toBe(201);expect(asked.body.reel.stills.status).toBe('requested');expect(asked.body.reel.stills.assets).toEqual([{id:strip,mime:'image/png',size:png.length}]);expect(asked.body.reel.stills.rounds[0]).toMatchObject({round:1,storyboardRevision:1,assetId:strip,requestedBy:member,flags:[expect.stringContaining('is not verified')]});
  expect((await send('/stills',{revision:2,assetId:strip})).status).toBe(409);
  // A maker has no review permission; an owner who asked for the review needs a recorded reason.
  expect((await send('/stills/approve',{revision:2,round:1})).status).toBe(403);
  expect((await send('/stills/return',{revision:2,round:1},lead)).status).toBe(400);
  expect((await send('/stills/approve',{revision:2,round:2},lead)).status).toBe(409);
  expect((await send('/stills/reject',{revision:2,round:1},lead)).status).toBe(400);
  const returned=await send('/stills/return',{revision:2,round:1,notes:'Make the card bigger.'},lead);expect(returned.status,JSON.stringify(returned.body)).toBe(200);expect(returned.body.reel.stills.status).toBe('returned');
  expect((await send('/stills/approve',{revision:3,round:1},lead)).status).toBe(409);
  const again=await send('/stills',{revision:3,assetId:strip});expect(again.status).toBe(201);
  const approved=await send('/stills/approve',{revision:4,round:2},lead);expect(approved.status,JSON.stringify(approved.body)).toBe(200);
  expect(approved.body.reel.stills).toMatchObject({status:'approved',rounds:[{round:1,status:'returned',decidedBy:lead,notes:'Make the card bigger.'},{round:2,status:'approved',decidedBy:lead,requestedBy:member}]});
  expect((await send('/stills',{revision:5,assetId:strip})).status).toBe(409);
  const item=await stored();expect(item.history.map((h:{action:string})=>h.action).slice(-4)).toEqual(['reel_stills_request','reel_stills_return','reel_stills_request','reel_stills_approve']);expect(item.variants[0].status).toBe('idea');
  // A storyboard change outdates the approval but keeps both rounds.
  const edited=await send('',{revision:5,scenes:[scene()]},member,'put');expect(edited.body.reel.stills.status).toBe('outdated');expect(edited.body.reel.stills.rounds).toHaveLength(2);
  const ownerAsk=await send('/stills',{revision:6,assetId:strip},owner);expect(ownerAsk.status).toBe(201);
  expect((await send('/stills/approve',{revision:7,round:3},owner)).status).toBe(403);
  expect((await send('/stills/approve',{revision:7,round:3,notes:'Solo production; checked against the plan.'},owner)).status).toBe(200);
 });
 it('refuses a decision on a strip sent for an older storyboard',async()=>{
  await savePlan();const strip=await upload(png,'image/png');
  await send('/stills',{revision:1,assetId:strip});await send('',{revision:2,scenes:[scene()]},member,'put');
  const r=await send('/stills/approve',{revision:3,round:1},lead);expect(r.status).toBe(409);
 });
 it.each(['final','instagram','facebook'])('blocks a draft render and accepts a finished one through %s',async destination=>{
  await savePlan();
  const draft=await upload(mp4,'video/mp4'),finished=await upload(mp4,'video/mp4');
  const db=mongoose.connection.db!,voice=new mongoose.mongo.ObjectId().toHexString();
  await db.collection<{_id:string,projectId:string,itemId:string,standIn:boolean,name:string}>('content_reel_tracks').insertOne({_id:voice,projectId,itemId,standIn:true,name:'Test voice'});
  await db.collection('content_reel_renders').insertMany([draft,finished].map(assetId=>({
   projectId,itemId,channel:'instagram',assetId,plan:{cuts:[],clips:assetId===draft?[{assetId:voice}]:[]}
  })));
  const attach=async(assetId:string)=>{
   if(destination==='final')return send('/final',{revision:1,assetId,acknowledgeUnapprovedStills:true});
   const item=await stored();
   return request(app).put(base.replace('/reel/instagram','/variants/'+destination)).set('Authorization',auth(member))
    .send({revision:item.revision,variantRevision:item.variants.find((v:{channel:string})=>v.channel===destination).revision,assets:[assetId]});
  };
  const blocked=await attach(draft);
  expect(blocked.status,JSON.stringify(blocked.body)).toBe(409);
  expect(JSON.stringify(blocked.body)).toContain('Test voice');
  expect((await stored()).variants.every((v:{assets:unknown[]})=>v.assets.length===0)).toBe(true);
  const ok=await attach(finished);expect(ok.status,JSON.stringify(ok.body)).toBe(200);
  if(destination==='instagram'){
   // Simulate an older draft saved with a stand-in before the attachment guard.
   await db.collection('content_reel_renders').updateOne({assetId:finished},{$set:{'plan.clips':[{assetId:voice}]}});
   const item=await stored();
   const submission=await request(app).post(base.replace('/reel/instagram','/variants/instagram/submit'))
    .set('Authorization',auth(member)).send({revision:item.revision,variantRevision:item.variants[0].revision});
   expect(submission.status,JSON.stringify(submission.body)).toBe(409);
   expect(JSON.stringify(submission.body)).toContain('Test voice');
  }
 });
 it('warns before attaching the final MP4 without approved stills and records the override',async()=>{
  await savePlan();const video=await upload(mp4,'video/mp4'),strip=await upload(png,'image/png');
  expect((await send('/final',{revision:1,assetId:strip,acknowledgeUnapprovedStills:true})).status).toBe(400);
  const warned=await send('/final',{revision:1,assetId:video});expect(warned.status).toBe(409);expect(JSON.stringify(warned.body)).toContain('STILLS_NOT_APPROVED');expect((await stored()).variants[0].assets).toEqual([]);
  const attached=await send('/final',{revision:1,assetId:video,acknowledgeUnapprovedStills:true});expect(attached.status,JSON.stringify(attached.body)).toBe(200);
  expect(attached.body.reel.finalMp4).toMatchObject({assetId:video,stillsApproved:false,overrideRecorded:true,overrides:[{assetId:video,by:member,stills:'none',storyboardRevision:1}]});
  const item=await stored();expect(item.variants[0].assets.map((a:{id:string;mime:string})=>[a.id,a.mime])).toEqual([[video,'video/mp4']]);expect(item.history.at(-1)).toMatchObject({action:'reel_stills_override',actor:member,channel:'instagram'});
  expect((await send('/final',{revision:2,assetId:video,acknowledgeUnapprovedStills:true})).status).toBe(409);
  // With approved stills there is nothing to acknowledge and nothing is recorded; the new file replaces the old MP4.
  await send('/stills',{revision:2,assetId:strip});expect((await send('/stills/approve',{revision:3,round:1},lead)).status).toBe(200);
  const second=await upload(Buffer.concat([mp4,Buffer.alloc(4)]),'video/mp4');
  const clean=await send('/final',{revision:4,assetId:second});expect(clean.status,JSON.stringify(clean.body)).toBe(200);expect(clean.body.reel.finalMp4).toMatchObject({assetId:second,stillsApproved:true,overrideRecorded:false});expect(clean.body.reel.finalMp4.overrides).toHaveLength(1);
  expect((await stored()).variants[0].assets.map((a:{id:string})=>a.id)).toEqual([second]);
 });
 it('reopens an approved channel review when the final MP4 changes but not when the record does',async()=>{
  await savePlan();const video=await upload(mp4,'video/mp4');
  await mongoose.connection.db!.collection('content_items').updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.status':'approved','variants.0.snapshot':{script:'Approved'},'variants.0.approvedBy':owner}});
  expect((await send('/record',{revision:1,styleNotes:'Calm camera.'},member,'put')).status).toBe(200);expect((await send('/cues/import',{revision:2,csv:'1,Tick'})).status).toBe(200);
  expect((await stored()).variants[0]).toMatchObject({status:'approved',approvedBy:owner});
  expect((await send('/final',{revision:3,assetId:video,acknowledgeUnapprovedStills:true})).status).toBe(200);
  expect((await stored()).variants[0]).toMatchObject({status:'in_production',snapshot:null,approvedBy:null});
 });
 it('exports one package with beats, shots, live claims, assets, credits, cues and style notes, without people or history',async()=>{
  await savePlan();const strip=await upload(png,'image/png');
  await send('/record',{revision:1,assets:[asset('a1')],styleNotes:'Red Hat Display captions.',cues:[{timeMs:4500,name:'Whoosh',bus:'sfx'},{timeMs:100,name:'Riser'}]},member,'put');
  await send('/stills',{revision:2,assetId:strip});await send('/stills/approve',{revision:3,round:1,notes:'Looks right.'},lead);
  const r=await request(app).get(base+'/export').set('Authorization',auth(member));expect(r.status).toBe(200);const pack=r.body.package;
  expect(pack.schemaVersion).toBe(2);expect(pack.beats).toEqual([{id:'hook',name:'Hook',sceneIds:['one'],startMs:0,endMs:4000},{id:'meet',name:'Meet the model',sceneIds:['two'],startMs:4000,endMs:7000}]);
  expect(pack.scenes[0].shots).toEqual([{id:'s1',description:'Phone on desk',startsOn:'code',offsetMs:0,startMs:0},{id:'s2',description:'Push in',offsetMs:2000,startMs:2000}]);
  expect(pack.scenes[0].claims.map((c:{id:string})=>c.id)).toEqual(['c1']);expect(pack.scenes[1].claims[0]).toMatchObject({status:'attributed',attributedTo:'Example Vendor'});
  expect(pack.assets).toEqual([asset('a1')]);expect(pack.credits.line).toBe('Credits: Photo: A. Example (CC BY 2.0)');
  expect(pack.cues).toEqual([{timeMs:100,name:'Riser',sceneId:'one'},{timeMs:4500,name:'Whoosh',bus:'sfx',sceneId:'two'}]);expect(pack.styleNotes).toBe('Red Hat Display captions.');expect(pack.stills).toEqual({status:'approved'});
  const text=JSON.stringify(r.body);for(const secret of [owner,member,lead,strip,'versions','rounds','requestedBy','Looks right.','overrides'])expect(text).not.toContain(secret);
  expect(r.body.warnings).toHaveLength(2);
 });
 it('denies outsiders, makers without review, archived items, closed projects and publication locks',async()=>{
  await savePlan();const strip=await upload(png,'image/png'),video=await upload(mp4,'video/mp4');
  const writes:[string,object,('post'|'put')?][]=[['/record',{revision:1,styleNotes:'x'},'put'],['/cues/import',{revision:1,csv:'1,Tick'}],['/stills',{revision:1,assetId:strip}],['/final',{revision:1,assetId:video,acknowledgeUnapprovedStills:true}]];
  for(const [path,body,method] of writes)expect((await send(path,body,foreign,method)).status,path).toBe(403);
  expect((await send('/stills/approve',{revision:1,round:1},foreign)).status).toBe(403);
  await send('/stills',{revision:1,assetId:strip});
  expect((await send('/stills/return',{revision:2,round:1,notes:'No.'},member)).status).toBe(403);
  const items=mongoose.connection.db!.collection('content_items'),filter={_id:new mongoose.mongo.ObjectId(itemId)};
  const blocked=async()=>{for(const [path,body,method] of writes)expect((await send(path,{...body,revision:2},member,method)).status,path).toBe(409);expect((await send('/stills/approve',{revision:2,round:1},lead)).status).toBe(409);};
  await items.updateOne(filter,{$set:{publishingLock:'job'}});await blocked();
  await items.updateOne(filter,{$unset:{publishingLock:''},$set:{archived:true}});await blocked();
  await items.updateOne(filter,{$set:{archived:false}});await Project.updateOne({_id:projectId},{$set:{status:'completed'}});await blocked();
  await Project.updateOne({_id:projectId},{$set:{status:'draft'}});
  expect((await send('/stills/approve',{revision:2,round:1},lead)).status).toBe(200);expect((await stored()).revision).toBe(3);
 });
});
