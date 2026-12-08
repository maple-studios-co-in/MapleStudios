/** Shapes and pure rules for the stills generated from a reel's storyboard. The server decides; this says it in words. */
export type StillFile={assetId:string;mime:string;size:number;createdAt:string;storyboardRevision:number;outdated:boolean;/** Kept as the provider sent it: Maple could not cut it to the frame. */uncropped?:boolean;reviewed?:boolean;inStrip?:boolean};
export type SceneStill={sceneId:string;position:number;/** A card Maple draws itself when the video is put together: it has no still and needs none. */drawn?:boolean;still?:StillFile};
export type RunStill={sceneId:string;state:'pending'|'sent'|'stored'|'unsent'|'failed'|'uncertain';assetId?:string;error?:string;holdMicros?:number;costMicros?:number};
export type StillsRun={id:string;state:'queued'|'running'|'generated'|'failed'|'uncertain';storyboardRevision:number;imageQuality:string;character?:{id:string;name:string;revision:number};stills:RunStill[];reservationMicros?:number;costMicros?:number;error?:string;createdAt:string;finishedAt?:string};
export type ProductImage={assetId:string;mime:string;size:number};
export const productImageLimit=3;
export type StillsView={storyboardRevision:number|null;frame:string;scenes:SceneStill[];runs:StillsRun[];productCandidates?:ProductImage[];review:{status:'none'|'requested'|'returned'|'approved'|'outdated';stripFromStills:boolean};capabilities:{generate:boolean;reason?:string;reconcile:boolean;compose:boolean}};
export type StillsEstimate={stills:{sceneId:string;position:number;replaces:boolean}[];image:{size:string;quality:string;pixels:string;frame:string;count:number;references:number;earlierStill:boolean;characterReferences?:number;productReferences?:number;referencesSkipped?:number;holdMicros?:number;totalHoldMicros?:number};
 reservationMicros?:number;character?:{id:string;name:string;revision:number;references:number};productAssetIds?:string[];style:{id:string;name:string;revision:number};model:string;storyboardRevision:number;reviewNotice?:string;contextToken:string};
export const stillQualities=[{id:'low',label:'Low (cheapest)'},{id:'medium',label:'Medium'},{id:'high',label:'High'}] as const;
export const money=(micros:number)=>'$'+(micros/1000000).toFixed(2);
const list=(numbers:number[])=>numbers.length<2?String(numbers[0]??''):numbers.slice(0,-1).join(', ')+' and '+numbers.at(-1);
const plural=(count:number,word:string)=>`${count} ${word}${count===1?'':'s'}`;

/** Where the stills stand against the saved storyboard, as one line and as lists the screen can act on. */
export function stillsSummary(view:Pick<StillsView,'scenes'>){
 // A card Maple draws itself is not counted: nothing is generated for it and the strip is complete without it.
 const scenes=view.scenes.filter(s=>!s.drawn),drawn=view.scenes.length-scenes.length;
 const missing=scenes.filter(s=>!s.still).map(s=>s.position),outdated=scenes.filter(s=>s.still?.outdated).map(s=>s.position),total=scenes.length,current=total-missing.length-outdated.length;
 const line=!total?(drawn?'Every scene of this storyboard is a card that Maple draws, so there are no stills to generate.':'Save the storyboard to generate its stills.')
  :current===total?`Every scene has a still for the storyboard as it is saved now (${plural(total,'scene')}).`
  :!current&&missing.length===total?`No stills yet. One is generated for each of the ${plural(total,'scene')}.`
  :[current?`${current} of ${plural(total,'scene')} ${current===1?'has':'have'} a current still.`:`No scene has a current still (${plural(total,'scene')}).`,missing.length?`${missing.length===1?'Scene':'Scenes'} ${list(missing)} ${missing.length===1?'has':'have'} none.`:'',outdated.length?`${outdated.length===1?'Scene':'Scenes'} ${list(outdated)} changed after ${outdated.length===1?'its':'their'} still was made.`:''].filter(Boolean).join(' ');
 return {missing,outdated,current,total,line:drawn&&total?`${line} ${drawn===1?'One scene is a card':`${drawn} scenes are cards`} that Maple draws, with no still.`:line,todo:[...missing,...outdated].sort((a,b)=>a-b)};
}
/** The marks shown on one still. */
export function stillMarks(still:StillFile|undefined,review:StillsView['review']):string[]{
 if(!still)return ['No still yet'];
 const marks:string[]=[];
 if(still.outdated)marks.push('Outdated: this scene changed after its still was made');
 if(still.uncropped)marks.push('Not cut to 9:16: kept as the image provider sent it. Generate it again before sending the stills for review');
 // Only when a strip made from stills is waiting or approved does "reviewed" mean anything.
 if(review.stripFromStills&&!still.outdated){
  if(review.status==='approved')marks.push(still.reviewed?'Approved':'Not reviewed: made after the strip was approved');
  else if(review.status==='requested')marks.push(still.inStrip?'In the strip waiting for review':'Not in the strip waiting for review');
 }
 return marks;
}
/** The run that is still working, if any. */
export const activeRun=(view:Pick<StillsView,'runs'>)=>view.runs.find(run=>run.state==='queued'||run.state==='running');
/** What a run is doing or how it ended, in one line. */
export function runLine(run:StillsRun,position:(sceneId:string)=>number|undefined):string{
 const done=run.stills.filter(s=>s.state==='stored').length,total=run.stills.length,stopped=run.stills.find(s=>s.state==='unsent'||s.state==='failed'||s.state==='uncertain'),at=stopped?position(stopped.sceneId):undefined;
 if(run.state==='queued')return `Waiting to start: ${plural(total,'still')}.`;
 if(run.state==='running'){const current=run.stills.find(s=>s.state==='sent'||s.state==='pending'),n=current?position(current.sceneId):undefined;return `Generating still ${Math.min(done+1,total)} of ${total}${n?` (scene ${n})`:''}. This can take a few minutes; you can leave this page.`;}
 const tail=stopped?` It stopped at ${at?'scene '+at:'one scene'}: ${stopped.error??'the still was not made.'}${total-done>1?' Nothing was sent for the scenes after it.':''}`:'';
 if(run.state==='generated')return `${done===total?(total===1?'The still was made.':`All ${total} stills made.`):`${done} of ${plural(total,'still')} made.`}${tail}`;
 // The request's own words already say its hold is kept, when they do; the sentence is not said twice.
 if(run.state==='uncertain')return `${done} of ${plural(total,'still')} made.${tail}${/hold is kept/.test(stopped?.error??'')?'':' What was set aside for it is kept until an owner records what the provider charged.'}`;
 return `No still was made.${tail||(run.error?' '+run.error:'')}`;
}
/** Stills whose outcome is not known and that an owner has to close. */
export const uncertainStills=(view:Pick<StillsView,'runs'>)=>view.runs.flatMap(run=>run.state==='uncertain'?run.stills.filter(s=>s.state==='uncertain').map(s=>({runId:run.id,sceneId:s.sceneId,holdMicros:s.holdMicros})):[]);
/** What the cost check found, as the lines shown before the confirmation. Money appears only when the server sent it. */
export function estimateLines(estimate:StillsEstimate):string[]{
 const {image}=estimate,scenes=estimate.stills.map(s=>s.position),replaced=estimate.stills.filter(s=>s.replaces).map(s=>s.position);
 const lines=[`${plural(image.count,'still')}, one for ${image.count===1?'scene':'scenes'} ${list(scenes)}.${replaced.length?` ${replaced.length===image.count?(image.count===1?'It replaces':'They replace'):`${list(replaced)} replace${replaced.length===1?'s':''}`} the current still; the earlier image stays stored.`:''}`,
  `Each is made at ${image.pixels.replace('x','×')} and cut to the reel's frame, ${image.frame.replace('x','×')} (9:16). Quality: ${image.quality}. Style: ${estimate.style.name}.`];
 const styled=image.references-(image.characterReferences??0)-(image.productReferences??0);
 const travels=[estimate.character?`${plural(image.characterReferences??estimate.character.references,'image')} of ${estimate.character.name}`:'',styled>0?`${plural(styled,'style reference image')}`:'',image.earlierStill?(image.count>1?'the first still, for the ones after it':'an earlier still of this reel, when there is one'):''].filter(Boolean);
 if(image.productReferences)lines.push(`${plural(image.productReferences,'product image')} ${image.productReferences===1?'travels':'travel'} with every request. The product is drawn to match ${image.productReferences===1?'it':'them'}: same shape, colours and details, with no logo or printed text.`);
 if(travels.length)lines.push(`Sent with each request so the scenes look like one set: ${travels.join('; ')}.`);
 if(image.referencesSkipped)lines.push(`${plural(image.referencesSkipped,'style reference image')} ${image.referencesSkipped===1?'is':'are'} left out because ${image.referencesSkipped===1?'it is':'they are'} not available to you in this project.`);
 if(image.totalHoldMicros!==undefined&&image.holdMicros!==undefined)lines.push(`Sets aside ${money(image.totalHoldMicros)} (up to ${money(image.holdMicros)} a still). You are charged what the provider reports, which is usually less; the rest is released.`);
 return lines;
}
export const confirmLabel=(estimate:StillsEstimate)=>`Generate ${plural(estimate.image.count,'still')}${estimate.image.totalHoldMicros!==undefined?` · sets aside ${money(estimate.image.totalHoldMicros)}`:''}`;
/** Whether the stills can go to review as one strip, and if not, why. */
export function reviewReadiness(view:StillsView):{ready:boolean;reason:string}{
 const summary=stillsSummary(view);
 if(!summary.total)return {ready:false,reason:''};
 if(view.review.status==='requested')return {ready:false,reason:'A stills strip is waiting for review.'};
 if(view.review.status==='approved')return {ready:false,reason:'The stills for this storyboard are approved. A new round starts when the storyboard changes.'};
 if(summary.todo.length)return {ready:false,reason:`${summary.todo.length===1?'Scene':'Scenes'} ${list(summary.todo)} ${summary.todo.length===1?'needs':'need'} a current still before the stills can be sent for review.`};
 if(activeRun(view))return {ready:false,reason:'Wait for the stills that are being generated.'};
 const whole=view.scenes.filter(scene=>!scene.drawn&&scene.still?.uncropped).map(scene=>scene.position);
 if(whole.length)return {ready:false,reason:`${whole.length===1?'The still for scene':'The stills for scenes'} ${list(whole)} ${whole.length===1?'was':'were'} kept as the image provider sent ${whole.length===1?'it':'them'} and cannot go on a strip. Generate ${whole.length===1?'it':'them'} again first.`};
 if(!view.capabilities.compose)return {ready:false,reason:''};
 return {ready:true,reason:'Maple puts the stills on one strip, numbered by scene, and sends it for review. Each round is kept.'};
}
/** The query for a cost check. Without scenes the server chooses the ones that have no current still. */
export function estimateQuery(choice:{sceneIds?:string[];imageQuality:string;characterId?:string;productAssetIds?:string[];anchor:boolean;acknowledgeStrip?:boolean}){
 const query=new URLSearchParams({imageQuality:choice.imageQuality,anchor:String(choice.anchor)});
 if(choice.sceneIds?.length)query.set('sceneIds',choice.sceneIds.join(','));
 if(choice.characterId)query.set('characterId',choice.characterId);
 if(choice.productAssetIds?.length)query.set('productAssetIds',choice.productAssetIds.join(','));
 if(choice.acknowledgeStrip)query.set('acknowledgeStrip','true');
 return query.toString();
}
/** The body that queues the run a cost check described. */
export const runBody=(estimate:StillsEstimate,eventId:string,acknowledgeStrip:boolean)=>({eventId,storyboardRevision:estimate.storyboardRevision,sceneIds:estimate.stills.map(s=>s.sceneId),imageQuality:estimate.image.quality,anchor:estimate.image.earlierStill,
 ...(estimate.character?{characterId:estimate.character.id}:{}),...(estimate.productAssetIds?.length?{productAssetIds:estimate.productAssetIds}:{}),...(acknowledgeStrip?{acknowledgeStrip:true}:{}),contextToken:estimate.contextToken,confirmed:true});
