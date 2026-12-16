import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import mongoose from 'mongoose';
import request from 'supertest';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {ProviderResultError} from '../modules/content/automation-provider.js';
import {saveCreativeSettings} from '../modules/content/creative-settings.js';
import {saveReel,readReel,requestStills,decideStills,attachFinalMp4} from '../modules/content/reel.js';
import {applyReelTeam,approveReelBoard,cancelReelTeam,estimateReelTeam,processReelTeam,queueReelTeam,recoverReelTeam,reelTeamWire,saveReelBoard,type Step} from '../modules/content/reel-director.js';
import {assignReelStill,reelStillsEstimate,composeReelStrip} from '../modules/content/reel-stills.js';
import {reelClipsEstimate} from '../modules/content/reel-clips.js';
import {correct,inspect,sceneSpans,unlike,type Measured} from '../modules/content/reel-critic.js';
import {captionFrame,renderArguments,captionProblem,type EditDoc,type WorkFile} from '../modules/content/reel-edit.js';
import {providerFacts,providersFor} from '../modules/content/video-capabilities.js';
import {standInVideo} from '../modules/content/video-stand-in.js';
import {speakable} from '../modules/content/reel-voice.js';
import {upload} from '../modules/content/assets.js';
import {encodePng} from '../modules/content/png-lite.js';
import {runProgram} from '../modules/content/video-tools.js';
import {readMp4} from '../modules/content/mp4-lite.js';
import type {Brain,Question} from '../modules/content/reel-brain.js';
import type {PolicyRequest} from '../modules/access/policy.js';
import type {ReelScene} from '../modules/content/reel-schema.js';
import {Readable} from 'node:stream';
import type {Request} from 'express';
/** The reel team as the server runs it: money, confirmation, what is kept after a failure, locks, approvals and who may do what. Every model answer is a stand-in; nothing here is sent or spent. */
const owner='100000000000000000000001',maker='100000000000000000000002',other='200000000000000000000009',channel='instagram' as const,url='https://bluetokaicoffee.com/pages/how-to-make-coffee-from-frenchpress';
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}},member:PolicyRequest={admin:{id:maker,email:'maker@test.com',role:'member',tokenVersion:0}};
const treatment=(hook:string)=>({concept:'Hands press a French press and pour.',hook,emotion:'Doubt to calm',beats:['Question','Press','Grit','Serve','Close'].map(name=>({name,purpose:'Something for the viewer'})),closing:'Set a timer before you press.'});
const answers:Record<string,(q:Question,n:number)=>unknown>={
 'Reel director':(_q,n)=>{const t=treatment(['How slowly do you press?','The kitchen goes quiet.','Press. Wait. Pour.'][n%3]!);return n%3===1?{...t,beats:t.beats.slice(0,4)}:n%3===2?{...t,beats:[...t.beats,{name:'More',purpose:'x'}]}:t;},
 Scriptwriter:()=>({hooks:['Do you rush it?','Slow down here.'],scenes:['How slowly do you press?','Take 45 seconds to one minute.','Rushing can leave grit in the cup.','Serve it immediately.','Set a timer before you press.'].map((narration,i)=>({n:i+1,narration,screen:i===1?'Slow plunge':'',facts:[[],['F2'],['F3'],['F4'],[]][i]}))}),
 'Evidence review':()=>({checks:[1,2,3,4,5].map(n=>({n,status:'supported',reason:'ok'}))}),
 'Art director':()=>({product:'A glass French press with a black frame',people:'One pair of adult hands',wardrobe:'Navy sleeves',setting:'A pale kitchen counter',lighting:'Soft window light',grade:'Warm',props:'A speckled mug',camera:'50 mm',exclude:'Faces'}),
 'Storyboard artist':()=>({scenes:[['a French press','steam rises slowly from the lid','wide'],['a hand on the plunger','one hand presses the plunger down','close-up'],['a cup from above','dark grounds settle in the coffee','overhead'],['a speckled mug','coffee pours from the press into it','medium'],['a small kitchen timer','a finger turns the dial to sixty','macro']].map(([subject,action,angle],i)=>({n:i+1,subject,action,environment:'a pale kitchen counter',angle,movement:'push-in',transition:'cut'}))}),
 'Scene editor':q=>{const given=JSON.parse(q.prompt.split('INPUT_DATA\n')[1]!).scenes as {n:number}[];return {scenes:given.map(s=>({...s,max_words:undefined,narration:'Pour it now.',screen:'Pour now',subject:'a thin stream of coffee',action:'coffee pours in close-up into the mug',angle:'macro',movement:'hold'})).map(({max_words:_m,...s}:any)=>s)};},
};
const brain=(over:Partial<Brain>={},fail?:(q:Question,n:number)=>unknown)=>{const asked:string[]=[],count:Record<string,number>={};
 const b:Brain={id:'company',label:'Test provider',model:'test-model',sees:null,paid:true,ceiling:()=>50000,ask:async(q,beforeSend)=>{await beforeSend?.();asked.push(q.role);const n=count[q.role]??0;count[q.role]=n+1;const thrown=fail?.(q,n);if(thrown)throw thrown;return {output:answers[q.role]!(q,n),model:'test-model',costMicros:1000,usage:{input_tokens:1,output_tokens:1},ms:1};},...over};
 return Object.assign(b,{asked});};
let itemId:string;
const at=()=>[marketingProject,itemId,channel] as const;
const reel=async()=>(await readReel(req,...at())).reels![channel]!;const revision=async()=>(await readReel(req,...at())).revision;
async function queue(step:Step,as=req){const e=await estimateReelTeam(as,...at(),step);return queueReelTeam(as,...at(),{step,token:e.token,eventId:randomUUID(),confirmed:true});}
async function run(step:Step,b=brain()){const r=await queue(step);await processReelTeam(r._id,()=>b);return (await db().collection('content_reel_team_runs').findOne({_id:r._id as never}))!;}
async function directed(){const d=await run({kind:'directions',seconds:18}),r=await run({kind:'draft',treatmentsRunId:String(d._id),direction:'field-guide'});expect(r.error).toBeUndefined();await applyReelTeam(req,...at(),{revision:await revision(),runId:r._id});return reel();}
const budget=()=>db().collection('content_ai_budget').find({}).toArray(),calls=()=>db().collection('content_ai_calls').find({}).toArray();
const stream=(bytes:Buffer,mime:string)=>{const out=Readable.from([bytes]) as unknown as Request;out.get=((n:string)=>n==='content-type'?mime:String(bytes.length)) as Request['get'];return out;};
const picture=(n:number,w=720,h=1280)=>{const data=new Uint8Array(w*h*3);for(let i=0;i<data.length;i+=3){data[i]=(n*67)%255;data[i+1]=((i/3)%w)*200/w;data[i+2]=Math.floor(i/3/w)*200/h;}return encodePng({width:w,height:h,data});};
const addImage=async(n=1,w=720,h=1280)=>(await upload(stream(picture(n,w,h),'image/png'),marketingProject,itemId,async()=>{})).id;
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 vi.stubEnv('ANTHROPIC_API_KEY','unit-test');vi.stubEnv('OPENAI_API_KEY','unit-test');vi.stubEnv('CONTENT_REEL_DIRECTOR_ENABLED','true');
 vi.stubGlobal('fetch',vi.fn(async()=>{throw Error('Nothing may leave a test');}));
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:maker,name:'Maker',email:'maker@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'},{_id:other,title:'Client work',status:'draft'}]);
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Brief',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 await saveCreativeSettings(req,marketingProject,{revision:0,profile:{brand:{name:'Blue Tokai',voice:'Plain words.',website:'https://bluetokaicoffee.com',assets:[]},defaults:{format:'reel',slideCount:5,captionLength:'short',imageTreatment:'photographic',styleId:'maple-retro-editorial',imageCount:0,reuseFirst:true},learningEnabled:true,
  planning:{audience:'First-time French press owners',offer:'Coffee and brewing guides',goal:'Press slowly',themes:['Home brewing'],example:'Start a timer.',avoid:'No promises of perfect coffee.',sources:[{title:'Guide',url,excerpt:'After steeping, the recipe calls for a slow plunge over one minute. The guide gives 45 seconds to one minute as the range for the plunge. Rushing the plunge can leave grit in the cup. Serve immediately after plunging to avoid over-extraction.'}],competitors:[{title:'Other',url:'https://example.com/other',excerpt:'Others wait four minutes before they press the plunger.'}]}}});
 const item=createItem(marketingProject,{title:'Timing is Everything',format:'reel',channels:[channel],campaign:'Help first-time brewers get the last minute of a French press right',audience:'First-time French press owners',brief:url},owner);
 Object.assign(item.variants[0]!,{script:'The plunge.\n\nServe at once.',sourceUrl:url});itemId=(await items().insertOne(item)).insertedId.toHexString();
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('money and confirmation',()=>{
 it('estimates without reserving, needs the token and a yes, and settles each question at what it cost',async()=>{
  const step:Step={kind:'directions',seconds:18},e=await estimateReelTeam(req,...at(),step);
  expect(e).toMatchObject({questions:6,facts:4,brain:{paid:true}});expect(e.maximumMicros).toBeGreaterThan(0);expect(await calls()).toEqual([]);
  await expect(queueReelTeam(req,...at(),{step,token:e.token,eventId:randomUUID()})).rejects.toBeTruthy();
  await expect(queueReelTeam(req,...at(),{step,token:'a'.repeat(64),eventId:randomUUID(),confirmed:true})).rejects.toThrow(/Check the cost again/);
  const id=randomUUID(),first=await queueReelTeam(req,...at(),{step,token:e.token,eventId:id,confirmed:true});
  expect((await queueReelTeam(req,...at(),{step,token:e.token,eventId:id,confirmed:true}))._id).toBe(first._id);
  await expect(queue({kind:'directions',seconds:20})).rejects.toThrow(/already working/);
  await processReelTeam(first._id,()=>brain());
  const done=(await db().collection('content_reel_team_runs').findOne({_id:first._id as never}))!;
  expect(done).toMatchObject({state:'ready',costMicros:3000});expect(done.result.treatments.map((t:{id:string})=>t.id)).toEqual(['field-guide','photo-essay','bold-type']);
  expect((await calls()).map(c=>[c.state,c.costMicros])).toEqual([['settled',1000],['settled',1000],['settled',1000]]);expect((await budget()).every(b=>b.reservedMicros===3000)).toBe(true);
 });
 it('refuses a step that could pass the per-run limit, and stops at the daily limit with nothing more sent',async()=>{
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':0.1}});await expect(estimateReelTeam(req,...at(),{kind:'directions',seconds:18})).rejects.toThrow(/per-run limit/);
  await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':5,'generation.dailyUsd':0.1}});
  const b=brain({ceiling:()=>99500}),r=await run({kind:'directions',seconds:18},b);// The first is held, sent and settled at its real cost; the next hold no longer fits the day.
  expect(b.asked).toHaveLength(1);expect(r.state).toBe('failed');expect(r.error).toMatch(/budget reached/);
 });
 it('never sends a question larger than the one its ceiling was worked out for',async()=>{
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{title:'T'.repeat(200),campaign:'ж'.repeat(9000)}});
  const b=brain(),r=await run({kind:'directions',seconds:18},b);expect(b.asked).toEqual([]);expect(r).toMatchObject({state:'failed',costMicros:0});expect(await calls()).toEqual([]);
 });
 it('keeps the hold of a question with no known outcome, never sends it again, and reuses answers already paid for',async()=>{
  const d=await run({kind:'directions',seconds:18}),step:Step={kind:'draft',treatmentsRunId:String(d._id),direction:'field-guide'};
  const lost=await run(step,brain({},q=>q.role==='Art director'?Error('socket closed'):undefined));
  expect(lost).toMatchObject({state:'uncertain'});expect(lost.error).toMatch(/hold in the budget is kept/);expect((await calls()).filter(c=>c.state==='reserved')).toHaveLength(1);
  const b=brain(),again=await run(step,b);expect(again.state).toBe('ready');
  expect(b.asked).toEqual(['Art director','Storyboard artist']);expect(again.asked.map((a:{state:string})=>a.state)).toEqual(['reused','reused','answered','answered']);
 });
 it('charges for an answer that was refused as unreadable and says the step failed',async()=>{
  const r=await run({kind:'directions',seconds:18},brain({},()=>new ProviderResultError('The model response was not valid JSON.',700,{input_tokens:1,output_tokens:1})));
  expect(r).toMatchObject({state:'failed',costMicros:700});expect((await calls())[0]).toMatchObject({state:'settled',costMicros:700});
 });
 it('stops between questions when a person cancels, and closes a step whose worker died',async()=>{
  const q=await queue({kind:'directions',seconds:18}),b=brain();const ask=b.ask;b.ask=async(x,s)=>{const a=await ask(x,s);await db().collection('content_reel_team_runs').updateOne({_id:q._id as never},{$set:{state:'cancelled'}});return a;};
  await processReelTeam(q._id,()=>b);expect(b.asked).toHaveLength(1);expect((await calls())[0]).toMatchObject({state:'settled',costMicros:1000});
  const w=await queue({kind:'directions',seconds:18});await cancelReelTeam(req,...at(),{runId:w._id});const none=brain();await processReelTeam(w._id,()=>none);expect(none.asked).toEqual([]);await expect(cancelReelTeam(req,...at(),{runId:w._id})).rejects.toThrow(/already ended/);
  const s=await queue({kind:'directions',seconds:18});await db().collection('content_reel_team_runs').updateOne({_id:s._id as never},{$set:{state:'running',heartbeatAt:'2026-01-01T00:00:00.000Z',asked:[{state:'sent'}]}});
  expect(await recoverReelTeam()).toBe(1);expect(await db().collection('content_reel_team_runs').findOne({_id:s._id as never})).toMatchObject({state:'uncertain'});
 });
 it('stops when the script changes while the team works',async()=>{
  const q=await queue({kind:'directions',seconds:18}),b=brain(),ask=b.ask;b.ask=async(x,s)=>{const a=await ask(x,s);await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.script':'New words'}});return a;};
  await processReelTeam(q._id,()=>b);expect(b.asked).toHaveLength(1);expect(await db().collection('content_reel_team_runs').findOne({_id:q._id as never})).toMatchObject({state:'failed',error:expect.stringMatching(/changed while the team was working/)});
 });
});

describe('who may, and where',()=>{
 it('works in the one generation project, needs generation.run, and is off without its switch',async()=>{
  await expect(estimateReelTeam(member,...at(),{kind:'directions',seconds:18})).rejects.toMatchObject({statusCode:expect.any(Number)});
  await expect(estimateReelTeam(req,other,itemId,channel,{kind:'directions',seconds:18})).rejects.toBeTruthy();
  vi.stubEnv('CONTENT_REEL_DIRECTOR_ENABLED','false');await expect(estimateReelTeam(req,...at(),{kind:'directions',seconds:18})).rejects.toThrow(/not switched on/);
 });
 it('takes evidence only from a page the post links to, never from a competitor',async()=>{
  const b=brain();let seen='';const ask=b.ask;b.ask=(q,s)=>{seen+=q.prompt;return ask(q,s);};await run({kind:'directions',seconds:18},b);
  expect(seen).toContain('45 seconds to one minute');expect(seen).not.toContain('Others wait four minutes');
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.sourceUrl':'',brief:'no link'}});expect((await estimateReelTeam(req,...at(),{kind:'directions',seconds:18})).facts).toBe(0);
 });
});

describe('a storyboard, its locks and its approval',()=>{
 it('applies a draft as an ordinary save with claims left unchecked, and asks before it replaces one',async()=>{
  const r=await directed();expect(r.scenes).toHaveLength(5);expect(r.scenes.reduce((n,s)=>n+s.durationMs,0)).toBe(18000);
  expect(r.scenes[1]).toMatchObject({narration:'Take 45 seconds to one minute.',onScreenText:'Slow plunge',claims:[{status:'unverified',sourceUrl:url}]});expect(r.scenes[1]!.visualDirection).toBe('Close-up view of a hand on the plunger, one hand presses the plunger down. Setting: a pale kitchen counter. Light: Soft window light.');
  expect(r.direction).toMatchObject({chosen:{id:'field-guide'},locked:[]});expect(r.styleNotes).toContain('A glass French press with a black frame');expect(r.clipPlan!.scenes).toHaveLength(5);expect(r.clipPlan!.look).toContain('glass French press');
  const d=await run({kind:'directions',seconds:18}),again=await run({kind:'draft',treatmentsRunId:String(d._id),direction:'photo-essay'},brain({},undefined));
  if(again.state==='ready')await expect(applyReelTeam(req,...at(),{revision:await revision(),runId:again._id})).rejects.toMatchObject({code:'REPLACE_STORYBOARD'});
 });
 it('changes only the scene asked for, and nothing of a locked one by any path',async()=>{
  const r=await directed(),[a,b]=r.scenes;
  await saveReelBoard(req,...at(),{revision:await revision(),scenes:r.scenes,beats:r.beats,details:r.direction!.scenes,continuity:r.direction!.continuity,locked:[a!.id]});
  expect((await reel()).revision).toBe(r.revision);
  await expect(queue({kind:'revise',sceneIds:[a!.id],instruction:'Change it',may:['picture']})).rejects.toThrow(/Scene 1 is locked/);
  await expect(saveReel(req,...at(),await revision(),{scenes:r.scenes.map(s=>s.id===a!.id?{...s,narration:'Changed by hand'}:s)})).rejects.toThrow(/Scene 1 is locked/);
  await expect(saveReel(req,...at(),await revision(),{scenes:r.scenes.slice(1)})).rejects.toThrow(/Scene 1 is locked/);
  const p=await run({kind:'revise',sceneIds:[b!.id],instruction:'Show the coffee pouring',may:['picture']});await applyReelTeam(req,...at(),{revision:await revision(),runId:p._id});
  const now=await reel();expect(now.scenes.filter((s,i)=>JSON.stringify(s)!==JSON.stringify(r.scenes[i]))).toHaveLength(1);expect(now.scenes[1]).toMatchObject({id:b!.id,narration:b!.narration,onScreenText:b!.onScreenText});expect(now.scenes[1]!.visualDirection).toContain('thin stream of coffee');
  await expect(applyReelTeam(req,...at(),{revision:await revision(),runId:p._id})).rejects.toThrow(/already applied/);
  const d=await run({kind:'directions',seconds:18});await expect(queue({kind:'draft',treatmentsRunId:String(d._id),direction:'field-guide'})).rejects.toThrow(/locked scenes/);
 });
 it('puts a checked claim back to unchecked when its words change, and shortens without touching pictures or locked time',async()=>{
  const r=await directed(),scenes=r.scenes.map((s,i):ReelScene=>i===1?{...s,claims:[{...s.claims![0]!,status:'verified',readOn:'2026-12-01'}]}:s);
  await saveReelBoard(req,...at(),{revision:await revision(),scenes,beats:r.beats,details:r.direction!.scenes,continuity:r.direction!.continuity,locked:[scenes[0]!.id]});
  const p=await run({kind:'revise',sceneIds:[scenes[1]!.id],instruction:'Fewer words',may:['narration']});await applyReelTeam(req,...at(),{revision:await revision(),runId:p._id});
  expect((await reel()).scenes[1]!.claims![0]).toMatchObject({status:'unverified',text:'Pour it now.'});expect((await reel()).scenes[1]!.claims![0]).not.toHaveProperty('readOn');
  const before=await reel(),s=await run({kind:'shorten',seconds:15});await applyReelTeam(req,...at(),{revision:await revision(),runId:s._id});const after=await reel();
  expect(after.scenes.reduce((n,x)=>n+x.durationMs,0)).toBe(15000);expect(after.scenes[0]).toEqual(before.scenes[0]);expect(after.scenes.map(x=>x.visualDirection)).toEqual(before.scenes.map(x=>x.visualDirection));
 });
 it('makes no picture or clip before the storyboard is approved, and asks again after a change',async()=>{
  const r=await directed();vi.stubEnv('CONTENT_VIDEO_CLIPS_ENABLED','true');
  await expect(reelStillsEstimate(req,...at(),{})).rejects.toThrow(/Approve the storyboard before/);await expect(reelClipsEstimate(req,...at(),{})).rejects.toThrow(/Approve the storyboard before/);await expect(assignReelStill(req,...at(),{sceneId:r.scenes[0]!.id,assetId:await addImage()})).rejects.toThrow(/Approve the storyboard before/);
  await approveReelBoard(req,...at(),{revision:await revision(),approve:true});expect((await reel()).direction!.approved).toMatchObject({storyboardRevision:(await reel()).revision,open:3});
  expect((await reelStillsEstimate(req,...at(),{})).stills).toHaveLength(5);await expect(reelClipsEstimate(req,...at(),{unreviewedStills:true})).rejects.toThrow(/Approve the pictures/);
  const now=await reel();await saveReelBoard(req,...at(),{revision:await revision(),scenes:now.scenes.map((s,i)=>i?s:{...s,narration:'A new line.'}),details:now.direction!.scenes,continuity:now.direction!.continuity,locked:[]});
  await expect(reelStillsEstimate(req,...at(),{})).rejects.toThrow(/changed after it was approved/);
 });
 it('uses an uploaded photograph as a scene\'s picture, through review, and keeps a locked scene\'s picture',async()=>{
  const r=await directed();await approveReelBoard(req,...at(),{revision:await revision(),approve:true});
  for(const [i,s] of r.scenes.entries())await assignReelStill(req,...at(),{sceneId:s.id,assetId:await addImage(i+1,1200,1500)});
  await expect(reelStillsEstimate(req,...at(),{})).rejects.toThrow(/already has a still/);await expect(assignReelStill(req,...at(),{sceneId:r.scenes[0]!.id,assetId:await addImage(9,200,300)})).rejects.toThrow(/too small/);
  const {strip}=await composeReelStrip(req,...at());await requestStills(req,...at(),await revision(),strip.assetId);await decideStills(req,...at(),await revision(),{round:1,decision:'approve',notes:'Test'});
  const now=await reel();await saveReelBoard(req,...at(),{revision:await revision(),scenes:now.scenes,beats:now.beats,details:now.direction!.scenes,continuity:now.direction!.continuity,locked:[now.scenes[2]!.id]});
  await expect(assignReelStill(req,...at(),{sceneId:now.scenes[2]!.id,assetId:await addImage(7)})).rejects.toThrow(/locked and keeps its picture/);await expect(reelStillsEstimate(req,...at(),{sceneIds:[now.scenes[2]!.id],acknowledgeStrip:true})).rejects.toThrow(/locked and keeps its picture/);
  expect((await reelTeamWire(req,...at())).approved).toBe(true);
 });
 it('leaves a storyboard made by hand with its own flow',async()=>{await saveReel(req,...at(),0,{scenes:[{id:'a',durationMs:3000,narration:'x',onScreenText:'',visualDirection:'A room'}]});expect((await reelStillsEstimate(req,...at(),{})).stills).toHaveLength(1);});
});

describe('the endpoints',()=>{
 it.each([true,false])('enforces the reel access contract with director enabled=%s',async enabled=>{
  vi.stubEnv('CONTENT_REEL_DIRECTOR_ENABLED',String(enabled));
  vi.resetModules();
  const {createApp}=await import('../app.js'),{signAccessToken}=await import('../middleware/auth.js');
  const {routeManifest}=await import('../modules/access/route-manifest.js');
  const {platformRoutes}=await import('../scripts/access-inventory.js');
  const app=createApp();
  const base='/api/v1/content/projects/'+marketingProject+'/items/'+itemId+'/reel/'+channel+'/team';
  const paths=(routes:{method:string,path:string}[])=>routes.filter(r=>r.path.includes('/reel/:channel/team')).map(r=>r.method+' '+r.path).sort();
  const registered=paths(routeManifest);
  expect(registered).toHaveLength(enabled?13:0);
  expect(paths(await platformRoutes())).toEqual(registered);
  const token=(role:'owner'|'member')=>signAccessToken({sub:role==='owner'?owner:maker,email:role+'@example.test',role,ver:0});
  const response=await request(app).get(base).auth(token('owner'),{type:'bearer'});
  expect(response.status,JSON.stringify(response.body?.error)).toBe(enabled?200:404);
  if(enabled)expect(response.headers['cache-control']).toContain('no-store');
  expect((await request(app).get(base).auth(token('member'),{type:'bearer'})).status).toBe(enabled?403:404);
  expect((await request(app).post(base+'/runs').auth(token('member'),{type:'bearer'})).status).toBe(enabled?403:404);
  expect(await db().collection('content_reel_team_runs').countDocuments()).toBe(0);
 });
});

const clip=(over:Partial<EditDoc['cuts'][number]>&{sceneId:string}):EditDoc['cuts'][number]=>({id:over.sceneId,source:{kind:'image',assetId:'a'.repeat(24)},inMs:0,outMs:3000,speed:1,join:'cut',motion:'push-in',...over});
const doc=(over:Partial<EditDoc>={}):EditDoc=>({_id:'x',projectId:'p',itemId:'i',channel,revision:1,cuts:[clip({sceneId:'s1',overlay:{assetId:'b'.repeat(24),fadeMs:200,text:'Press slowly'}}),clip({sceneId:'s2'})],sound:{kind:'none'},updatedBy:'u',updatedAt:'t',...over});
const scenes:ReelScene[]=[{id:'s1',durationMs:3000,narration:'Press slowly.',onScreenText:'Press slowly',visualDirection:'x'},{id:'s2',durationMs:3000,narration:'Serve it at once.',onScreenText:'',visualDirection:'y'}];
const measured=(over:Partial<Measured>={}):Measured=>({width:1080,height:1920,durationMs:6000,audio:true,loudness:-14,peak:-1.5,black:[],frozen:[],signatures:[],...over});
const look=(edit=doc(),m=measured(),over={})=>inspect({scenes,edit,tracks:[],measured:m,standIns:[],...over});
describe('the quality review',()=>{
 it('finds nothing wrong with a clean video, and names the scene of everything it finds',()=>{
  expect(look()).toEqual([]);
  const f=look(doc(),measured({black:[[3200,3900]],frozen:[[0,2500]],loudness:-25,signatures:[{sceneId:'s1',gray:[1,2,3,4]},{sceneId:'s2',gray:[2,3,4,5]}]}));
  expect(f.map(x=>[x.scene??0,x.area,x.by])).toEqual([[2,'picture','measured'],[1,'picture','measured'],[2,'picture','measured'],[0,'sound','measured']]);
 });
 it('flags an unchecked claim, a stand-in, a missing hook, a missing scene and words that pass too fast',()=>{
  const open=[{...scenes[0]!,claims:[{id:'c',text:'x',status:'unverified' as const}]},scenes[1]!,{...scenes[1]!,id:'s3',narration:'Another line here.'}];
  const f=inspect({scenes:open,edit:doc({cuts:[clip({sceneId:'s1',outMs:900,overlay:{assetId:'b'.repeat(24),fadeMs:100,text:'Far too many words to read in that time'}}),clip({sceneId:'s2'})]}),tracks:[],measured:measured(),standIns:['Stand-in voice, scene 1']});
  expect(f.filter(x=>x.level==='must').map(x=>x.area)).toEqual(['story','text','claims','file']);
  expect(look(doc({cuts:[clip({sceneId:'s1'}),clip({sceneId:'s2'})]})).map(x=>x.area)).toEqual(['hook']);
 });
 it('compares what a model saw with the plan itself, instead of asking the model whether they match',()=>{
  const planned={subject:'the French press',action:'one hand presses the plunger slowly down',product:'A glass French press'};
  expect(unlike(planned,'A woman presses down on the plunger of a French press.')).toBe(false);expect(unlike(planned,'A cat is asleep on a sofa.')).toBe(true);
 });
 it('corrects captions and room for a voice by arithmetic only, and moves what belongs to later scenes with them',()=>{
  const voice=[{id:'v1',assetId:'c'.repeat(24),atMs:0,sceneId:'s1'},{id:'v2',assetId:'d'.repeat(24),atMs:3000,sceneId:'s2'}],tracks=[{_id:'c'.repeat(24),durationMs:4000},{_id:'d'.repeat(24),durationMs:1500}];
  const edit=doc({voice,captions:{y:1500,items:[{id:'c1',assetId:'e'.repeat(24),startMs:0,endMs:400,text:'Press it slowly',sceneId:'s1'},{id:'c2',assetId:'f'.repeat(24),startMs:3000,endMs:4500,text:'Serve it',sceneId:'s2'}]}}),found=inspect({scenes,edit,tracks,measured:measured(),standIns:[]});
  expect(found.filter(f=>f.needs==='free fix').map(f=>f.fix).sort()).toEqual(['caption-place','caption-time','voice-room']);
  const fixed=correct(edit,tracks)!;expect(fixed.cuts[0]!.outMs).toBe(4200);expect(fixed.voice![1]!.atMs).toBe(4200);expect(fixed.captions!.items[1]).toMatchObject({startMs:4200,endMs:5700});expect(fixed.captions!.items[0]!.endMs).toBe(1000);
  expect(fixed.cuts.map(c=>c.source)).toEqual(edit.cuts.map(c=>c.source));expect(inspect({scenes,edit:{...edit,...fixed},tracks,measured:measured(),standIns:[]}).filter(f=>f.needs==='free fix')).toEqual([]);expect(correct({...edit,...fixed},tracks)).toBeNull();
  expect(sceneSpans(edit)).toEqual([{sceneId:'s1',from:0,to:3000,kind:'image'},{sceneId:'s2',from:3000,to:6000,kind:'image'}]);
 });
});

describe('providers and stand-ins',()=>{
 it('matches a shot to providers by what their own pages state, says what is not known, and has one adapter',()=>{
  expect(providersFor({seconds:5,needs:['image','last-frame']}).map(p=>p.id)).toEqual(['gemini-omni-flash','minimax-h3','kling-4.0','higgsfield-cinema','veo-3.1']);
  expect(providersFor({seconds:5,needs:['camera-control']}).map(p=>[p.id,p.unknown])).toEqual([['minimax-h3',['camera-control']],['higgsfield-cinema',[]]]);
  expect(providersFor({seconds:5,needs:['image']}).find(p=>p.id==='veo-3.1')!.billedSeconds).toBe(6);expect(providerFacts.filter(p=>p.adapter).map(p=>p.id)).toEqual(['gemini-omni-flash']);expect(providerFacts.every(p=>p.pages.every(x=>x.startsWith('https://')))).toBe(true);
 });
 it('never makes a stand-in clip unless switched on outside production, and gives the voice only plain words',async()=>{
  await expect(standInVideo.start('k',{prompt:'x',images:[],seconds:3,resolution:'720p',aspect:'9:16'})).rejects.toMatchObject({kind:'unsent'});
  expect(speakable('Press [[rate 400]] it; `rm -rf` $(x) slowly!')).toBe('Press it; rm -rf (x) slowly!');
 });
 it('refuses a final file only for the stand-ins in it',async()=>{await saveReel(req,...at(),0,{scenes});await expect(attachFinalMp4(req,...at(),1,{assetId:'9'.repeat(24)})).rejects.toBeTruthy();});
});

const ffmpeg=['/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg','/usr/bin/ffmpeg'].find(existsSync);
describe.skipIf(!ffmpeg)('a real render',()=>{
 it('moves over stills, lays timed captions, mixes voice with lowered music and keeps the exact length',async()=>{
  const {mkdtemp,writeFile,readFile,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),folder=await mkdtemp(join(tmpdir(),'maple-reel-test-'));
  try{
   const strip=encodePng({width:captionFrame.width,height:captionFrame.height,data:new Uint8Array(captionFrame.width*captionFrame.height*3).fill(200)});expect(captionProblem('image/png',strip)).toBeNull();expect(captionProblem('image/png',picture(1,1080,400))).toMatch(/1080×420/);
   await writeFile(join(folder,'a'),picture(1));await writeFile(join(folder,'b'),picture(3));await writeFile(join(folder,'c'),strip);
   for(const [name,f,d] of [['voice',440,1.5],['music',220,8]] as const)expect((await runProgram(ffmpeg!,['-y','-f','lavfi','-i',`sine=f=${f}:d=${d}`,'-c:a','aac','-f','ipod',join(folder,name)],{timeoutMs:20000})).code).toBe(0);
   const files=new Map<string,WorkFile>([['a',{path:join(folder,'a'),format:'png_pipe'}],['b',{path:join(folder,'b'),format:'png_pipe'}],['c',{path:join(folder,'c'),format:'png_pipe'}],['voice',{path:join(folder,'voice'),format:'mov'}],['music',{path:join(folder,'music'),format:'mov'}]]),out=join(folder,'out.mp4');
   const r=await runProgram(ffmpeg!,renderArguments({cuts:[{id:'1',kind:'image',assetId:'a',inMs:0,outMs:2000,speed:1,lengthMs:2000,join:'cut',joinMs:0,motion:'push-in'},{id:'2',kind:'image',assetId:'b',inMs:0,outMs:2400,speed:1,lengthMs:2400,join:'dissolve',joinMs:400,look:'slide',motion:'pan-left'}],totalMs:4000,inputBytes:1,
    sound:{assetId:'music',startMs:0,kind:'track'},soundGainDb:-12,duck:true,clips:[{bus:'voice',assetId:'voice',atMs:500,gainDb:0}],captions:{y:1140,items:[{assetId:'c',startMs:500,endMs:1500},{assetId:'c',startMs:2000,endMs:3000}]}},files,out),{timeoutMs:120000});
   expect(r.stderr).toBe('');expect(r.code).toBe(0);const info=readMp4(await readFile(out));expect(info).toMatchObject({width:1080,height:1920,audio:true});expect(Math.abs(info.durationMs-4000)).toBeLessThan(120);
  }finally{await rm(folder,{recursive:true,force:true});}
 },120000);
});
