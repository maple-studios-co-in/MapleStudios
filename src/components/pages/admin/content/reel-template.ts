/** Shapes and pure rules for starting a reel from a template and for the product library. The server decides; this says it in words. */
import type {EditCut,EditSound,EditTake,OverlayPlace} from './reel-edit';
export type TemplateSlot={key:string;label:string;max:number;example:string;use:'prompt'|'spoken'|'drawn';required:boolean};
export type TemplateShot={key:string;label:string;kind:'product'|'scenery'|'hands'|'presenter'|'talking'|'card';seconds:number;estimateMicros:number;cuts:number;reuse?:'product'|'scenery'};
export type Template={id:string;version:number;name:string;description:string;presenter:'optional'|'required';sound:'track'|'talking';slots:TemplateSlot[];shots:TemplateShot[];cuts:number;lengthSeconds:number;generatedSeconds:number;estimateMicros:number;rate:{perSecondUsd:number;readOn:string}};
export type ProductFile={assetId:string;mime:string;size:number};
export type ProductClip={id:string;assetId:string;size:number;shot:'product'|'scenery'|'other';label:string;key?:string;seconds:number;durationMs:number;audio:boolean;addedAt:string};
export type Product={id:string;name:string;revision:number;photos:ProductFile[];logo?:ProductFile;clips:ProductClip[];updatedAt:string};
export type ProductsView={products:Product[];limits:{photos:number;clips:number;name:number;label:number};capabilities:{manage:boolean;/** May keep a new photo, logo or clip: that stores a file. */add?:boolean;/** May fetch the library's files. */download?:boolean}};
/** The template a reel was last started from, with the blanks as they were filled. */
export type AppliedTemplate={id:string;name:string;productId:string;productName:string;characterId?:string;setting:string;wording:Record<string,string>;appliedAt:string};
/** What the server says a template did to a reel. */
export type TemplateResult={template:{id:string;name:string};scenes:number;productAssetIds:string[];reused:string[];toGenerate:{shots:number;seconds:number};mayGenerate:boolean};
/** The cut list a template left on the reel: which shot each cut is from, where, and what is drawn over it. */
export type Recipe={id:string;name:string;productName:string;logo?:{assetId:string;mime:string;size:number};shots?:{sceneId:string;label:string}[];cuts:{sceneId:string;kind:'take'|'card';fromMs:number;toMs:number;speed:number;text?:string;place?:OverlayPlace;join:'cut'|'dissolve';joinMs?:number}[];sound:'track'|'talking'|'none';talkingSceneId?:string};
const plural=(count:number,word:string)=>`${count} ${word}${count===1?'':'s'}`;
const money=(micros:number)=>micros<=0?'$0.00':micros<10000?'under $0.01':'$'+(micros/1000000).toFixed(2);
const quoted=(labels:string[])=>labels.map(label=>`“${label}”`).join(labels.length===2?' and ':', ');
/** The name a library clip is kept under so the same template can offer it again: the template and the shot. */
export const libraryKey=(templateId:string,sceneId:string)=>`${templateId}:${sceneId.replace(/^t-/,'')}`;
/** What a product's library holds, in a few words. */
export function productLine(product:Pick<Product,'photos'|'logo'|'clips'>):string{
 return [plural(product.photos.length,'photo'),product.logo?'a logo':'no logo',plural(product.clips.length,'clip')].join(', ');
}
/**
 * What a template asks for and what it is expected to cost, for one product: the shots the product's library already
 * holds a clip for are not generated again, so they are left out of the count and the cost.
 */
export function templateCost(template:Template,product?:Pick<Product,'clips'>){
 const generated=template.shots.filter(shot=>shot.kind!=='card'),held=new Set((product?.clips??[]).map(clip=>clip.key));
 const reused=generated.filter(shot=>shot.reuse&&held.has(`${template.id}:${shot.key}`)),left=generated.filter(shot=>!reused.includes(shot));
 return {shots:left.length,seconds:left.reduce((sum,shot)=>sum+shot.seconds,0),estimateMicros:left.reduce((sum,shot)=>sum+shot.estimateMicros,0),reused:reused.map(shot=>shot.label)};
}
/** One or two lines on what a template makes and what it is expected to cost. The clips are priced again, exactly, before anything is sent. */
export function templateLines(template:Template,product?:Pick<Product,'clips'>):string[]{
 const cost=templateCost(template,product);
 return [
  `The finished video is about ${Math.round(template.lengthSeconds)} seconds in ${plural(template.cuts,'cut')}, cut from ${plural(template.shots.filter(shot=>shot.kind!=='card').length,'clip')}: a clip is cut from more than once where it can be, so fewer seconds are paid for.`,
  `${plural(cost.shots,'clip')} and ${cost.seconds} seconds of video would be generated: about ${money(cost.estimateMicros)} on your own Google account, at about $${template.rate.perSecondUsd.toFixed(2)} a second. This is not charged by starting from the template; the exact cost is shown again before any clip is made.`,
  ...(cost.reused.length?[`Not generated again, because this product's library already holds a clip: ${quoted(cost.reused)}.`]:[]),
  template.sound==='track'?'It is cut to a sound track you add yourself in the edit.':'Its sound is the presenter’s own voice, which carries on under the cutaways.'];
}
/** What a blank is used for, so a person knows who will read the words. */
export const slotHint=(slot:Pick<TemplateSlot,'use'>)=>slot.use==='drawn'?'Drawn by Maple as text, exactly as written':slot.use==='spoken'?'Spoken by the presenter':'Part of what the clip is asked to show';
export type Blanks={productId:string;characterId:string;setting:string;wording:Record<string,string>};
const clean=(value:string)=>value.replace(/\s+/g,' ').trim();
/** What is still wrong with the blanks, in words, or nothing. The server checks again, and also refuses a real person's name. */
export function blankProblems(template:Template,blanks:Blanks,product:Pick<Product,'photos'>|undefined):string[]{
 const problems:string[]=[];
 if(!product)problems.push('Choose the product.');
 else if(!product.photos.length)problems.push('Add at least one photo of this product to the library: the clips are made to match it.');
 if(template.presenter==='required'&&!blanks.characterId)problems.push('This template needs a presenter. Choose an approved character.');
 if(!clean(blanks.setting).replace(/[.\s]+$/,''))problems.push('Say where the video is set.');
 else if(blanks.setting.length>200||/[{}]/.test(blanks.setting))problems.push('The setting is up to 200 characters, with no braces.');
 for(const slot of template.slots){
  const value=clean(blanks.wording[slot.key]??'');
  if(!value){if(slot.required)problems.push(`Fill in “${slot.label}”.`);continue;}
  if(value.length>slot.max||/[{}]/.test(value))problems.push(`“${slot.label}” is up to ${slot.max} characters, with no braces.`);
 }
 return problems;
}
/** The request that starts a reel from a template. Empty blanks are left out; the confirmation is the person's own click. */
export function applyBody(template:Template,blanks:Blanks,revision:number){
 const wording:Record<string,string>={};
 for(const slot of template.slots){const value=clean(blanks.wording[slot.key]??'');if(value)wording[slot.key]=value;}
 return {revision,templateId:template.id,productId:blanks.productId,...(blanks.characterId?{characterId:blanks.characterId}:{}),setting:clean(blanks.setting),wording,confirmed:true};
}
/** What starting from the template did, in a sentence or two. */
export function appliedLine(result:TemplateResult):string{
 return [`The storyboard, the clip plan and the cut list were filled from “${result.template.name}”.`,
  result.reused.length?`${plural(result.reused.length,'shot')} came from the product’s library and ${result.reused.length===1?'is':'are'} not generated again.`:'',
  result.toGenerate.shots?`${plural(result.toGenerate.shots,'clip')} (${result.toGenerate.seconds} seconds) are left to generate under Clips, where the cost is shown first.`:'Every shot already has a clip.'].filter(Boolean).join(' ');
}
export type RecipeItem={kind:'take';cut:EditCut;text?:string;place?:OverlayPlace}|{kind:'card';id:string;text:string;ms:number;join:'cut'|'dissolve';joinMs?:number};
/**
 * The edit a template's cut list makes of the takes chosen so far. A cut whose shot has no chosen take is left out and its
 * shot is named. Each cut is kept inside its take. Where the sound is a talking take, that take's cuts start where the
 * video has got to, whatever was left out before them, so the lips stay with the voice running under the whole video.
 * Text is not drawn here: each item says what is to be drawn over it, and a card says its words.
 */
export function editFromRecipe(recipe:Recipe,takes:EditTake[],newId:()=>string,limits:{cutMinSeconds:number},dissolve=true){
 const chosen=new Map(takes.filter(take=>take.chosen).map(take=>[take.sceneId,take])),items:RecipeItem[]=[],missing:string[]=[];
 const talking=recipe.sound==='talking'&&recipe.talkingSceneId?chosen.get(recipe.talkingSceneId):undefined,voice=talking?.audio?talking:undefined;
 let at=0;
 for(const cut of recipe.cuts){
  const join=items.length&&dissolve?cut.join:'cut',joinMs=join==='dissolve'?cut.joinMs??500:0,part=join==='dissolve'?{joinMs}:{};
  if(cut.kind==='card'){
   if(!cut.text)continue;
   const ms=cut.toMs-cut.fromMs;items.push({kind:'card',id:newId(),text:cut.text,ms,join,...part});at+=ms-joinMs;continue;
  }
  const take=chosen.get(cut.sceneId);
  if(!take){if(!missing.includes(cut.sceneId))missing.push(cut.sceneId);continue;}
  const inMs=voice&&take.id===voice.id?Math.max(0,at-joinMs):cut.fromMs,outMs=Math.min(inMs+(cut.toMs-cut.fromMs),take.durationMs),length=(outMs-inMs)/cut.speed;
  // A take that came out shorter than the cut needs is used as far as it goes; too little of it is not a cut at all.
  if(length<limits.cutMinSeconds*1000)continue;
  items.push({kind:'take',cut:{id:newId(),source:{kind:'take',takeId:take.id},inMs,outMs,speed:cut.speed,join,...part},...(cut.text?{text:cut.text,place:cut.place??'lower'}:{})});
  at+=Math.round(length)-joinMs;
 }
 const label=(sceneId:string)=>recipe.shots?.find(shot=>shot.sceneId===sceneId)?.label??sceneId;
 const sound:EditSound=voice?{kind:'asset',assetId:voice.assetId,startMs:0}:{kind:'none'};
 return {items,missing:missing.map(label),sound,wantsTrack:recipe.sound==='track',voiceMissing:recipe.sound==='talking'&&!voice,lengthMs:at};
}
/** What building the edit from the template did and left out, in words. */
export function recipeNotice(built:Pick<ReturnType<typeof editFromRecipe>,'items'|'missing'|'wantsTrack'|'voiceMissing'>,hasTrack:boolean,logo?:'drawn'|'unread'):string{
 const texts=built.items.filter(item=>item.kind==='card'||item.text).length;
 return [`An edit from the template: ${plural(built.items.length,'cut')}${texts?`, ${texts} with text drawn by Maple`:''}.`,
  built.missing.length?`Left out, because no take is chosen for ${built.missing.length===1?'it':'them'}: ${quoted(built.missing)}.`:'',
  logo==='drawn'?'The end card carries the product’s logo.':logo==='unread'?'The product’s logo could not be read, so the end card is text only.':'',
  built.voiceMissing?'Choose the talking take first: its voice is the sound of this video.':'',
  built.wantsTrack?(hasTrack?'The sound is your track. Snap the cuts to its beat if it has a steady one.':'Add your sound track below, tick that you may use it, and choose it as the sound.'):'',
  'Check it, then save it.'].filter(Boolean).join(' ');
}
