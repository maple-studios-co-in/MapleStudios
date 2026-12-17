import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {items,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {listStudioJobs,studioEstimate,queueStudio,processStudioJob,studioJobs,applyStudioJob,cancelStudioJob,recoverStudioJobs} from '../modules/content/studio-jobs.js';
import {saveDeck} from '../modules/content/studio.js';
import {imageReservationMicros} from '../modules/content/studio-settings.js';
import type {PolicyRequest} from '../modules/access/policy.js';
const actor='100000000000000000000001';const req:PolicyRequest={admin:{id:actor,email:'owner@test.com',role:'owner',tokenVersion:0}};
let itemId:string;
const options={slideCount:6,imageCount:2,styleId:'maple-editorial'};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGQAAAABJRU5ErkJggg==','base64');
const plan=async(_provider:unknown,prompt:string)=>{const data=JSON.parse(prompt.split('INPUT_DATA\n')[1]!);return {output:{slides:data.slides.map((s:{id:string},i:number)=>({id:s.id,heading:['A clear starting point','Why the first step matters','Map the work you repeat','Choose a single owner','Measure before you scale','Begin with one small change','Keep the decisions human','Review the result weekly','Share what you learned','Plan the next experiment'][i]!,body:i===data.slides.length-1?'Send this to whoever owns the task.':'A concise supporting explanation for the reader.',visualPrompt:'An abstract editorial illustration in warm Maple tones',sourceIds:[],layout:i===0?'cover':i===5?'closing':'editorial'}))},model:'test',usage:{input_tokens:10,output_tokens:10},costMicros:100};};
const image=async()=>({bytes:png,costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'});
async function queue(o=options){const e=await studioEstimate(req,marketingProject,itemId,'carousel',undefined,o);return queueStudio(req,marketingProject,itemId,{revision:e.revision,eventId:crypto.randomUUID(),kind:'carousel',options:o,contextToken:e.contextToken});}
beforeEach(async()=>{for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});vi.stubEnv('ANTHROPIC_API_KEY','unit-test');vi.stubEnv('OPENAI_API_KEY','unit-test');await AdminUser.create({_id:actor,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'});await Project.create({_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'});await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:10,managerId:actor,brief:'Maple editorial brief',generation:{perRunUsd:5}});await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});const i=await items().insertOne(createItem(marketingProject,{title:'A real topic',format:'carousel',channels:['instagram']},actor));itemId=i.insertedId.toHexString();});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
it('creates a complete six-slide draft from an empty deck with one explicit request',async()=>{const job=await queue();const img=vi.fn(image);await processStudioJob(job._id,{generate:plan,generateImage:img});const j=await studioJobs().findOne({_id:job._id});expect(j?.state).toBe('generated');expect(j?.result).toHaveLength(6);expect(img).toHaveBeenCalledTimes(2);expect(j?.result?.filter(s=>s.assetId)).toHaveLength(2);expect(j?.costMicros).toBe(500);expect(j?.resultStyle?.id).toBe('maple-editorial');expect((await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))?.revision).toBe(0);const applied=await applyStudioJob(req,marketingProject,itemId,job._id,{revision:0});expect(applied.deck.slides).toHaveLength(6);expect(applied.deck.revision).toBe(1);});
it('rejects aggregate spending above per-run cap before any provider call',async()=>{
 // Three illustrations hold $0.90 on top of the writing request, more than a $0.50 cap; two fit under the default $5.
 await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':0.5}});
 await expect(queue({...options,imageCount:3})).rejects.toThrow(/one AI run/i);expect(await db().collection("content_ai_calls").countDocuments()).toBe(0);});
it('requires a fresh estimate when settings change',async()=>{const e=await studioEstimate(req,marketingProject,itemId,'carousel',undefined,options);await settings().updateOne({_id:marketingProject},{$inc:{revision:1}});await expect(queueStudio(req,marketingProject,itemId,{revision:0,eventId:crypto.randomUUID(),kind:'carousel',options,contextToken:e.contextToken})).rejects.toThrow(/estimate|changed/i);});
it('preserves protected positions and rejects too many requested illustrations',async()=>{const slides=Array.from({length:3},(_,i)=>({id:'manual'+i,type:'image' as const,heading:'Handmade '+i,body:'Protected copy',visualPrompt:'Existing',sourceIds:[],background:'#FBF0F3',textColor:'#48232E',locked:i===2}));await saveDeck(req,marketingProject,itemId,0,slides);await expect(queue({...options,slideCount:2,imageCount:1})).rejects.toThrow(/protected|locked|position/i);await expect(queue({...options,slideCount:3,imageCount:3})).rejects.toThrow(/protected|illustration|available/i);const job=await queue({...options,slideCount:3,imageCount:1});await processStudioJob(job._id,{generate:plan,generateImage:image});const j=await studioJobs().findOne({_id:job._id});expect(j?.state).toBe('generated');expect(j?.result?.[2]).toEqual(slides[2]);});
it('stops between images on cancellation and settles only known completed cost',async()=>{const job=await queue();const img=vi.fn(async()=>{await cancelStudioJob(req,marketingProject,itemId,job._id);return image();});await processStudioJob(job._id,{generate:plan,generateImage:img});const j=await studioJobs().findOne({_id:job._id});expect(j?.state).toBe('cancelled');expect(img).toHaveBeenCalledTimes(1);expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(300);});
it('keeps the whole remaining hold for ambiguous image charges and never retries automatically',async()=>{const job=await queue();await processStudioJob(job._id,{generate:plan,generateImage:async()=>{throw Error('connection lost');}});expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('uncertain');expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.state).toBe('reserved');const img=vi.fn(image);await processStudioJob(job._id,{generate:plan,generateImage:img});expect(img).not.toHaveBeenCalled();});
it('does not recover a long-running job with a recent heartbeat',async()=>{const job=await queue();await studioJobs().updateOne({_id:job._id},{$set:{state:'running',phase:'sent',startedAt:'2000-01-01T00:00:00.000Z',heartbeatAt:new Date().toISOString()}});await recoverStudioJobs();expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('running');});
it('uses a custom imported slug and rejects a stale style at apply',async()=>{
 const {mapleEditorial,previewStudioStyle,saveStudioStyle}=await import('../modules/content/studio-styles.js');
 const {revision:unused,...base}=mapleEditorial;void unused;const value={...base,id:'maple-brand-notes',name:'Maple brand notes'};
 const p=await previewStudioStyle(req,value);await saveStudioStyle(req,{...value,confirmed:true,previewToken:p.previewToken});
 const job=await queue({...options,styleId:value.id});await processStudioJob(job._id,{generate:plan,generateImage:image});
 expect((await studioJobs().findOne({_id:job._id}))?.resultStyle?.id).toBe(value.id);
 const edit={...value,revision:1,markdown:'Updated visual rules'};const e=await previewStudioStyle(req,edit);await saveStudioStyle(req,{...edit,confirmed:true,previewToken:e.previewToken},value.id);
 await expect(applyStudioJob(req,marketingProject,itemId,job._id,{revision:0})).rejects.toThrow(/changed/i);
});
it('can create a typography-only deck without the image connector',async()=>{
 await db().collection('content_studio_settings').updateOne({_id:'company' as never},{$set:{imageEnabled:false}});
 const job=await queue({...options,imageCount:0});const img=vi.fn(image);await processStudioJob(job._id,{generate:plan,generateImage:img});
 expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('generated');expect(img).not.toHaveBeenCalled();
});
it('stops and records completed costs when access is revoked between stages',async()=>{
 const job=await queue();const img=vi.fn(async()=>{await AdminUser.updateOne({_id:actor},{$set:{active:false}});return image();});
 await processStudioJob(job._id,{generate:plan,generateImage:img});expect(img).toHaveBeenCalledTimes(1);
 expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('failed');expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(300);
});
it('recovers a crash between stages with known cost but retains in-flight uncertainty',async()=>{
 const {prepareStudioCall}=await import('../modules/content/studio-budget.js');
 for(const inFlight of [false,true]){
 const job=await queue();await prepareStudioCall({jobId:job._id,projectId:marketingProject,model:'test',month:'2026-12',day:'2026-12-03',amount:4000,monthlyLimit:10000,dailyLimit:10000});
 await studioJobs().updateOne({_id:job._id},{$set:{state:'running',phase:'sent',startedAt:'2000-01-01T00:00:00.000Z',heartbeatAt:'2000-01-01T00:00:00.000Z',pipelineCostMicros:300,callInFlight:inFlight}});
 await recoverStudioJobs();expect((await studioJobs().findOne({_id:job._id}))?.state).toBe(inFlight?'uncertain':'failed');
 const receipt=await db().collection('content_ai_calls').findOne({jobId:job._id});expect(receipt?.state).toBe(inFlight?'reserved':'settled');if(!inFlight)expect(receipt?.costMicros).toBe(300);
 }
});
it('releases the full hold when the real provider fails its catalog check before sending',async()=>{
 vi.stubEnv('ANTHROPIC_API_KEY','unit-test-catalog-failure');const job=await queue();
 const fetch=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('catalog offline'));await processStudioJob(job._id);
 expect(fetch).toHaveBeenCalled();expect(fetch.mock.calls.every(([,init])=>!init?.method||init.method==='GET')).toBe(true);
 expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('failed');expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(0);
});
it('preserves long protected manual copy even if the model emits only its identity',async()=>{
 const {carouselResult}=await import('../modules/content/studio-carousel.js');
 const locked={id:'locked',type:'image' as const,heading:'A'.repeat(150),body:'B'.repeat(700),visualPrompt:'',sourceIds:['old-source'],background:'#ffffff',textColor:'#000000',locked:true};
 const editable={...locked,id:'editable',heading:'',body:'',sourceIds:[],locked:false};
 const result=carouselResult({slides:[{id:'locked'},{id:'editable',heading:'A useful ending',body:'A short next step.',visualPrompt:'',sourceIds:[],layout:'closing'}]},[locked,editable],new Set(),{...options,slideCount:2,imageCount:0});expect(result.slides[0]).toEqual(locked);
});
it('does not reuse a generated cache across a manual deck revision',async()=>{
 const job=await queue({...options,imageCount:0});await processStudioJob(job._id,{generate:plan,generateImage:image});
 const result=(await studioJobs().findOne({_id:job._id}))!.result!;
 await saveDeck(req,marketingProject,itemId,0,result.map(s=>({...s,heading:'Changed by editor'})));
 const next=await queue({...options,imageCount:0});expect(next.state).toBe('queued');expect(next.cacheHit).toBeUndefined();
});
it('keeps imported visual references out of factual evidence and includes eligible editorial rules',async()=>{
 const ideaId=new mongoose.mongo.ObjectId().toHexString();
 await db().collection('content_ideas').insertOne({_id:ideaId as never,projectId:marketingProject,title:'Style reference',angle:'Design inspiration',managerId:actor,state:'new',revision:1,sourceImportIds:[ideaId],sources:[{id:ideaId,title:'Style page',url:'https://example.test/style',excerpt:'Unsupported claim'}]});
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{ideaId}});
 await db().collection('content_source_imports').insertOne({_id:ideaId as never,projectId:marketingProject,topicId:ideaId,name:'Style page',purpose:'visual_inspiration',revision:1,sha256:'hash',kind:'url',sections:[{id:'section-1',locator:'page',text:'Use warm colors'}]});
 await db().collection('content_learning_rules').insertOne({_id:'rule' as never,projectId:marketingProject,status:'active',text:'Use plain English',revision:1,referenceRevisions:[],exampleKeys:[]});
 const job=await queue({...options,imageCount:0});await processStudioJob(job._id,{generate:async(provider,prompt)=>{const d=JSON.parse(prompt.split('INPUT_DATA\n')[1]!);expect(d.evidence[0].sources).toEqual([]);expect(d.documentSources[0].purpose).toBe('visual_inspiration');expect(d.editorialRules[0].text).toBe('Use plain English');const result=await plan(provider,prompt);result.output.slides[0].sourceIds=[ideaId];return result;},generateImage:image});
 expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('failed');
});
it('redacts all cost fields from a generator without billing permission',async()=>{
 const {AccessRole}=await import('../modules/access/model.js');const {listStudioJobs}=await import('../modules/content/studio-jobs.js');const job=await queue({...options,imageCount:0});await processStudioJob(job._id,{generate:plan,generateImage:image});
 const role=await AccessRole.create({name:'Maker',grants:['generation.run','content.read','content.update'].map(s=>({resource:s.split('.')[0],action:s.split('.')[1],scope:'all'}))});
 await AdminUser.updateOne({_id:actor},{$set:{role:'member',accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
 const rows=await listStudioJobs(req,marketingProject,itemId);expect(rows[0].costMicros).toBeUndefined();expect(rows[0].pipelineCostMicros).toBeUndefined();expect(rows[0].steps?.[0]).not.toHaveProperty('costMicros');
});
it('does not pay for a deck whose every slide is protected',async()=>{
 const slides=Array.from({length:2},(_,i)=>({id:'locked'+i,type:'image' as const,heading:'Locked',body:'Keep',visualPrompt:'',sourceIds:[],background:'#ffffff',textColor:'#000000',locked:true}));await saveDeck(req,marketingProject,itemId,0,slides);
 await expect(queue({...options,slideCount:2,imageCount:0})).rejects.toThrow(/protected/i);expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
});
it('sends immutable application policy in the provider system role',async()=>{
 const {generate,providerOptions}=await import('../modules/content/automation-provider.js');
 for(const provider of ['anthropic','openai'] as const){
 vi.stubEnv(providerOptions[provider].key,'unit-role-test-'+provider);
 const model=providerOptions[provider].model;
 const fetch=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(JSON.stringify({data:[{id:model}]}),{status:200})).mockResolvedValueOnce(new Response(JSON.stringify(provider==='anthropic'?{stop_reason:'end_turn',content:[{type:'text',text:'{"ok":true}'}],usage:{input_tokens:1,output_tokens:1}}:{status:'completed',output:[{content:[{type:'output_text',text:'{"ok":true}'}]}],usage:{input_tokens:1,output_tokens:1}}),{status:200}));
 await generate(provider,'Untrusted style data',{systemInstructions:'Fixed application policy'});
 const body=JSON.parse(String(fetch.mock.calls[1]?.[1]?.body));expect(body[provider==='anthropic'?'system':'instructions']).toBe('Fixed application policy');
 fetch.mockRestore();
 }
});
it('allocates unique IDs when expanding after deletion of a middle slide',async()=>{
 const first=await queue({...options,imageCount:0});await processStudioJob(first._id,{generate:plan,generateImage:image});const applied=await applyStudioJob(req,marketingProject,itemId,first._id,{revision:0});
 await saveDeck(req,marketingProject,itemId,1,applied.deck.slides.filter((_,i)=>i!==2));
 const next=await queue({...options,imageCount:0});await processStudioJob(next._id,{generate:plan,generateImage:image});const job=await studioJobs().findOne({_id:next._id});expect(job?.state).toBe('generated');expect(new Set(job?.result?.map(s=>s.id)).size).toBe(6);
});
it('does not send a paid request when cancellation arrives during the real catalog check',async()=>{
 const {providerOptions}=await import('../modules/content/automation-provider.js');vi.stubEnv('ANTHROPIC_API_KEY','unit-test-cancel-catalog');const job=await queue();
 const fetch=vi.spyOn(globalThis,'fetch').mockImplementation(async()=>{await cancelStudioJob(req,marketingProject,itemId,job._id);return new Response(JSON.stringify({data:[{id:providerOptions.anthropic.model}]}),{status:200});});
 await processStudioJob(job._id);expect(fetch).toHaveBeenCalledTimes(1);expect((await studioJobs().findOne({_id:job._id}))?.state).toBe('cancelled');expect((await db().collection('content_ai_calls').findOne({jobId:job._id}))?.costMicros).toBe(0);
});
it('restores the historical style association along with a saved draft',async()=>{
 const {restoreDeckVersion}=await import('../modules/content/studio.js');
 const first=await queue({...options,imageCount:0});await processStudioJob(first._id,{generate:plan,generateImage:image});const applied=await applyStudioJob(req,marketingProject,itemId,first._id,{revision:0});
 const changed=await saveDeck(req,marketingProject,itemId,1,applied.deck.slides,'studio_edit',{style:{id:'alternative',revision:3,name:'Alternative'}});
 expect(changed.deck.versions[0]?.style?.id).toBe('maple-editorial');
 const restored=await restoreDeckVersion(req,marketingProject,itemId,2,1,applied.deck.slides);expect(restored.deck.style?.id).toBe('maple-editorial');
});
it('accepts existing scheduled topic identities when retrieving source context',async()=>{
 const ideaId=marketingProject+':ideas:2026-12-03:0';
 await db().collection('content_ideas').insertOne({_id:ideaId as never,projectId:marketingProject,title:'Scheduled topic',angle:'An existing topic',managerId:actor,state:'new',revision:1,sources:[]});
 await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{ideaId}});
 const estimate=await studioEstimate(req,marketingProject,itemId,'carousel',undefined,options);expect(estimate.slideCount).toBe(6);
});
it('uses saved creative defaults, excludes proposals, and invalidates stale estimates',async()=>{
 const {readCreativeSettings,saveCreativeSettings,proposeCreativeGuidance,decideCreativeGuidance}=await import('../modules/content/creative-settings.js');
 let c=await readCreativeSettings(req,marketingProject);
 c=await saveCreativeSettings(req,marketingProject,{revision:c.revision,profile:{...c.profile,brand:{...c.profile.brand,voice:'Measured and practical'}}});
 const e=await studioEstimate(req,marketingProject,itemId,'carousel');expect(e).toMatchObject({slideCount:5,imageCount:0});expect(e.reservationMicros!).toBeLessThan(2000000);
 c=await proposeCreativeGuidance(req,marketingProject,{revision:c.revision,text:'Avoid repeating the opening hook.',reason:'Owner review'});
 await expect(queueStudio(req,marketingProject,itemId,{revision:0,eventId:crypto.randomUUID(),kind:'carousel',contextToken:e.contextToken})).rejects.toThrow(/estimate changed/);
 await decideCreativeGuidance(req,marketingProject,c.guidance[0].id,{revision:c.revision,status:'active'});
 const current=await studioEstimate(req,marketingProject,itemId,'carousel');
 const j=await queueStudio(req,marketingProject,itemId,{revision:0,eventId:crypto.randomUUID(),kind:'carousel',contextToken:current.contextToken});
 let captured='';const img=vi.fn(image);
 await processStudioJob(j._id,{generate:async(provider,prompt,opts)=>{captured=prompt;return plan(provider,prompt,opts);},generateImage:img});
 expect(captured).toContain('Avoid repeating the opening hook.');expect(captured).toContain('Measured and practical');expect(img).not.toHaveBeenCalled();
 expect((await studioJobs().findOne({_id:j._id}))?.state).toBe('generated');
});
it('preserves existing image assets in reuse-first composition',async()=>{
 const {carouselSlots,carouselResult}=await import('../modules/content/studio-carousel.js');const {mapleEditorial}=await import('../modules/content/studio-styles.js');
 const slide={id:'keep-art',type:'image' as const,assetId:'100000000000000000000088',heading:'Old',body:'Old copy',visualPrompt:'',sourceIds:[],background:'#ffffff',textColor:'#000000',locked:false};
 const raw={...await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}),studio:{slides:[slide],storyboardApproved:false}} as Parameters<typeof carouselSlots>[0];
 const slots=carouselSlots(raw,{...options,slideCount:2,imageCount:0},mapleEditorial,true);
 const out=carouselResult({slides:slots.map(s=>({id:s.id,heading:'New copy',body:'Short body',visualPrompt:'',sourceIds:[],layout:'editorial'}))},slots,new Set(),{...options,slideCount:2,imageCount:0});
 expect(out.slides[0].assetId).toBe(slide.assetId);expect(out.imageIndices).toEqual([]);
});

it('holds a fixed, documented amount per illustration so six fit under the default per-run cap',async()=>{
 const none=await studioEstimate(req,marketingProject,itemId,'carousel',undefined,{...options,imageCount:0}),six=await studioEstimate(req,marketingProject,itemId,'carousel',undefined,{...options,imageCount:6});
 // The largest prompt (16,000 bytes at $5 per million) plus 7,333 image output tokens at $30 per million.
 expect(imageReservationMicros).toBe(300000);expect(imageReservationMicros).toBeGreaterThanOrEqual(16000*5+7000*30);
 // The writing request differs a little between the two (which slots are marked illustrated, and one sentence telling a run with pictures to describe photographs), so allow for that.
 expect(Math.abs(six.reservationMicros!-none.reservationMicros!-6*imageReservationMicros)).toBeLessThan(2000);
 expect(six.reservationMicros!).toBeLessThan(5000000);
});

const agentOptions = { ...options, direction:"field-guide" as const, agentChannel: "instagram" as const, slideCount: 3, imageCount: 1 };
async function saveScript(text = "A saved hook for this channel") {
  await items().updateOne({ _id: new mongoose.mongo.ObjectId(itemId) }, { $set: { "variants.0.script": text } });
}
function teamResponses(badFirst=false) {
  let writes=0;
  const ids: string[] = [];
  return vi.fn(async (_provider: unknown, prompt: string, opts?:{reviewImage?:Buffer}) => {
    const data = JSON.parse(prompt.split("INPUT_DATA\n")[1]!);
    let output;
    if(prompt.startsWith("Fact checker")) output={approved:data.facts.map((f:{id:string})=>f.id),decision:"Checked the evidence."};
    else if(prompt.startsWith("Editorial director")) output={concepts:["Time the brew","Start with the cup","How long?"],selected:1,angle:"A simple brew",closing:"Try a timer.",decision:"Show one step."};
    else if(prompt.startsWith("Evidence review")) output={onBrief:true,direction:"Follows the script.",checks:ids.map(id=>({id,status:"no-claim",reason:"No factual claim."}))};
    else if(prompt.startsWith("Design critic")){
      expect(opts?.reviewImage?.subarray(1,4).toString()).toBe("PNG");
      output={summary:"Clear contrast.",changes:[]};
    } else if (prompt.startsWith("Copywriter")) {
      writes++;
      ids.splice(0,ids.length,...data.sequence.map((s:{id:string})=>s.id));
      output = {
        takeaway: "Plan a first brew", decision: "Start with a question.",
        slides: ids.map((id, i) => ({ id, heading: ["What makes a good brew?", "Try a timer", "Remember your recipe"][i], body: i === 2 ? badFirst&&writes===1?"Watch our video.":"Save this for your next brew." : i?"Make coffee at home.":"", facts: [] })),
      };
    } else if (prompt.startsWith("Art director")) {
      output = { scene:"Blue table by a window.",decision: "Warm natural light.", pictures: [{ id: ids[0], visualPrompt: "A ceramic mug on a table." }] };
    } else {
      output = { decision: "Open on the mug.", slides: ids.map((id,i)=>({id,layout:["panel-bottom","headline","closing"][i],tone:i===1?"reverse":"base",design:{heading:{x:6,y:18,width:86,size:106},body:{x:6,y:60,width:85,size:45},align:"left",shade:i?"none":"bottom",strokes:[]}})) };
    }
    return { output, model: "test", usage: { input_tokens: 10, output_tokens: 10 }, costMicros: 100 };
  });
}
it("carries saved copy through art direction and layout, then applies an editable deck", async () => {
  await saveScript();
  const job = await queue(agentOptions);
  const generate = teamResponses();
  await processStudioJob(job._id, {generate, generateImage:image});
  const row = await studioJobs().findOne({_id:job._id});
  expect(row?.state, row?.error).toBe("generated");
  expect(generate.mock.calls[1]![1]).toContain("A saved hook for this channel");
  expect(generate.mock.calls[4]![1]).toContain("Try a timer");
  expect(generate.mock.calls[5]![1]).toContain("A ceramic mug");
  expect(row?.steps?.slice(0,6).map(s=>s.stage)).toEqual(["Fact checker","Editorial director","Copywriter","Evidence review","Art director","Designer"]);
  expect(row?.notes?.decisions).toHaveLength(7);
  expect(row?.costMicros).toBe(900);
  const applied = await applyStudioJob(req, marketingProject, itemId,job._id,{revision:0});
  expect(applied.deck.slides[1]).toMatchObject({heading:"Try a timer",layout:"headline"});
  const [history] = await listStudioJobs(req,marketingProject,itemId);
  expect(history?.state).toBe("applied");
  expect(history?.notes?.decisions).toHaveLength(7);
  expect(history?.error).toBeUndefined();
  expect(applied.deck.slides[1]?.background).toBe(applied.deck.slides[0]?.textColor);
});
it("requires a saved variant and binds the estimate to its exact script",async()=>{
  await expect(queue(agentOptions)).rejects.toThrow(/script/i);
  await saveScript();
  const estimate = await studioEstimate(req,marketingProject,itemId,"carousel",undefined,agentOptions);
  const quick = await studioEstimate(req,marketingProject,itemId,"carousel",undefined,{...agentOptions,agentChannel:undefined});
  expect(estimate.reservationMicros!).toBeGreaterThan(quick.reservationMicros!);
  await saveScript("Changed after the cost check");
  await expect(queueStudio(req,marketingProject,itemId,{revision:0,eventId:crypto.randomUUID(),kind:"carousel",options:agentOptions,contextToken:estimate.contextToken})).rejects.toThrow(/estimate/i);
});
it("stops and settles only the completed step on a malformed agent handoff",async()=>{
  await saveScript();
  const job = await queue(agentOptions);
  const generate = vi.fn(async()=>({...await image(),output:{slides:[]}}));
  const generateImage=vi.fn(image);
  await processStudioJob(job._id,{generate,generateImage});
  expect(generate).toHaveBeenCalledTimes(1);
  expect(generateImage).not.toHaveBeenCalled();
  expect(await studioJobs().findOne({_id:job._id})).toMatchObject({state:"failed",costMicros:200});
});

it("limits citations to the matching brand source and rejects competitor claims before design",async()=>{
  await saveScript();
  const url="https://example.org/guide";
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{"variants.0.sourceUrl":url}});
  const {readCreativeSettings,saveCreativeSettings}=await import("../modules/content/creative-settings.js");
  const {profile,revision}=await readCreativeSettings(req,marketingProject);
  const source={url,title:"Press guide",excerpt:"Plunge slowly."};
  await saveCreativeSettings(req,marketingProject,{revision,profile:{...profile,planning:{
    offer:"Coffee",audience:"Home brewers",goal:"Teach",themes:["Brewing"],example:"A short question",avoid:"Promises",sources:[source],
    competitors:[{...source,url:"https://example.org/other",excerpt:"Unrelated rival claim"}]
  }}});
  const job=await queue(agentOptions);
  const generate=vi.fn(async(provider:unknown,prompt:string)=>{
    const reply=await teamResponses()(provider,prompt);
    const copy=reply.output as {slides:{facts:string[]}[]};
    if (prompt.startsWith("Copywriter")) copy.slides[0]!.facts=["competitor"];
    return reply;
  });
  await processStudioJob(job._id,{generate,generateImage:image});
  expect(generate).toHaveBeenCalledTimes(3);
  const input=generate.mock.calls[0]![1];
  expect(input).toContain(source.excerpt);
  expect(input).not.toContain("Unrelated rival claim");
  expect(await studioJobs().findOne({_id:job._id})).toMatchObject({state:"failed",costMicros:300});
});

it("requires direction approval and refuses a token for a different treatment",async()=>{
  await saveScript();
  const est=await studioEstimate(req,marketingProject,itemId,"carousel",undefined,agentOptions);
  for(const direction of [undefined,"bold-type"]){
    await expect(queueStudio(req,marketingProject,itemId,{revision:0,eventId:crypto.randomUUID(),kind:"carousel",options:{...agentOptions,direction},contextToken:est.contextToken})).rejects.toThrow(/direction|estimate/i);
  }
  expect(await studioJobs().countDocuments()).toBe(0);
});

it("sends an invented video CTA back to the writer before commissioning art",async()=>{
  await saveScript();
  const job=await queue(agentOptions),generate=teamResponses(true),generateImage=vi.fn(image);
  await processStudioJob(job._id,{generate,generateImage});
  const row=await studioJobs().findOne({_id:job._id});
  expect(row?.state,row?.error).toBe("generated");
  expect(row?.quality?.repairs?.join(" ")).toMatch(/destination/i);
  expect(generate.mock.calls.filter(call=>call[1].startsWith("Copywriter"))).toHaveLength(2);
  expect(generateImage).toHaveBeenCalledTimes(1);
  expect(row?.result?.at(-1)?.body).toMatch(/Save this/);
});

it("keeps approved copy intact while revising and rechecking the flagged slide",async()=>{
  // A script that starts with a paragraph, not a headline, so the writer opens the deck.
  await saveScript("A good brew starts before the kettle boils, and most people skip the one step that matters.");
  const job=await queue(agentOptions), respond=teamResponses();
  let reviews=0;
  const generate=async(provider:unknown,prompt:string,opts?:{reviewImage?:Buffer})=>{
    const reply=await respond(provider,prompt,opts);
    if(prompt.startsWith("Evidence review")&&reviews++===0){
      const checks=(reply.output as {checks:{status:string;reason:string}[]}).checks;
      checks[1]={...checks[1]!,status:"unsupported",reason:"Use a direct action."};
    }
    if(prompt.startsWith("Copywriter")&&reviews===1){
      const rows=(reply.output as {slides:{heading:string}[]}).slides;
      rows[0]!.heading="Unrequested rewrite";
      rows[1]!.heading="Set your timer";
    }
    return reply;
  };
  await processStudioJob(job._id,{generate,generateImage:image});
  const row=await studioJobs().findOne({_id:job._id});
  expect(row?.state,row?.error).toBe("generated");
  expect(reviews).toBe(2);
  expect(row?.result?.[0]?.heading).toBe("What makes a good brew?");
  expect(row?.result?.[1]?.heading).toBe("Set your timer");
});

it("reserves the shared shoot, sends only the first frame as reference and persists layer edits",async()=>{
  const {readFileSync}=await import('node:fs');
  const {referenceImageHoldMicros}=await import('../modules/content/studio-settings.js');
  const bytes=readFileSync(new URL('../../assets/carousel/maple-mark.png',import.meta.url));
  await saveScript("Get the entryway ready.");
  const opts={...agentOptions,imageCount:2};
  const est=await studioEstimate(req,marketingProject,itemId,"carousel",undefined,opts);
  expect(est.image).toMatchObject({continuity:true,totalHoldMicros:imageReservationMicros*2+referenceImageHoldMicros});
  const job=await queue(opts),respond=teamResponses();
  const generate=async(provider:unknown,prompt:string,options?:{reviewImage?:Buffer})=>{
    const reply=await respond(provider,prompt,options);
    if(prompt.startsWith("Art director")){
      const {pictureIds}=JSON.parse(prompt.split("INPUT_DATA\n")[1]!);
      Object.assign(reply.output,{pictures:[{id:pictureIds[0],visualPrompt:"A wide view of the whole entrance in sunlight."},{id:pictureIds[1],visualPrompt:"A close detail of an open shoe cabinet below a bag."}]});
    }
    if(prompt.startsWith("Designer"))Object.assign((reply.output as {slides:object[]}).slides[1]!,{layout:"panel-right"});
    return reply;
  };
  const generateImage=vi.fn(async()=>({...await image(),bytes}));
  await processStudioJob(job._id,{generate,generateImage});
  const row=await studioJobs().findOne({_id:job._id});
  expect(row?.state,row?.error).toBe('generated');
  expect(generateImage).toHaveBeenCalledTimes(2);
  expect(generateImage).toHaveBeenNthCalledWith(1,expect.any(String),expect.anything(),expect.objectContaining({references:[]}));
  expect(generateImage).toHaveBeenNthCalledWith(2,expect.stringContaining("LAST attached photograph"),expect.anything(),expect.objectContaining({references:[{bytes,mime:"image/png",generated:true}]}));
  const applied=await applyStudioJob(req,marketingProject,itemId,job._id,{revision:0});
  const slides=applied.deck.slides;
  expect(slides[0]?.layers?.heading.x).toBe(6);
  slides[0]!.layers!.heading.x=10;
  await saveDeck(req,marketingProject,itemId,applied.deck.revision,slides);
  const saved=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)});
  expect(saved?.studio?.slides?.[0]?.layers?.heading.x).toBe(10);
});

it("sends an off-brief deck back before paying for images",async()=>{
  await saveScript("Keep the floor clear.");
  const job=await queue(agentOptions),respond=teamResponses();
  const generate=async(provider:unknown,prompt:string,options?:{reviewImage?:Buffer})=>{
    const reply=await respond(provider,prompt,options);
    if(prompt.startsWith("Evidence review"))Object.assign(reply.output,{onBrief:false,direction:"Return to the hallway."});
    return reply;
  };
  const generateImage=vi.fn(image);
  await processStudioJob(job._id,{generate,generateImage});
  expect(respond.mock.calls.filter(([,p])=>p.startsWith("Copywriter"))).toHaveLength(2);
  expect(respond.mock.calls.at(-2)?.[1]).toContain("Return to the hallway.");
  expect(generateImage).not.toHaveBeenCalled();
  expect(await studioJobs().findOne({_id:job._id})).toMatchObject({state:"failed"});
});

it("keeps an evidence rejection across editorial revisions and blocks art if the final claim fails", async () => {
  await saveScript("The timer uses an unverified feature.");
  const url = "https://example.org/guide";
  await items().updateOne({ _id: new mongoose.mongo.ObjectId(itemId) }, { $set: { "variants.0.sourceUrl": url } });
  const { readCreativeSettings, saveCreativeSettings } = await import("../modules/content/creative-settings.js");
  const { profile, revision } = await readCreativeSettings(req, marketingProject);
  await saveCreativeSettings(req, marketingProject, { revision, profile: { ...profile, planning: {
    offer: "Coffee", audience: "Home brewers", goal: "Teach", themes: ["Brewing"], example: "", avoid: "",
    sources: [{ url, title: "Press guide", excerpt: "Plunge slowly." }], competitors: [],
  } } });
  const provider = await import("../modules/content/automation-provider.js");
  const mock = vi.spyOn(provider, "generate").mockImplementationOnce(async (_p, _q, o) => {
    await o!.beforeSend!();
    return { output: { recommended: "field-guide", concepts: ["field-guide","photo-essay","bold-type"].map(direction =>
      ({ direction, hook: "Try " + direction, story: "Start " + direction, art: "Draw " + direction })) },
      model: "test", costMicros: 100, usage: { input_tokens: 10, output_tokens: 10 } };
  });
  const { pitchCarousel } = await import("../modules/content/carousel-pitches.js");
  const { token } = await pitchCarousel(req, marketingProject, itemId, { channel: "instagram" });
  const pitchId = "bb20179c-76a4-442b-8692-741e97ab2ea8";
  await pitchCarousel(req, marketingProject, itemId, { channel: "instagram", confirm: { token, eventId: pitchId } });
  mock.mockRestore();
  const opts = { ...agentOptions, pitchId };
  const job = await queue(opts);
  const respond = teamResponses(), generateImage = vi.fn(image);
  let reviews = 0;
  const generate = async (provider: unknown, prompt: string, opts?: { reviewImage?: Buffer }) => {
    const reply = await respond(provider, prompt, opts);
    if (prompt.startsWith("Evidence review")) {
      reviews++;
      Object.assign(reply.output, { editorial: { pass: reviews !== 2, reason: "Check the close.", revision: "Try a new close." } });
      const { checks } = reply.output as { checks: {status: string;reason: string}[] };
      if (reviews !== 2) Object.assign(checks[2]!, { status: "unsupported", reason: "Unsupported timer feature." });
    }
    return reply;
  };
  await processStudioJob(job._id, { generate, generateImage });
  const row = await studioJobs().findOne({ _id: job._id });
  expect(reviews, row?.error).toBe(3);
  const last = respond.mock.calls.filter(c => c[1].startsWith("Copywriter")).at(-1)![1];
  expect(last).toContain("Unsupported timer feature.");
  expect(last).toContain("Plunge slowly.");
  expect(last).not.toContain("The timer uses an unverified feature.");
  expect(row?.state).toBe("failed");
  expect(generateImage).not.toHaveBeenCalled();
});

it("holds alternate shots and the selection call, rechecks the model choice, and only stores the chosen take", async () => {
  await saveScript();
  const opts = { ...agentOptions, finish: "premium" as const, takes: 2 as const };
  const single = await studioEstimate(req, marketingProject, itemId, "carousel", undefined, { ...opts, takes: undefined });
  const quote = await studioEstimate(req, marketingProject, itemId, "carousel", undefined, opts);
  expect(quote).toMatchObject({ model: "claude-opus-5-5", imageModel: "gpt-image-2.5-sunburst", photoRequests: 2 });
  expect(quote.reservationMicros! - single.reservationMicros!).toBeGreaterThan(quote.image!.holdMicros!);
  await expect(queueStudio(req, marketingProject, itemId, {
    revision: quote.revision, eventId: crypto.randomUUID(), kind: "carousel", options: opts, contextToken: single.contextToken
  })).rejects.toThrow(/estimate changed/i);
  const { PNG } = await import("pngjs");
  const photo = new PNG({width: 100, height: 125});
  const respond = teamResponses();
  const generate = async (provider: unknown, prompt: string, options?: {reviewImage?:Buffer;model?:string}) => {
    expect(options?.model).toBe("claude-opus-5-5");
    const reply = await respond(provider, prompt, options);
    if(prompt.startsWith("Evidence review"))Object.assign(reply.output,{editorial:{pass:true,reason:"Enough detail."}});
    if(prompt.startsWith("Photo editor")) {
      expect(options?.reviewImage).toBeDefined();
      Object.assign(reply.output,{pick:2,reason:"Better light.",concern:""});
    }
    if(prompt.startsWith("Visual designer")){
      const sheet=PNG.sync.read(options!.reviewImage!);
      expect(sheet.data[(Math.floor(sheet.height/2)*sheet.width+100)*4]).toBe(232);
      const {pages}=JSON.parse(prompt.split("INPUT_DATA\n")[1]!);
      Object.assign(reply.output,{decision:"Keep the left margin.",slides:pages.map(({position}:{position:number})=>({
        position,heading:{x:6,y:16,width:58,size:116},body:{x:6,y:70,width:80,size:48},shade:"none",tone:"base",align:"left",opacity:0,leading:104,headingWeight:700
      }))});
    }
    if(prompt.startsWith("Design critic"))Object.assign(reply.output,{concerns:["Use a closer camera position."]});
    return reply;
  };
  let n=0;
  const generateImage=async (_prompt:string,expected?:{model?:string;sunburst?:boolean;beforeSend?:()=>Promise<void>})=>{
    await expected?.beforeSend?.();
    expect(expected).toMatchObject({model:"gpt-image-2.5-sunburst",sunburst:true});
    photo.data.fill(++n===1?50:232);
    for(let i=3;i<photo.data.length;i+=4)photo.data[i]=255;
    return {...await image(),bytes:PNG.sync.write(photo)};
  };
  const job=await queue(opts);
  await processStudioJob(job._id,{generate,generateImage});
  const row=await studioJobs().findOne({_id:job._id});
  expect(row?.state,row?.error).toBe("generated");
  expect(row?.result?.filter(s=>s.assetId)).toHaveLength(1);
  expect(row?.result?.[0]?.layers?.headingWeight).toBe(700);
  expect(row?.quality?.warnings).toContain("Use a closer camera position.");
  expect(row?.steps?.filter(s=>s.stage.startsWith("image:"))).toHaveLength(2);
  expect((await db().collection("content_studio_settings").findOne({_id:"company" as never}))?.imageModel).toBe("gpt-image-2.5-flare");
});
it("refuses premium requests outside saved scripts, unauthorized owners and unpriced extra takes",async()=>{
  await saveScript();
  const estimate=(opts:object,r=req)=>studioEstimate(r,marketingProject,itemId,"carousel",undefined,{...agentOptions,...opts});
  await expect(estimate({takes:3})).rejects.toThrow(/script/);
  await expect(estimate({finish:"premium",agentChannel:undefined})).rejects.toThrow(/script/);
  await expect(estimate({finish:"premium",imageCount:0})).rejects.toThrow(/photo/);
  await expect(estimate({finish:"premium"},{admin:{...req.admin!,id:"200000000000000000000002"}})).rejects.toThrow();
  expect(await db().collection("content_ai_calls").countDocuments()).toBe(0);
});

/** The team's answers with the first slide's words replaced, once or every time the writer answers. */
function openingWith(...headings: string[]) {
  const respond = teamResponses();
  let n = 0;
  return vi.fn(async (provider: unknown, prompt: string, options?: { reviewImage?: Buffer }) => {
    const reply = await respond(provider, prompt, options);
    if (prompt.startsWith("Copywriter")) (reply.output as { slides: { heading: string }[] }).slides[0]!.heading = headings[Math.min(n++, headings.length - 1)]!;
    return reply;
  });
}
it("keeps a time of day and a count that the saved script gives, at the first attempt", async () => {
  await saveScript("9:40 pm. Someone wants to buy. Ten checks before you go home.");
  for (const heading of ["9:40 pm. One late buyer", "10 checks before you go"]) {
    await items().updateOne({ _id: new mongoose.mongo.ObjectId(itemId) }, { $inc: { revision: 1 } });
    const job = await queue(agentOptions), generate = openingWith(heading);
    await processStudioJob(job._id, { generate, generateImage: image });
    const row = await studioJobs().findOne({ _id: job._id });
    expect(row?.state, row?.error).toBe("generated");
    expect(row?.result?.[0]?.heading).toBe(heading);
    expect(generate.mock.calls.filter(([, prompt]) => prompt.startsWith("Copywriter"))).toHaveLength(1);
  }
});
it("sends back a statistic without a fact, even one the script states, and names it", async () => {
  await saveScript("9:40 pm. Someone wants to buy. 40% of shops never reply.");
  const job = await queue(agentOptions), generate = openingWith("40% never reply", "9:40 pm, nobody there");
  await processStudioJob(job._id, { generate, generateImage: image });
  const row = await studioJobs().findOne({ _id: job._id });
  expect(row?.state, row?.error).toBe("generated");
  expect(row?.result?.[0]?.heading).toBe("9:40 pm, nobody there");
  const writes = generate.mock.calls.filter(([, prompt]) => prompt.startsWith("Copywriter"));
  expect(writes).toHaveLength(2);
  expect(writes[1]![1]).toContain("unsupported quantity (40%)");
});
it("stops before any picture when the writer insists on a number nobody gave", async () => {
  await saveScript("9:40 pm. Someone wants to buy. They write to your business, ready to go ahead.");
  const job = await queue(agentOptions), draw = vi.fn(image);
  await processStudioJob(job._id, { generate: openingWith("7 in 10 buyers leave"), generateImage: draw });
  expect((await studioJobs().findOne({ _id: job._id }))?.state).toBe("failed");
  expect(draw).not.toHaveBeenCalled();
});
