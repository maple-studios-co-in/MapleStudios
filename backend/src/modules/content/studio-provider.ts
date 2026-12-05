import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {boundedText} from './automation-sources.js';
import {ProviderResultError} from './automation-provider.js';
import {imageConfig,imageKey,imagePromptLimit,imageSizes,imageRates,imageOptionsSchema,referenceImageLimit,type ImageOptions} from './studio-settings.js';
import {validSignature} from './assets.js';
/** A reference image already read from Maple's own storage. The provider call never fetches one from a URL. */
export type ReferenceImage={mime:'image/png'|'image/jpeg'|'image/webp';bytes:Buffer};
export const referenceImageBytes=4*1024*1024;
export type ImageRequest=Partial<ImageOptions>&{references?:ReferenceImage[]};
const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'} as const;
/**
 * One image per request, at the size and quality the caller reserved for. No auto sizes, retries or silent provider fallback.
 * With reference images the request goes to the edits endpoint as multipart `image[]` fields (up to 16 are accepted there;
 * Maple sends at most three). Endpoints, fields and limits read from OpenAI's image API reference on 6 December 2026.
 */
export async function generateImage(prompt:string,expected?:{model?:string;revision?:number;beforeSend?:()=>Promise<void>},request:ImageRequest={}){
 let c:Awaited<ReturnType<typeof imageConfig>>,key:string,options:ImageOptions;const references=request.references??[];
 try{c=await imageConfig();const configuredKey=await imageKey();if(expected?.model!==undefined&&(c.revision!==expected.revision||c.imageModel!==expected.model))throw AppError.conflict('Image settings changed before the request was sent.');if(!c.imageEnabled||!configuredKey)throw AppError.conflict('Enable image generation in Settings first.');key=configuredKey;
 if(Buffer.byteLength(prompt)>imagePromptLimit)throw AppError.badRequest('Image prompt is too large.');
 options=imageOptionsSchema.parse({size:request.size,quality:request.quality});
 if(references.length>referenceImageLimit)throw AppError.badRequest(`Use at most ${referenceImageLimit} reference images.`);
 for(const reference of references)if(!Object.hasOwn(extension,reference.mime)||!reference.bytes.length||reference.bytes.length>referenceImageBytes||!validSignature(reference.mime,reference.bytes))throw AppError.badRequest('A reference image is not a PNG, JPEG or WebP of at most 4 MiB.');
 await expected?.beforeSend?.();
 }catch(error){throw new ProviderResultError(error instanceof AppError?error.message:'Image configuration could not be verified. No image request was sent.',0,{notSent:true});}
 const fields={model:c.imageModel,prompt,n:1,size:imageSizes[options.size],quality:options.quality,output_format:'png'};
 let result:Response;
 if(references.length){
  const form=new FormData();for(const [name,value] of Object.entries(fields))form.append(name,String(value));
  references.forEach((reference,i)=>form.append('image[]',new Blob([new Uint8Array(reference.bytes)],{type:reference.mime}),`reference-${i+1}.${extension[reference.mime]}`));
  result=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{Authorization:'Bearer '+key},body:form});
 }else result=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(fields)});
 if(!result.ok){if(result.status<500)throw new ProviderResultError('Image request was rejected (HTTP '+result.status+'). Review the prompt or provider account.',0,{httpStatus:result.status});throw AppError.unavailable('Image provider did not confirm a result. The budget hold is retained.');}
 const tokens=z.number().int().nonnegative();
 const data=z.object({data:z.array(z.object({b64_json:z.string().max(20*1024*1024)})).length(1),usage:z.object({input_tokens:tokens,output_tokens:tokens,input_tokens_details:z.object({text_tokens:tokens,image_tokens:tokens}).optional()})}).parse(JSON.parse(await boundedText(result,24*1024*1024)));
 // No cached discounts on the Images API. Input is billed per kind when the provider reports the split; when it does not,
 // a request that carried reference images is costed wholly at the higher image-input rate.
 const split=data.usage.input_tokens_details,input=split&&split.text_tokens+split.image_tokens===data.usage.input_tokens?split.text_tokens*imageRates.textInput+split.image_tokens*imageRates.imageInput:data.usage.input_tokens*(references.length?imageRates.imageInput:imageRates.textInput);
 const costMicros=input+data.usage.output_tokens*imageRates.imageOutput;
 const bytes=Buffer.from(data.data[0]!.b64_json,'base64');if(bytes.length>15*1024*1024||!validSignature('image/png',bytes))throw new ProviderResultError('Provider returned an invalid image.',costMicros,data.usage);
 return {bytes,costMicros,usage:data.usage,model:c.imageModel};
}
