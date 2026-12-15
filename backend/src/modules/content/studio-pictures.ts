import type {MaskInput} from './studio-mask.js';
import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import type {PolicyRequest} from '../access/policy.js';
import {checkCarouselFit,collageSources,fillsSlide} from '../../../../shared/carousel-layout.mjs';
import {bleedThatFits,carouselImagePrompt} from './studio-carousel.js';
import {assertReferences,type AnyReference} from './studio-references.js';
import {imageHoldMicros,referenceImageLimit,type ImageOptions} from './studio-settings.js';
import type {Slide} from './studio.js';

const unique=(values:string[])=>values.length===new Set(values).size;
export const pictureSchema=z.object({
 mode:z.enum(['generate','edit','add','reference','mask']),
 slideIds:z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).min(1).max(10).refine(unique,'Choose each slide once.'),
 maskIds:z.array(z.string().regex(/^[0-9a-f]{24}$/)).min(1).max(10).optional(),
 referenceIds:z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(referenceImageLimit).refine(unique,'Choose each reference once.').default([]),
}).strict().refine(v=>v.mode==='mask'?v.maskIds?.length===v.slideIds.length:!v.maskIds,'Provide one selection per edited slide.').refine(v=>v.mode==='reference'?v.referenceIds.length>0:!v.referenceIds.length,'Choose a reference image in Reference mode.');
export type PictureRequest=z.infer<typeof pictureSchema>;
export type PictureStep={
 mask?:MaskInput; id:string; prompt:string; references:AnyReference[]; editing:boolean; holdMicros:number;
 layout?:Slide['layout']; boxed?:'copy'|'layout'; displaced:number;
};

export function pictureQuery(q:{maskIds?:string;pictureMode?:string;slideIds?:string;referenceIds?:string}){
 if(q.maskIds===undefined&&q.pictureMode===undefined&&q.slideIds===undefined&&q.referenceIds===undefined)return undefined;
 return pictureSchema.parse({...(q.maskIds!==undefined?{maskIds:q.maskIds.split(',')}:{}),mode:q.pictureMode,slideIds:q.slideIds?.split(','),referenceIds:q.referenceIds?.split(',')});
}

type PromptArgs=Parameters<typeof carouselImagePrompt>;
type Inputs={
 projectId:string; slides:Slide[]; picture:PictureRequest; style:PromptArgs[1]; preferences:PromptArgs[2];
 item:{title:string;brief:string;audience?:string}; imageOptions:ImageOptions;
 character:NonNullable<PromptArgs[3]>['character']; characterRefs:AnyReference[]; styleRefs:AnyReference[];
};
/** Only the saved slide can supply an edit's original. All extra references are project-scoped
 * storage IDs. A missing original or explicit reference must never turn into a paid text-only run. */
export async function planPictures(req:PolicyRequest,input:Inputs){
 const {projectId,slides,picture,style,preferences,item,imageOptions,character,characterRefs,styleRefs}=input;
 const explicit=picture.referenceIds.map(assetId=>({projectId,assetId}));
 // Deduplicate only inside this context check. Every provider boundary rebuilds
 // the context, so a revoked permission cannot be reused across calls.
 const checked=new Set<string>();
 const steps:PictureStep[]=[];
 for(const id of picture.slideIds){
  const index=slides.findIndex(s=>s.id===id),slide=slides[index];
  if(!slide||slide.locked||slide.type!=='image')throw AppError.conflict('Choose unlocked image slides only.');
  if(slide.layout==='collage'&&collageSources(slides,index).length>=2)throw AppError.conflict('A collage uses the other slides’ pictures. Leave it out of this request.');
  if(picture.mode==='mask'){
   const maskId=picture.maskIds![steps.length]!;
   if(!slide.assetId||maskId===slide.assetId||!slide.visualPrompt.trim()||character)throw AppError.badRequest('Select an original picture, an area and an edit prompt without a character.');
   const prompt=carouselImagePrompt(slide,undefined,undefined,{size:imageOptions.size,edit:true,masked:true});
   // The original is the sole image input. Budget for it and the alpha mask.
   steps.push({id,prompt,editing:true,mask:{sourceId:slide.assetId,maskId},references:[],holdMicros:imageHoldMicros(imageOptions,2),displaced:0});
   continue;
  }
  const editing=picture.mode==='edit'||(picture.mode==='add'&&!!slide.assetId);
  if(editing&&(!slide.assetId||!slide.visualPrompt.trim()))throw AppError.badRequest('Each edit needs an existing picture and instructions.');
  const original=editing?[{projectId,assetId:slide.assetId!}]:[];
  const required=[...characterRefs,...explicit,...original];
  if(required.length>referenceImageLimit)throw AppError.badRequest('The source, character and reference images exceed the limit of three. Use fewer references.');
  const styleInputs=styleRefs.filter(r=>!required.some(other=>other.assetId===r.assetId)).slice(0,referenceImageLimit-required.length);
  // Character first, then visual references. The original comes last and is labelled separately in the prompt.
  const references=[...characterRefs,...explicit,...styleInputs,...original];
  const unseen=references.filter(r=>!checked.has(r.assetId));
  if(unseen.length)await assertReferences(req,unseen,projectId);
  unseen.forEach(r=>checked.add(r.assetId));
  let layout:Slide['layout'],boxed:PictureStep['boxed'];
  if(!editing&&slide.layout!=='collage'){
   const drawn=checkCarouselFit({...slide,assetId:slide.assetId??'planned'} as never);
   if(!fillsSlide(slide.layout)||!drawn.valid||drawn.layout!==slide.layout){
    if(['list','compare','stat','testimonial'].includes(slide.layout??''))boxed='layout';
    else{
     const target=bleedThatFits(slide,style,slide.layout);
     if(!target)boxed='copy';else if(target!==slide.layout)layout=target;
    }
   }
  }
  const prompt=carouselImagePrompt(layout?{...slide,layout}:slide,style,preferences,{
   size:imageOptions.size,character,references:references.length-original.length,
   ...(editing?{edit:true}:{}),...(explicit.length?{visualReferences:explicit.length}:{}),
   context:{title:item.title.slice(0,200),brief:item.brief.slice(0,600),audience:(item.audience??'').slice(0,200),
    slide:index+1,of:slides.length,heading:slide.heading,body:slide.body}
  });
  steps.push({id,prompt,references,editing,layout,boxed,holdMicros:imageHoldMicros(imageOptions,references.length),displaced:styleRefs.length-styleInputs.length});
 }
 return steps;
}
