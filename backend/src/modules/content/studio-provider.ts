import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {boundedText} from './automation-sources.js';
import {ProviderResultError} from './automation-provider.js';
import {imageConfig,imageKey,imagePromptLimit,imageSizes,imageRates,imageOptionsSchema,imageTimeoutMs,referenceImageLimit,referenceImageBounds,type ImageOptions} from './studio-settings.js';
import {validSignature} from './assets.js';
/** A reference image already read from Maple's own storage. The provider call never fetches one from a URL. */
/** `generated` marks an image Maple generated for a character, which may be larger than an uploaded reference. */
export type ReferenceImage={mime:'image/png'|'image/jpeg'|'image/webp';bytes:Buffer;generated?:true};
export const referenceImageBytes=referenceImageBounds.bytes;
/** Pixel size read from the file's own header. Null when the header cannot be read. */
export function imageDimensions(mime:string,b:Buffer):{width:number;height:number}|null{
 try{
  if(mime==='image/png')return b.length>=24&&b.toString('ascii',12,16)==='IHDR'?{width:b.readUInt32BE(16),height:b.readUInt32BE(20)}:null;
  if(mime==='image/webp'){
   if(b.length<30)return null;const kind=b.toString('ascii',12,16);
   if(kind==='VP8X')return {width:1+b.readUIntLE(24,3),height:1+b.readUIntLE(27,3)};
   if(kind==='VP8L'){const bits=b.readUInt32LE(21);return {width:(bits&0x3fff)+1,height:((bits>>>14)&0x3fff)+1};}
   if(kind==='VP8 ')return {width:b.readUInt16LE(26)&0x3fff,height:b.readUInt16LE(28)&0x3fff};
   return null;
  }
  if(mime==='image/jpeg'){
   // Walk the segments to the frame header, which carries the size.
   for(let i=2;i+9<b.length;){
    if(b[i]!==0xff){i++;continue;}
    const marker=b[i+1]!;
    if(marker===0xff){i++;continue;}
    if(marker===0x01||(marker>=0xd0&&marker<=0xd9)){i+=2;continue;}
    if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc)return {height:b.readUInt16BE(i+5),width:b.readUInt16BE(i+7)};
    i+=2+b.readUInt16BE(i+2);
   }
  }
 }catch{/* an unreadable header is reported as null */}
 return null;
}
/** Why a reference image cannot be sent, or null when it can: type, byte size, file signature and pixel size are all checked. */
export function referenceProblem(reference:ReferenceImage):string|null{
 if(!Object.hasOwn(extension,reference.mime)||!reference.bytes.length||reference.bytes.length>(reference.generated?referenceImageBounds.generatedBytes:referenceImageBounds.bytes)||!validSignature(reference.mime,reference.bytes))return reference.generated?'A character\'s reference image is not a PNG, JPEG or WebP of at most 8 MiB.':'A reference image is not a PNG, JPEG or WebP of at most 4 MiB.';
 const size=imageDimensions(reference.mime,reference.bytes),{minSide,maxSide,maxRatio}=referenceImageBounds;
 if(!size||Math.min(size.width,size.height)<minSide||Math.max(size.width,size.height)>maxSide||Math.max(size.width,size.height)>maxRatio*Math.min(size.width,size.height))return 'Reference images must be 64 to 4,096 pixels on each side and no more than three times as long as they are wide.';
 return null;
}
export type ImageRequest=Partial<ImageOptions>&{references?:ReferenceImage[];mask?:Buffer};
const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'} as const;
/**
 * One image per request, at the size and quality the caller reserved for. No auto sizes, retries or silent provider fallback.
 * `complexity` is not sent: see the note in studio-settings.ts.
 * With reference images the request goes to the edits endpoint as multipart `image[]` fields (up to 16 are accepted there;
 * Maple sends at most three). Endpoints, fields and limits read from OpenAI's image API reference on 6 December 2026.
 */
export async function generateImage(prompt:string,expected?:{model?:string;revision?:number;sunburst?:boolean;beforeSend?:()=>Promise<void>},request:ImageRequest={}){
 let c:Awaited<ReturnType<typeof imageConfig>>,key:string,options:ImageOptions;const references=request.references??[];
 try{c=await imageConfig();
 // The job context rechecks owner permission and settings revision before dispatch.
 if(expected?.sunburst)c={...c,imageModel:'gpt-image-2.5-sunburst'};
 const configuredKey=await imageKey();if(expected?.model!==undefined&&(c.revision!==expected.revision||c.imageModel!==expected.model))throw AppError.conflict('Image settings changed before the request was sent.');if(!c.imageEnabled||!configuredKey)throw AppError.conflict('Enable image generation in Settings first.');key=configuredKey;
 if(Buffer.byteLength(prompt)>imagePromptLimit)throw AppError.badRequest('Image prompt is too large.');
 options=imageOptionsSchema.parse({size:request.size,quality:request.quality});
 if(references.length>referenceImageLimit)throw AppError.badRequest(`Use at most ${referenceImageLimit} reference images.`);
 for(const reference of references){const problem=referenceProblem(reference);if(problem)throw AppError.badRequest(problem);}
 if(request.mask){
  const first=references[0],size=imageDimensions('image/png',request.mask);
  if(references.length!==1||first?.mime!=='image/png'||!validSignature('image/png',request.mask)||request.mask.length>=4*1024*1024||
   request.mask[25]!==6||!size||imageSizes[options.size]!==size.width+'x'+size.height||
   JSON.stringify(size)!==JSON.stringify(imageDimensions(first.mime,first.bytes)))throw AppError.badRequest('Invalid selection dimensions or format.');
 }
 await expected?.beforeSend?.();
 }catch(error){throw new ProviderResultError(error instanceof AppError?error.message:'Image configuration could not be verified. No image request was sent.',0,{notSent:true});}
 // Every field the configured models accept that can change what is generated or what it costs is stated, never left to a provider default.
 const fields={model:c.imageModel,prompt,n:1,size:imageSizes[options.size],quality:options.quality,output_format:'png'},timeout=imageTimeoutMs(options,references.length);
 let result:Response;
 if(references.length){
  const form=new FormData();for(const [name,value] of Object.entries(fields))form.append(name,String(value));
  references.forEach((reference,i)=>form.append('image[]',new Blob([new Uint8Array(reference.bytes)],{type:reference.mime}),`reference-${i+1}.${extension[reference.mime]}`));
  if(request.mask)form.append('mask',new Blob([new Uint8Array(request.mask)],{type:'image/png'}),'selection.png');
  result=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),headers:{Authorization:'Bearer '+key},body:form});
 }else result=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(fields)});
 if(!result.ok){if(result.status<500){
  // Which field or rule the provider refused, from its error code and parameter name only: short identifiers, never its
  // free-text message, which can quote the prompt.
  let why='';try{const reader=result.body!.getReader(),parts:Uint8Array[]=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>64*1024)throw new Error('too long');parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
   const body=JSON.parse(Buffer.concat(parts).toString('utf8')) as {error?:{code?:unknown;param?:unknown}},word=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9_.[\]-]{1,60}$/.test(value)?value:'';why=[word(body.error?.code),word(body.error?.param)].filter(Boolean).join(', ');}catch{/* The status alone is reported. */}
  throw new ProviderResultError('Image request was rejected (HTTP '+result.status+(why?': '+why:'')+'). Review the prompt or provider account.',0,{httpStatus:result.status,...(why?{reason:why}:{})});}throw AppError.unavailable('Image provider did not confirm a result. The budget hold is retained.');}
 const tokens=z.number().int().nonnegative();
 const data=z.object({data:z.array(z.object({b64_json:z.string().max(20*1024*1024)})).length(1),usage:z.object({input_tokens:tokens,output_tokens:tokens,input_tokens_details:z.object({text_tokens:tokens,image_tokens:tokens}).optional()})}).parse(JSON.parse(await boundedText(result,24*1024*1024)));
 // No cached discounts on the Images API. Input is billed per kind when the provider reports the split; when it does not,
 // a request that carried reference images is costed wholly at the higher image-input rate.
 const split=data.usage.input_tokens_details,input=split&&split.text_tokens+split.image_tokens===data.usage.input_tokens?split.text_tokens*imageRates.textInput+split.image_tokens*imageRates.imageInput:data.usage.input_tokens*(references.length?imageRates.imageInput:imageRates.textInput);
 const costMicros=input+data.usage.output_tokens*imageRates.imageOutput;
 const bytes=Buffer.from(data.data[0]!.b64_json,'base64');if(bytes.length>15*1024*1024||!validSignature('image/png',bytes))throw new ProviderResultError('Provider returned an invalid image.',costMicros,data.usage);
 return {bytes,costMicros,usage:data.usage,model:c.imageModel};
}
