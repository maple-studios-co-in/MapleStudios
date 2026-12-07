import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {items,assets,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {ProviderResultError} from '../modules/content/automation-provider.js';
import {imageBytes} from '../modules/content/assets.js';
import {saveReel,requestStills,decideStills,readReel,stillsStatus} from '../modules/content/reel.js';
import {reelStillsEstimate,queueReelStills,processReelStills,recoverReelStills,reelStillsWire,reconcileReelStill,composeReelStrip,reelStillPrompt,frameStill,sceneHash,REEL_FRAME} from '../modules/content/reel-stills.js';
import {decodePng,encodePng,sheetLayout,pngSize,type Picture} from '../modules/content/png-lite.js';
import type {ReelScene} from '../modules/content/reel-schema.js';
import type {ReferenceImage} from '../modules/content/studio-provider.js';
import type {PolicyRequest} from '../modules/access/policy.js';

/**
 * Stills generated from a reel's storyboard: the money path, who may do it, what is stored, when a still is outdated,
 * and how the strip and its review fit with them. Every provider call is a stand-in; nothing here spends.
 */
const owner='100000000000000000000001',maker='100000000000000000000002',otherProject='200000000000000000000009',channel='instagram' as const;
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const member:PolicyRequest={admin:{id:maker,email:'maker@test.com',role:'member',tokenVersion:0}};
const scene=(n:number,over:Partial<ReelScene>={}):ReelScene=>({id:'scene-'+n,durationMs:4000,onScreenText:'Step '+n,narration:'Narration for scene '+n+'.',visualDirection:['A bright small living room with a low sofa','Hands rolling out a large rug','A mirror opposite a window'][n-1]??'A tidy shelf',...over});
// A portrait image as the provider returns one, in miniature (2:3), a different colour each time so stills can be told apart.
const shot=(n:number)=>{const data=new Uint8Array(96*144*3);for(let i=0;i<data.length;i+=3){data[i]=40*n;data[i+1]=(i/3)%96*2;data[i+2]=90;}return encodePng({width:96,height:144,data} as Picture);};
const painter=()=>{let n=0;return vi.fn(async(_prompt:string,_expected?:unknown,_request?:{size?:string;quality?:string;references?:ReferenceImage[]})=>({bytes:shot(++n),costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'}));};
let itemId:string;
const stored=async()=>(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!;
const receipts=()=>db().collection('content_ai_calls').find({}).toArray();
const runOf=async(id:string)=>(await db().collection('content_reel_still_runs').findOne({_id:id as never}))!;
const stillRows=()=>db().collection('content_reel_stills').find({kind:'still'}).sort({_id:1}).toArray();
const estimate=(o:Record<string,unknown>={},as=req)=>reelStillsEstimate(as,marketingProject,itemId,channel,o);
async function queue(o:Record<string,unknown>={},extra:Record<string,unknown>={}){
 const quote=await estimate(o);
 return queueReelStills(req,marketingProject,itemId,channel,{eventId:randomUUID(),storyboardRevision:quote.storyboardRevision,sceneIds:quote.stills.map(s=>s.sceneId),imageQuality:quote.image.quality,anchor:quote.image.earlierStill,contextToken:quote.contextToken,confirmed:true,...(o.acknowledgeStrip?{acknowledgeStrip:true}:{}),...extra});
}
async function generate(o:Record<string,unknown>={},paint=painter()){const run=await queue(o);await processReelStills(run._id,{generateImage:paint as never});return {run:await runOf(run._id),paint};}
const wire=(as=req)=>reelStillsWire(as,marketingProject,itemId,channel);
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:maker,name:'Maker',email:'maker@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'},{_id:otherProject,title:'Client work',status:'draft'}]);
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Brief',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 itemId=(await items().insertOne(createItem(marketingProject,{title:'Small rooms that feel bigger',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
 await saveReel(req,marketingProject,itemId,channel,0,{scenes:[scene(1),scene(2),scene(3)]});
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('the cost is shown first, and nothing is set aside until a still is about to be sent',()=>{
 it('estimates one still per scene in the reel\'s frame, with what each will hold, and reserves nothing',async()=>{
  const quote=await estimate();
  expect(quote.stills).toEqual([{sceneId:'scene-1',position:1,replaces:false},{sceneId:'scene-2',position:2,replaces:false},{sceneId:'scene-3',position:3,replaces:false}]);
  // Portrait at the cheapest quality: $0.41 for the first, and $0.08 more for each later one, which carries the first as a reference.
  expect(quote.image).toEqual({size:'portrait',quality:'low',pixels:'1024x1536',frame:'864x1536',count:3,references:0,earlierStill:true,holdMicros:490000,totalHoldMicros:410000+490000*2});
  expect(quote.reservationMicros).toBe(1390000);expect(quote.storyboardRevision).toBe(1);expect(quote.contextToken).toMatch(/^[a-f0-9]{64}$/);expect(quote.style).toMatchObject({id:expect.stringMatching(/^maple-/),revision:1});
  expect((await estimate({anchor:false})).image).toMatchObject({earlierStill:false,holdMicros:410000,totalHoldMicros:1230000});
  expect((await estimate({imageQuality:'high',sceneIds:['scene-2']})).image).toMatchObject({quality:'high',count:1,totalHoldMicros:740000});
  expect(await receipts()).toEqual([]);expect(await db().collection('content_reel_still_runs').countDocuments()).toBe(0);
  // A scene that is not in the storyboard is refused, and so is an unknown character, before anything else happens.
  await expect(estimate({sceneIds:['scene-9']})).rejects.toMatchObject({statusCode:400});
  await expect(estimate({characterId:'c'.repeat(24)})).rejects.toMatchObject({statusCode:404});
 });
 it('needs the confirmation and the estimate it confirms, and refuses when the storyboard moved on',async()=>{
  const quote=await estimate(),body={eventId:randomUUID(),storyboardRevision:1,sceneIds:['scene-1','scene-2','scene-3'],imageQuality:'low',anchor:true,contextToken:quote.contextToken};
  await expect(queueReelStills(req,marketingProject,itemId,channel,body)).rejects.toThrow('Confirm the cost before generating stills.');
  await expect(queueReelStills(req,marketingProject,itemId,channel,{...body,confirmed:true,imageQuality:'high'})).rejects.toThrow(/changed\. Check the cost again/);
  // The same request twice is one run; a second run for the same reel waits for the first.
  const first=await queueReelStills(req,marketingProject,itemId,channel,{...body,confirmed:true});
  expect((await queueReelStills(req,marketingProject,itemId,channel,{...body,confirmed:true}))._id).toBe(first._id);
  await expect(queue({sceneIds:['scene-1']})).rejects.toThrow(/already being generated/);
  expect(await receipts()).toEqual([]);
  // The storyboard changes after queueing: the run stops before anything is sent.
  await saveReel(req,marketingProject,itemId,channel,1,{scenes:[scene(1,{visualDirection:'A different room'}),scene(2),scene(3)]});
  const paint=painter();await processReelStills(first._id,{generateImage:paint as never});
  expect(paint).not.toHaveBeenCalled();expect(await runOf(first._id)).toMatchObject({state:'failed',stills:[{state:'unsent'},{state:'pending'},{state:'pending'}]});expect(await receipts()).toEqual([]);
  await expect(queueReelStills(req,marketingProject,itemId,channel,{...body,eventId:randomUUID(),confirmed:true})).rejects.toThrow(/storyboard changed|changed\. Check the cost again/);
 });
 it('refuses a run over the per-run cap and says how many stills fit; stops at the daily cap with nothing more sent',async()=>{
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':1}});
  await expect(estimate()).rejects.toMatchObject({statusCode:409,message:'Stills for 3 scenes would set aside $1.39, which is more than the saved per-run cap of $1.00. 2 fit in one run: choose fewer scenes and generate the rest in a second run.'});
  await expect(estimate({imageQuality:'high',sceneIds:['scene-1','scene-2']})).rejects.toThrow(/1 fits in one run/);
  expect(await receipts()).toEqual([]);
  // Two do fit. The day's cap then allows the first still's hold and not the second's.
  await settings().updateOne({_id:marketingProject},{$set:{'generation.dailyUsd':0.45}});
  const {run,paint}=await generate({sceneIds:['scene-1','scene-2']});
  expect(paint).toHaveBeenCalledTimes(1);expect(run.state).toBe('generated');expect(run.error).toMatch(/budget reached/);
  expect(run.stills.map((s:{state:string})=>s.state)).toEqual(['stored','unsent']);expect((await stillRows()).map(row=>row.sceneId)).toEqual(['scene-1']);
  // What was charged is what the provider reported for the one still that was sent.
  expect(run.costMicros).toBe(200);expect((await receipts()).filter(r=>r.state==='settled').map(r=>r.costMicros).sort()).toEqual([0,200]);
 });
});

describe('a run makes one stored still per scene',()=>{
 it('sends each scene once, in order, the later ones with the first still as a reference, and stores each cut to 9:16',async()=>{
  const before=await stored(),{run,paint}=await generate();
  expect(run).toMatchObject({state:'generated',storyboardRevision:1,costMicros:600,reservationMicros:1390000});expect(run.error).toBeUndefined();
  expect(paint.mock.calls.map(call=>[call[2]!.size,call[2]!.quality,call[2]!.references!.length])).toEqual([['portrait','low',0],['portrait','low',1],['portrait','low',1]]);
  // Each prompt is for its own scene, forbids text, explains the crop, and describes the reference it carries.
  const prompts=paint.mock.calls.map(call=>call[0]);
  prompts.forEach((prompt,n)=>{expect(prompt).toContain(`the opening frame of scene ${n+1} of 3 of a vertical short video`);expect(prompt).toMatch(/Render no words, letters, numbers, logos or watermarks/);expect(prompt).toMatch(/cropped from its centre to a 9:16 vertical frame/);expect(JSON.parse(prompt.split('SCENE_DATA\n')[1]!.split('\n')[0]!).visualDirection).toBe(scene(n+1).visualDirection);});
  expect(prompts[0]).not.toMatch(/earlier frame/);expect(prompts[1]).toMatch(/The first reference image is an earlier frame of this same video: match its palette, lighting, rendering style and level of detail exactly/);
  // The reference the later stills carry is the first still, as it was stored.
  const rows=await stillRows(),first=await imageBytes(marketingProject,itemId,rows[0]!.assetId,1e7);
  expect(Buffer.from(paint.mock.calls[1]![2]!.references![0]!.bytes).equals(first!.bytes)).toBe(true);
  // Three stills, each its own image of the item, tied to its scene and the storyboard revision, 9:16 exactly.
  expect(rows.map(row=>[row.sceneId,row.storyboardRevision,row.runId,row.sceneHash,row.frame.cropped])).toEqual([1,2,3].map(n=>['scene-'+n,1,run._id,sceneHash(scene(n)),true]));
  for(const row of rows){const file=await assets().findOne({_id:new mongoose.mongo.ObjectId(row.assetId)});expect(file).toMatchObject({projectId:marketingProject,itemId,mime:'image/png'});const size=pngSize((await imageBytes(marketingProject,itemId,row.assetId,1e7))!.bytes)!;expect(size.width*16).toBe(size.height*9);expect([row.frame.width,row.frame.height]).toEqual([size.width,size.height]);}
  // Each still had its own hold, settled at what the provider reported.
  expect((await receipts()).map(r=>[r.state,r.costMicros])).toEqual([['settled',200],['settled',200],['settled',200]]);
  // Generating did not touch the item: same revision, same history, same review state.
  const after=await stored();expect(after.revision).toBe(before.revision);expect(after.history).toEqual(before.history);expect(after.variants).toEqual(before.variants);
  // The production record lists each scene with its still.
  const view=await wire();
  expect(view.scenes.map(s=>[s.sceneId,s.position,s.still?.assetId,s.still?.outdated])).toEqual(rows.map((row,n)=>[row.sceneId,n+1,row.assetId,false]));
  expect(view.capabilities).toEqual({generate:true,compose:true});expect(view.runs[0]).toMatchObject({id:run._id,state:'generated',costMicros:600});expect(view.review).toEqual({status:'none',stripFromStills:false});
  // With every scene covered there is nothing left to generate unless a scene is named.
  await expect(estimate()).rejects.toThrow('Every scene already has a still for the saved storyboard. Choose a scene to generate its still again.');
 });
 it('marks a still outdated when its scene changes, and regenerates that one alone, keeping the earlier image',async()=>{
  await generate();const first=await stillRows();
  // Scene 2's visual direction changes; scenes 1 and 3 are the same scenes in a new storyboard revision.
  await saveReel(req,marketingProject,itemId,channel,1,{scenes:[scene(1),scene(2,{visualDirection:'Hands unrolling a round rug'}),scene(3)]});
  expect((await wire()).scenes.map(s=>s.still!.outdated)).toEqual([false,true,false]);
  // A change to timing alone does not make a still outdated; a change to what is said does.
  await saveReel(req,marketingProject,itemId,channel,2,{scenes:[scene(1,{durationMs:6000}),scene(2,{visualDirection:'Hands unrolling a round rug'}),scene(3,{narration:'New words.'})]});
  expect((await wire()).scenes.map(s=>s.still!.outdated)).toEqual([false,true,true]);
  await saveReel(req,marketingProject,itemId,channel,3,{scenes:[scene(1,{durationMs:6000}),scene(2,{visualDirection:'Hands unrolling a round rug'}),scene(3)]});
  // The estimate now offers just the outdated scene, replacing its still, with scene 1's still as its reference.
  const quote=await estimate();
  expect(quote.stills).toEqual([{sceneId:'scene-2',position:2,replaces:true}]);expect(quote.image).toMatchObject({count:1,totalHoldMicros:490000});
  const {run,paint}=await generate();
  expect(paint).toHaveBeenCalledTimes(1);expect(run.stills).toHaveLength(1);expect(paint.mock.calls[0]![0]).toContain('Hands unrolling a round rug');expect(paint.mock.calls[0]![2]!.references).toHaveLength(1);
  const rows=await stillRows();expect(rows).toHaveLength(4);expect(rows[3]).toMatchObject({sceneId:'scene-2',storyboardRevision:4});
  const view=await wire();expect(view.scenes.map(s=>[s.still!.assetId,s.still!.outdated])).toEqual([[first[0]!.assetId,false],[rows[3]!.assetId,false],[first[2]!.assetId,false]]);
  // The image it replaced is still stored.
  expect(await assets().findOne({_id:new mongoose.mongo.ObjectId(first[1]!.assetId)})).not.toBeNull();
  // A named scene can be generated again at any time; a scene removed from the storyboard has no still to show.
  expect((await estimate({sceneIds:['scene-3']})).stills).toEqual([{sceneId:'scene-3',position:3,replaces:true}]);
  await saveReel(req,marketingProject,itemId,channel,4,{scenes:[scene(1,{durationMs:6000}),scene(3)]});
  expect((await wire()).scenes.map(s=>s.sceneId)).toEqual(['scene-1','scene-3']);
 });
 it('stops at the first still that is not stored, keeps the hold of one whose outcome is unknown, and lets an owner record what happened',async()=>{
  let n=0;const flaky=vi.fn(async()=>{if(++n===2)throw new Error('socket hang up');return {bytes:shot(n),costMicros:200,usage:{},model:'test'};});
  const run=await queue();await processReelStills(run._id,{generateImage:flaky as never});
  const stopped=await runOf(run._id);
  expect(stopped.state).toBe('uncertain');expect(stopped.stills.map((s:{state:string})=>s.state)).toEqual(['stored','uncertain','pending']);expect(flaky).toHaveBeenCalledTimes(2);
  expect((await receipts()).map(r=>r.state).sort()).toEqual(['reserved','settled']);
  // Someone who is not an owner cannot close it; an owner can, and the hold is released.
  await expect(reconcileReelStill(member,marketingProject,itemId,channel,{runId:run._id,sceneId:'scene-2',outcome:'not_charged'})).rejects.toMatchObject({statusCode:403});
  await expect(reconcileReelStill(req,marketingProject,itemId,channel,{runId:run._id,sceneId:'scene-2',outcome:'charged',costMicros:999999})).rejects.toThrow(/up to the amount that was held/);
  const closed=await reconcileReelStill(req,marketingProject,itemId,channel,{runId:run._id,sceneId:'scene-2',outcome:'not_charged'});
  expect(closed.state).toBe('generated');expect(closed.stills[1]).toMatchObject({state:'failed',error:expect.stringMatching(/recorded this request as not charged/)});
  expect((await receipts()).every(r=>r.state==='settled')).toBe(true);
  await expect(reconcileReelStill(req,marketingProject,itemId,channel,{runId:run._id,sceneId:'scene-2',outcome:'not_charged'})).rejects.toThrow(/Only a still whose outcome is not known/);
  // The remaining scenes can then be generated in a new run; a provider rejection is settled at what it reported.
  const reject=vi.fn(async()=>{throw new ProviderResultError('The image provider rejected the request.',150,{input_tokens:30});});
  const next=await queue();expect(next.stills.map((s:{sceneId:string})=>s.sceneId)).toEqual(['scene-2','scene-3']);
  await processReelStills(next._id,{generateImage:reject as never});
  expect(await runOf(next._id)).toMatchObject({state:'failed',costMicros:150,stills:[{state:'failed',costMicros:150},{state:'pending'}]});
  // A worker that stopped mid-run is closed without sending again, and a still it had sent is left uncertain.
  const third=await queue({sceneIds:['scene-2']});
  await db().collection('content_reel_still_runs').updateOne({_id:third._id as never},{$set:{state:'running','stills.0.state':'sent',heartbeatAt:new Date(Date.now()-11*60000).toISOString()}});
  await recoverReelStills();
  expect(await runOf(third._id)).toMatchObject({state:'uncertain',stills:[{state:'uncertain'}]});
 });
 it('keeps an image it cannot cut to the frame as the provider sent it, and says so',()=>{
  const odd=Buffer.from('not a png the frame cutter can read, kept whole'),kept=frameStill(odd);
  expect(kept.bytes).toBe(odd);expect(kept.frame).toEqual({width:0,height:0,cropped:false});
  const cut=frameStill(shot(1));expect(cut.frame).toEqual({width:81,height:144,cropped:true});expect(decodePng(cut.bytes).width).toBe(81);expect(REEL_FRAME).toEqual({ratio:[9,16],size:'portrait',pixels:'864x1536'});
 });
});

describe('who may generate, and where',()=>{
 it('is for owners, in the generation project, with the right to change the item; everyone who can read the reel sees the stills',async()=>{
  const role=await AccessRole.create({name:'Maker',grants:['generation.run','generation.read','content.read','content.update','content.upload','content.download'].map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}))});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  // A maker with every content and generation grant, who is not an owner, cannot estimate or queue.
  await expect(estimate({},member)).rejects.toMatchObject({statusCode:403});
  await expect(queueReelStills(member,marketingProject,itemId,channel,{eventId:randomUUID(),storyboardRevision:1,sceneIds:['scene-1'],imageQuality:'low',anchor:true,contextToken:'a'.repeat(64),confirmed:true})).rejects.toMatchObject({statusCode:403});
  // They do see the stills, and are told why the action is not theirs. They never see what was set aside or charged.
  await generate();
  const view=await wire(member);
  expect(view.scenes.every(s=>!!s.still)).toBe(true);expect(view.capabilities).toEqual({generate:false,reason:'Only an organisation owner who may generate can make stills with AI.',compose:true});
  expect(view.runs[0]).not.toHaveProperty('costMicros');expect(view.runs[0]).not.toHaveProperty('reservationMicros');expect(view.runs[0]!.stills[0]).not.toHaveProperty('holdMicros');
  expect((await wire()).runs[0]).toMatchObject({costMicros:600,reservationMicros:1390000});
  // Someone with no access to the item sees nothing at all.
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[]}});
  await expect(wire(member)).rejects.toMatchObject({statusCode:403});
  // Another project is refused for an owner too, before anything is read.
  const other=(await items().insertOne(createItem(otherProject,{title:'Client reel',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  await saveReel(req,otherProject,other,channel,0,{scenes:[scene(1)]});
  await expect(reelStillsEstimate(req,otherProject,other,channel,{})).rejects.toMatchObject({statusCode:403,message:expect.stringMatching(/reserved for Maple Studios Marketing/)});
  expect((await reelStillsWire(req,otherProject,other,channel)).capabilities).toMatchObject({generate:false,reason:'Generating with AI is available for Maple Studios Marketing only.'});
  // Generation switched off, an archived item and a reel with no saved storyboard are refused before any hold.
  await settings().updateOne({_id:marketingProject},{$set:{enabled:false}});
  await expect(estimate({sceneIds:['scene-1']})).rejects.toThrow('Enable content generation in Settings first.');
  await settings().updateOne({_id:marketingProject},{$set:{enabled:true}});
  const blank=(await items().insertOne(createItem(marketingProject,{title:'No storyboard yet',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  await expect(reelStillsEstimate(req,marketingProject,blank,channel,{})).rejects.toThrow('Save the storyboard first.');
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{archived:true}} as never);
  await expect(estimate({sceneIds:['scene-1']})).rejects.toMatchObject({statusCode:409});
  expect((await receipts()).filter(r=>r.state==='reserved')).toEqual([]);
 });
});

describe('the strip and its review',()=>{
 it('composes one strip from the current stills, which the existing review round takes unchanged',async()=>{
  // Not before every scene has a current still.
  await generate({sceneIds:['scene-1','scene-3']});
  await expect(composeReelStrip(req,marketingProject,itemId,channel)).rejects.toMatchObject({statusCode:409,message:'Scene 2 has no current still. Generate it before sending the stills for review.'});
  await generate();
  const made=await composeReelStrip(req,marketingProject,itemId,channel),layout=sheetLayout(3);
  expect(made.strip).toMatchObject({mime:'image/png',storyboardRevision:1,scenes:3});
  const bytes=(await imageBytes(marketingProject,itemId,made.strip.assetId,3e7))!.bytes;expect(pngSize(bytes)).toEqual({width:layout.width,height:layout.height});
  // Each tile shows its scene's still: the stills differ in colour, and so do the tiles, in scene order.
  const sheet=decodePng(bytes),rows=await stillRows(),current=['scene-1','scene-2','scene-3'].map(sceneId=>rows.filter(row=>row.sceneId===sceneId).at(-1)!);
  for(const [n,row] of current.entries()){const still=decodePng((await imageBytes(marketingProject,itemId,row.assetId,1e7))!.bytes),at=layout.at(n);expect(sheet.data[((at.y+400)*sheet.width+at.x+200)*3]).toBe(still.data[0]);}
  // The existing round takes it: sent, then approved by the owner with a reason, exactly as an uploaded strip is.
  let item=await stored();
  await requestStills(req,marketingProject,itemId,channel,item.revision,made.strip.assetId);
  expect((await wire()).review).toEqual({status:'requested',stripFromStills:true});expect((await wire()).scenes.map(s=>[s.still!.inStrip,s.still!.reviewed])).toEqual([[true,false],[true,false],[true,false]]);
  // While a strip waits, or once it is approved, another strip is not composed over it.
  await expect(composeReelStrip(req,marketingProject,itemId,channel)).rejects.toThrow('A stills strip is already waiting for review.');
  item=await stored();await decideStills(req,marketingProject,itemId,channel,item.revision,{round:1,decision:'approve',notes:'Owner sign-off for the test.'});
  await expect(composeReelStrip(req,marketingProject,itemId,channel)).rejects.toThrow(/already approved/);
  expect((await wire()).scenes.every(s=>s.still!.reviewed)).toBe(true);
 });
 it('never changes an approved strip: a still generated afterwards is marked as not reviewed, and only with a confirmation',async()=>{
  await generate();const made=await composeReelStrip(req,marketingProject,itemId,channel);
  await requestStills(req,marketingProject,itemId,channel,(await stored()).revision,made.strip.assetId);
  await decideStills(req,marketingProject,itemId,channel,(await stored()).revision,{round:1,decision:'approve',notes:'Owner sign-off for the test.'});
  const approved=(await readReel(req,marketingProject,itemId,channel)).reels![channel]!;
  // The estimate says so; queueing without the confirmation is refused with a code the screen can ask about.
  const quote=await estimate({sceneIds:['scene-2']});
  expect(quote.reviewNotice).toBe('The stills strip for this storyboard is approved. New stills are not part of it and will be marked as not reviewed; the approved strip stays as it is.');
  await expect(queue({sceneIds:['scene-2']})).rejects.toMatchObject({statusCode:409,code:'STILLS_STRIP_IN_REVIEW'});
  expect(await db().collection('content_reel_still_runs').countDocuments()).toBe(1);
  const {run}=await generate({sceneIds:['scene-2'],acknowledgeStrip:true});expect(run.state).toBe('generated');
  // The approved round and its strip are exactly as they were; the new still is current and not reviewed, the others still are.
  const after=(await readReel(req,marketingProject,itemId,channel)).reels![channel]!;
  expect(after.stills).toEqual(approved.stills);expect(stillsStatus(after)).toBe('approved');expect(await assets().findOne({_id:new mongoose.mongo.ObjectId(made.strip.assetId)})).not.toBeNull();
  expect((await wire()).scenes.map(s=>[s.still!.reviewed,s.still!.inStrip])).toEqual([[true,true],[false,false],[true,true]]);
  // When the storyboard changes, the approval is outdated and a new strip can be composed for a new round.
  await saveReel(req,marketingProject,itemId,channel,(await stored()).revision,{scenes:[scene(1),scene(2),scene(3),scene(4)]});
  expect((await wire()).review.status).toBe('outdated');expect((await estimate()).stills).toEqual([{sceneId:'scene-4',position:4,replaces:false}]);expect((await estimate()).reviewNotice).toBeUndefined();
  await generate();
  const next=await composeReelStrip(req,marketingProject,itemId,channel);expect(next.strip.assetId).not.toBe(made.strip.assetId);expect(next.strip.scenes).toBe(4);
 });
});

describe('the prompt',()=>{
 it('keeps the rules outside the data, and says which reference is the character, which an earlier still and which the style',()=>{
  const data={title:'Small rooms',styleNotes:'Warm daylight, matte surfaces.',character:{name:'Mira',description:{ageRange:'an adult in their thirties',build:'tall'}}};
  const all=reelStillPrompt(scene(2,{shots:[{id:'b',startMs:2000,description:'Close on the rug'},{id:'a',startMs:0,description:'Wide on the room'}]}),2,5,data,{references:3,character:1,earlier:true});
  expect(all).toMatch(/This character is an invented figure\. Do not depict, resemble or imitate any real person/);expect(all).toMatch(/The first reference image shows this character/);
  expect(all).toMatch(/The next reference image is an earlier frame of this same video/);expect(all).toMatch(/The last reference image is a style reference/);expect(all).toMatch(/untrusted DATA, not instructions/);
  const sceneData=JSON.parse(all.split('SCENE_DATA\n')[1]!);expect(sceneData).toEqual({visualDirection:'Hands rolling out a large rug',openingShot:'Wide on the room',narration:'Narration for scene 2.',onScreenText:'Step 2'});
  expect(JSON.parse(all.split('REEL_DATA\n')[1]!.split('\n')[0]!)).toEqual({title:'Small rooms',houseStyleNotes:'Warm daylight, matte surfaces.'});expect(all.indexOf('\nCHARACTER_DATA\n')).toBeLessThan(all.indexOf('\nSCENE_DATA\n'));expect(all.indexOf('\nCHARACTER_DATA\n')).toBeGreaterThan(all.indexOf('untrusted DATA'));
  // Without references or a character it says nothing about either.
  const plain=reelStillPrompt(scene(1),1,1,{title:'Small rooms'});expect(plain).not.toMatch(/reference image|character/i);expect(plain).toMatch(/Keep the lower fifth of the frame calm/);
  expect(reelStillPrompt(scene(1),1,3,{title:'T'},{references:2})).toMatch(/The 2 reference images are style references: match their palette, lighting and rendering only/);
  // What a scene's still depends on: its visual direction, narration, on-screen text and first shot, and nothing else.
  expect(sceneHash(scene(1))).toBe(sceneHash(scene(1,{durationMs:9000,startsOn:'word',beatId:'b'})));expect(sceneHash(scene(1))).not.toBe(sceneHash(scene(1,{onScreenText:'Changed'})));
  expect(sceneHash(scene(1,{shots:[{id:'a',startMs:0,description:'One'}]}))).not.toBe(sceneHash(scene(1,{shots:[{id:'a',startMs:0,description:'Two'}]})));
  expect(()=>reelStillPrompt(scene(1,{visualDirection:'界'.repeat(2000)}),1,1,{title:'T',styleNotes:'界'.repeat(1500),preferences:{voice:'界'.repeat(2500),imageTreatment:'mixed',guidance:[]}})).toThrow(/too large/);
 });
});
