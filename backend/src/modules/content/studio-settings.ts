import {z} from 'zod';
import type {Request} from 'express';
import {AppError} from '../../lib/AppError.js';
import {encrypt,decrypt} from '../../lib/crypto.js';
import {AdminUser} from '../auth/admin.model.js';
import {assertPermission} from '../access/policy.js';
import {db,withWrite} from './storage.js';
import {revision} from './workflow.js';
export const imageModels=['gpt-image-2.5-flare','gpt-image-2.5-sunburst'] as const;
export const imagePromptLimit=16000;
/**
 * What an image request may ask for. Read from OpenAI's image API reference, image-generation guide and pricing page on
 * 6 December 2026 (developers.openai.com/api/reference/resources/images, /api/docs/guides/image-generation, /api/docs/pricing):
 * both configured models accept `size` 1024x1024, 1024x1536 and 1536x1024 (and other sizes Maple does not request), `quality`
 * low, medium and high (and xhigh, max and auto, which Maple never requests), `n` and `output_format`; prompts may be up to
 * 32,000 characters; POST /v1/images/edits accepts up to 16 PNG, JPEG or WebP input images as multipart `image[]` fields.
 */
export const imageSizes={square:'1024x1024',portrait:'1024x1536'} as const;
export const imageQualities=['low','medium','high'] as const;
export type ImageSize=keyof typeof imageSizes;
export type ImageQuality=typeof imageQualities[number];
export const imageOptionsSchema=z.object({size:z.enum(['square','portrait']).default('square'),quality:z.enum(imageQualities).default('low')}).strict();
export type ImageOptions=z.infer<typeof imageOptionsSchema>;
export const defaultImageOptions:ImageOptions={size:'square',quality:'low'};
/**
 * `complexity` is not sent. The reference lists it for both image endpoints ("computation spent planning the image,
 * independently of rendering quality", low, medium or high, the model's default when omitted, no separate fee), and the guide
 * describes it under GPT-Image-2.6 only. Maple used to pin it to medium. On 8 December 2026 a live request showed that
 * gpt-image-2.5-flare refuses it: HTTP 400, `invalid_value`, parameter `complexity`, "Complexity 'medium' is not supported for
 * this image model", nothing charged. Without the field the same request was accepted. gpt-image-2.5-sunburst has not been
 * tried. If a model that takes the field is added to `imageModels`, send it for that model only and check a live request.
 */
/**
 * How long Maple waits for one image. The guide says "complex prompts may take up to 2 minutes to process" and gives no figure
 * by quality or for requests with input images. Three minutes covers the stated case; high quality and any request carrying
 * reference images get five, because a timeout leaves the run's whole hold retained as uncertain.
 */
export const imageTimeoutMs=(options:{quality:ImageQuality},references:number)=>options.quality==='high'||references>0?300000:180000;
/** Micro-dollars per token, both models, standard processing. Read from OpenAI's pricing page on 6 December 2026. */
export const imageRates={textInput:5,imageInput:8,imageOutput:30} as const;
/**
 * Budget holds, in micro-dollars. Every request is one image. Rates and figures read on 6 December 2026.
 *
 * Prompt: the largest prompt (16,000 bytes, at most one token per byte, $5 per million text input tokens) costs $0.08.
 *
 * Image: OpenAI publishes no per-image token count or price for GPT-Image-2.5. The figures it does publish are for
 * earlier models: per image, square / portrait, $0.006 / $0.005 at low, $0.053 / $0.041 at medium and $0.211 / $0.165 at
 * high for gpt-image-2, and 272 / 408, 1,056 / 1,584 and 4,160 / 6,240 output tokens for the models before it (at $30 per
 * million that is at most $0.012, $0.048 and $0.187 for portrait). Each hold is a bound chosen above those figures:
 *   square low     7,333 tokens  $0.22   above the highest published high-quality price at this size ($0.211); unchanged
 *   square medium 11,000 tokens  $0.33   one and a half times the low hold, six times the published medium price
 *   square high   14,667 tokens  $0.44   twice the low hold, twice the published high price
 *   portrait      one and a half times the square figure for the same quality (11,000, 16,500 and 22,000 tokens:
 *                 $0.33, $0.495 and $0.66), because a 1024x1536 image has one and a half times the pixels; that is
 *                 at least three and a half times the highest published portrait price for the same quality.
 *
 * Reference image: OpenAI publishes no token count for an input image on these models, and no pixel limits for one. The last
 * published rule (GPT Image 1 at high fidelity) gives at most 65 + 129 per tile + 6,240, about 6,700 tokens for the shapes
 * Maple accepts (see referenceImageBounds). The allowance assumed per reference is 10,000 image input tokens at $8 per
 * million: $0.08.
 *
 * The charge recorded is always the provider's reported usage, whatever the hold.
 */
export const imagePromptHoldMicros=80000;
const imageOutputHoldMicros:Record<ImageSize,Record<ImageQuality,number>>={square:{low:220000,medium:330000,high:440000},portrait:{low:330000,medium:495000,high:660000}};
export const referenceImageHoldMicros=80000;
export const referenceImageLimit=3;
/** What Maple accepts as a reference image: PNG, JPEG or WebP, at most 4 MiB, 64 to 4,096 pixels on each side, no more than three times as long as it is wide. */
/** A character's reference image is one Maple generated itself, at 1024×1024 or 1024×1536. As an 8-bit PNG that cannot exceed about 6 MiB, so 8 MiB admits every candidate a sheet can store. */
export const referenceImageBounds={bytes:4*1024*1024,generatedBytes:8*1024*1024,minSide:64,maxSide:4096,maxRatio:3} as const;
export function imageHoldMicros(options:ImageOptions=defaultImageOptions,references=0){
 if(!Number.isInteger(references)||references<0||references>referenceImageLimit)throw AppError.badRequest(`Use at most ${referenceImageLimit} reference images.`);
 return imagePromptHoldMicros+imageOutputHoldMicros[options.size][options.quality]+references*referenceImageHoldMicros;
}
/** The hold for today's default request: one 1024x1024 low-quality image from a text prompt. */
export const imageReservationMicros=imageHoldMicros();
/** Every size and quality with its hold, for settings and estimates. */
export const imageHoldTable=()=>(Object.keys(imageSizes) as ImageSize[]).flatMap(size=>imageQualities.map(quality=>({size,quality,pixels:imageSizes[size],holdMicros:imageHoldMicros({size,quality})})));
export const studioSettingsInput=z.object({revision,imageEnabled:z.boolean(),imageModel:z.enum(imageModels),openaiKey:z.string().trim().min(20).max(512).optional(),clearKey:z.boolean().optional()}).strict();
export type StudioSettings={_id:string;revision:number;imageEnabled:boolean;imageModel:typeof imageModels[number];openaiKeyEnc?:string;updatedAt?:string;updatedBy?:string};
export const studioSettings=()=>db().collection<StudioSettings>('content_studio_settings');
export async function imageConfig(){return await studioSettings().findOne({_id:'company'})??{_id:'company',revision:0,imageEnabled:false,imageModel:imageModels[0]};}
export async function imageKey(){const config=await imageConfig();return config.openaiKeyEnc?decrypt(config.openaiKeyEnc):process.env.OPENAI_API_KEY;}
export async function ownerSettings(req:Request){await assertPermission(req,'generation','update');if(!await AdminUser.exists({_id:req.admin!.id,role:'owner',active:{$ne:false}}))throw AppError.forbidden('Only an owner can manage provider credentials.');}
export async function safeSettings(){const c=await imageConfig();return {revision:c.revision,imageEnabled:c.imageEnabled,imageModel:c.imageModel,openaiConfigured:!!(c.openaiKeyEnc||process.env.OPENAI_API_KEY),keySource:c.openaiKeyEnc?'settings':process.env.OPENAI_API_KEY?'server':'none',models:imageModels,imageReservationMicros,quality:'low',size:'1024x1024',imageOptions:{default:defaultImageOptions,choices:imageHoldTable(),referenceHoldMicros:referenceImageHoldMicros,referenceLimit:referenceImageLimit}};}
export async function updateStudioSettings(req:Request,value:unknown){await ownerSettings(req);const input=studioSettingsInput.parse(value);return withWrite(async()=>{const old=await imageConfig();if(input.revision!==old.revision)throw AppError.conflict('Settings changed. Reload first.');if(input.openaiKey&&input.clearKey)throw AppError.badRequest('Choose replace or clear key.');const openaiKeyEnc=input.clearKey?undefined:input.openaiKey?encrypt(input.openaiKey):old.openaiKeyEnc;if(input.imageEnabled&&!openaiKeyEnc&&!process.env.OPENAI_API_KEY)throw AppError.badRequest('Add an OpenAI key before enabling image generation.');const next:StudioSettings={_id:'company',revision:old.revision+1,imageEnabled:input.imageEnabled,imageModel:input.imageModel,...(openaiKeyEnc?{openaiKeyEnc}:{}),updatedAt:new Date().toISOString(),updatedBy:req.admin!.id};await ownerSettings(req);try{if(old.revision===0)await studioSettings().insertOne(next);else if(!(await studioSettings().replaceOne({_id:'company',revision:old.revision},next)).modifiedCount)throw AppError.conflict('Settings changed. Reload first.');}catch(e){if(e instanceof Error&&'code'in e&&e.code===11000)throw AppError.conflict('Settings changed. Reload first.');throw e;}return safeSettings();});}
/** Said when no image service is connected or it is switched off. The editor then offers a run without pictures. */
export const noImageService='AI pictures are not switched on here. Use your own pictures, or ask an owner to connect the image service in Settings.';
