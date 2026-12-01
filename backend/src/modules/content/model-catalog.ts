import {z} from 'zod';
import {createHash} from 'node:crypto';
import {AppError} from '../../lib/AppError.js';
import {boundedText} from './automation-sources.js';
export type Provider='anthropic'|'openai';
export type ModelOption={id:string;name:string;provider:Provider;input:number;output:number;context:number;efforts:readonly string[];shortInput?:number;shortOutput?:number};
// USD per million tokens; equivalent to USD micros per token. Verified 2026-12-01.
// Haiku uses the higher tier for reservations; actual settlement selects its prompt-size tier.
export const modelOptions:readonly ModelOption[]=[
 {id:'claude-haiku-5-5',name:'Claude Haiku 5.5',provider:'anthropic',input:0.5,output:2.5,shortInput:0.1,shortOutput:0.5,context:1000000,efforts:['low','medium','high']},
 {id:'claude-sonnet-5-5',name:'Claude Sonnet 5.5',provider:'anthropic',input:2,output:10,context:1000000,efforts:['low','medium','high']},
 {id:'claude-opus-5-5',name:'Claude Opus 5.5',provider:'anthropic',input:4,output:20,context:1000000,efforts:['low','medium','high']},
 {id:'claude-fable-5-2',name:'Claude Fable 5.2',provider:'anthropic',input:8,output:40,context:1000000,efforts:['low','medium','high']},
 {id:'gpt-6.2-sol',name:'GPT-6.2 Sol',provider:'openai',input:2,output:10,context:1000000,efforts:['low','medium','high']},
];
export const defaultModels={anthropic:'claude-sonnet-5-5',openai:'gpt-6.2-sol'} as const;
export const providerKey=(provider:Provider)=>provider==='anthropic'?'ANTHROPIC_API_KEY':'OPENAI_API_KEY';
export function resolveModel(provider:Provider,id:string=defaultModels[provider]) {const model=modelOptions.find(m=>m.provider===provider&&m.id===id);if(!model)throw AppError.badRequest('Choose a supported model for this provider.');return model;}
const count=z.number().int().nonnegative().max(100000000);
export const usageInput=z.object({input_tokens:count,output_tokens:count,cache_read_input_tokens:count.optional(),cache_creation_input_tokens:count.optional(),cache_creation:z.object({ephemeral_5m_input_tokens:count.optional(),ephemeral_1h_input_tokens:count.optional()}).optional(),input_tokens_details:z.object({cached_tokens:count.optional()}).optional(),server_tool_use:z.object({web_search_requests:count.optional()}).optional()});
export function usageMicros(model:ModelOption,input:unknown) {
 const u=usageInput.parse(input),cached=u.cache_read_input_tokens??0,written=u.cache_creation_input_tokens??0,total=u.input_tokens+cached+written;
 const rate=total<=100000&&model.shortInput!==undefined?model.shortInput:model.input;
 const outRate=total<=100000&&model.shortOutput!==undefined?model.shortOutput:model.output;
 // Do not request OpenAI caching discounts; charging its full reported input is conservative.
 const hour=u.cache_creation?.ephemeral_1h_input_tokens??0;
 if(hour>written)throw AppError.unavailable('Provider usage could not be reconciled.');
 return Math.ceil(u.input_tokens*rate+u.output_tokens*outRate+cached*rate*0.1+(written-hour)*rate*1.25+hour*rate*2+(u.server_tool_use?.web_search_requests??0)*10000);
}
export function reservationMicros(model:ModelOption,promptBytes:number,outputTokens:number,searches=0) {
 if(!Number.isSafeInteger(promptBytes)||promptBytes<0||promptBytes>96000||!Number.isSafeInteger(outputTokens)||outputTokens<512||outputTokens>12000||!Number.isSafeInteger(searches)||searches<0||searches>5)throw AppError.badRequest('Generation limits are invalid.');
 // UTF-8 byte count is a conservative text token bound. Tools can expand context internally;
 // reserve full context per possible search round rather than guessing search result size.
 const rounds=searches+1,input=searches?model.context*rounds:promptBytes+4096;
 return Math.ceil(input*model.input+outputTokens*rounds*model.output+searches*10000);
}
const cache=new Map<string,{until:number;ids:Set<string>}>();
export async function availableModels(provider:Provider) {
 const key=process.env[providerKey(provider)];if(!key)return [];
 const identity=provider+':'+createHash('sha256').update(key).digest('hex');const cached=cache.get(identity);
 if(cached&&cached.until>Date.now())return modelOptions.filter(m=>m.provider===provider&&cached.ids.has(m.id));
 const ids=new Set<string>();let after:string|undefined;
 for(let page=0;page<5;page++){
  const url=new URL(provider==='anthropic'?'https://api.anthropic.com/v1/models':'https://api.openai.com/v1/models');
  if(provider==='anthropic'){url.searchParams.set('limit','100');if(after)url.searchParams.set('after_id',after);}
  const response=await fetch(url,{headers:{Authorization:`Bearer ${key}`,...(provider==='anthropic'?{'anthropic-version':'2026-10-21'}:{})},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw AppError.unavailable('Could not verify available models.');
  const body=z.object({data:z.array(z.object({id:z.string()})),has_more:z.boolean().optional(),last_id:z.string().optional()}).parse(JSON.parse(await boundedText(response,200000)));
  body.data.forEach(m=>ids.add(m.id));if(!body.has_more)break;if(!body.last_id)throw AppError.unavailable('Model catalog is incomplete.');after=body.last_id;
 }
 cache.clear();cache.set(identity,{until:Date.now()+300000,ids});return modelOptions.filter(m=>m.provider===provider&&ids.has(m.id));
}
