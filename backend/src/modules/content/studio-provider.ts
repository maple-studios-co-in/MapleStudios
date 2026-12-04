import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {boundedText} from './automation-sources.js';
import {ProviderResultError} from './automation-provider.js';
import {imageConfig,imageKey,imagePromptLimit} from './studio-settings.js';
import {validSignature} from './assets.js';
/** Fixed low-quality, one-image requests. No auto sizes, retries, or silent provider fallback. */
export async function generateImage(prompt:string,expected?:{model:string;revision:number;beforeSend?:()=>Promise<void>}){
 let c:Awaited<ReturnType<typeof imageConfig>>,key:string;
 try{c=await imageConfig();const configuredKey=await imageKey();if(expected&&(c.revision!==expected.revision||c.imageModel!==expected.model))throw AppError.conflict('Image settings changed before the request was sent.');if(!c.imageEnabled||!configuredKey)throw AppError.conflict('Enable image generation in Settings first.');key=configuredKey;
 if(Buffer.byteLength(prompt)>imagePromptLimit)throw AppError.badRequest('Image prompt is too large.');
 await expected?.beforeSend?.();
 }catch(error){throw new ProviderResultError(error instanceof AppError?error.message:'Image configuration could not be verified. No image request was sent.',0,{notSent:true});}
 const result=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({model:c.imageModel,prompt,n:1,size:'1024x1024',quality:'low',output_format:'png'})});
 if(!result.ok){if(result.status<500)throw new ProviderResultError('Image request was rejected (HTTP '+result.status+'). Review the prompt or provider account.',0,{httpStatus:result.status});throw AppError.unavailable('Image provider did not confirm a result. The budget hold is retained.');}
 const data=z.object({data:z.array(z.object({b64_json:z.string().max(20*1024*1024)})).length(1),usage:z.object({input_tokens:z.number().int().nonnegative(),output_tokens:z.number().int().nonnegative()})}).parse(JSON.parse(await boundedText(result,24*1024*1024)));
 // Text-only inputs, no cached discounts; $5 per million text input and $30 per million image output tokens for both GPT-Image-2.5 models, read from OpenAI's pricing on 4 December 2026.
 const costMicros=data.usage.input_tokens*5+data.usage.output_tokens*30;
 const bytes=Buffer.from(data.data[0]!.b64_json,'base64');if(bytes.length>15*1024*1024||!validSignature('image/png',bytes))throw new ProviderResultError('Provider returned an invalid image.',costMicros,data.usage);
 return {bytes,costMicros,usage:data.usage,model:c.imageModel};
}
