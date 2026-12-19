import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Employee} from '../modules/team/team.model.js';
import {Project} from '../modules/business/business.model.js';
import {settings,jobs,ideas,ensureDailyJob,processJob,applyGenerated,marketingProject,type Job} from '../modules/content/automation.js';
import {calls} from '../modules/content/generation-budget.js';
import {captureEditorialContext,assertEditorialContextCurrent} from '../modules/content/learning.js';
import {items} from '../modules/content/storage.js';
const now=new Date('2026-12-01T04:00:00Z'),actor='b'.repeat(24),base='/api/v1/content/projects/'+marketingProject;
const source={id:'real',title:'Current release',url:'https://openai.com/news',publishedAt:'2026-12-01T00:00:00Z',retrievedAt:now.toISOString(),excerpt:'Verified release'};
const generated=()=>({output:{ideas:[{title:'Current release',angle:'Useful',sourceIds:['real']}]},model:'test',usage:{input_tokens:1,output_tokens:1},costMicros:12});
let token:string;
beforeEach(async()=>{
 for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});
 vi.stubEnv('ANTHROPIC_API_KEY','test-only');vi.stubEnv('OPENAI_API_KEY','');
 await AdminUser.create({_id:actor,name:'Owner',email:'durability@example.test',passwordHash:'unused',role:'owner',active:true});
 await Employee.create({name:'Owner',email:'durability@example.test',status:'active',contractStart:'2026-01-01'});
 await Project.create({_id:marketingProject,title:'Marketing',status:'planned',memberships:[{userId:actor,role:'lead'}]});
 await settings().insertOne({_id:marketingProject,revision:1,authorizedBy:actor,enabled:true,provider:'anthropic',time:'09:00',count:2,monthlyUsd:10,managerId:actor,brief:'AI technology news',generation:{research:{mode:'feeds'}}} as never);
 token=signAccessToken({sub:actor,email:'durability@example.test',role:'owner',ver:0});
});
afterEach(()=>vi.unstubAllEnvs());
async function queued(extra:Partial<Job>={}){const row:Job={_id:'job',actor,projectId:marketingProject,kind:'ideas',state:'queued',createdAt:now.toISOString(),provider:'anthropic',count:2,brief:'AI technology news',managerId:actor,...extra};await jobs().insertOne(row);return row;}
it('fails closed before discovery or spending for an actorless job',async()=>{await queued({actor:undefined});const generate=vi.fn(async()=>generated()),discoverSources=vi.fn(async()=>[source]);await processJob('job',now,{generate,discoverSources});expect(generate).not.toHaveBeenCalled();expect(discoverSources).not.toHaveBeenCalled();expect((await jobs().findOne({_id:'job'}))?.state).toBe('failed');});
it('stores the settings authorizer on scheduled jobs and rejects later revocation',async()=>{await ensureDailyJob((await settings().findOne({_id:marketingProject}))!,now);const job=await jobs().findOne({kind:'ideas'});expect(job?.actor).toBe(actor);await AdminUser.updateOne({_id:actor},{$set:{active:false}});const generate=vi.fn(async()=>generated());await processJob(job!._id,now,{generate,discoverSources:async()=>[source]});expect(generate).not.toHaveBeenCalled();});
it('records known paid usage even when generated citations fail validation',async()=>{await queued();await processJob('job',now,{generate:async()=>({...generated(),output:{ideas:[{title:'Invalid',angle:'No evidence',sourceIds:['invented']}]}}),discoverSources:async()=>[source]});expect((await jobs().findOne({_id:'job'}))?.costMicros).toBe(12);expect((await jobs().findOne({_id:'job'}))?.state).toBe('failed');});
it('does not claim an empty researched batch was free',async()=>{await settings().updateOne({_id:marketingProject},{$set:{'generation.research.mode':'web'}});await queued();await processJob('job',now,{generate:async()=>generated(),discoverSources:async()=>[],researchWeb:async()=>({sources:[],costMicros:100,usage:{input_tokens:1,output_tokens:1},model:'test'})});const job=await jobs().findOne({_id:'job'});expect(job?.researchCostMicros).toBe(100);expect(job?.error).not.toMatch(/No API charge/i);});
it('refuses a stale draft if current retrieval cannot refresh its evidence',async()=>{await ideas().insertOne({_id:'old',projectId:marketingProject,title:'Old release',angle:'Old',sources:[{...source,publishedAt:'2026-01-01T00:00:00Z'}],createdAt:'2026-01-01T00:00:00Z',managerId:actor,state:'selected',provenance:{provider:'test',model:'test',runId:'old'}});await queued({kind:'draft',ideaId:'old',channel:'instagram',format:'reel',assigneeId:actor});const generate=vi.fn(async()=>({...generated(),output:{script:'Stale story',caption:''}}));await processJob('job',now,{generate,discoverSources:async()=>[]});expect(generate).not.toHaveBeenCalled();expect((await jobs().findOne({_id:'job'}))?.error).toMatch(/fresh|stale/i);});
it('does not apply an older job object after a retry changed its attempt',async()=>{await ideas().insertOne({_id:'topic',projectId:marketingProject,title:'Topic',angle:'Context',sources:[source],createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider:'test',model:'test',runId:'x'}});const old=await queued({state:'generated',kind:'draft',ideaId:'topic',channel:'instagram',format:'reel',assigneeId:actor,itemId:new mongoose.Types.ObjectId().toHexString(),taskId:new mongoose.Types.ObjectId().toHexString(),result:{script:'Draft',caption:''}});await jobs().updateOne({_id:old._id},{$inc:{attempts:1}});await applyGenerated(old).catch(()=>{});expect(await items().countDocuments({})).toBe(0);});
it('invalidates captured contexts when learning is disabled in settings',async()=>{const snapshot=await captureEditorialContext(marketingProject);const config=(await settings().findOne({_id:marketingProject}))!;const {_id,authorizedBy,...input}=config as typeof config & {authorizedBy:string};void _id;void authorizedBy;const result=await request(createApp()).put(base+'/automation').auth(token,{type:'bearer'}).send({...input,enabled:false,generation:{learning:{enabled:false},research:{mode:'feeds'}}});expect(result.status,JSON.stringify(result.body)).toBe(200);await expect(assertEditorialContextCurrent(snapshot)).rejects.toThrow();});
it('reports all known charges across retry receipts in job history',async()=>{await queued({costMicros:9});for(const attempt of [0,1])await calls().insertOne({_id:'job:'+attempt+':generation',jobId:'job',projectId:marketingProject,attempt,phase:'generation',model:'test',month:'2026-12',reservedMicros:100,state:'settled',costMicros:attempt?9:12,createdAt:now.toISOString()});vi.stubEnv('ANTHROPIC_API_KEY','');const result=await request(createApp()).get(base+'/automation').auth(token,{type:'bearer'});expect(result.status).toBe(200);expect(result.body.jobs[0].costMicros).toBe(21);});
it('refreshes stale original evidence before drafting and includes the current date',async()=>{await ideas().insertOne({_id:'old',projectId:marketingProject,title:'Old release',angle:'Old',sources:[{...source,publishedAt:'2026-01-01T00:00:00Z'}],createdAt:'2026-01-01T00:00:00Z',managerId:actor,state:'selected',provenance:{provider:'test',model:'test',runId:'old'}});await queued({kind:'draft',ideaId:'old',channel:'instagram',format:'reel',assigneeId:actor});const generate=vi.fn(async()=>({...generated(),output:{script:'Verified current story',caption:''}}));await processJob('job',now,{generate,discoverSources:async()=>[source]});expect(generate).toHaveBeenCalledTimes(1);expect(generate).toHaveBeenCalledWith('anthropic',expect.stringContaining(now.toISOString()),expect.anything());expect((await jobs().findOne({_id:'job'}))?.sources).toEqual([source]);});
async function readyDraft(){await ideas().insertOne({_id:'topic',projectId:marketingProject,title:'Topic',angle:'Context',sources:[source],createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider:'test',model:'test',runId:'x'}});return queued({state:'generated',kind:'draft',ideaId:'topic',channel:'instagram',format:'reel',assigneeId:actor,itemId:new mongoose.Types.ObjectId().toHexString(),taskId:new mongoose.Types.ObjectId().toHexString(),result:{script:'Draft',caption:''}});}
it('allows only one concurrent application of a saved draft',async()=>{const job=await readyDraft();await Promise.all([applyGenerated(job),applyGenerated(job)]);expect(await items().countDocuments({})).toBe(1);expect((await jobs().findOne({_id:job._id}))?.state).toBe('complete');});
it('retains an ambiguous application claim and refuses a paid retry after a partial write',async()=>{const {Work}=await import('../modules/business/work.routes.js');const job=await readyDraft();const failure=vi.spyOn(Work,'updateOne').mockRejectedValueOnce(new Error('write connection lost'));await expect(applyGenerated(job)).rejects.toThrow();failure.mockRestore();expect(await items().countDocuments({})).toBe(1);expect((await jobs().findOne({_id:job._id}))?.state).toBe('applying');const retried=await request(createApp()).post(base+'/automation/jobs/job/retry').auth(token,{type:'bearer'}).send({});expect(retried.status).toBe(409);await applyGenerated(job);expect((await jobs().findOne({_id:job._id}))?.state).toBe('applying');});
it('blocks already generated output after the learning toggle invalidates its context',async()=>{const job=await readyDraft();job.editorialContext=await captureEditorialContext(marketingProject);await jobs().updateOne({_id:job._id},{$set:{editorialContext:job.editorialContext}});const result=await request(createApp()).put(base+'/automation').auth(token,{type:'bearer'}).send({revision:1,enabled:false,provider:'anthropic',time:'09:00',count:2,monthlyUsd:10,managerId:actor,brief:'AI technology news',generation:{learning:{enabled:false},research:{mode:'feeds'}}});expect(result.status).toBe(200);await expect(applyGenerated(job)).rejects.toThrow();expect(await items().countDocuments({})).toBe(0);});
it('refuses a run whose conservative research and generation bound exceeds its per-run cap',async()=>{await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':0.1}});await queued();const generate=vi.fn(async()=>generated());await processJob('job',now,{generate,discoverSources:async()=>[source]});expect(generate).not.toHaveBeenCalled();expect((await jobs().findOne({_id:'job'}))?.error).toMatch(/one AI run/i);});
it('reserves the daily cap atomically and refunds the monthly hold when the day is full',async()=>{const {reserveBudget}=await import('../modules/content/automation.js');const attempts=await Promise.allSettled([reserveBudget(marketingProject,'2026-12',1000,60,{day:'2026-12-01',limit:100}),reserveBudget(marketingProject,'2026-12',1000,60,{day:'2026-12-01',limit:100})]);expect(attempts.filter(a=>a.status==='fulfilled')).toHaveLength(1);const {db}=await import('../modules/content/storage.js');expect((await db().collection('content_ai_budget').findOne({_id:(marketingProject+':2026-12') as never}))?.reservedMicros).toBe(60);});
it('settles daily holds to actual charges alongside monthly holds',async()=>{await queued();await processJob('job',now,{generate:async()=>generated(),discoverSources:async()=>[source]});const {db}=await import('../modules/content/storage.js');expect((await db().collection('content_ai_budget').findOne({_id:(marketingProject+':2026-12-01') as never}))?.reservedMicros).toBe(12);});
it('counts earlier uncertain attempts against the same per-run cap',async()=>{await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':1}});await calls().insertOne({_id:'job:0:generation',jobId:'job',projectId:marketingProject,attempt:0,phase:'generation',model:'test',month:'2026-12',reservedMicros:900000,state:'reserved',createdAt:now.toISOString()});await queued({attempts:1});const generate=vi.fn(async()=>generated());await processJob('job',now,{generate,discoverSources:async()=>[source]});expect(generate).not.toHaveBeenCalled();expect((await jobs().findOne({_id:'job'}))?.error).toMatch(/one AI run/i);});
it('claims the topic revision and freezes its exact contents for each new format',async()=>{const {selectIdea}=await import('../modules/content/automation.js');await ideas().insertOne({_id:'selectable',projectId:marketingProject,title:'Original',angle:'Exact angle',sources:[source],createdAt:now.toISOString(),managerId:actor,state:'new',revision:0,provenance:{provider:'test',model:'test',runId:'x'}});const input={projectId:marketingProject,ideaId:'selectable',ideaRevision:0,actor,channel:'instagram' as const,format:'reel' as const,assigneeId:actor};const selected=await selectIdea(input,now);expect((await ideas().findOne({_id:'selectable'}))?.revision).toBe(1);expect(selected).toHaveProperty('ideaSnapshot.title','Original');expect((await selectIdea(input,now))._id).toBe(selected._id);expect((await ideas().findOne({_id:'selectable'}))?.revision).toBe(1);await expect(selectIdea({...input,format:'image'},now)).rejects.toThrow();});
it('allows a manual editorial concept without presenting it as verified news',async()=>{await ideas().insertOne({_id:'concept',projectId:marketingProject,title:'Our design philosophy',angle:'Original editorial concept',sources:[],createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider:'manual',model:'manual',runId:'manual'}});await queued({kind:'draft',ideaId:'concept',channel:'instagram',format:'reel',assigneeId:actor});const generate=vi.fn(async()=>({...generated(),output:{script:'Original editorial concept',caption:''}}));await processJob('job',now,{generate,discoverSources:async()=>[]});expect(generate).toHaveBeenCalledWith('anthropic',expect.stringContaining('not verified current news'),expect.anything());});
it('does not invalidate saved output merely because another application holds the editorial lock',async()=>{const {withEditorialContext}=await import('../modules/content/learning.js');const job=await readyDraft();job.editorialContext=await captureEditorialContext(marketingProject);await jobs().updateOne({_id:job._id},{$set:{editorialContext:job.editorialContext}});await withEditorialContext(job.editorialContext,async()=>{await expect(applyGenerated(job)).rejects.toThrow();expect((await jobs().findOne({_id:job._id}))?.state).toBe('generated');});});
it('settles an older paid attempt without overwriting a newer running retry',async()=>{await queued();await processJob('job',now,{discoverSources:async()=>[source],generate:async()=>{await jobs().updateOne({_id:'job'},{$set:{attempts:1,state:'running',brief:'New attempt'}});return generated();}});const saved=await jobs().findOne({_id:'job'});expect(saved?.state).toBe('running');expect(saved?.attempts).toBe(1);expect(saved?.result).toBeUndefined();expect(saved?.costMicros).toBeUndefined();expect((await calls().findOne({_id:'job:0:generation'}))?.costMicros).toBe(12);});
it('rechecks the claimed attempt immediately before a paid call',async()=>{await queued();const generate=vi.fn(async()=>generated());await processJob('job',now,{discoverSources:async()=>{await jobs().updateOne({_id:'job'},{$set:{attempts:1,state:'running',brief:'New attempt'}});return[source];},generate});expect(generate).not.toHaveBeenCalled();expect((await jobs().findOne({_id:'job'}))?.state).toBe('running');});
it('counts web research for an idea only when it has sources to recheck',async()=>{
 await settings().updateOne({_id:marketingProject},{$set:{'generation.perRunUsd':1,'generation.research.mode':'web'}});
 const idea=(id:string,provider:string,sources:unknown[])=>ideas().insertOne({_id:id,projectId:marketingProject,title:'A safe first task',angle:'Original editorial concept',sources,createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider,model:provider,runId:provider}} as never);
 await idea('written','manual',[]);await queued({kind:'draft',ideaId:'written',channel:'instagram',format:'carousel',assigneeId:actor});
 const generate=vi.fn(async()=>({...generated(),output:{script:'One safe task',caption:''}})),researchWeb=vi.fn();
 await processJob('job',now,{generate,researchWeb:researchWeb as never,discoverSources:async()=>[]});
 expect((await jobs().findOne({_id:'job'}))?.error).toBeUndefined();expect(generate).toHaveBeenCalledOnce();expect(researchWeb).not.toHaveBeenCalled();
 await jobs().deleteMany({});await calls().deleteMany({});generate.mockClear();
 await idea('found','test',[source]);await queued({kind:'draft',ideaId:'found',channel:'instagram',format:'carousel',assigneeId:actor});
 await processJob('job',now,{generate,researchWeb:researchWeb as never,discoverSources:async()=>[source]});
 expect(generate).not.toHaveBeenCalled();expect((await jobs().findOne({_id:'job'}))?.error).toMatch(/one AI run/i);
});

it('excludes undated and empty-excerpt sources from topic batches so Discover only emits draftable topics',async()=>{
 await settings().updateOne({_id:marketingProject},{$set:{'generation.research.mode':'web'}});
 await queued();
 const generate=vi.fn(async()=>generated());
 await processJob('job',now,{
  generate,
  discoverSources:async()=>[{...source,id:'blank',url:'https://openai.com/blank',excerpt:''}],
  researchWeb:async()=>({sources:[{id:'undated',title:'Undated background',url:'https://example.com/bg',publishedAt:'',retrievedAt:now.toISOString(),excerpt:'Some background text',provenance:'web_search' as const}],costMicros:50,usage:{input_tokens:1,output_tokens:1},model:'test'}),
 });
 expect(generate).not.toHaveBeenCalled();
 const saved=await jobs().findOne({_id:'job'});
 expect(saved?.state).toBe('complete');
 expect(saved?.result).toEqual({ideas:[]});

 // Undated preferred-domain sources must not crowd out fresh sources before maxSources slicing.
 await jobs().deleteMany({});await calls().deleteMany({});
 await settings().updateOne({_id:marketingProject},{$set:{'generation.research.maxSources':3,'generation.research.preferredDomains':['preferred.example']}});
 await queued({_id:'job-fresh-wins'});
 const undatedPreferred=Array.from({length:4},(_,i)=>({id:`u-${i}`,title:`Undated ${i}`,url:`https://preferred.example/u-${i}`,publishedAt:'',retrievedAt:now.toISOString(),excerpt:`Background ${i}`,provenance:'web_search' as const}));
 const freshStory={id:'fresh-1',title:'Fresh release',url:'https://other.example/fresh',publishedAt:'',updatedAt:now.toISOString(),retrievedAt:now.toISOString(),excerpt:'Verified launch details',provenance:'web_search' as const};
 const generateFresh=vi.fn(async()=>({output:{ideas:[{title:'Fresh release',angle:'Useful',sourceIds:['fresh-1']}]},model:'test',usage:{input_tokens:1,output_tokens:1},costMicros:12}));
 await processJob('job-fresh-wins',now,{generate:generateFresh,discoverSources:async()=>[],researchWeb:async()=>({sources:[...undatedPreferred,freshStory],costMicros:10,usage:{input_tokens:1,output_tokens:1},model:'test'})});
 expect(generateFresh).toHaveBeenCalledTimes(1);
 expect((await jobs().findOne({_id:'job-fresh-wins'}))?.sources).toEqual([freshStory]);
});

it('preserves rechecked topic evidence when unrelated higher-scoring feed items exceed maxSources',async()=>{
 await settings().updateOne({_id:marketingProject},{$set:{'generation.research.mode':'web','generation.research.maxSources':3}});
 const targetUrl='https://example.com/rechecked-story';
 await ideas().insertOne({_id:'recheck-target',projectId:marketingProject,title:'Rechecked story',angle:'Useful',sources:[{id:'old-id',title:'Rechecked story',url:targetUrl,publishedAt:'',updatedAt:'2026-01-01T00:00:00Z',retrievedAt:'2026-01-01T00:00:00Z',excerpt:'Old excerpt',provenance:'web_search'}],createdAt:'2026-01-01T00:00:00Z',managerId:actor,state:'selected',provenance:{provider:'anthropic',model:'test',runId:'r'}});
 await queued({kind:'draft',ideaId:'recheck-target',channel:'instagram',format:'reel',assigneeId:actor});
 const unrelatedFeeds=Array.from({length:6},(_,i)=>({id:`feed-${i}`,title:`Primary feed ${i}`,url:`https://openai.com/news/${i}`,publishedAt:now.toISOString(),retrievedAt:now.toISOString(),excerpt:`Primary summary ${i}`}));
 const freshWeb={id:'web-fresh',title:'Rechecked story',url:targetUrl,publishedAt:'',updatedAt:now.toISOString(),retrievedAt:now.toISOString(),excerpt:'Fresh verified excerpt',provenance:'web_search' as const};
 const generate=vi.fn(async()=>({...generated(),output:{script:'Verified draft',caption:'Caption'}}));
 await processJob('job',now,{generate,discoverSources:async()=>unrelatedFeeds,researchWeb:async()=>({sources:[freshWeb],costMicros:10,usage:{input_tokens:1,output_tokens:1},model:'test'})});
 expect(generate).toHaveBeenCalledTimes(1);
 expect((await jobs().findOne({_id:'job'}))?.sources).toEqual([freshWeb]);
});

it('refuses a topic with an empty excerpt or no URLs without spending research budget and avoids misleading retry guidance',async()=>{
 await settings().updateOne({_id:marketingProject},{$set:{'generation.research.mode':'web'}});
 await ideas().insertOne({_id:'no-urls',projectId:marketingProject,title:'No URLs',angle:'Missing evidence',sources:[],createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider:'anthropic',model:'test',runId:'r'}});
 await queued({_id:'job-no-urls',kind:'draft',ideaId:'no-urls',channel:'instagram',format:'reel',assigneeId:actor});
 const generate=vi.fn(async()=>({...generated(),output:{script:'No',caption:''}})),discoverSources=vi.fn(async()=>[]),researchWeb=vi.fn();
 await processJob('job-no-urls',now,{generate,discoverSources,researchWeb:researchWeb as never});
 expect(discoverSources).not.toHaveBeenCalled();expect(researchWeb).not.toHaveBeenCalled();expect(generate).not.toHaveBeenCalled();
 const noUrlsJob=await jobs().findOne({_id:'job-no-urls'});
 expect(noUrlsJob?.error).toMatch(/fresh verified evidence/i);
 expect(noUrlsJob?.error).not.toMatch(/before retrying/i);

 await ideas().insertOne({_id:'empty-excerpt',projectId:marketingProject,title:'Title only',angle:'Only the title is evidence',sources:[{...source,excerpt:''}],createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider:'anthropic',model:'test',runId:'r'}});
 await queued({_id:'job-empty-excerpt',kind:'draft',ideaId:'empty-excerpt',channel:'instagram',format:'reel',assigneeId:actor});
 await processJob('job-empty-excerpt',now,{generate,discoverSources:async()=>[{...source,excerpt:''}],researchWeb:async()=>({sources:[],costMicros:0,usage:{input_tokens:1,output_tokens:1},model:'test'})});
 expect(generate).not.toHaveBeenCalled();
 expect((await jobs().findOne({_id:'job-empty-excerpt'}))?.state).toBe('failed');

 await ideas().insertOne({_id:'manual-link',projectId:marketingProject,title:'Manual brief with link',angle:'Team brief',sources:[{id:'m1',title:'example.com',url:'https://example.com/guide',publishedAt:'',retrievedAt:now.toISOString(),excerpt:'Manager-provided reference link; factual claims require independent verification.',provenance:'manual'}],createdAt:now.toISOString(),managerId:actor,state:'selected',provenance:{provider:'manual',model:'editorial-brief',runId:'m'}});
 await queued({_id:'job-manual-link',kind:'draft',ideaId:'manual-link',channel:'instagram',format:'reel',assigneeId:actor});
 await processJob('job-manual-link',now,{generate,discoverSources:async()=>[],researchWeb:async()=>({sources:[],costMicros:0,usage:{input_tokens:1,output_tokens:1},model:'test'})});
 const manualJob=await jobs().findOne({_id:'job-manual-link'});
 expect(manualJob?.error).toMatch(/linked source/i);
 expect(manualJob?.error).not.toMatch(/Generate a new topic batch/i);
});

it('reports whether a daily topic batch was newly queued or already exists for today',async()=>{
 const first=await request(createApp()).post(base+'/automation/run').auth(token,{type:'bearer'}).send({});
 expect(first.status,JSON.stringify(first.body)).toBe(202);
 expect(first.body).toMatchObject({queued:true,state:'queued'});
 const second=await request(createApp()).post(base+'/automation/run').auth(token,{type:'bearer'}).send({});
 expect(second.status,JSON.stringify(second.body)).toBe(200);
 expect(second.body).toMatchObject({queued:false,state:'queued'});
 expect(await jobs().countDocuments({projectId:marketingProject,kind:'ideas'})).toBe(1);
});
