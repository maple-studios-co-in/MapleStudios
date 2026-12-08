import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {deflateSync,crc32} from 'node:zlib';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {items,assets,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {ProviderResultError} from '../modules/content/automation-provider.js';
import {imageBytes,upload} from '../modules/content/assets.js';
import {Readable} from 'node:stream';
import type {Request} from 'express';
import {saveReel,requestStills,decideStills,readReel,stillsStatus} from '../modules/content/reel.js';
import {reelStillsEstimate,queueReelStills,processReelStills,recoverReelStills,reelStillsWire,reconcileReelStill,composeReelStrip,reelStillPrompt,frameStill,sceneHash,storePaid,REEL_FRAME} from '../modules/content/reel-stills.js';
import {AppError} from '../lib/AppError.js';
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
/** A valid PNG the frame cutter does not read: colour at 16 bits a channel. */
const sixteenBit=(width:number,height:number)=>{const chunk=(name:string,body:Buffer)=>{const head=Buffer.alloc(8);head.writeUInt32BE(body.length,0);head.write(name,4,'latin1');const tail=Buffer.alloc(4);tail.writeUInt32BE(crc32(body,crc32(head.subarray(4))),0);return Buffer.concat([head,body,tail]);};
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=16;header[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc((width*6+1)*height,90))),chunk('IEND',Buffer.alloc(0))]);};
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
 it('never turns a long reel into a large run by accident: the cap refuses it, the cost check states the count and the total, and the second run covers only what is left',async()=>{
  // The longest storyboard there can be: twenty scenes, none with a still. The saved per-run cap is $5.
  await saveReel(req,marketingProject,itemId,channel,1,{scenes:Array.from({length:20},(_,n)=>scene(n+1))});
  await expect(estimate()).rejects.toMatchObject({statusCode:409,message:'Stills for 20 scenes would set aside $9.72, which is more than the saved per-run cap of $5.00. 10 fit in one run: choose fewer scenes and generate the rest in a second run.'});
  expect(await receipts()).toEqual([]);expect(await db().collection('content_reel_still_runs').countDocuments({})).toBe(0);
  // Ten do fit, and the cost check says so in numbers before anything can be confirmed.
  const ten=Array.from({length:10},(_,n)=>'scene-'+(n+1)),quote=await estimate({sceneIds:ten});
  expect(quote.stills).toHaveLength(10);expect(quote.image.count).toBe(10);expect(quote.reservationMicros).toBe(410000+9*490000);expect(quote.image.totalHoldMicros).toBe(quote.reservationMicros);
  // A run may only be what was costed: more scenes than the check covered is refused, as is a run with no confirmation.
  const body={eventId:randomUUID(),storyboardRevision:quote.storyboardRevision,sceneIds:[...ten,'scene-11'],imageQuality:quote.image.quality,anchor:quote.image.earlierStill,contextToken:quote.contextToken,confirmed:true};
  await expect(queueReelStills(req,marketingProject,itemId,channel,body)).rejects.toMatchObject({statusCode:409});
  await expect(queueReelStills(req,marketingProject,itemId,channel,{...body,sceneIds:ten,confirmed:false})).rejects.toBeTruthy();
  expect(await receipts()).toEqual([]);
  const {run,paint}=await generate({sceneIds:ten});expect(paint).toHaveBeenCalledTimes(10);expect(run.state).toBe('generated');
  // With nothing chosen, the next check covers the ten scenes that still have no still, and no others.
  const rest=await estimate();expect(rest.stills.map(s=>s.sceneId)).toEqual(Array.from({length:10},(_,n)=>'scene-'+(n+11)));expect(rest.image.count).toBe(10);expect(rest.reservationMicros).toBe(10*490000);
  // And once every scene has a current still there is nothing to generate by default.
  await generate();await expect(estimate()).rejects.toMatchObject({statusCode:409});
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
  expect(view.capabilities).toEqual({generate:true,reconcile:true,compose:true});expect(view.runs[0]).toMatchObject({id:run._id,state:'generated',costMicros:600});expect(view.review).toEqual({status:'none',stripFromStills:false});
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
  await expect(reconcileReelStill(req,marketingProject,itemId,channel,{runId:run._id,sceneId:'scene-2',outcome:'charged',costMicros:999999})).rejects.toThrow(/up to the \$0\.49 that was set aside/);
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
  // A real PNG of a kind that is not read (16 bits a channel) is kept too, with the pixel size its header gives.
  const deep=sixteenBit(96,144),whole=frameStill(deep);expect(whole.bytes).toBe(deep);expect(whole.frame).toEqual({width:96,height:144,cropped:false});
  const cut=frameStill(shot(1));expect(cut.frame).toEqual({width:81,height:144,cropped:true});expect(decodePng(cut.bytes).width).toBe(81);expect(REEL_FRAME).toEqual({ratio:[9,16],size:'portrait',pixels:'864x1536'});
 });
 it('stores a paid still it cannot cut, marks it, and refuses to put it on a strip, without an error of its own',async()=>{
  // The provider answers the first scene with a 16-bit PNG: charged, so it is kept as it came rather than lost.
  let n=0;const paint=vi.fn(async()=>({bytes:++n===1?sixteenBit(96,144):shot(n),costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'}));
  const {run}=await generate({},paint as never);
  expect(run).toMatchObject({state:'generated',costMicros:600,stills:[{state:'stored'},{state:'stored'},{state:'stored'}]});
  const rows=await stillRows();expect(rows.map(r=>r.frame)).toEqual([{width:96,height:144,cropped:false},{width:81,height:144,cropped:true},{width:81,height:144,cropped:true}]);
  const kept=await imageBytes(marketingProject,itemId,rows[0]!.assetId,1024*1024);expect(kept!.bytes.equals(sixteenBit(96,144))).toBe(true);
  const view=await wire();expect(view.scenes.map(s=>s.still?.uncropped)).toEqual([true,undefined,undefined]);
  await expect(composeReelStrip(req,marketingProject,itemId,channel)).rejects.toMatchObject({statusCode:409,message:'The still for scene 1 was kept as the provider sent it and cannot be put on a strip. Generate it again.'});
  // Generating that one scene again replaces it with a still that can be cut, and the strip then composes.
  await generate({sceneIds:['scene-1']});
  expect((await wire()).scenes[0]!.still).not.toHaveProperty('uncropped');
  await expect(composeReelStrip(req,marketingProject,itemId,channel)).resolves.toMatchObject({strip:{scenes:3}});
 });
});

describe('who may generate, and where',()=>{
 it('is for the same people as a carousel generation, in the generation project; recording a charge stays with owners; everyone who can read the reel sees the stills',async()=>{
  const grant=(names:string[])=>names.map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}));
  const role=await AccessRole.create({name:'Maker',grants:grant(['content.read','content.update','content.upload','content.download'])});
  const give=(names:string[])=>AccessRole.updateOne({_id:role._id},{$set:{grants:grant(names)}});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  const ask=()=>queueReelStills(member,marketingProject,itemId,channel,{eventId:randomUUID(),storyboardRevision:1,sceneIds:['scene-1'],imageQuality:'low',anchor:true,contextToken:'a'.repeat(64),confirmed:true});
  // Someone who may change the item and add images to it, but may not run generation, cannot estimate or queue, and is told why.
  await expect(estimate({},member)).rejects.toMatchObject({statusCode:403});await expect(ask()).rejects.toMatchObject({statusCode:403});
  expect((await wire(member)).capabilities).toEqual({generate:false,reason:'Generating stills needs the right to run generation in Maple Studios Marketing and to change this item and add images to it.',reconcile:false,compose:true});
  // Nor can someone who may run generation but may not add images to the item, or may not change it.
  await give(['generation.run','content.read','content.update','content.download']);await expect(estimate({},member)).rejects.toMatchObject({statusCode:403});
  await give(['generation.run','content.read','content.upload','content.download']);await expect(estimate({},member)).rejects.toMatchObject({statusCode:403});
  expect(await receipts()).toEqual([]);
  // With generation.run, content.update and content.upload, a person who is not an owner estimates, confirms and generates,
  // exactly as they may for a carousel. The holds and receipts are theirs.
  await give(['generation.run','content.read','content.update','content.upload','content.download']);
  const quote=await estimate({sceneIds:['scene-1']},member);expect(quote.stills.map(s=>s.sceneId)).toEqual(['scene-1']);
  expect(quote).not.toHaveProperty('reservationMicros');expect(quote.image).not.toHaveProperty('holdMicros');
  expect((await wire(member)).capabilities).toEqual({generate:true,reconcile:false,compose:true});
  const mine=await queueReelStills(member,marketingProject,itemId,channel,{eventId:randomUUID(),storyboardRevision:quote.storyboardRevision,sceneIds:['scene-1'],imageQuality:quote.image.quality,anchor:quote.image.earlierStill,contextToken:quote.contextToken,confirmed:true});
  await processReelStills(mine._id,{generateImage:painter() as never});
  expect(await runOf(mine._id)).toMatchObject({state:'generated',actor:maker,stills:[{sceneId:'scene-1',state:'stored'}]});
  expect((await stillRows()).map(r=>r.createdBy)).toEqual([maker]);expect((await receipts()).map(r=>[r.state,String(r._id).startsWith(`studio:${maker}:reference:`)])).toEqual([['settled',true]]);
  // Recording what an unknown request was charged changes the money record: owners only.
  await expect(reconcileReelStill(member,marketingProject,itemId,channel,{runId:mine._id,sceneId:'scene-1',outcome:'not_charged'})).rejects.toMatchObject({statusCode:403});
  expect((await wire()).capabilities).toEqual({generate:true,reconcile:true,compose:true});
  // They see the stills. Without generation.costs they never see what was set aside or charged.
  await generate();
  const view=await wire(member);
  expect(view.scenes.every(s=>!!s.still)).toBe(true);
  expect(view.runs[0]).not.toHaveProperty('costMicros');expect(view.runs[0]).not.toHaveProperty('reservationMicros');expect(view.runs[0]!.stills[0]).not.toHaveProperty('holdMicros');
  expect((await wire()).runs[0]).toHaveProperty('costMicros');expect((await wire()).runs[0]).toHaveProperty('reservationMicros');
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

describe('product reference images',()=>{
 /** An image uploaded to an item the ordinary way. */
 const put=async(bytes:Buffer,to=itemId)=>{const body=Readable.from([bytes]) as unknown as Request;body.get=((name:string)=>name==='content-type'?'image/png':name==='content-length'?String(bytes.length):undefined) as Request['get'];return (await upload(body,marketingProject,to,async()=>{})).id;};
 const big=(n:number)=>{const data=new Uint8Array(96*144*3).fill(30*n);return encodePng({width:96,height:144,data} as Picture);};
 it('travel with every still, are costed like any reference, and are recorded with the still they were used for',async()=>{
  const product=await put(big(7));
  // One more reference on every request: $0.41 + $0.08 for the first still, and one more $0.08 for the later ones that also carry the first still.
  const quote=await estimate({productAssetIds:[product]});
  expect(quote.image).toMatchObject({count:3,references:1,productReferences:1,holdMicros:570000,totalHoldMicros:490000+2*570000});expect(quote.productAssetIds).toEqual([product]);expect(await receipts()).toEqual([]);
  // The choice is part of what was costed: a run that names a different set is refused.
  const plain=await estimate(),body=(q:typeof quote,ids?:string[])=>({eventId:randomUUID(),storyboardRevision:q.storyboardRevision,sceneIds:q.stills.map(x=>x.sceneId),imageQuality:q.image.quality,anchor:q.image.earlierStill,contextToken:q.contextToken,confirmed:true,...(ids?{productAssetIds:ids}:{})});
  await expect(queueReelStills(req,marketingProject,itemId,channel,body(plain,[product]))).rejects.toMatchObject({statusCode:409});
  await expect(queueReelStills(req,marketingProject,itemId,channel,body(quote))).rejects.toMatchObject({statusCode:409});
  const run=await queueReelStills(req,marketingProject,itemId,channel,body(quote,[product])),paint=painter();await processReelStills(run._id,{generateImage:paint as never});
  expect(await runOf(run._id)).toMatchObject({state:'generated',productAssetIds:[product],reservationMicros:490000+2*570000});
  // The product comes first, then the earlier still; the prompt says which is which and what the product must stay.
  const sent=paint.mock.calls.map(call=>({prompt:call[0],references:call[2]!.references!}));
  expect(sent.map(c=>c.references.length)).toEqual([1,2,2]);expect(sent.every(c=>c.references[0]!.bytes.equals(big(7)))).toBe(true);
  expect(sent[0]!.prompt).toMatch(/The first reference image shows the product this video is about\. The product in the picture must match it exactly: the same shape, proportions, colours, materials, finish and details\. Do not redraw, restyle, simplify or improve it/);
  expect(sent[0]!.prompt).toMatch(/Where the product carries a logo, a wordmark or printed text, leave that area plain/);expect(sent[0]!.prompt).toMatch(/If a person appears there, never reproduce their face or likeness/);
  expect(sent[0]!.prompt).not.toMatch(/earlier frame/);expect(sent[1]!.prompt).toMatch(/The next reference image is an earlier frame of this same video/);
  // Each still records what it was made with, so a later step can send the same references with it.
  const rows=await stillRows();
  expect(rows.map(r=>r.references)).toEqual([{product:[product],style:{id:'maple-retro-editorial',revision:expect.any(Number),assetIds:[]}},{product:[product],earlierStill:rows[0]!.assetId,style:{id:'maple-retro-editorial',revision:expect.any(Number),assetIds:[]}},{product:[product],earlierStill:rows[0]!.assetId,style:{id:'maple-retro-editorial',revision:expect.any(Number),assetIds:[]}}]);
  const view=await wire();
  expect(view.scenes[1]!.still!.madeWith).toEqual({productAssetIds:[product],earlierStillAssetId:rows[0]!.assetId,style:{id:'maple-retro-editorial',revision:expect.any(Number)}});
  // The picker offers the item's uploaded images and never a still or a strip made here. Someone with no access to the item gets nothing.
  await composeReelStrip(req,marketingProject,itemId,channel);
  expect((await wire()).productCandidates).toEqual([{assetId:product,mime:'image/png',size:big(7).length}]);
  expect(await wire(member).catch(()=>null)).toBeNull();
 });
 it('must be the item\'s own uploaded images, at most three, readable and of a usable size; nothing is set aside for a refusal',async()=>{
  const product=await put(big(7));
  const other=(await items().insertOne(createItem(marketingProject,{title:'Another reel',format:'reel',channels:[channel]},owner))).insertedId.toHexString(),elsewhere=await put(big(8),other);
  await expect(estimate({productAssetIds:[elsewhere]})).rejects.toMatchObject({statusCode:400,message:'Choose product images from the images uploaded to this item.'});
  await expect(estimate({productAssetIds:['f'.repeat(24)]})).rejects.toMatchObject({statusCode:403,message:'A product image is missing or is not one you can open.'});
  await expect(estimate({productAssetIds:[product,product]})).rejects.toBeTruthy();
  await expect(estimate({productAssetIds:[product,await put(big(1)),await put(big(2)),await put(big(3))]})).rejects.toBeTruthy();
  // Too small to be a reference: found when the cost is checked, by opening the file.
  const tiny=await put(encodePng({width:8,height:8,data:new Uint8Array(8*8*3)} as Picture));
  await expect(estimate({productAssetIds:[tiny]})).rejects.toMatchObject({statusCode:400});
  // A still generated here is not a picture of the product.
  await generate();const made=(await stillRows())[0]!.assetId;
  await expect(estimate({sceneIds:['scene-2'],productAssetIds:[made]})).rejects.toMatchObject({statusCode:400,message:'A generated still or strip cannot be a product image. Choose images uploaded to this item.'});
  // With product images attached, the storyboard may not point at a real person, as with a character.
  await saveReel(req,marketingProject,itemId,channel,1,{scenes:[scene(1,{narration:'As recommended by @a.real.designer.'}),scene(2),scene(3)]});
  await expect(estimate({sceneIds:['scene-1'],productAssetIds:[product]})).rejects.toMatchObject({statusCode:400,message:expect.stringMatching(/^Stills that use product images may not name or describe a real person or an existing character\. Remove “@a\.real\.designer\.?” from the narration of scene 1, or generate without product images\.$/)});
  await expect(estimate({sceneIds:['scene-1']})).resolves.toBeTruthy();
  expect((await receipts()).filter(r=>r.state==='reserved')).toEqual([]);
 });
 it('asks for no logo, interface text or spec card in any still, and for a quiet part of the scene where text will be laid over',()=>{
  const withText=reelStillPrompt(scene(1),1,3,{title:'T'}),without=reelStillPrompt(scene(1,{onScreenText:''}),1,3,{title:'T'});
  for(const prompt of [withText,without]){expect(prompt).toMatch(/packaging text, brand marks, specification cards, charts with figures and interface text inside the scene: all of those are laid over the video later, exactly/);expect(prompt).toMatch(/Show any screen in the scene \(a phone, a laptop, a display\) with a wordless abstract picture or a soft glow, never a readable interface/);expect(prompt).toMatch(/no blank band, empty panel, flat block of colour, margin or poster-style space anywhere/);}
  expect(withText).toMatch(/This scene carries on-screen text that is added later: compose it so that one area of the scene itself, about a quarter of the frame high, is quiet and even/);expect(without).not.toMatch(/on-screen text that is added later/);
  // With a character and a product, the character's images come first, then the product's, then the earlier still, then the style's.
  const all=reelStillPrompt(scene(2),2,3,{title:'T',character:{name:'Mira',description:{appearance:'A potter in a blue apron'}}},{references:3,character:1,product:1,earlier:true});
  expect(all).toMatch(/The first reference image shows this character/);expect(all).toMatch(/The next reference image shows the product this video is about/);expect(all).toMatch(/The next reference image is an earlier frame of this same video/);expect(all).not.toMatch(/style reference/);
  expect(reelStillPrompt(scene(2),2,3,{title:'T'},{references:3,product:2})).toMatch(/The first 2 reference images show the product this video is about\. The product in the picture must match them exactly.*The last reference image is a style reference/s);
 });
});

describe('the strip and its review',()=>{
 it('makes no still for a card that Maple draws itself, and reviews a strip without it',async()=>{
  // The reel was started from a template whose last scene is the end card: drawn at render time, with no clip planned for it.
  const asCard=(kind:'none'|'silent')=>items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'reels.instagram.template':{id:'product-ad-fast-cuts',cuts:[{sceneId:'scene-1',kind:'take'},{sceneId:'scene-3',kind:'card',text:'Hybrid Sunscreen'}]},'reels.instagram.clipPlan':{scenes:[{sceneId:'scene-3',kind}]}}} as never);
  await asCard('none');
  expect((await wire()).scenes).toEqual([{sceneId:'scene-1',position:1},{sceneId:'scene-2',position:2},{sceneId:'scene-3',position:3,drawn:true}]);
  // The cost check leaves it out, and it cannot be asked for by name.
  const quote=await estimate();
  expect(quote.stills).toEqual([{sceneId:'scene-1',position:1,replaces:false},{sceneId:'scene-2',position:2,replaces:false}]);expect(quote.image).toMatchObject({count:2,totalHoldMicros:410000+490000});
  await expect(estimate({sceneIds:['scene-3']})).rejects.toMatchObject({statusCode:400,message:'Scene 3 is a card that Maple draws when the video is put together. It has no still.'});
  await expect(estimate({sceneIds:['scene-2','scene-3']})).rejects.toMatchObject({statusCode:400});
  // Two stills are made and paid for, not three, and then every scene that needs one has one.
  const {paint}=await generate();expect(paint).toHaveBeenCalledTimes(2);expect((await stillRows()).map(row=>row.sceneId)).toEqual(['scene-1','scene-2']);
  await expect(estimate()).rejects.toMatchObject({statusCode:409,message:'Every scene already has a still for the saved storyboard. Choose a scene to generate its still again.'});
  // The strip is the two stills, numbered as their scenes, and it goes to review as it is.
  const made=await composeReelStrip(req,marketingProject,itemId,channel),layout=sheetLayout(2);
  expect(made.strip).toMatchObject({mime:'image/png',scenes:2});expect(pngSize((await imageBytes(marketingProject,itemId,made.strip.assetId,3e7))!.bytes)).toEqual({width:layout.width,height:layout.height});
  expect((await db().collection('content_reel_stills').findOne({kind:'strip'}))!.stills.map((row:{sceneId:string})=>row.sceneId)).toEqual(['scene-1','scene-2']);
  // A person who plans a clip for that scene after all has made it an ordinary scene: it is offered a still again.
  await asCard('silent');
  expect((await wire()).scenes[2]).toEqual({sceneId:'scene-3',position:3});expect((await estimate()).stills).toEqual([{sceneId:'scene-3',position:3,replaces:false}]);
 });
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
  const plain=reelStillPrompt(scene(1),1,1,{title:'Small rooms'});expect(plain).not.toMatch(/reference image|character/i);expect(plain).toMatch(/The scene fills the whole picture from edge to edge, top to bottom: no blank band/);expect(plain).toMatch(/let the scene simply continue there with quiet, low-contrast content/);
  expect(reelStillPrompt(scene(1),1,3,{title:'T'},{references:2})).toMatch(/The 2 reference images are style references: match their palette, lighting and rendering only/);
  // What a scene's still depends on: its visual direction, narration, on-screen text and first shot, and nothing else.
  expect(sceneHash(scene(1))).toBe(sceneHash(scene(1,{durationMs:9000,startsOn:'word',beatId:'b'})));expect(sceneHash(scene(1))).not.toBe(sceneHash(scene(1,{onScreenText:'Changed'})));
  expect(sceneHash(scene(1,{shots:[{id:'a',startMs:0,description:'One'}]}))).not.toBe(sceneHash(scene(1,{shots:[{id:'a',startMs:0,description:'Two'}]})));
  expect(()=>reelStillPrompt(scene(1,{visualDirection:'界'.repeat(2000)}),1,1,{title:'T',styleNotes:'界'.repeat(1500),preferences:{voice:'界'.repeat(2500),imageTreatment:'mixed',guidance:[]}})).toThrow(/too large/);
 });
});

describe('what an independent review of the stills found',()=>{
 const body=(quote:Awaited<ReturnType<typeof estimate>>,extra:Record<string,unknown>={})=>({eventId:randomUUID(),storyboardRevision:quote.storyboardRevision,sceneIds:quote.stills.map(s=>s.sceneId),imageQuality:quote.image.quality,anchor:quote.image.earlierStill,contextToken:quote.contextToken,confirmed:true,...extra});
 const ask=(value:Record<string,unknown>,as=req)=>queueReelStills(as,marketingProject,itemId,channel,value);
 it('lets the screen check the cost first and confirm afterwards while a strip is waiting for review',async()=>{
  await generate();
  const strip=await composeReelStrip(req,marketingProject,itemId,channel);
  await requestStills(req,marketingProject,itemId,channel,(await stored()).revision,strip.strip.assetId);
  // The screen asks for the cost without the confirmation, then sends the confirmation with the same token.
  const quote=await estimate({sceneIds:['scene-1']});
  expect(quote.reviewNotice).toMatch(/waiting for review/);
  await expect(ask(body(quote))).rejects.toMatchObject({statusCode:409,code:'STILLS_STRIP_IN_REVIEW'});
  const run=await ask(body(quote,{acknowledgeStrip:true}));
  expect(run).toMatchObject({state:'queued',acknowledgeStrip:true});
  // Checking the cost with the confirmation already ticked gives the same token: it is a confirmation, not part of what is confirmed.
  const plain=await estimate({sceneIds:['scene-2']});
  expect((await estimate({sceneIds:['scene-2'],acknowledgeStrip:true})).contextToken).toBe(plain.contextToken);
 });
 it('keeps a still that was paid for when the storyboard changes while its request is out, marks it outdated and stops the run',async()=>{
  let n=0;const paint=vi.fn(async()=>{
   // A collaborator saves the storyboard while the provider is working on the first still.
   if(++n===1)await saveReel(req,marketingProject,itemId,channel,1,{scenes:[scene(1,{visualDirection:'A different room altogether'}),scene(2),scene(3)]});
   return {bytes:shot(n),costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'};});
  const {run}=await generate({},paint as never);
  expect(paint).toHaveBeenCalledTimes(1);
  expect(run.stills.map((s:{state:string})=>s.state)).toEqual(['stored','unsent','pending']);expect(run.state).toBe('generated');expect(run.error).toMatch(/changed\. Check the cost again/);
  // The still is stored with the scene it was made from, so it shows as outdated against the scene as it is now.
  const rows=await stillRows();expect(rows).toHaveLength(1);expect(rows[0]!.sceneHash).toBe(sceneHash(scene(1)));
  expect((await wire()).scenes[0]!.still).toMatchObject({assetId:rows[0]!.assetId,outdated:true});
  expect((await receipts()).map(r=>[r.state,r.costMicros])).toEqual([['settled',200]]);
 });
 it('refuses a run the storage quota has no room for, at the cost check and at the confirmation, before anything is paid for',async()=>{
  const quote=await estimate();
  vi.stubEnv('CONTENT_QUOTA_BYTES',String(20*1024*1024));
  await expect(estimate()).rejects.toMatchObject({statusCode:413,code:'QUOTA',message:'Content storage has room for 2 more stills, and this run would make 3. Choose fewer scenes, or free some storage first.'});
  await expect(ask(body(quote))).rejects.toMatchObject({statusCode:413});
  expect((await estimate({sceneIds:['scene-1','scene-2']})).image.count).toBe(2);
  vi.stubEnv('CONTENT_QUOTA_BYTES',String(1024));
  await expect(estimate({sceneIds:['scene-1']})).rejects.toMatchObject({statusCode:413,message:expect.stringMatching(/room for 0 more stills.*Free some storage before generating/)});
  expect(await receipts()).toEqual([]);expect(await db().collection('content_reel_still_runs').countDocuments()).toBe(0);
 });
 it('tries a brief storage failure again for something already paid for, and never a refusal',async()=>{
  let calls=0;
  await expect(storePaid(async()=>{if(++calls<3)throw new Error('connection reset');return 'stored';})).resolves.toBe('stored');expect(calls).toBe(3);
  calls=0;await expect(storePaid(async()=>{calls++;throw new AppError(413,'QUOTA','Content storage quota reached.');})).rejects.toMatchObject({statusCode:413});expect(calls).toBe(1);
  calls=0;await expect(storePaid(async()=>{calls++;throw new Error('still down');})).rejects.toThrow('still down');expect(calls).toBe(3);
 });
 it('does not let one confirmed figure pay for the same stills twice',async()=>{
  const quote=await estimate(),first=body(quote),paint=painter();
  const run=await ask(first);await processReelStills(run._id,{generateImage:paint as never});
  expect((await runOf(run._id)).state).toBe('generated');expect(paint).toHaveBeenCalledTimes(3);
  // A second tab, or a click after a lost reply, confirms the same figure again: refused, because those stills now exist.
  await expect(ask({...first,eventId:randomUUID()})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/the stills, the style or the settings changed\. Check the cost again/)});
  // The very same request again is the same run, not a new one.
  expect((await ask(first))._id).toBe(run._id);
  expect(await db().collection('content_reel_still_runs').countDocuments()).toBe(1);expect(paint).toHaveBeenCalledTimes(3);
  // A still the others follow that appeared after the cost check also needs a new check, because it changes what is set aside.
  await db().collection('content_reel_still_runs').deleteMany({});await db().collection('content_reel_stills').deleteMany({});
  const alone=await estimate({sceneIds:['scene-2']});expect(alone.image.totalHoldMicros).toBe(410000);
  await generate({sceneIds:['scene-1']});
  await expect(ask(body(alone))).rejects.toMatchObject({statusCode:409});
  expect((await estimate({sceneIds:['scene-2']})).image.totalHoldMicros).toBe(490000);
 });
 it('does not let a confirmed figure be confirmed again after a run that stored nothing',async()=>{
  const quote=await estimate({sceneIds:['scene-1']}),first=body(quote);
  let n=0;const flaky=vi.fn(async()=>{n++;throw new Error('socket hang up');});
  const run=await ask(first);await processReelStills(run._id,{generateImage:flaky as never});
  expect((await runOf(run._id)).state).toBe('uncertain');expect(await stillRows()).toEqual([]);
  // No still exists, yet the figure was spent on a request with no known outcome: a second confirmation of it is refused.
  await expect(ask({...first,eventId:randomUUID()})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/Check the cost again/)});
  expect((await ask(first))._id).toBe(run._id);expect(n).toBe(1);
  expect((await estimate({sceneIds:['scene-1']})).contextToken).not.toBe(quote.contextToken);
 });
 it('sets room aside in the storage quota while a still is out, and gives it back',async()=>{
  let reserved:unknown;
  const paint=vi.fn(async()=>{reserved=(await db().collection('content_control').findOne({_id:'quota' as never}))?.reservations;return {bytes:shot(1),costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'};});
  const {run}=await generate({sceneIds:['scene-1']},paint as never);
  expect(reserved).toEqual({['still-'+run.stills[0].requestId]:8*1024*1024});
  expect((await db().collection('content_control').findOne({_id:'quota' as never}))?.reservations??{}).toEqual({});
  // No room at the moment of sending: nothing is sent and nothing is set aside in the budget.
  await db().collection('content_reel_still_runs').deleteMany({});
  const queued=await queue({sceneIds:['scene-2']});
  vi.stubEnv('CONTENT_QUOTA_BYTES',String(1024));
  await processReelStills(queued._id,{generateImage:paint as never});
  expect(paint).toHaveBeenCalledTimes(1);expect((await runOf(queued._id)).stills[0].state).toBe('unsent');expect((await receipts()).filter(r=>r.state==='reserved')).toEqual([]);
 });
 it('always shows a run with a request whose outcome is not known, however many runs came after it',async()=>{
  let n=0;const flaky=vi.fn(async()=>{if(++n===1)throw new Error('socket hang up');return {bytes:shot(n),costMicros:200,usage:{},model:'test'};});
  const open=await queue({sceneIds:['scene-1']});await processReelStills(open._id,{generateImage:flaky as never});
  expect((await runOf(open._id)).state).toBe('uncertain');
  const later=Array.from({length:6},(_,i)=>({_id:'reel-stills:later:'+i,projectId:marketingProject,itemId,channel,storyboardRevision:1,actor:owner,tokenVersion:0,state:'failed',imageQuality:'low',anchor:true,acknowledgeStrip:false,stills:[{sceneId:'scene-2',requestId:'r'+i,state:'unsent',holdMicros:410000}],contextHash:'a'.repeat(64),reservationMicros:410000,model:'m',createdAt:new Date(Date.now()+60000*(i+1)).toISOString()}));
  await db().collection('content_reel_still_runs').insertMany(later as never[]);
  const view=await wire();
  expect(view.runs).toHaveLength(6);expect(view.runs.slice(0,5).every(run=>run.id.startsWith('reel-stills:later:'))).toBe(true);expect(view.runs[5]).toMatchObject({id:open._id,state:'uncertain'});
 });
 it('records a charge against what the budget set aside, settles that record, and refuses a charge with no record',async()=>{
  const fail=()=>vi.fn(async()=>{throw new Error('socket hang up');});
  const one=await queue({sceneIds:['scene-1']});await processReelStills(one._id,{generateImage:fail() as never});
  const receipt=(await receipts())[0]!;expect(receipt).toMatchObject({state:'reserved',reservedMicros:410000});
  // The run's entry says more was held than the budget's own record set aside: the record is the limit.
  await db().collection('content_reel_still_runs').updateOne({_id:one._id as never},{$set:{'stills.0.holdMicros':900000}});
  const close=(runId:string,sceneId:string,value:Record<string,unknown>)=>reconcileReelStill(req,marketingProject,itemId,channel,{runId,sceneId,...value});
  await expect(close(one._id,'scene-1',{outcome:'charged',costMicros:500000})).rejects.toThrow(/up to the \$0\.41 that was set aside/);
  const closed=await close(one._id,'scene-1',{outcome:'charged',costMicros:250000});
  expect(closed).toMatchObject({state:'failed',costMicros:250000});
  expect((await receipts())[0]).toMatchObject({state:'settled',costMicros:250000});
  // With no record in the budget nothing is set aside, so there is nothing to charge against; it can still be closed.
  const two=await queue({sceneIds:['scene-2']});await processReelStills(two._id,{generateImage:fail() as never});
  await db().collection('content_ai_calls').deleteMany({state:'reserved'});
  await expect(close(two._id,'scene-2',{outcome:'charged',costMicros:1000})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/No budget record was made for this request/)});
  expect((await close(two._id,'scene-2',{outcome:'not_charged'})).state).toBe('failed');
 });
 it('keeps the figures of a cap refusal from people who may not see costs, and from the run every reader sees',async()=>{
  const grant=(names:string[])=>names.map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}));
  const role=await AccessRole.create({name:'Maker',grants:grant(['generation.run','content.read','content.update','content.upload','content.download'])});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  await settings().updateOne({_id:marketingProject},{$set:{generation:{perRunUsd:1}}});
  const refused=await estimate({},member).catch(error=>error as AppError);
  expect(refused).toMatchObject({statusCode:409,message:'Stills for 3 scenes are more than the saved per-run cap allows. 2 fit in one run: choose fewer scenes and generate the rest in a second run.'});
  await expect(estimate()).rejects.toThrow(/would set aside \$1\.39, which is more than the saved per-run cap of \$1\.00/);
  // A cap lowered after a run was confirmed stops the run with words that carry no figure, because the run is shown to every reader.
  await settings().updateOne({_id:marketingProject},{$set:{generation:{perRunUsd:5}}});
  const run=await queue();
  await db().collection('content_ai_settings').updateOne({_id:marketingProject as never},{$set:{generation:{perRunUsd:1}}});
  const paint=painter();await processReelStills(run._id,{generateImage:paint as never});
  const stopped=await runOf(run._id);expect(paint).not.toHaveBeenCalled();expect(stopped.state).toBe('failed');expect(JSON.stringify(stopped)).not.toMatch(/\$\d/);
 });
 it('does not let a run that was never started lock the reel',async()=>{
  const stuck=await queue({sceneIds:['scene-1']});
  await expect(queue({sceneIds:['scene-2']})).rejects.toThrow(/already being generated/);
  await db().collection('content_reel_still_runs').updateOne({_id:stuck._id as never},{$set:{createdAt:new Date(Date.now()-46*60000).toISOString()}});
  const next=await queue({sceneIds:['scene-2']});
  expect(await runOf(stuck._id)).toMatchObject({state:'failed',error:'This run was never started, so nothing was sent or set aside. Generate again.'});
  expect(next.state).toBe('queued');
  // A run that has waited twenty or forty minutes for a busy worker is still waiting: it is not closed, and it still holds the reel.
  for(const minutes of [20,40]){
   await db().collection('content_reel_still_runs').updateOne({_id:next._id as never},{$set:{createdAt:new Date(Date.now()-minutes*60000).toISOString()}});
   await recoverReelStills();
   expect((await runOf(next._id)).state,minutes+' minutes').toBe('queued');
   await expect(queue({sceneIds:['scene-3']})).rejects.toThrow(/already being generated/);
  }
  // The worker's own recovery closes one too, and a run it has closed is never started.
  await db().collection('content_reel_still_runs').updateOne({_id:next._id as never},{$set:{createdAt:new Date(Date.now()-46*60000).toISOString()}});
  await recoverReelStills();
  const paint=painter();await processReelStills(next._id,{generateImage:paint as never});
  expect((await runOf(next._id)).state).toBe('failed');expect(paint).not.toHaveBeenCalled();expect(await receipts()).toEqual([]);
 });
 it('sends nothing while a backup or restore holds the gate, or once the person who confirmed the run is no longer active',async()=>{
  const run=await queue({sceneIds:['scene-1']}),paint=painter();
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'in_progress'}},{upsert:true});
  await expect(estimate()).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/paused by a backup or restore/)});
  await processReelStills(run._id,{generateImage:paint as never});
  expect((await runOf(run._id)).state).toBe('queued');expect(paint).not.toHaveBeenCalled();
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'reconciled'}});
  await AdminUser.updateOne({_id:owner},{$set:{active:false}});
  await processReelStills(run._id,{generateImage:paint as never});
  const stopped=await runOf(run._id);
  expect(stopped.state).toBe('failed');expect(stopped.stills[0].state).toBe('unsent');expect(paint).not.toHaveBeenCalled();expect(await receipts()).toEqual([]);
 });
 it('finds a scene\'s still however many newer stills the reel has',async()=>{
  await generate({sceneIds:['scene-1']});
  const first=(await stillRows())[0]!;
  // More than four hundred newer stills of other scenes, as a long-lived reel would gather.
  await db().collection('content_reel_stills').insertMany(Array.from({length:450},(_,i)=>({kind:'still',projectId:marketingProject,itemId,channel,sceneId:'scene-'+(2+i%2),assetId:first.assetId,storyboardRevision:1,sceneHash:'b'.repeat(64),runId:'r',model:'m',imageQuality:'low',frame:{width:81,height:144,cropped:true},createdBy:owner,createdAt:new Date().toISOString()})));
  expect((await wire()).scenes[0]!.still).toMatchObject({assetId:first.assetId,outdated:false});
  expect((await estimate()).stills.map(s=>s.sceneId)).toEqual(['scene-2','scene-3']);
 });
});
