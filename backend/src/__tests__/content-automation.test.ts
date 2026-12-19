import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFeed, validateIdeas, dueDay, reserveBudget } from "../modules/content/automation.js";
import { db } from "../modules/content/storage.js";
afterEach(() => vi.unstubAllEnvs());
describe("content automation boundaries", () => {
  it("uses the India day and does not run before the scheduled time", () => {
    expect(dueDay(new Date('2026-12-01T03:29:00Z'), '09:00')).toBe(null);
    expect(dueDay(new Date('2026-12-01T03:30:00Z'), '09:00')).toBe('2026-12-01');
  });
  it("keeps recent feed evidence and rejects stale or unsafe links", () => {
    const xml = '<rss><channel><item><title><![CDATA[New model]]></title><link>https://openai.com/index/new</link><pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate><description>News summary</description></item><item><title>Old</title><link>https://openai.com/old</link><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate></item><item><title>Bad</title><link>http://127.0.0.1/private</link><pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>';
    const sources = parseFeed(xml, 'https://openai.com/news/rss.xml', new Date('2026-12-01T04:00:00Z'));
    expect(sources).toHaveLength(1);
    expect(sources[0].title).toBe('New model');
    expect(sources[0].url).toBe('https://openai.com/index/new');
  });
  it("falls back to content:encoded or summary and drops title-only feed items with empty excerpts", () => {
    const xml = `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
      <item><title>Image-only description with body</title><link>https://openai.com/index/encoded</link><pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate><description><![CDATA[<img src="https://openai.com/hero.png"/>]]></description><content:encoded><![CDATA[<p>Verified launch details from the post body.</p>]]></content:encoded></item>
      <item><title>Escaped HTML summary</title><link>https://openai.com/index/escaped</link><pubDate>Tue, 01 Dec 2026 01:00:00 GMT</pubDate><description>&lt;p&gt;Escaped summary text.&lt;/p&gt;</description></item>
      <item><title>Title only without body</title><link>https://openai.com/index/empty</link><pubDate>Tue, 01 Dec 2026 02:00:00 GMT</pubDate><description><![CDATA[<img src="https://openai.com/only-img.png"/>]]></description></item>
    </channel></rss>`;
    const sources = parseFeed(xml, 'https://openai.com/news/rss.xml', new Date('2026-12-01T04:00:00Z'));
    expect(sources).toHaveLength(2);
    expect(sources.find(s => s.url === 'https://openai.com/index/encoded')?.excerpt).toBe('Verified launch details from the post body.');
    expect(sources.find(s => s.url === 'https://openai.com/index/escaped')?.excerpt).toBe('Escaped summary text.');
    expect(sources.find(s => s.url === 'https://openai.com/index/empty')).toBeUndefined();
  });
  it("rejects model citations absent from retrieved evidence", () => {
    expect(() => validateIdeas({ideas:[{title:'Made up',angle:'Useful',sourceIds:['invented']}]}, [], 5)).toThrow();
  });
  it("reserves a budget atomically across concurrent jobs", async () => {
    const results = await Promise.allSettled(Array.from({length: 3}, () => reserveBudget('project', '2026-12', 200000, 150000)));
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect((await db().collection('content_ai_budget').findOne({_id: 'project:2026-12' as never}))?.reservedMicros).toBe(150000);
  });
});

describe('generation durability',()=>{
 it('applies a generated draft once and preserves subsequent maker edits',async()=>{
  const {ideas,jobs,materializeDraft,marketingProject}=await import('../modules/content/automation.js');
  const {items}=await import('../modules/content/storage.js');
  const {Work}=await import('../modules/business/work.routes.js');
  const mongoose=await import('mongoose');
  const {Project}=await import('../modules/business/business.model.js');
  const {Employee}=await import('../modules/team/team.model.js');
  const {AdminUser}=await import('../modules/auth/admin.model.js');
  await AdminUser.create({_id:'b'.repeat(24),name:'Owner',email:'owner@example.test',role:'owner',active:true,passwordHash:'unused'});
  await Project.create({_id:marketingProject,title:'Marketing',status:'planned',memberships:[{userId:'a'.repeat(24),role:'contributor'}]});
  await AdminUser.create({_id:'a'.repeat(24),name:'Maker',email:'maker@example.test',role:'member',active:true,passwordHash:'unused'});
  await Employee.create({name:'Maker',email:'maker@example.test',status:'active',contractStart:'2026-01-01'});
  const itemId=new mongoose.default.Types.ObjectId().toHexString(),taskId=new mongoose.default.Types.ObjectId().toHexString();
  const job={_id:'durability',projectId:marketingProject,kind:'draft' as const,state:'generated' as const,createdAt:new Date().toISOString(),provider:'anthropic' as const,ideaId:'durability-idea',channel:'instagram' as const,format:'reel' as const,assigneeId:'a'.repeat(24),actor:'b'.repeat(24),itemId,taskId,result:{script:'First draft',caption:'Caption'}};
  await ideas().insertOne({_id:'durability-idea',projectId:marketingProject,title:'A topic',angle:'Context',sources:[],createdAt:job.createdAt,managerId:job.actor,state:'selected',provenance:{provider:'test',model:'test',runId:'test'}});
  const {settings}=await import('../modules/content/automation.js');
  await settings().updateOne({_id:marketingProject},{$set:{enabled:true,revision:0}},{upsert:true});
  await jobs().insertOne(job);await materializeDraft(job);
  const oid=new mongoose.default.Types.ObjectId(itemId);
  await items().updateOne({_id:oid},{$set:{'variants.0.script':'Human revision'}});
  await materializeDraft(job);
  expect((await items().findOne({_id:oid}))?.variants[0]?.script).toBe('Human revision');
  expect(await Work.countDocuments({_id:taskId})).toBe(1);
 });
 it('claims a queued job once, validates citations and records failures without retry',async()=>{
  const {settings,jobs,processJob,marketingProject}=await import('../modules/content/automation.js');
  const {Project}=await import('../modules/business/business.model.js');
  await Project.create({_id:marketingProject,title:'Marketing',status:'planned'});
  await settings().updateOne({_id:marketingProject},{$set:{enabled:true,provider:'anthropic',time:'09:00',count:10,monthlyUsd:10,managerId:'a'.repeat(24),brief:'AI news',revision:0}},{upsert:true});
  const {AdminUser}=await import('../modules/auth/admin.model.js');await AdminUser.create({_id:'b'.repeat(24),name:'Owner',email:'owner@example.test',role:'owner',active:true,passwordHash:'unused'});
  await jobs().insertOne({actor:'b'.repeat(24),_id:'bad-output',projectId:marketingProject,kind:'ideas',state:'queued',createdAt:'2026-12-01T04:00:00Z',provider:'anthropic',count:10,brief:'AI news',managerId:'a'.repeat(24)});
  vi.stubEnv('ANTHROPIC_API_KEY','test-key-not-used');
  const generate=vi.fn(async()=>({output:{ideas:[{title:'False',angle:'Unknown',sourceIds:['invented']}]},model:'test',usage:{input_tokens:1,output_tokens:1},costMicros:12}));
  const discoverSources=async()=>[{id:'real',title:'Real news',url:'https://openai.com/news',publishedAt:'2026-12-01T00:00:00Z',retrievedAt:'2026-12-01T04:00:00Z',excerpt:'News'}];
  await Promise.all([processJob('bad-output',new Date('2026-12-01T04:00:00Z'),{generate,discoverSources}),processJob('bad-output',new Date('2026-12-01T04:00:00Z'),{generate,discoverSources})]);
  expect(generate).toHaveBeenCalledTimes(1);expect((await jobs().findOne({_id:'bad-output'}))?.state).toBe('failed');
  await processJob('bad-output',new Date(),{generate,discoverSources});expect(generate).toHaveBeenCalledTimes(1);
 });
});

it('does not reserve money for a request that cannot be sent',async()=>{
 const {settings,jobs,processJob,marketingProject}=await import('../modules/content/automation.js');
 const {Project}=await import('../modules/business/business.model.js');
 await Project.create({_id:marketingProject,title:'Marketing',status:'planned'});
 await settings().updateOne({_id:marketingProject},{$set:{enabled:true,provider:'anthropic',time:'09:00',count:10,monthlyUsd:10,managerId:'a'.repeat(24),brief:'AI news',revision:0}},{upsert:true});
 const {AdminUser}=await import('../modules/auth/admin.model.js');await AdminUser.create({_id:'b'.repeat(24),name:'Owner',email:'owner@example.test',role:'owner',active:true,passwordHash:'unused'});
 await jobs().insertOne({actor:'b'.repeat(24),_id:'unsent',projectId:marketingProject,kind:'ideas',state:'queued',createdAt:'2026-11-01T04:00:00Z',provider:'anthropic',count:10,brief:'AI news',managerId:'a'.repeat(24)});
 vi.stubEnv('ANTHROPIC_API_KEY','');
 await processJob('unsent',new Date('2026-11-01T04:00:00Z'),{generate:async()=>{throw new Error('No key');},discoverSources:async()=>[{id:'unsent-source',title:'News',url:'https://openai.com/news',publishedAt:'2026-11-01T00:00:00Z',retrievedAt:'2026-11-01T04:00:00Z',excerpt:'News'}]});
 const budget=await db().collection('content_ai_budget').findOne({_id:(marketingProject+':2026-11') as never});expect(budget?.reservedMicros??0).toBe(0);
});

it('freezes model and editorial choices when a daily job is queued',async()=>{
 const {ensureDailyJob,settings,jobs,marketingProject}=await import('../modules/content/automation.js');
 const {Project}=await import('../modules/business/business.model.js');
 await Project.create({_id:marketingProject,title:'Marketing',status:'planned'});
 const {AdminUser}=await import('../modules/auth/admin.model.js');await AdminUser.create({_id:'b'.repeat(24),name:'Owner',email:'owner@example.test',role:'owner',active:true,passwordHash:'unused'});
 const config={_id:marketingProject,authorizedBy:'b'.repeat(24),enabled:true,provider:'anthropic' as const,time:'09:00',count:10,monthlyUsd:10,managerId:'a'.repeat(24),brief:'Current technology stories',revision:1,generation:{topicModel:'claude-opus-5-5',editorial:{tone:'Practical and precise'},research:{mode:'feeds'}}};
 const paused = {...config,dailySuggestions:false};
 const now=new Date('2026-12-02T04:00:00Z');
 await ensureDailyJob(paused as never,now);
 expect(await jobs().countDocuments({_id:marketingProject+":ideas:2026-12-02"})).toBe(0);
 await ensureDailyJob(paused as never,now,config.authorizedBy);
 expect(await jobs().countDocuments({_id:marketingProject+":ideas:2026-12-02"})).toBe(1);
 await ensureDailyJob(config as never,new Date('2026-12-01T04:00:00Z'));
 await settings().updateOne({_id:marketingProject},{$set:{...config,generation:{topicModel:'claude-haiku-5-5'}}},{upsert:true});
 const job=await jobs().findOne({_id:marketingProject+':ideas:2026-12-01'});
 expect(job?.generation?.topicModel).toBe('claude-opus-5-5');expect(job?.generation?.editorial.tone).toBe('Practical and precise');
});
