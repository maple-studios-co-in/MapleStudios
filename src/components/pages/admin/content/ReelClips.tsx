"use client";

import {useCallback,useEffect,useId,useRef,useState} from 'react';
import Image from 'next/image';
import {Check,Clapperboard,Package,Play,RefreshCw,Search} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {contentApi,readAsset} from './api';
import {message} from '../business/api';
import {libraryKey,type Product} from './reel-template';
import {VideoConnectionCard} from '../settings/VideoConnection';
import {activeClipRun,clipConfirmLabel,clipEstimateLines,clipEstimateQuery,clipProductLimit,clipRunBody,clipRunLine,clipSpentLine,clipsSummary,fromLibrary,libraryLine,openRequests,planBody,planDraft,planEntry,planLine,planProblem,speechLine,takeLine,takeMarks,
 type ClipKind,type ClipPlan,type ClipScene,type ClipTake,type ClipsEstimate,type ClipsView,type PlanDraft} from './reel-clips';

/**
 * Clips generated from the saved storyboard, with the person's own video connection. Each scene has a plan (a silent clip,
 * a talking take, or no clip), its takes, and the take a person chose. The cost is shown before anything is sent, and it is
 * the person's own money: Maple holds none of it.
 */
type Props={projectId:string;itemId:string;channel:string;/** Told when the takes or the chosen takes change, so the edit below can read them again. */onChanged?:()=>void;path:string;storyboardRevision:number|null;revision:number;locked:boolean;blocked:boolean;uploadsEnabled:boolean;onSavePlan:(plan:{look?:string;scenes:ClipPlan[]})=>Promise<boolean>};
type CharacterOption={id:string;name:string};
const block='space-y-3 rounded-lg border p-3';

/** A stored image of the item, fetched with the session and shown from memory. */
function Picture({projectId,file,alt}:{projectId:string;file:{assetId:string;mime:string;size:number};alt:string}){
 const [src,setSrc]=useState('');
 useEffect(()=>{
  const controller=new AbortController();let url='';setSrc('');
  void readAsset(projectId,{id:file.assetId,mime:file.mime,size:file.size},controller.signal).then(blob=>{url=URL.createObjectURL(blob);if(controller.signal.aborted)URL.revokeObjectURL(url);else setSrc(url);}).catch(()=>{});
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[projectId,file.assetId,file.mime,file.size]);
 if(!src)return <div role="img" aria-label={`Loading: ${alt}`} className="aspect-[9/16] animate-pulse rounded-md border bg-muted"/>;
 return <Image src={src} alt={alt} width={90} height={160} unoptimized className="aspect-[9/16] h-auto w-full rounded-md border object-cover"/>;
}
/** One take. The video is private and can be several megabytes, so it is fetched only when the person asks to play it. */
function Take({projectId,take,label}:{projectId:string;take:ClipTake;label:string}){
 const [src,setSrc]=useState(''),[state,setState]=useState<'idle'|'loading'|'failed'>('idle');
 useEffect(()=>()=>{if(src)URL.revokeObjectURL(src);},[src]);
 async function play(){
  if(!take.mime||!take.size){setState('failed');return;}
  setState('loading');
  try{const blob=await readAsset(projectId,{id:take.assetId,mime:take.mime,size:take.size},new AbortController().signal);setSrc(URL.createObjectURL(blob));setState('idle');}
  catch{setState('failed');}
 }
 if(src)return <video src={src} controls playsInline preload="metadata" aria-label={label} className="aspect-[9/16] w-full rounded-md border bg-black"/>;
 return <button type="button" onClick={()=>void play()} disabled={state==='loading'} aria-label={`Play: ${label}`} className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-1 rounded-md border bg-muted/50 p-2 text-center text-xs text-muted-foreground hover:bg-muted">
  <Play className="size-5"/>{state==='loading'?'Loading…':state==='failed'?'This take could not be loaded. Try again.':`${(take.durationMs/1000).toFixed(1)} s${take.size?` · ${(take.size/1048576).toFixed(1)} MB`:''}`}
 </button>;
}

export function ReelClips({projectId,itemId,channel,onChanged,path,storyboardRevision,revision,locked,blocked,uploadsEnabled,onSavePlan}:Props){
 const base=path+'/clips',field=useId();
 const [view,setView]=useState<ClipsView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 // The cost check: which scenes it is for (none named means every scene without a current take), and what it found.
 const [panel,setPanel]=useState<{sceneIds?:string[]}|null>(null),[estimate,setEstimate]=useState<ClipsEstimate|null>(null),[checking,setChecking]=useState(false),[refusal,setRefusal]=useState('');
 const [characterId,setCharacterId]=useState(''),[products,setProducts]=useState<string[]>([]),[useStills,setUseStills]=useState(true),[unreviewed,setUnreviewed]=useState(false),[transcript,setTranscript]=useState(true);
 const [characters,setCharacters]=useState<CharacterOption[]|null>(null),[busy,setBusy]=useState(false),[kept,setKept]=useState<string[]>([]);
 // The ID of the request a cost check will confirm, made when the check arrives: a second click is the same request, not a second run.
 const [eventId,setEventId]=useState('');
 // Product thumbnails are private files of up to 4 MiB each: they are fetched when the options are opened, not before.
 const [optionsOpen,setOptionsOpen]=useState(false);
 // The plan of one scene while it is being edited, and the look shared by every clip.
 const [draft,setDraft]=useState<PlanDraft|null>(null),[look,setLook]=useState<string|null>(null);
 const sequence=useRef(0);
 const load=useCallback(async()=>{try{setView(await contentApi<ClipsView>(base));setError('');}catch(e){setError(message(e));}},[base]);
 useEffect(()=>{void load();},[load,storyboardRevision,revision]);
 // A reel started from a template begins with the template's presenter and the product's photos chosen. They can be changed before the cost is confirmed.
 const suggestion=view?.suggested?JSON.stringify(view.suggested):'',offered=useRef('');
 useEffect(()=>{if(!view?.suggested||offered.current===suggestion)return;offered.current=suggestion;const usable=new Set((view.productCandidates??[]).map(image=>image.assetId));setCharacterId(view.suggested.characterId??'');setProducts(view.suggested.productAssetIds.filter(id=>usable.has(id)).slice(0,clipProductLimit));},[view,suggestion]);
 const running=view?activeClipRun(view):undefined;
 // The edit below is made from the takes and the chosen takes: it is told when either changes.
 const takesKey=view?view.scenes.map(scene=>`${scene.sceneId}:${scene.chosenTakeId??''}:${scene.takes.length}`).join('|'):'',told=useRef('');
 useEffect(()=>{if(!view||told.current===takesKey)return;const first=told.current==='';told.current=takesKey;if(!first)onChanged?.();},[view,takesKey,onChanged]);
 // While a run is working the takes arrive one by one; look again every few seconds.
 useEffect(()=>{if(!running)return;const timer=window.setInterval(()=>{void load();},5000);return()=>window.clearInterval(timer);},[running,load]);
 const check=useCallback(async(target:{sceneIds?:string[]},choice:{characterId:string;products:string[];useStills:boolean;unreviewed:boolean;transcript:boolean})=>{
  const turn=++sequence.current;setChecking(true);setRefusal('');
  try{const found=await contentApi<ClipsEstimate>(`${base}/estimate?${clipEstimateQuery({sceneIds:target.sceneIds,characterId:choice.characterId||undefined,productAssetIds:choice.products,useStills:choice.useStills,unreviewedStills:choice.unreviewed,transcript:choice.transcript})}`);if(turn===sequence.current){setEstimate(found);setEventId(crypto.randomUUID());}}
  catch(e){if(turn===sequence.current){setEstimate(null);setRefusal(message(e));}}
  finally{if(turn===sequence.current)setChecking(false);}
 },[base]);
 function open(target:{sceneIds?:string[]}){
  setPanel(target);setEstimate(null);setNotice('');void check(target,{characterId,products,useStills,unreviewed,transcript});
  if(characters===null)void contentApi<{characters:{id:string;name:string;status?:string}[]}>(`/projects/${projectId}/studio/characters`).then(found=>setCharacters(found.characters.filter(c=>!c.status||c.status==='approved').map(c=>({id:c.id,name:c.name})))).catch(()=>setCharacters([]));
 }
 const choose=(patch:{characterId?:string;products?:string[];useStills?:boolean;unreviewed?:boolean;transcript?:boolean})=>{const next={characterId:patch.characterId??characterId,products:patch.products??products,useStills:patch.useStills??useStills,unreviewed:patch.unreviewed??unreviewed,transcript:patch.transcript??transcript};setCharacterId(next.characterId);setProducts(next.products);setUseStills(next.useStills);setUnreviewed(next.unreviewed);setTranscript(next.transcript);if(panel)void check(panel,next);};
 async function act(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function generate(){
  if(!estimate)return;setBusy(true);setRefusal('');
  try{await contentApi(`${base}/runs`,'POST',clipRunBody(estimate,eventId||crypto.randomUUID()));setPanel(null);setEstimate(null);await load();}
  catch(e){setRefusal(message(e));}
  finally{setBusy(false);}
 }
 /** Keeps a take in the product's library, by a copy on the server, under the template shot it was made for. */
 const keepInLibrary=(scene:ClipScene,take:ClipTake,shot:{shot:'product'|'scenery';label:string})=>act(async()=>{
  const library=view!.library!,held=await contentApi<{products:Product[]}>(`/projects/${projectId}/products`),product=held.products.find(one=>one.id===library.productId);
  if(!product)throw Error('This product is no longer in the project’s library.');
  await contentApi(`/projects/${projectId}/products/${product.id}/clips`,'POST',{revision:product.revision,itemId,channel,takeId:take.id,shot:shot.shot,label:shot.label,key:libraryKey(library.templateId,scene.sceneId)});
  setKept(current=>[...current,take.id]);setNotice(`Kept in the library of ${library.productName}. The next video for it from this template uses this clip instead of generating one.`);
 });
 async function savePlan(entry:ClipPlan|null){
  if(!view)return;setBusy(true);setError('');
  try{if(await onSavePlan(planBody(view,entry,look??view.plan.look))){setDraft(null);setLook(null);await load();}}
  finally{setBusy(false);}
 }
 if(!view)return <div className={block}><h4 className="text-sm font-semibold">Clips</h4>{error?<p role="alert" className="text-sm text-destructive">{error}</p>:<p role="status" className="text-sm text-muted-foreground">Loading the clips…</p>}</div>;
 // Where video generation is not switched on, the clips of a reel are shown only if it has some: there is nothing else to do here.
 if(view.enabled===false&&!view.scenes.some(scene=>scene.takes.length))return null;
 const summary=clipsSummary(view),position=(sceneId:string)=>view.scenes.find(s=>s.sceneId===sceneId)?.position,latest=view.runs[0],open_=openRequests(view);
 const mayGenerate=view.capabilities.generate&&!locked&&!blocked&&!running&&uploadsEnabled,mayPlan=view.capabilities.plan&&!locked&&!blocked&&!running;
 const target=panel?.sceneIds?.length===1?position(panel.sceneIds[0]!):undefined,problem=draft?planProblem(draft,view.limits):'';
 const change=(patch:Partial<PlanDraft>)=>setDraft(current=>current?{...current,...patch}:current);
 const editor=(scene:ClipScene)=>draft&&draft.sceneId===scene.sceneId&&<div className="space-y-3 rounded-md border bg-muted/30 p-3" role="group" aria-label={`Clip plan for scene ${scene.position}`}>
  <div className="grid gap-3 sm:grid-cols-2">
   <label htmlFor={`${field}-kind`} className="grid gap-1 text-sm">This scene&apos;s clip<select id={`${field}-kind`} className="rounded-md border bg-background p-2" value={draft.kind} onChange={e=>change({kind:e.target.value as ClipKind})}><option value="silent">Silent clip (sound and voice-over are added in the edit)</option><option value="talking">Talking take (a presenter speaks to camera)</option><option value="none">No clip (a text beat or end card Maple draws)</option></select></label>
   {draft.kind==='silent'&&<label htmlFor={`${field}-seconds`} className="grid gap-1 text-sm">Seconds to generate ({view.limits.minSeconds} to {view.limits.maxSeconds})<Input id={`${field}-seconds`} type="number" min={view.limits.minSeconds} max={view.limits.maxSeconds} step={1} value={draft.seconds} onChange={e=>change({seconds:Number(e.target.value)})}/></label>}
  </div>
  {draft.kind!=='none'&&<label htmlFor={`${field}-motion`} className="grid gap-1 text-sm">Movement (optional)<Textarea id={`${field}-motion`} maxLength={600} rows={2} value={draft.motion} placeholder="What moves and how the camera moves, such as: a slow push-in while she lifts the tube beside her face" onChange={e=>change({motion:e.target.value})}/></label>}
  {draft.kind==='talking'&&<>
   <label htmlFor={`${field}-voice`} className="grid gap-1 text-sm">Voice (optional)<Input id={`${field}-voice`} maxLength={300} value={draft.voice} placeholder="A warm, clear, friendly voice at a natural, unhurried pace" onChange={e=>change({voice:e.target.value})}/></label>
   <p className="text-xs text-muted-foreground">One request makes at most {view.limits.maxSeconds} seconds. A longer take is made in steps: each step after the first continues the one before it, to 30 seconds in all. Write the lines one to a line; they are spoken in order across the step.</p>
   {draft.steps.map((step,index)=><fieldset key={index} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[8rem_1fr]"><legend className="px-1 text-xs font-medium">Step {index+1}</legend>
    <label htmlFor={`${field}-step-${index}-seconds`} className="grid gap-1 text-xs">Seconds<Input id={`${field}-step-${index}-seconds`} type="number" min={view.limits.minSeconds} max={view.limits.maxSeconds} step={1} value={step.seconds} onChange={e=>change({steps:draft.steps.map((s,i)=>i===index?{...s,seconds:Number(e.target.value)}:s)})}/></label>
    <label htmlFor={`${field}-step-${index}-lines`} className="grid gap-1 text-xs">Lines, one to a line<Textarea id={`${field}-step-${index}-lines`} rows={3} value={step.text} onChange={e=>change({steps:draft.steps.map((s,i)=>i===index?{...s,text:e.target.value}:s)})}/></label>
   </fieldset>)}
   <div className="flex flex-wrap gap-2">{draft.steps.length<3&&<Button type="button" size="sm" variant="outline" onClick={()=>change({steps:[...draft.steps,{seconds:Math.min(view.limits.maxSeconds,5),text:''}]})}>Add a step</Button>}{draft.steps.length>1&&<Button type="button" size="sm" variant="ghost" onClick={()=>change({steps:draft.steps.slice(0,-1)})}>Remove the last step</Button>}</div>
  </>}
  {problem&&<p role="alert" className="text-sm text-destructive">{problem}</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={busy||!!problem} onClick={()=>void savePlan(planEntry(draft))}><Check className="size-4"/>Save this scene&apos;s plan</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>setDraft(null)}>Not now</Button></div>
  <p className="text-xs text-muted-foreground">Changing a plan marks the scene&apos;s takes as outdated. They stay stored.</p>
 </div>;
 return <div className={block}>
  <h4 className="text-sm font-semibold">Clips</h4>
  <p className="text-sm text-muted-foreground">{view.enabled===false?'These clips were generated earlier. Generating video with your own provider account is not switched on for this workspace yet; the takes can still be chosen and used in the edit.':summary.line}</p>
  {view.enabled!==false&&<p className="text-xs text-muted-foreground">Each scene gets a clip made by {view.provider.name} with your own API key, at about ${view.rate.perSecondUsd.toFixed(2)} a second of video on {view.provider.account}. Every generation adds a take; nothing is replaced. Choosing a take is your approval of that clip: look at it for a logo or a detail that should not be there before you choose it.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {view.capabilities.generate&&!view.connection.connected&&<VideoConnectionCard compact onChange={next=>{if(!!next.connection!==view.connection.connected)void load();}}/>}
  {view.capabilities.generate&&view.connection.connected&&view.connection.tested===false&&<p role="status" className="text-sm text-amber-700 dark:text-amber-300">Google refused your key the last time it was tested. Check it in My connections before generating.</p>}
  {latest&&<p role="status" className={`text-sm ${latest.state==='failed'||latest.state==='uncertain'||latest.error?'text-amber-700 dark:text-amber-300':'text-muted-foreground'}`}>{clipRunLine(latest,position)}{latest.costMicros!==undefined&&latest.state!=='queued'&&latest.state!=='running'?' '+clipSpentLine(latest.costMicros):''}</p>}
  {open_.map(item=><div key={item.runId+item.index} className="space-y-2 rounded-md border border-amber-300 p-2 text-sm">
   <p>Scene {position(item.sceneId)??'removed'}: {item.state==='lost'?'the clip was generated and is not stored in Maple.':'the request was sent and its outcome is not known.'} {item.canLookAgain?'Maple can ask Google for it again by its ID. That sends nothing new and costs nothing.':'Check your usage in Google AI Studio, then record what it shows.'}</p>
   <div className="flex flex-wrap gap-2">
    {item.canLookAgain&&<Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Look again for the clip of scene ${position(item.sceneId)??'removed'}`} onClick={()=>void act(async()=>{await contentApi(`${base}/resolve`,'POST',{runId:item.runId,index:item.index,action:'look'});setNotice('The clip was found and stored as a take.');await load();})}><Search className="size-4"/>Look again</Button>}
    <Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Scene ${position(item.sceneId)??'removed'} was charged`} onClick={()=>void act(async()=>{await contentApi(`${base}/resolve`,'POST',{runId:item.runId,index:item.index,action:'charged'});setNotice('Recorded.');await load();})}>It was charged</Button>
    <Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Scene ${position(item.sceneId)??'removed'} was not charged`} onClick={()=>void act(async()=>{await contentApi(`${base}/resolve`,'POST',{runId:item.runId,index:item.index,action:'not_charged'});setNotice('Recorded.');await load();})}>It was not charged</Button>
    <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Scene ${position(item.sceneId)??'removed'} could not be found`} onClick={()=>void act(async()=>{await contentApi(`${base}/resolve`,'POST',{runId:item.runId,index:item.index,action:'unknown'});setNotice('Recorded.');await load();})}>I could not find it</Button>
   </div>
  </div>)}
  {view.capabilities.plan&&view.scenes.length>0&&<details className="text-sm"><summary className="cursor-pointer">The look of every clip</summary><div className="mt-2 space-y-2">
   <label htmlFor={`${field}-look`} className="grid gap-1">Look<Textarea id={`${field}-look`} maxLength={800} rows={2} disabled={!mayPlan} value={look??view.plan.look} placeholder="Photographic, handheld, natural light, shallow depth of field" onChange={e=>setLook(e.target.value)}/></label>
   <p className="text-xs text-muted-foreground">Sent with every clip so the shots look like one film. Changing it marks every take as outdated.</p>
   <Button type="button" size="sm" variant="outline" disabled={!mayPlan||busy||look===null||look.trim()===view.plan.look} onClick={()=>void savePlan(null)}>Save the look</Button>
  </div></details>}
  {view.library&&view.library.shots.length>0&&<p className="text-xs text-muted-foreground">This reel was started from a template for {view.library.productName}. Its product-only and scenery takes can be kept in that product&apos;s library once you have looked at them, so its next video does not pay for them again.</p>}
  {view.scenes.length>0&&<ol className="space-y-3">{view.scenes.map(scene=><li key={scene.sceneId} className="space-y-2 rounded-md border p-2">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <p className="text-sm font-medium">Scene {scene.position} <span className="font-normal text-muted-foreground">· {planLine(scene.plan)}{scene.plan.kind==='none'?'':scene.still?scene.still.approved?' · opens on its approved still':' · its still is not approved, so it is not sent unless you choose to':' · no still'}</span></p>
    <div className="flex flex-wrap gap-2">
     {view.capabilities.plan&&<Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" disabled={!mayPlan||busy} aria-label={`Change the clip plan of scene ${scene.position}`} onClick={()=>setDraft(draft?.sceneId===scene.sceneId?null:planDraft(scene.plan,view.limits))}>Change the plan</Button>}
     {view.capabilities.generate&&scene.plan.kind!=='none'&&<Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" disabled={!mayGenerate||!view.connection.connected} aria-label={!scene.takes.length?`Generate a take of scene ${scene.position}`:scene.takes.every(fromLibrary)?`Generate a fresh take of scene ${scene.position}`:`Generate another take of scene ${scene.position}`} onClick={()=>open({sceneIds:[scene.sceneId]})}><RefreshCw className="size-3.5"/>{!scene.takes.length?'Generate a take':scene.takes.every(fromLibrary)?'Generate a fresh take':'Generate another take'}</Button>}
    </div>
   </div>
   {editor(scene)}
   {view.library&&libraryLine(scene,view.library.productName)&&<p className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">{libraryLine(scene,view.library.productName)}</p>}
   {scene.takes.length>0&&<ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{scene.takes.map((take,n)=>{const marks=takeMarks(take,scene.chosenTakeId),said=speechLine(take),label=`Take ${scene.takes.length-n} of scene ${scene.position}`,reusable=view.library?.shots.find(shot=>shot.sceneId===scene.sceneId);return <li key={take.id} className="space-y-1">
    <Take projectId={projectId} take={take} label={label}/>
    <p className="text-xs font-medium">{takeLine(take,scene.takes.length-n)}</p>
    {marks.map(mark=><p key={mark} className={`text-xs ${mark==='Chosen'?'font-medium text-foreground':'text-amber-700 dark:text-amber-300'}`}>{mark}</p>)}
    {take.speech&&<details className="text-xs"><summary className="cursor-pointer">Script and transcript</summary><div className="mt-1 space-y-1"><p className="font-medium">Script</p>{take.speech.lines.map((line,i)=><p key={i}>{line}</p>)}{take.speech.transcript&&'text'in take.speech.transcript&&<><p className="font-medium">Heard</p><p>{take.speech.transcript.text||'Nothing.'}</p></>}</div></details>}
    {said&&<p className={`text-xs ${take.speech?.transcript&&'match'in take.speech.transcript&&take.speech.transcript.match?'text-muted-foreground':'text-amber-700 dark:text-amber-300'}`}>{said}</p>}
    {view.capabilities.choose&&(take.id===scene.chosenTakeId
     ?<Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" disabled={busy||locked} aria-label={`Clear the chosen take of scene ${scene.position}`} onClick={()=>void act(async()=>{await contentApi(`${base}/choose`,'POST',{sceneId:scene.sceneId,takeId:null});await load();})}>Clear the choice</Button>
     :<Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" disabled={busy||locked} aria-label={`Use ${label.toLowerCase()}`} onClick={()=>void act(async()=>{await contentApi(`${base}/choose`,'POST',{sceneId:scene.sceneId,takeId:take.id});await load();})}><Check className="size-3.5"/>Use this take</Button>)}
    {reusable&&view.capabilities.plan&&take.kind==='silent'&&!take.outdated&&!fromLibrary(take)&&(kept.includes(take.id)
     ?<p className="text-xs text-muted-foreground">Kept for {view.library!.productName}</p>
     :<Button type="button" size="sm" variant="ghost" className="h-auto min-h-8 w-full justify-start whitespace-normal px-2 py-1 text-left text-xs" disabled={busy||locked||!uploadsEnabled} aria-label={`Keep ${label.toLowerCase()} for ${view.library!.productName}`} onClick={()=>void keepInLibrary(scene,take,reusable)}><Package className="size-3.5"/>Keep for this product</Button>)}
   </li>;})}</ul>}
  </li>)}</ol>}
  {view.capabilities.generate?<div className="flex flex-wrap items-center gap-2">
   {summary.missing.length>0&&<Button type="button" size="sm" disabled={!mayGenerate||!view.connection.connected} onClick={()=>open({})}><Clapperboard className="size-4"/>Generate clips with AI</Button>}
   {!uploadsEnabled&&<p className="text-xs text-muted-foreground">Private uploads are switched off in this environment, so clips cannot be stored here.</p>}
   {blocked&&<p className="text-xs text-muted-foreground">Save the asset register or style notes first.</p>}
  </div>:view.capabilities.reason&&<p className="text-xs text-muted-foreground">{view.capabilities.reason}</p>}
  {panel&&<div className="space-y-3 rounded-md border bg-muted/30 p-3" role="group" aria-label="Generate clips with AI">
   <p className="text-sm font-medium">{target?`Generate a take for scene ${target}`:'Generate clips with AI'}</p>
   {checking&&<p role="status" className="text-sm text-muted-foreground">Checking the cost…</p>}
   {refusal&&<p role="alert" className="text-sm text-destructive">{refusal}</p>}
   {estimate&&!checking&&<div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">What it costs, and who pays</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{clipEstimateLines(estimate).map(line=><li key={line}>{line}</li>)}</ul></div>}
   <details className="text-sm" onToggle={e=>setOptionsOpen(e.currentTarget.open)}><summary className="cursor-pointer">More options</summary><div className="mt-2 grid gap-3 sm:grid-cols-2">
    <label htmlFor={`${field}-character`} className="grid gap-1">Character<select id={`${field}-character`} className="rounded-md border bg-background p-2" value={characterId} onChange={e=>choose({characterId:e.target.value})}><option value="">No character</option>{(characters??[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <div className="grid content-start gap-2">
     <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={useStills} onChange={e=>choose({useStills:e.target.checked})}/><span>Open each clip on its scene&apos;s approved still, when the scene has one.</span></label>
     <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={unreviewed} disabled={!useStills} onChange={e=>choose({unreviewed:e.target.checked})}/><span>Also open a clip on a still that has not been approved in a stills review. That still is then sent to {view.provider.name}.</span></label>
     <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={transcript} onChange={e=>choose({transcript:e.target.checked})}/><span>Check the words of a talking take against its script.</span></label>
    </div>
    <fieldset className="grid gap-2 sm:col-span-2"><legend className="text-sm">Product images (up to {clipProductLimit})</legend>
     <p className="text-xs text-muted-foreground">Choose pictures of the product from the images uploaded to this item. Small print on a label is not reproduced exactly; use your own photo or footage for a shot where the label must be read.</p>
     {!optionsOpen?null:view.productCandidates?.length?<ul className="flex flex-wrap gap-3">{view.productCandidates.map((image,n)=>{const chosen=products.includes(image.assetId);return <li key={image.assetId} className="w-20 space-y-1">
      <Picture projectId={projectId} file={image} alt={`Uploaded image ${n+1}`}/>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={chosen} disabled={!chosen&&products.length>=clipProductLimit} onChange={e=>choose({products:e.target.checked?[...products,image.assetId]:products.filter(id=>id!==image.assetId)})}/>Use image {n+1}</label>
     </li>;})}</ul>:<p className="text-xs text-muted-foreground">No uploaded image on this item can be used yet. Upload a PNG, JPEG or WebP of 4 MiB or less to the item first.</p>}
    </fieldset>
   </div></details>
   <div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" disabled={!estimate||checking||busy||!estimate.connection.connected} onClick={()=>void generate()}><Clapperboard className="size-4"/>{estimate?clipConfirmLabel(estimate):'Generate clips'}</Button>
    <Button type="button" size="sm" variant="outline" disabled={checking||busy} onClick={()=>void check(panel,{characterId,products,useStills,unreviewed,transcript})}>Check the cost again</Button>
    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>{setPanel(null);setEstimate(null);setRefusal('');}}>Not now</Button>
   </div>
   <p className="text-xs text-muted-foreground">Checking the cost sends nothing to Google. Nothing is generated until you confirm, and nothing is ever sent twice by itself.</p>
  </div>}
 </div>;
}
