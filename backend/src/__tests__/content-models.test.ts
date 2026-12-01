import {afterEach,describe,expect,it,vi} from 'vitest';
import {resolveModel,reservationMicros,usageMicros,modelOptions} from '../modules/content/model-catalog.js';
import {normalizeGeneration,generationInput} from '../modules/content/generation-settings.js';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('editorial model selection',()=>{
 it('rejects unlisted models and provider mismatches before sending',()=>{
  expect(()=>resolveModel('anthropic','gpt-6.2-sol')).toThrow();
  expect(()=>resolveModel('anthropic','https://untrusted.example/model')).toThrow();
  expect(resolveModel('anthropic','claude-opus-5-5').id).toBe('claude-opus-5-5');
 });
 it('reserves model-specific maximum input/output cost and counts tool/cache usage',()=>{
  const sonnet=resolveModel('anthropic','claude-sonnet-5-5'),opus=resolveModel('anthropic','claude-opus-5-5');
  expect(reservationMicros(opus,48000,6000)).toBeGreaterThan(reservationMicros(sonnet,48000,6000));
  expect(usageMicros(sonnet,{input_tokens:100,output_tokens:20,cache_read_input_tokens:100,cache_creation_input_tokens:100,server_tool_use:{web_search_requests:2}})).toBe(20670);
 });
 it('keeps old settings compatible and rejects unsupported sampling controls',()=>{
  const normalized=normalizeGeneration({provider:'anthropic'});
  expect(normalized.topicModel).toBe('claude-sonnet-5-5');expect(normalized.scriptModel).toBe('claude-sonnet-5-5');
  expect(normalized.editorial.reelSeconds).toBe(45);
  expect(()=>generationInput.parse({temperature:0.9})).toThrow();
 });
 it('keeps every selectable paid model priced with a bounded output',()=>{
  for(const m of modelOptions){expect(m.input).toBeGreaterThan(0);expect(m.output).toBeGreaterThan(0);expect(reservationMicros(m,48000,6000)).toBeGreaterThan(0);}
 });
 it('sends the selected model and supported effort while accounting for usage',async()=>{
  vi.stubEnv('ANTHROPIC_API_KEY','not-a-real-key');
  let sent:Record<string, unknown> = {};
  vi.stubGlobal('fetch',async(_url:unknown,init:RequestInit)=>{if(String(_url).includes('/models'))return new Response(JSON.stringify({data:[{id:'claude-opus-5-5'}]}));sent=JSON.parse(String(init.body));return new Response(JSON.stringify({stop_reason:'end_turn',usage:{input_tokens:10,output_tokens:20},content:[{type:'text',text:'{"script":"Draft","caption":"Caption"}'}]}));});
  const {generate}=await import('../modules/content/automation-provider.js');
  const result=await generate('anthropic','Write a draft',{model:'claude-opus-5-5',effort:'low',maxOutputTokens:2000});
  expect(sent.model).toBe('claude-opus-5-5');expect((sent.output_config as {effort:string}).effort).toBe('low');expect(sent.temperature).toBeUndefined();expect(result.model).toBe('claude-opus-5-5');expect(result.costMicros).toBe(440);
 });
});

it('records an explicitly rejected provider request as uncharged',async()=>{
 vi.stubEnv('ANTHROPIC_API_KEY','rejected-key');
 vi.stubGlobal('fetch',async(url:unknown)=>String(url).includes('/models')?new Response(JSON.stringify({data:[{id:'claude-opus-5-5'}]})):new Response('{}',{status:401}));
 const{generate,ProviderResultError}=await import('../modules/content/automation-provider.js');
 try{await generate('anthropic','A draft',{model:'claude-opus-5-5'});expect.fail('Should reject');}catch(e){expect(e).toBeInstanceOf(ProviderResultError);expect((e as InstanceType<typeof ProviderResultError>).costMicros).toBe(0);}
});
