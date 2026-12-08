/** Shapes and pure rules for the clips generated from a reel's storyboard. The server decides; this says it in words. */
export type ClipKind='silent'|'talking'|'none';
export type ClipStep={seconds:number;lines:string[]};
export type ClipPlan={sceneId:string;kind:ClipKind;seconds?:number;motion?:string;voice?:string;steps?:ClipStep[]};
export type Transcript={text:string;match:boolean;missing:string[];extra:string[];repeated:string[];at:string}|{error:string;at:string};
export type ClipTake={id:string;assetId:string;mime?:string;size?:number;kind:'silent'|'talking';resolution?:string;seconds:number;step:number;extends?:string;durationMs:number;width:number;height:number;audio:boolean;checks:{shape:boolean;length:boolean};createdAt:string;storyboardRevision:number;outdated:boolean;
 madeWith:{character?:{id:string;revision:number};productAssetIds:string[];stillAssetId?:string};speech?:{lines:string[];transcript?:Transcript};costMicros?:number;provider:string};
export type ClipScene={sceneId:string;position:number;plan:ClipPlan;still?:{assetId:string;approved:boolean};takes:ClipTake[];chosenTakeId?:string};
export type ClipEntryState='pending'|'sent'|'stored'|'unsent'|'no_balance'|'refused'|'filtered'|'failed'|'lost'|'uncertain';
export type ClipEntry={index:number;sceneId:string;step:number;steps:number;kind:'silent'|'talking';seconds:number;state:ClipEntryState;/** Money and the provider's words are sent only to the run's own person and to people who may see costs. */estimateMicros?:number;takeId?:string;costMicros?:number;error?:string;canLookAgain?:boolean;closed?:string};
export type ClipRun={id:string;state:'queued'|'running'|'generated'|'failed'|'uncertain';storyboardRevision:number;provider:string;resolution?:string;mine:boolean;entries:ClipEntry[];estimateMicros?:number;costMicros?:number;error?:string;createdAt:string;finishedAt?:string};
export type ClipRate={perSecondUsd:number;outputPerMillionUsd:number;inputPerMillionUsd:number;outputTokensPerSecond:number;readOn:string;source:string};
export type ClipProvider={id:string;name:string;model:string;account:string;limitsNote?:string};
export type ClipsView={storyboardRevision:number|null;revision:number;provider:ClipProvider;rate:ClipRate;caps:{requests:number;seconds:number};limits:{minSeconds:number;maxSeconds:number;images:number;exactFirstFrame:boolean};connection:{connected:boolean;tested?:boolean};
 plan:{look:string;resolution?:string;resolutions?:string[];saved:ClipPlan[]};scenes:ClipScene[];runs:ClipRun[];productCandidates?:{assetId:string;mime:string;size:number}[];
 /** What the template the reel was started from chose, and which of its shots can be kept for the product's next video. */
 /** False where the server has not switched video generation on. */enabled?:boolean;suggested?:{characterId?:string;productAssetIds:string[]};library?:{templateId:string;productId:string;productName:string;shots:{sceneId:string;shot:'product'|'scenery';label:string}[]};capabilities:{generate:boolean;reason?:string;plan:boolean;choose:boolean}};
export type ClipsEstimate={provider:ClipProvider;connection:{connected:boolean;tested?:boolean};clips:{sceneId:string;position:number;kind:'silent'|'talking';seconds:number;requests:{step:number;seconds:number;images:number;estimateMicros:number;transcriptMicros?:number}[];takes:number;still?:{assetId:string;approved:boolean}}[];
 images:{character:number;product:number;most:number};video:{resolution:string;aspect:string};totals:{requests:number;seconds:number;clipsMicros:number;transcriptMicros:number;estimateMicros:number};rate:ClipRate;caps:{requests:number;seconds:number};useStills:boolean;unreviewedStills?:boolean;transcript:boolean;
 character?:{id:string;name:string;revision:number};productAssetIds?:string[];notices:{noStill?:number[];unreviewedStill?:number[];stillNotApproved?:number[];stillLeftOut?:number[];/** Scenes that show the place and not the product: the product's pictures are not sent with their clips. */productLeftOut?:number[];exactFirstFrame:boolean};storyboardRevision:number;contextToken:string};
export const clipProductLimit=3;
export const talkingTotalSeconds=30;
const list=(numbers:number[])=>numbers.length<2?String(numbers[0]??''):numbers.slice(0,-1).join(', ')+' and '+numbers.at(-1);
const plural=(count:number,word:string)=>`${count} ${word}${count===1?'':'s'}`;
const day=(iso:string)=>{const at=new Date(iso.length===10?iso+'T00:00:00Z':iso);return Number.isNaN(at.getTime())?iso:at.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});};
/** Money on someone's own provider account: always an estimate, never less than a cent when it is not nothing. */
export const clipMoney=(micros:number)=>micros<=0?'$0.00':micros<10000?'under $0.01':'$'+(micros/1000000).toFixed(2);
/** The current takes of a scene: the ones made from the scene, plan and still as they are saved now. */
export const currentTakes=(scene:ClipScene)=>scene.takes.filter(take=>!take.outdated);
/** Where the clips stand against the saved storyboard and plan, in one line, and the scenes that still need a take. */
export function clipsSummary(view:Pick<ClipsView,'scenes'>){
 const wanted=view.scenes.filter(s=>s.plan.kind!=='none'),none=view.scenes.length-wanted.length,missing=wanted.filter(s=>!currentTakes(s).length).map(s=>s.position),unchosen=wanted.filter(s=>currentTakes(s).length&&!(s.chosenTakeId&&currentTakes(s).some(t=>t.id===s.chosenTakeId))).map(s=>s.position);
 const line=!view.scenes.length?'Save the storyboard to generate its clips.'
  :!wanted.length?'Every scene is planned to have no clip.'
  :[missing.length===wanted.length?`No clips yet. ${plural(wanted.length,'scene')} ${wanted.length===1?'gets':'get'} one.`:missing.length?`${wanted.length-missing.length} of ${plural(wanted.length,'scene')} ${wanted.length-missing.length===1?'has':'have'} a take. ${missing.length===1?'Scene':'Scenes'} ${list(missing)} ${missing.length===1?'has':'have'} none.`:`Every scene that gets a clip has a take (${plural(wanted.length,'scene')}).`,
    unchosen.length?`Choose a take for ${unchosen.length===1?'scene':'scenes'} ${list(unchosen)}.`:'',none?`${plural(none,'scene')} ${none===1?'has':'have'} no clip by plan.`:''].filter(Boolean).join(' ');
 return {line,missing,unchosen,wanted:wanted.length};
}
/** A scene's plan in a few words. */
export function planLine(plan:ClipPlan):string{
 if(plan.kind==='none')return 'No clip: drawn by Maple in the edit';
 if(plan.kind==='talking'){const steps=plan.steps??[],total=steps.reduce((sum,s)=>sum+s.seconds,0);return `Talking, ${total} s${steps.length>1?` in ${steps.length} steps (${steps.map(s=>s.seconds).join(' + ')})`:''}`;}
 return `Silent, ${plan.seconds??0} s`;
}
/** What the transcript check found, in one line, or nothing when there is no transcript. */
export function speechLine(take:Pick<ClipTake,'speech'>):string{
 const transcript=take.speech?.transcript;if(!transcript)return '';
 if('error'in transcript)return `The words were not checked: ${transcript.error}`;
 if(transcript.match)return 'The transcript matches the script, word for word.';
 if(!transcript.text)return 'No speech was heard in this take.';
 const quoted=(words:string[])=>words.map(word=>`“${word}”`).join(', ');
 return 'The transcript differs from the script. '+[transcript.repeated.length?`Said twice: ${quoted(transcript.repeated)}.`:'',transcript.missing.length?`Not heard: ${quoted(transcript.missing)}.`:'',transcript.extra.length?`Not in the script: ${quoted(transcript.extra)}.`:''].filter(Boolean).join(' ');
}
/** Whether a take was copied in from the product's library when a template was started: it was not generated for this reel. */
export const fromLibrary=(take:Pick<ClipTake,'provider'>)=>take.provider==='library';
/** One take in a line: its number, its length, and what it cost this time. A take from the product's library cost nothing this time, and says so. */
export function takeLine(take:Pick<ClipTake,'seconds'|'costMicros'|'provider'>,number:number):string{
 return `Take ${number} · ${take.seconds} s${fromLibrary(take)?' · from the product library, no cost this time':take.costMicros!==undefined?` · about ${clipMoney(take.costMicros)}`:''}`;
}
/**
 * What to say about a scene whose only current takes came from the product's library: nothing was generated or charged
 * for it this time, and a fresh one can be made, costed like any clip. Nothing when the scene has a take of its own.
 */
export function libraryLine(scene:Pick<ClipScene,'takes'>,productName:string):string{
 const current=scene.takes.filter(take=>!take.outdated);
 return current.length&&current.every(fromLibrary)?`This shot was filled from the library of ${productName}: nothing was generated or charged for it this time. Generate a fresh take if you want a new one; its cost is shown first, like any clip.`:'';
}
/** The marks shown on one take. */
export function takeMarks(take:ClipTake,chosenTakeId?:string):string[]{
 const marks:string[]=[];
 if(take.id===chosenTakeId)marks.push('Chosen');
 if(take.outdated)marks.push('Outdated: the scene, its plan or its still changed after this take was made');
 if(!take.checks.shape)marks.push(`Not 9:16: this clip is ${take.width}×${take.height}`);
 if(!take.checks.length)marks.push(`Its length is ${(take.durationMs/1000).toFixed(1)} s, not the ${take.seconds} s that were asked for`);
 if(take.kind==='talking'&&take.step>0)marks.push(`Continues an earlier take to ${take.seconds} s`);
 return marks;
}
/** The run that is still working, if any. */
export const activeClipRun=(view:Pick<ClipsView,'runs'>)=>view.runs.find(run=>run.state==='queued'||run.state==='running');
const stateWords:Record<ClipEntryState,string>={pending:'not sent',sent:'out with the provider',stored:'stored',unsent:'not sent',no_balance:'refused: no balance',refused:'refused by the provider',filtered:'blocked by the provider\'s filter',failed:'failed at the provider',lost:'generated, not stored in Maple',uncertain:'outcome not known'};
export const entryState=(state:ClipEntryState)=>stateWords[state];
/** What a run is doing or how it ended, in one line. */
export function clipRunLine(run:ClipRun,position:(sceneId:string)=>number|undefined):string{
 const done=run.entries.filter(e=>e.state==='stored').length,total=run.entries.length,stopped=run.entries.find(e=>e.state!=='stored'&&e.state!=='pending'&&e.state!=='sent'),at=stopped?position(stopped.sceneId):undefined,left=run.entries.filter(e=>e.state==='pending').length;
 if(run.state==='queued')return `Waiting to start: ${plural(total,'request')}.`;
 if(run.state==='running'){const current=run.entries.find(e=>e.state==='sent'||e.state==='pending'),n=current?position(current.sceneId):undefined;return `Generating clip ${Math.min(done+1,total)} of ${total}${n?` (scene ${n})`:''}. Each takes from twenty seconds to two minutes; you can leave this page.`;}
 const tail=stopped?` It stopped at ${at?'scene '+at:'one scene'}: ${stopped.error??entryState(stopped.state)+'.'}${left?` Nothing was sent for the ${plural(left,'request')} after it.`:''}`:'';
 return `${done===total?(total===1?'The clip was made.':`All ${total} clips made.`):done?`${done} of ${plural(total,'clip')} made.`:'No clip was made.'}${tail}`;
}
/** What the provider reported a finished run used, as a sentence. */
export const clipSpentLine=(micros:number)=>micros<=0?'Google reported no usage for this run.':micros<10000?'Google reported usage worth under $0.01 for this run.':`Google reported usage worth about ${clipMoney(micros)} for this run.`;
/** Requests of this person's own runs that did not end with a stored clip and can still be looked at again or closed. */
export const openRequests=(view:Pick<ClipsView,'runs'>)=>view.runs.flatMap(run=>run.mine&&run.state!=='queued'&&run.state!=='running'?run.entries.filter(e=>e.state==='uncertain'||e.state==='lost').map(e=>({runId:run.id,index:e.index,sceneId:e.sceneId,state:e.state,canLookAgain:!!e.canLookAgain,error:e.error})):[]);
/** What the cost check found, as the lines shown before the confirmation. */
export function clipEstimateLines(estimate:ClipsEstimate):string[]{
 const {totals,rate,provider,notices}=estimate,scenes=estimate.clips.map(c=>c.position),talking=estimate.clips.filter(c=>c.kind==='talking'),again=estimate.clips.filter(c=>c.takes>0).map(c=>c.position);
 const lines=[`${plural(totals.requests,'request')} for ${scenes.length===1?'scene':'scenes'} ${list(scenes)}: ${totals.seconds} seconds of video at ${estimate.video.resolution}, ${estimate.video.aspect}.${again.length?` ${again.length===1?'Scene':'Scenes'} ${list(again)} ${again.length===1?'gets':'get'} another take; the earlier ones are kept.`:''}`,
  `${provider.name} charges $${rate.outputPerMillionUsd} per million output tokens, and a second of video is ${rate.outputTokensPerSecond.toLocaleString('en-GB')} tokens: about $${rate.perSecondUsd.toFixed(2)} a second (Google's published rate, read on ${day(rate.readOn)}). ${totals.seconds} seconds come to about ${clipMoney(totals.clipsMicros)}, with the images and earlier video that travel with them.`];
 if(talking.length)lines.push(`${talking.length===1?'Scene':'Scenes'} ${list(talking.map(c=>c.position))} ${talking.length===1?'is a talking take':'are talking takes'}. A step after the first continues the take and is charged for its new seconds plus the video before it.${estimate.transcript?` Each stored step is also sent to a small model on your key for a transcript, ${totals.transcriptMicros<10000?'under $0.01':'about '+clipMoney(totals.transcriptMicros)} in all.`:' The words will not be checked against the script.'}`);
 const travels=[estimate.character?`${plural(estimate.images.character,'picture')} of ${estimate.character.name}`:'',estimate.images.product&&(notices.productLeftOut?.length??0)<estimate.clips.length?plural(estimate.images.product,'product picture'):'',estimate.useStills&&estimate.clips.some(c=>c.still)?'the scene\'s still, as the opening frame':''].filter(Boolean);
 if(travels.length)lines.push(`Sent with each clip: ${travels.join('; ')}.${estimate.clips.some(c=>c.still)&&!notices.exactFirstFrame?' The model decides how closely it starts from the still.':''}`);
 if(notices.unreviewedStill?.length)lines.push(`By your choice, the ${notices.unreviewedStill.length===1?'still for scene':'stills for scenes'} ${list(notices.unreviewedStill)} ${notices.unreviewedStill.length===1?'is':'are'} sent to ${provider.name} although ${notices.unreviewedStill.length===1?'it has':'they have'} not been approved in a stills review.`);
 if(notices.stillNotApproved?.length)lines.push(`${notices.stillNotApproved.length===1?'Scene':'Scenes'} ${list(notices.stillNotApproved)} ${notices.stillNotApproved.length===1?'has a still that has':'have stills that have'} not been approved in a stills review, so ${notices.stillNotApproved.length===1?'it is':'they are'} not sent and the ${notices.stillNotApproved.length===1?'clip is':'clips are'} made from the wording alone. Tick the option below to open ${notices.stillNotApproved.length===1?'the clip':'those clips'} on ${notices.stillNotApproved.length===1?'it':'them'} anyway.`);
 if(notices.noStill?.length&&estimate.useStills)lines.push(`${notices.noStill.length===1?'Scene':'Scenes'} ${list(notices.noStill)} ${notices.noStill.length===1?'has':'have'} no current still, so ${notices.noStill.length===1?'its clip is':'their clips are'} made from the wording alone.`);
 if(notices.productLeftOut?.length)lines.push(`${notices.productLeftOut.length===1?'Scene':'Scenes'} ${list(notices.productLeftOut)} ${notices.productLeftOut.length===1?'shows':'show'} the place without the product, so the product's pictures are not sent with ${notices.productLeftOut.length===1?'it':'them'}.`);
 if(notices.stillLeftOut?.length)lines.push(`The still is left out for ${notices.stillLeftOut.length===1?'scene':'scenes'} ${list(notices.stillLeftOut)}: a clip travels with at most ${estimate.images.most} images, within a size limit.`);
 lines.push(`About ${clipMoney(totals.estimateMicros)} in all, charged by Google to ${provider.account}. This is Maple's estimate from the published rate. Maple does not hold this money and cannot see your bill or refund it.`);
 if(provider.limitsNote)lines.push(provider.limitsNote);
 lines.push('Every clip that is generated is charged by Google, whether or not you choose it. A request that Google blocks, or that fails, is normally not charged, but Maple cannot confirm that.');
 return lines;
}
export const clipConfirmLabel=(estimate:ClipsEstimate)=>`Generate ${plural(estimate.totals.requests,'clip')} · about ${clipMoney(estimate.totals.estimateMicros)} on your Google account`;
/** The query for a cost check. Without scenes the server chooses the ones that have no current take. */
export function clipEstimateQuery(choice:{sceneIds?:string[];characterId?:string;productAssetIds?:string[];useStills:boolean;unreviewedStills?:boolean;transcript:boolean}){
 const query=new URLSearchParams({useStills:String(choice.useStills),transcript:String(choice.transcript)});
 if(choice.useStills&&choice.unreviewedStills)query.set('unreviewedStills','true');
 if(choice.sceneIds?.length)query.set('sceneIds',choice.sceneIds.join(','));
 if(choice.characterId)query.set('characterId',choice.characterId);
 if(choice.productAssetIds?.length)query.set('productAssetIds',choice.productAssetIds.join(','));
 return query.toString();
}
/** The body that queues the run a cost check described. */
export const clipRunBody=(estimate:ClipsEstimate,eventId:string)=>({eventId,storyboardRevision:estimate.storyboardRevision,sceneIds:estimate.clips.map(c=>c.sceneId),useStills:estimate.useStills,...(estimate.unreviewedStills?{unreviewedStills:true}:{}),transcript:estimate.transcript,
 ...(estimate.character?{characterId:estimate.character.id}:{}),...(estimate.productAssetIds?.length?{productAssetIds:estimate.productAssetIds}:{}),contextToken:estimate.contextToken,confirmed:true});
/** A scene's plan as the form holds it: a talking take's lines are typed one to a line, each step in its own box. */
export type PlanDraft={sceneId:string;kind:ClipKind;seconds:number;motion:string;voice:string;steps:{seconds:number;text:string}[]};
export function planDraft(plan:ClipPlan,limits:{minSeconds:number;maxSeconds:number}):PlanDraft{
 return {sceneId:plan.sceneId,kind:plan.kind,seconds:plan.seconds??limits.minSeconds,motion:plan.motion??'',voice:plan.voice??'',steps:plan.steps?.length?plan.steps.map(s=>({seconds:s.seconds,text:s.lines.join('\n')})):[{seconds:Math.min(limits.maxSeconds,8),text:''}]};
}
const linesOf=(text:string)=>text.split('\n').map(line=>line.trim()).filter(Boolean);
/** What is wrong with a draft, in words, or nothing. */
export function planProblem(draft:PlanDraft,limits:{minSeconds:number;maxSeconds:number}):string{
 const whole=(n:number)=>Number.isInteger(n)&&n>=limits.minSeconds&&n<=limits.maxSeconds;
 if(draft.kind==='silent')return whole(draft.seconds)?'':`A clip is ${limits.minSeconds} to ${limits.maxSeconds} whole seconds.`;
 if(draft.kind==='none')return '';
 if(draft.steps.some(step=>!whole(step.seconds)))return `Each step is ${limits.minSeconds} to ${limits.maxSeconds} whole seconds.`;
 if(draft.steps.reduce((sum,step)=>sum+step.seconds,0)>talkingTotalSeconds)return `A talking take is at most ${talkingTotalSeconds} seconds in all.`;
 if(draft.steps.some(step=>!linesOf(step.text).length))return 'Write the lines for every step, one to a line.';
 if(draft.steps.some(step=>linesOf(step.text).length>6))return 'A step holds up to six lines.';
 if(draft.steps.some(step=>linesOf(step.text).some(line=>line.length>300)))return 'Keep each line within 300 characters.';
 return '';
}
/** The plan entry a draft saves as. */
export function planEntry(draft:PlanDraft):ClipPlan{
 const motion=draft.motion.trim(),voice=draft.voice.trim();
 if(draft.kind==='none')return {sceneId:draft.sceneId,kind:'none'};
 if(draft.kind==='talking')return {sceneId:draft.sceneId,kind:'talking',...(motion?{motion}:{}),...(voice?{voice}:{}),steps:draft.steps.map(step=>({seconds:step.seconds,lines:linesOf(step.text)}))};
 return {sceneId:draft.sceneId,kind:'silent',seconds:draft.seconds,...(motion?{motion}:{})};
}
/** The whole plan to save: the saved entries with this scene's replaced, for scenes still in the storyboard. */
export function planBody(view:Pick<ClipsView,'plan'|'scenes'>,entry:ClipPlan|null,look:string){
 const known=new Set(view.scenes.map(s=>s.sceneId)),rest=view.plan.saved.filter(row=>known.has(row.sceneId)&&row.sceneId!==entry?.sceneId),trimmed=look.trim();
 return {...(trimmed?{look:trimmed}:{}),...(view.plan.resolution?{resolution:view.plan.resolution}:{}),scenes:entry?[...rest,entry]:rest};
}
