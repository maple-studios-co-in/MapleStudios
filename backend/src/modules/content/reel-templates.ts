import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {assertPermission,can,type PolicyRequest} from '../access/policy.js';
import {id,type channel as channelSchema} from './workflow.js';
import {accessContext} from './studio.js';
import {readReel,saveReel,saveReelTemplate,type ReelRecipe} from './reel.js';
import {reelScenesSchema,reelClipPlanSchema,clipPlanFor,type ReelScene,type ReelClipPlan} from './reel-schema.js';
import {resolveRunCharacter,realPersonPhrase} from './studio-characters.js';
import {addLibraryTake,hasLibraryTake,clipHash} from './reel-clips.js';
import {productOf,copyProductPhotos,copyProductClip,copyProductLogo} from './product-library.js';
import {geminiOmniFlash,videoClipsEnabled,videoClipsOff} from './video-provider.js';
import {uploadsEnabled,removeLocalAsset} from './assets.js';
import {db,withWrite} from './storage.js';
/**
 * Templates for a reel: a shot list a person fills a few blanks in.
 *
 * A template says which clips to generate (the shots: what each shows, how long it is, what moves, which reference
 * pictures travel with it, and whether a clip already in the product's library can stand in for it) and how the finished
 * video is cut from them (the cuts: which shot, from where to where, at what speed, what words are laid over it, and how
 * it joins). Two or three cuts come from one take, because a second of generated video costs the same whether one cut or
 * three use it.
 *
 * Applying a template fills the reel's storyboard and clip plan, and saves the cut list on the reel as a recipe. Nothing
 * is generated and nothing is paid for by applying one; the clips are estimated, confirmed and generated as any clips
 * are, and the edit is built from the recipe once their takes exist.
 *
 * The blanks are the product (from the project's library), the presenter (an approved character), the setting and the
 * wording. A product's name is only ever drawn by Maple as text; it is never part of what a video model is asked for,
 * because a model that is given a name tries to write it.
 *
 * The wording of the shots carries what the first videos made by hand taught: see the constants below.
 */
type Channel=z.infer<typeof channelSchema>;
const restoreBlocked=async()=>(await db().collection<{_id:string;lastBackup?:string}>('content_control').findOne({_id:'gate'}))?.lastBackup==='in_progress';
// ---- What went wrong in the first videos made by hand, and the words that fixed it.
/** People appeared in "black studio" product shots until the background was described as a void and people were ruled out by name. */
const VOID='Product photography on a seamless pure black background, an empty black void with nothing behind the subject: no people, no figures, no silhouettes, no room, no windows.';
/** A second, invented product appeared beside the real one. */
const ONE='Only one product in the frame: the product from the product reference pictures.';
/** The back of a phone was drawn on its screen side: the model invents a side it was not shown. Said for any product. */
const SIDES='Show only the sides of the product that its reference pictures show, and do not invent what any other side is. If the product has a screen, the screen shows a soft abstract glow and nothing readable.';
/** Text is laid over the video later, by Maple, so the shot leaves it room. */
const clear=(where:string)=>`Keep the ${where} of the frame clean and uncluttered, because text is laid over it later.`;
/** Hands were given faces and bodies unless the frame was said to hold hands only. */
const HANDS='Hands only: no face and no body in the frame.';
/** Another maker's logo appeared on a generated object, twice. The clip rules already forbid it; the look repeats it. */
const NO_MARKS='No other maker\'s logo, name or lettering on anything in the frame.';
export type TemplateSlot={key:string;label:string;max:number;example:string;use:'prompt'|'spoken'|'drawn';required:boolean};
type Shot={key:string;label:string;kind:'product'|'scenery'|'hands'|'presenter'|'talking'|'card';seconds:number;direction?:string;withoutPresenter?:string;motion?:string;reuse?:'product'|'scenery';steps?:{seconds:number;lines:string[]}[];text?:string};
type Cut={shot:string;from:number;to:number;speed?:number;text?:string;place?:'lower'|'upper'|'centre';join?:'cut'|'dissolve'};
export type ReelTemplate={id:string;version:number;name:string;description:string;look:string;presenter:'optional'|'required';sound:'track'|'talking';slots:TemplateSlot[];shots:Shot[];cuts:Cut[]};
const slot=(key:string,label:string,max:number,example:string,use:TemplateSlot['use'],required=true):TemplateSlot=>({key,label,max,example,use,required});
export const reelTemplates:ReelTemplate[]=[
 {id:'product-ad-fast-cuts',version:1,name:'Product ad, fast cuts to music',description:'About twenty seconds of quick cuts of one product, in a black studio and in a place of your choosing, cut to your own track, with a few short lines of text and an end card.',
  look:`Photographic, a cinematic product film: a 50 mm macro lens, shallow depth of field, fine film grain, hard specular highlights. ${NO_MARKS}`,presenter:'optional',sound:'track',
  slots:[slot('action','What someone does with it',160,'squeezes a little cream onto two fingertips','prompt'),slot('hook','Opening line',40,'Sunscreen you will want to wear','drawn'),slot('benefit1','First point',32,'No white cast','drawn'),slot('benefit2','Second point',32,'Light, never greasy','drawn'),slot('benefit3','Third point',32,'Made for our weather','drawn'),slot('closing','Closing line',40,'Out now','drawn'),slot('name','Name on the end card',40,'Plum Hybrid Sunscreen','drawn')],
  shots:[
   {key:'reveal',label:'A bar of light reveals the product',kind:'product',seconds:4,reuse:'product',direction:`${VOID} ${ONE} The product lies on a matte black surface. A narrow bar of warm light sweeps slowly across the darkness and reveals it from one end to the other. ${SIDES} ${clear('upper third')}`,motion:'A slow push-in while the bar of light travels across the product.'},
   {key:'detail',label:'A macro pass over a detail',kind:'product',seconds:4,reuse:'product',direction:`${VOID} ${ONE} Extreme macro: the camera glides slowly along one edge of the product and across its most distinctive detail, with a soft flare as it passes. ${SIDES} ${clear('lower third')}`,motion:'A slow glide along the product, very close.'},
   {key:'turn',label:'The product on a wet black surface',kind:'product',seconds:4,reuse:'product',direction:`${VOID} ${ONE} The product stands upright on a wet black surface that reflects it cleanly. A cool rim light and a warm key light slide across its finish. ${SIDES} ${clear('upper third')}`,motion:'The camera moves slowly around the product in a quarter circle.'},
   {key:'place',label:'The place, with nobody in it',kind:'scenery',seconds:3,reuse:'scenery',direction:`{setting}. A calm establishing shot of the place, with no people in it and no product. Natural light. ${clear('upper third')}`,motion:'A slow sideways drift.'},
   {key:'pickup',label:'A hand picks the product up',kind:'hands',seconds:4,direction:`{setting}. ${HANDS} An adult's hand reaches in and picks up the product from the product reference pictures, turning it slightly toward the camera. ${ONE} ${SIDES}`,motion:'A gentle handheld push-in on the hand and the product.'},
   {key:'use',label:'The product in use',kind:'hands',seconds:4,direction:`{setting}. ${HANDS} A close shot of an adult's hands with the product from the product reference pictures: {action}. ${ONE} ${SIDES}`,motion:'Close and steady, with a slight handheld movement.'},
   {key:'person',label:'Someone holds the product',kind:'presenter',seconds:4,direction:`{setting}. Medium shot of the presenter holding the product from the product reference pictures at chest height, glancing at it and then at the camera with a small smile. ${ONE} ${SIDES} ${clear('upper quarter')}`,
    withoutPresenter:`{setting}. ${HANDS} Two adult hands hold the product from the product reference pictures up in front of the place, steady, and turn it a little in the light. ${ONE} ${SIDES} ${clear('upper quarter')}`,motion:'A slow push-in.'},
   {key:'hero',label:'The product, still and centred',kind:'product',seconds:4,reuse:'product',direction:`${VOID} ${ONE} The product stands centred and upright, lit softly from above, perfectly still, while a slow breath of light passes across it. ${SIDES} ${clear('lower third')}`,motion:'Almost still: the faintest push-in.'},
   {key:'end',label:'End card',kind:'card',seconds:2,text:'name'}],
  cuts:[{shot:'reveal',from:0.4,to:2.0,text:'hook',place:'upper'},{shot:'detail',from:0.3,to:1.5},{shot:'place',from:0.2,to:1.4},{shot:'pickup',from:0.6,to:2.0},{shot:'turn',from:0.2,to:1.6,text:'benefit1',place:'upper'},{shot:'use',from:0.4,to:1.9},
   {shot:'detail',from:2.0,to:3.4,text:'benefit2',place:'lower'},{shot:'person',from:0.5,to:2.1},{shot:'reveal',from:2.2,to:3.6},{shot:'use',from:2.1,to:3.5},{shot:'turn',from:2.0,to:3.4,text:'benefit3',place:'upper'},{shot:'pickup',from:2.2,to:3.6},
   {shot:'person',from:2.3,to:3.7},{shot:'hero',from:0.5,to:3.3,text:'closing',place:'lower',join:'dissolve'},{shot:'end',from:0,to:2,join:'dissolve'}]},
 {id:'presenter-talks',version:1,name:'Presenter talks about the product',description:'A presenter speaks to the camera for about twenty-five seconds, holding the product, with three short cutaways while the voice carries on, and an end card.',
  look:`Photographic, a natural phone-camera selfie-video look at eye level: soft daylight, natural skin texture, gentle handheld movement. ${NO_MARKS}`,presenter:'required',sound:'talking',
  slots:[slot('action','What the presenter does with it',160,'dots a little cream on her cheek and blends it in','prompt'),slot('voice','The voice',200,'A warm, clear, friendly voice at a natural, unhurried pace','prompt',false),
   slot('opening','First line',110,'Sunscreen that feels heavy or leaves a white cast? Try this one.','spoken'),slot('what','What it is',130,'It is a light hybrid sunscreen with SPF fifty.','spoken'),slot('why','Why it is good',130,'It is hydrating, never greasy, and made for our weather.','spoken'),
   slot('how','How to use it',130,'Put it on your face and neck fifteen minutes before you step out.','spoken'),slot('close','Last line',110,'Sun protection you will actually want to wear.','spoken'),slot('name','Name on the end card',40,'Plum Hybrid Sunscreen','drawn')],
  shots:[
   {key:'talk',label:'The presenter speaks to the camera',kind:'talking',seconds:25,direction:`{setting}. Medium close-up of the presenter at eye level, speaking to the camera and holding the product from the product reference pictures in one hand beside the shoulder. ${ONE} ${SIDES}`,motion:'Gentle handheld movement; the presenter lifts the product a little on the first line.',steps:[{seconds:15,lines:['opening','what','why']},{seconds:10,lines:['how','close']}]},
   {key:'hands',label:'Hands with the product',kind:'hands',seconds:4,direction:`{setting}. ${HANDS} A close shot of an adult's hands with the product from the product reference pictures, held so its front is seen. Soft natural light and a pale, uncluttered background. ${ONE} ${SIDES}`,motion:'Close and steady.'},
   {key:'using',label:'The presenter uses the product',kind:'presenter',seconds:5,direction:`{setting}. A close shot of the presenter with the product from the product reference pictures: {action}. ${ONE} ${SIDES}`,motion:'A slight handheld movement.'},
   {key:'still',label:'The product in the place',kind:'product',seconds:4,reuse:'product',direction:`{setting}. No people. The product from the product reference pictures stands on a surface in the place, in soft natural light. ${ONE} ${SIDES} ${clear('lower third')}`,motion:'A slow push-in.'},
   {key:'end',label:'End card',kind:'card',seconds:2,text:'name'}],
  // The talking take's sound runs under the whole video, so its own cuts start where the video has got to: the lips stay with the voice.
  cuts:[{shot:'talk',from:0,to:5.5},{shot:'hands',from:0.5,to:2.5},{shot:'talk',from:7.5,to:13},{shot:'using',from:0.5,to:3.5},{shot:'talk',from:16,to:20.5},{shot:'still',from:0.5,to:2.5},{shot:'talk',from:22.5,to:25},{shot:'end',from:0,to:2,join:'dissolve'}]},
];
export const reelTemplate=(templateId:string)=>reelTemplates.find(template=>template.id===templateId);
/**
 * The ID of a template's scene in a reel: the shot, and the product the reel was started for. A reel started again for
 * another product therefore has scenes of its own, and the first product's takes and choices do not show as theirs.
 */
const sceneIdFor=(productId:string)=>(key:string)=>'t-'+key+'-'+productId.slice(-6);
const libraryKey=(template:Pick<ReelTemplate,'id'>,shot:Pick<Shot,'key'>)=>template.id+':'+shot.key;
/** How many seconds a template asks to be generated, and what that is expected to cost at the provider's published rate. */
const shotCost=(shot:Shot)=>{
 if(shot.kind==='card')return {seconds:0,estimateMicros:0};
 const steps=shot.steps??[{seconds:shot.seconds}];let total=0,history=0,seconds=0,micros=0;
 steps.forEach((step,index)=>{const earlier=total;total+=step.seconds;if(index>0)history+=earlier;seconds+=step.seconds;micros+=geminiOmniFlash.estimateMicros({seconds:step.seconds,images:0,historySeconds:index>0?history:0});});
 return {seconds,estimateMicros:micros};
};
export function templateCost(template:ReelTemplate){
 return template.shots.map(shotCost).reduce((sum,one)=>({seconds:sum.seconds+one.seconds,estimateMicros:sum.estimateMicros+one.estimateMicros}),{seconds:0,estimateMicros:0});
}
const templateWire=(template:ReelTemplate)=>{
 const cost=templateCost(template),length=template.cuts.reduce((sum,cut)=>sum+(cut.to-cut.from)/(cut.speed??1),0)-template.cuts.filter(cut=>cut.join==='dissolve').length*0.4;
 return {id:template.id,version:template.version,name:template.name,description:template.description,presenter:template.presenter,sound:template.sound,slots:template.slots,
  shots:template.shots.map(shot=>({key:shot.key,label:shot.label,kind:shot.kind,seconds:shot.seconds,estimateMicros:shotCost(shot).estimateMicros,cuts:template.cuts.filter(cut=>cut.shot===shot.key).length,...(shot.reuse?{reuse:shot.reuse}:{})})),
  cuts:template.cuts.length,lengthSeconds:Math.round(length*10)/10,generatedSeconds:cost.seconds,estimateMicros:cost.estimateMicros,rate:{perSecondUsd:geminiOmniFlash.rates.perSecondUsd,readOn:geminiOmniFlash.rates.readOn}};
};
/** The templates there are, for anyone who can read the project's content. */
export async function listReelTemplates(req:PolicyRequest,projectId:string){
 await assertPermission(req,'content','read',{projectId:id.parse(projectId)});
 // A template exists to plan clips. Where clips are switched off, none is offered.
 return {enabled:videoClipsEnabled(),templates:videoClipsEnabled()?reelTemplates.map(templateWire):[]};
}
const words=(max:number)=>z.string().max(max).refine(value=>!/[\p{Cc}{}]/u.test(value),'Text has no line breaks, control characters or braces.');
const applyInput=z.object({revision:z.number().int().min(0),templateId:z.string().max(80),productId:id,characterId:id.optional(),setting:words(200),wording:z.record(z.string().regex(/^[a-z0-9]{1,24}$/),z.string().max(400)),confirmed:z.unknown().optional()}).strict();
/**
 * What a template makes of a reel for one set of blanks: the storyboard, the clip plan and the recipe. Nothing is read or
 * written here; the blanks are checked and filled in.
 */
export function fillTemplate(template:ReelTemplate,blanks:{setting:string;wording:Record<string,string>;presenter:boolean;productId:string}){
 const sceneId=sceneIdFor(id.parse(blanks.productId));
 const wording:Record<string,string>={};
 for(const one of template.slots){
  const value=(blanks.wording[one.key]??'').replace(/\s+/g,' ').trim(),parsed=words(one.max).safeParse(value);
  if(!parsed.success)throw AppError.badRequest(`“${one.label}” is up to ${one.max} characters, with no line breaks or braces.`);
  if(one.required&&!value)throw AppError.badRequest(`Fill in “${one.label}”.`);
  if(value)wording[one.key]=value;
 }
 const setting=blanks.setting.replace(/\s+/g,' ').trim().replace(/[.\s]+$/,'');
 if(!setting)throw AppError.badRequest('Say where the video is set.');
 if(template.presenter==='required'&&!blanks.presenter)throw AppError.badRequest('This template needs a presenter. Choose an approved character.');
 // Whatever a model will be asked for, or asked to say, may not name or describe a real person. The words Maple draws are not sent to a model.
 // The words Maple draws are held to it too: they are written into the storyboard, which other parts of Maple read.
 for(const [label,text] of [['The setting',setting],...template.slots.map(one=>[`“${one.label}”`,wording[one.key]??''])] as [string,string][]){const hit=text?realPersonPhrase(text):null;if(hit)throw AppError.badRequest(`${label} may not name or describe a real person or an existing character. Remove “${hit.slice(0,60)}”.`);}
 // What a person typed is put in as it is: a replacement given as text would read `$&` and its kin as instructions.
 const fill=(text:string)=>text.replaceAll('{setting}',()=>setting).replaceAll('{action}',()=>wording.action??'');
 const scenes:ReelScene[]=[],plan:ReelClipPlan={look:template.look,scenes:[]};
 for(const shot of template.shots){
  const cuts=template.cuts.filter(cut=>cut.shot===shot.key),texts=[...cuts.map(cut=>cut.text),shot.text].filter((key):key is string=>!!key).map(key=>wording[key]??'').filter(Boolean);
  const lines=(shot.steps??[]).flatMap(step=>step.lines.map(key=>wording[key]??'').filter(Boolean));
  // A card's words are in the cut list, where Maple draws them, and not in the storyboard: a storyboard's on-screen text is
  // sent to the image model as scene data when stills are generated, and the product's name is never sent to a model.
  scenes.push({id:sceneId(shot.key),durationMs:Math.min(30000,Math.max(500,shot.seconds*1000)),onScreenText:shot.kind==='card'?'':texts.join(' / ').slice(0,240),narration:lines.join(' ').slice(0,2000),
   visualDirection:shot.kind==='card'?'A card drawn by Maple, not generated: the text set large on a plain dark ground.':fill(!blanks.presenter&&shot.withoutPresenter?shot.withoutPresenter:shot.direction??'')});
  if(shot.kind==='card')plan.scenes.push({sceneId:sceneId(shot.key),kind:'none'});
  else if(shot.steps)plan.scenes.push({sceneId:sceneId(shot.key),kind:'talking',...(shot.motion?{motion:shot.motion}:{}),voice:wording.voice||'A warm, clear, friendly voice at a natural, unhurried pace.',steps:shot.steps.map(step=>({seconds:step.seconds,lines:step.lines.map(key=>wording[key]??'').filter(Boolean)}))});
  else plan.scenes.push({sceneId:sceneId(shot.key),kind:'silent',seconds:shot.seconds,...(shot.motion?{motion:shot.motion}:{})});
 }
 const cuts:ReelRecipe['cuts']=template.cuts.map(cut=>{const shot=template.shots.find(one=>one.key===cut.shot)!,text=cut.text?wording[cut.text]:shot.kind==='card'&&shot.text?wording[shot.text]:undefined;
  return {sceneId:sceneId(shot.key),kind:shot.kind==='card'?'card' as const:'take' as const,fromMs:Math.round(cut.from*1000),toMs:Math.round(cut.to*1000),speed:cut.speed??1,...(text?{text,place:cut.place??'lower'}:{}),join:cut.join??'cut',...(cut.join==='dissolve'?{joinMs:400}:{})};});
 const talking=template.shots.find(shot=>shot.kind==='talking');
 return {scenes:reelScenesSchema.parse(scenes),plan:reelClipPlanSchema.parse(plan),setting,wording,cuts,sound:template.sound,...(talking?{talkingSceneId:sceneId(talking.key)}:{}),sceneId};
}
/**
 * Starts a reel from a template. It replaces the reel's storyboard and clip plan, which is why it needs a confirmation.
 * The product's photos are copied into the item so they can travel with the clips, and every shot the product's library
 * already holds a clip for is filled from the library, so it is not generated again. Nothing is generated or paid for here.
 */
export async function applyReelTemplate(req:PolicyRequest,projectId:string,itemId:string,channel:Channel,value:unknown){
 const input=applyInput.parse(value),template=reelTemplate(input.templateId);
 if(!videoClipsEnabled())throw AppError.conflict(videoClipsOff);
 if(!template)throw AppError.badRequest('Choose one of the templates.');
 if(input.confirmed!==true)throw AppError.badRequest('Confirm that the template may replace this reel\'s storyboard and clip plan.');
 const item=await readReel(req,projectId,itemId,channel,'update');
 await assertPermission(req,'content','upload',accessContext(item,req.admin!.id));
 if(!uploadsEnabled())throw AppError.unavailable('Private media recovery must be ready first.');
 if(item.revision!==input.revision)throw AppError.conflict('This creative changed. Reload before starting from a template.');
 await assertPermission(req,'content','read',{projectId});
 const product=await productOf(projectId,input.productId);
 if(!product.photos.length)throw AppError.conflict('Add at least one photo of this product to the library first: the clips are made to match it.');
 // A presenter is an approved character of this project, and only that: no photo becomes a presenter here.
 const character=input.characterId?await resolveRunCharacter(req,projectId,input.characterId):undefined;
 const filled=fillTemplate(template,{setting:input.setting,wording:input.wording,presenter:!!character,productId:product._id}),sceneId=filled.sceneId;
 // Everything that is written is written under the gate, so a backup never sees a copy half made, and nothing is copied
 // while a backup or a restore has writes paused. The storyboard is saved first: a save that is refused copies nothing.
 // A copy made for a step that then fails is taken away again, so a retry does not leave files behind on the quota.
 return withWrite(async()=>{
  if(await restoreBlocked())throw AppError.unavailable('Content writes are paused by a backup or restore. Start from the template again shortly.');
  const recheck=async()=>{await readReel(req,projectId,itemId,channel,'update');},pending=new Set<string>();
  try{
   const saved=await saveReel(req,projectId,itemId,channel,input.revision,{scenes:filled.scenes});
   const productAssetIds=await copyProductPhotos(projectId,product,itemId,recheck,3,copy=>pending.add(copy)),logo=await copyProductLogo(projectId,product,itemId,recheck);
   if(logo)pending.add(logo.assetId);
   const recipe:ReelRecipe={id:template.id,name:template.name,version:template.version,productId:product._id,productName:product.name,...(character?{characterId:character.id}:{}),setting:filled.setting,wording:filled.wording,productAssetIds,...(logo?{logo}:{}),shots:template.shots.map(shot=>({sceneId:sceneId(shot.key),label:shot.label,...(shot.kind==='scenery'?{product:false as const}:{})})),reuse:template.shots.filter(shot=>shot.reuse).map(shot=>({sceneId:sceneId(shot.key),shot:shot.reuse!,label:shot.label,key:libraryKey(template,shot)})),cuts:filled.cuts,sound:filled.sound,...(filled.talkingSceneId?{talkingSceneId:filled.talkingSceneId}:{}),appliedBy:req.admin!.id,appliedAt:new Date().toISOString()};
   const wire=await saveReelTemplate(req,projectId,itemId,channel,saved.reel.revision,filled.plan,recipe);
   // The recipe names the photos and the logo now: they are the reel's.
   pending.clear();
   // Shots the library already holds a clip for are filled from it: the newest clip kept for this template's shot.
   const reel=(await readReel(req,projectId,itemId,channel)).reels![channel]!,reused:string[]=[];
   for(const shot of template.shots.filter(one=>one.reuse)){
    // A clip fills a shot only if it was made for exactly this shot: kept for this template's shot, from a take whose
    // scene, plan and look were what this reel's are now. A scenery clip kept for another setting, or a clip kept before
    // the template's wording changed, is not this shot and is left in the library.
    const scene=reel.scenes.find(one=>one.id===sceneId(shot.key))!,hash=clipHash(scene,clipPlanFor(scene,reel.clipPlan),reel.clipPlan?.look);
    const clip=[...product.clips].reverse().find(one=>one.key===libraryKey(template,shot)&&one.clipHash===hash);if(!clip)continue;
    // A reel started again from the same template already has this clip as a take: it is not copied a second time.
    if(await hasLibraryTake(projectId,itemId,channel,scene.id,clip.id)){reused.push(shot.key);continue;}
    const copy=await copyProductClip(projectId,product,clip,itemId,recheck);if(!copy)continue;
    pending.add(copy.id);
    await addLibraryTake(projectId,itemId,channel,reel,sceneId(shot.key),{assetId:copy.id,seconds:clip.seconds,video:clip.video,productId:product._id,clipId:clip.id},req.admin!.id);
    pending.delete(copy.id);
    reused.push(shot.key);
   }
   const cost=templateCost(template),saving=template.shots.filter(shot=>reused.includes(shot.key)).reduce((sum,shot)=>sum+shot.seconds,0);
   // The reel as any write to it answers, and beside it what the template did.
   return {...wire,applied:{template:{id:template.id,name:template.name},scenes:filled.scenes.length,productAssetIds,reused,toGenerate:{shots:template.shots.filter(shot=>shot.kind!=='card'&&!reused.includes(shot.key)).length,seconds:cost.seconds-saving},mayGenerate:await can(req,'generation','run',{projectId})}};
  }catch(error){
   for(const assetId of pending)await removeLocalAsset(projectId,itemId,assetId).catch(()=>{});
   throw error;
  }
 });
}
