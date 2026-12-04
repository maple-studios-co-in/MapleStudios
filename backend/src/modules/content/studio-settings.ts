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
 * Budget hold for one illustration, in micro-dollars. Every request is one 1024x1024 image at low quality.
 * The largest prompt (16,000 bytes, at most one token per byte, $5 per million text input tokens) costs $0.08.
 * The remaining $0.22 covers 7,333 image output tokens at $30 per million. OpenAI publishes no per-image token
 * count for GPT-Image-2.5; for the previous model at this size it lists $0.006 at low quality and $0.211 at high,
 * so the hold is above a high-quality image although only low quality is requested. Rates read on 4 December 2026.
 * The charge recorded is always the provider's reported usage, whatever the hold.
 */
export const imageReservationMicros=300000;
export const studioSettingsInput=z.object({revision,imageEnabled:z.boolean(),imageModel:z.enum(imageModels),openaiKey:z.string().trim().min(20).max(512).optional(),clearKey:z.boolean().optional()}).strict();
export type StudioSettings={_id:string;revision:number;imageEnabled:boolean;imageModel:typeof imageModels[number];openaiKeyEnc?:string;updatedAt?:string;updatedBy?:string};
export const studioSettings=()=>db().collection<StudioSettings>('content_studio_settings');
export async function imageConfig(){return await studioSettings().findOne({_id:'company'})??{_id:'company',revision:0,imageEnabled:false,imageModel:imageModels[0]};}
export async function imageKey(){const config=await imageConfig();return config.openaiKeyEnc?decrypt(config.openaiKeyEnc):process.env.OPENAI_API_KEY;}
export async function ownerSettings(req:Request){await assertPermission(req,'generation','update');if(!await AdminUser.exists({_id:req.admin!.id,role:'owner',active:{$ne:false}}))throw AppError.forbidden('Only an owner can manage provider credentials.');}
export async function safeSettings(){const c=await imageConfig();return {revision:c.revision,imageEnabled:c.imageEnabled,imageModel:c.imageModel,openaiConfigured:!!(c.openaiKeyEnc||process.env.OPENAI_API_KEY),keySource:c.openaiKeyEnc?'settings':process.env.OPENAI_API_KEY?'server':'none',models:imageModels,imageReservationMicros,quality:'low',size:'1024x1024'};}
export async function updateStudioSettings(req:Request,value:unknown){await ownerSettings(req);const input=studioSettingsInput.parse(value);return withWrite(async()=>{const old=await imageConfig();if(input.revision!==old.revision)throw AppError.conflict('Settings changed. Reload first.');if(input.openaiKey&&input.clearKey)throw AppError.badRequest('Choose replace or clear key.');const openaiKeyEnc=input.clearKey?undefined:input.openaiKey?encrypt(input.openaiKey):old.openaiKeyEnc;if(input.imageEnabled&&!openaiKeyEnc&&!process.env.OPENAI_API_KEY)throw AppError.badRequest('Add an OpenAI key before enabling image generation.');const next:StudioSettings={_id:'company',revision:old.revision+1,imageEnabled:input.imageEnabled,imageModel:input.imageModel,...(openaiKeyEnc?{openaiKeyEnc}:{}),updatedAt:new Date().toISOString(),updatedBy:req.admin!.id};await ownerSettings(req);try{if(old.revision===0)await studioSettings().insertOne(next);else if(!(await studioSettings().replaceOne({_id:'company',revision:old.revision},next)).modifiedCount)throw AppError.conflict('Settings changed. Reload first.');}catch(e){if(e instanceof Error&&'code'in e&&e.code===11000)throw AppError.conflict('Settings changed. Reload first.');throw e;}return safeSettings();});}
