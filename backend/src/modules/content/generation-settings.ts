import {z} from 'zod';
import {defaultModels,resolveModel,type Provider} from './model-catalog.js';
const text=(max:number)=>z.string().trim().max(max);
const domains=z.array(z.string().trim().toLowerCase().regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/)).max(30);
export const editorialInput=z.object({audience:text(600).default('Indian founders, creators and technology professionals'),language:text(80).default('English'),locale:text(80).default('India'),tone:text(500).default('Calm, clear, useful; avoid hype'),pillars:z.array(text(100)).max(12).default(['AI','Technology']),exclusions:z.array(text(100)).max(30).default([]),cta:text(300).default('Invite a useful discussion'),hashtags:z.enum(['none','few','relevant']).default('few'),reelSeconds:z.number().int().min(10).max(180).default(45),carouselSlides:z.number().int().min(2).max(10).default(6),storyFrames:z.number().int().min(1).max(10).default(3),postWords:z.number().int().min(30).max(1500).default(150),alternatives:z.number().int().min(1).max(3).default(1),repeatDays:z.number().int().min(1).max(90).default(14)}).strict();
export const researchInput=z.object({mode:z.enum(['feeds','web']).default('web'),model:z.string().default('claude-haiku-5-5'),freshnessHours:z.number().int().min(6).max(168).default(72),maxSearches:z.number().int().min(1).max(5).default(3),maxSources:z.number().int().min(3).max(24).default(12),preferredDomains:domains.default([]),blockedDomains:domains.default([]),primarySources:z.boolean().default(true),crossCheck:z.boolean().default(true),includeRumours:z.boolean().default(false),focus:text(300).default('AI and technology developments relevant to India')}).strict();
export const generationInput=z.object({perRunUsd:z.number().min(0.1).max(100).default(5),dailyUsd:z.number().min(0.1).max(100).default(10),topicModel:z.string().max(100).optional(),scriptModel:z.string().max(100).optional(),effort:z.enum(['low','medium','high']).default('medium'),maxOutputTokens:z.number().int().min(1024).max(12000).default(6000),editorial:editorialInput.default({}),research:researchInput.default({}),learning:z.object({enabled:z.boolean().default(true),minimumSignals:z.number().int().min(3).max(20).default(3),maxExamples:z.number().int().min(1).max(10).default(5)}).strict().default({})}).strict();
export type Generation=z.infer<typeof generationInput>;
export function normalizeGeneration(input:{provider:Provider;generation?:unknown}) {
 const result=generationInput.parse(input.generation??{});
 const topicModel=result.topicModel??defaultModels[input.provider],scriptModel=result.scriptModel??defaultModels[input.provider];
 resolveModel(input.provider,topicModel);resolveModel(input.provider,scriptModel);resolveModel('anthropic',result.research.model);
 return {...result,topicModel,scriptModel};
}
export function editorialInstructions(settings:ReturnType<typeof normalizeGeneration>) {
 const e=settings.editorial;
 return `Audience: ${e.audience}\nLanguage: ${e.language}; locale: ${e.locale}\nTone: ${e.tone}\nPillars: ${e.pillars.join(', ')}\nExclude: ${e.exclusions.join(', ')}\nCTA: ${e.cta}\nHashtags: ${e.hashtags}\nReel: ${e.reelSeconds} seconds; carousel: ${e.carouselSlides} slides; story: ${e.storyFrames} frames; text post: ${e.postWords} words. Provide ${e.alternatives} hook alternatives. Never infer permission to approve or publish.`;
}
/** Said when a request could cost more than the project allows for one run. The editor offers a smaller run when it reads this. */
export const overRunLimit='This could cost more than the project allows for one AI run. Choose fewer pictures or a quick draft, or ask the project’s owner to raise the limit.';
