import { AppError } from "../../lib/AppError.js";
import { boundedText } from "./automation-sources.js";
import {availableModels,defaultModels,providerKey,resolveModel,usageInput,usageMicros,type Provider} from './model-catalog.js';
export type {Provider} from './model-catalog.js';
export const providerOptions={anthropic:{model:defaultModels.anthropic,key:'ANTHROPIC_API_KEY',input:2,output:10},openai:{model:defaultModels.openai,key:'OPENAI_API_KEY',input:2,output:10}} as const;
export const callReservation=200000; // Compatibility for older stored jobs; new jobs use model-specific bounds.
export type GenerateOptions={reviewImage?:Buffer;model?:string;effort?:'low'|'medium'|'high';maxOutputTokens?:number;systemInstructions?:string;beforeSend?:()=>Promise<void>};
export function preflight(provider:Provider,prompt:string,options:GenerateOptions={}) {
 const model=resolveModel(provider,options.model);if(!process.env[providerKey(provider)])throw AppError.unavailable('The selected provider key is not configured.');
 if(Buffer.byteLength(prompt)>96000)throw AppError.badRequest('Generation context is too large.');
 if(options.effort&&!model.efforts.includes(options.effort))throw AppError.badRequest('This reasoning setting is not supported.');
 const max=options.maxOutputTokens??6000;if(!Number.isSafeInteger(max)||max<512||max>12000)throw AppError.badRequest('Choose an output limit between 512 and 12000 tokens.');
 return model;
}
export async function generate(provider:Provider,prompt:string,options:GenerateOptions={}) {
 let model:ReturnType<typeof preflight>,key:string;
 try{model=preflight(provider,prompt,options);key=process.env[providerKey(provider)]!;
 if(!(await availableModels(provider)).some(m=>m.id===model.id))throw AppError.unavailable('The selected model is not available to this API account.');
 await options.beforeSend?.();
 }catch(error){throw new ProviderResultError(error instanceof AppError?error.message:'Model availability could not be verified. No generation request was sent.',0,{notSent:true});}
 const max=options.maxOutputTokens??6000,effort=options.effort??'medium';
 const response=await fetch(provider==='anthropic'?'https://api.anthropic.com/v1/messages':'https://api.openai.com/v1/responses',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`,...(provider==='anthropic'?{'anthropic-version':'2026-10-21'}:{})},
  body:JSON.stringify(provider==='anthropic'?{model:model.id,max_tokens:max,...(options.systemInstructions?{system:options.systemInstructions}:{}),output_config:{effort},messages:[{role:'user',content:options.reviewImage?[{type:'text',text:prompt},{type:'image',source:{type:'base64',media_type:'image/png',data:options.reviewImage.toString('base64')}}]:prompt}]}:{model:model.id,max_output_tokens:max,reasoning:{effort},...(options.systemInstructions?{instructions:options.systemInstructions}:{}),input:options.reviewImage?[{role:'user',content:[{type:'input_text',text:prompt},{type:'input_image',image_url:'data:image/png;base64,'+options.reviewImage.toString('base64'),detail:'low'}]}]:prompt,store:false}),
 });
 if(!response.ok){if(response.status<500)throw new ProviderResultError(`The provider rejected this request (HTTP ${response.status}).`,0,{httpStatus:response.status});throw AppError.unavailable(`Generation provider returned HTTP ${response.status}.`);}
 const data=JSON.parse(await boundedText(response,300000));const usage=usageInput.parse(data.usage);const costMicros=usageMicros(model,usage);
 if(provider==='anthropic'&&data.stop_reason!=='end_turn'||provider==='openai'&&data.status!=='completed')throw new ProviderResultError('Generation did not finish. Review the job before retrying.',costMicros,usage);
 let output:unknown;try{const text=provider==='anthropic'?data.content.filter((b:{type:string})=>b.type==='text').map((b:{text:string})=>b.text).join(''):data.output.flatMap((b:{content?:{type:string;text:string}[]})=>b.content??[]).filter((b:{type:string})=>b.type==='output_text').map((b:{text:string})=>b.text).join('');
 output=JSON.parse(text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));}catch{throw new ProviderResultError('The model response was not valid JSON. Review before retrying.',costMicros,usage);}
 return {output,model:model.id,usage,costMicros};
}
export class ProviderResultError extends Error {constructor(message:string,readonly costMicros:number,readonly usage:unknown){super(message);}}
