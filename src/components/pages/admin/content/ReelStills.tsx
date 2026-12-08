"use client";

import {useCallback,useEffect,useId,useRef,useState} from 'react';
import Image from 'next/image';
import {RefreshCw,Send,Sparkles} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {contentApi,readAsset} from './api';
import {message} from '../business/api';
import {activeRun,confirmLabel,estimateLines,estimateQuery,money,productImageLimit,reviewReadiness,runBody,runLine,stillMarks,stillQualities,stillsSummary,uncertainStills,type ProductImage,type StillFile,type StillsEstimate,type StillsView} from './reel-stills';

/**
 * Stills generated from the saved storyboard, one for each scene, in the reel's 9:16 frame.
 * The cost is shown before anything is generated; the stills are then laid out by scene, and
 * "Send these stills for review" puts them on one strip for the existing review round.
 */
type Props={projectId:string;path:string;storyboardRevision:number|null;locked:boolean;blocked:boolean;uploadsEnabled:boolean;onSendStrip:(assetId:string)=>Promise<boolean>};
type CharacterOption={id:string;name:string};
const block='space-y-3 rounded-lg border p-3';

/** One stored still. It is private, so it is fetched with the session and shown from memory. */
function Still({projectId,file,alt}:{projectId:string;file:StillFile|ProductImage;alt:string}){
 const [src,setSrc]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();let url='';setSrc('');setFailed(false);
  void readAsset(projectId,{id:file.assetId,mime:file.mime,size:file.size},controller.signal).then(blob=>{url=URL.createObjectURL(blob);if(controller.signal.aborted)URL.revokeObjectURL(url);else setSrc(url);}).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[projectId,file.assetId,file.mime,file.size]);
 if(failed)return <div className="flex aspect-[9/16] items-center justify-center rounded-md border bg-muted p-2 text-center text-xs text-muted-foreground">This still could not be loaded.</div>;
 if(!src)return <div role="img" aria-label={`Loading: ${alt}`} className="aspect-[9/16] animate-pulse rounded-md border bg-muted"/>;
 return <Image src={src} alt={alt} width={270} height={480} unoptimized className="aspect-[9/16] h-auto w-full rounded-md border object-cover"/>;
}

export function ReelStills({projectId,path,storyboardRevision,locked,blocked,uploadsEnabled,onSendStrip}:Props){
 const base=path+'/generated-stills',field=useId();
 const [view,setView]=useState<StillsView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 // The cost check: which scenes it is for (none named means every scene without a current still), and what it found.
 const [panel,setPanel]=useState<{sceneIds?:string[]}|null>(null),[estimate,setEstimate]=useState<StillsEstimate|null>(null),[checking,setChecking]=useState(false),[refusal,setRefusal]=useState('');
 const [quality,setQuality]=useState('low'),[characterId,setCharacterId]=useState(''),[products,setProducts]=useState<string[]>([]),[anchor,setAnchor]=useState(true),[acknowledged,setAcknowledged]=useState(false);
 const [characters,setCharacters]=useState<CharacterOption[]|null>(null),[busy,setBusy]=useState(false);
 // What was typed as charged, kept apart for each request with no known outcome.
 const [charged,setCharged]=useState<Record<string,string>>({});
 // The ID of the request a cost check will confirm, made when the check arrives: a second click is the same request, not a second run.
 const [eventId,setEventId]=useState('');
 // Product thumbnails are private files of up to 4 MiB each: they are fetched when the options are opened, not before.
 const [optionsOpen,setOptionsOpen]=useState(false);
 const sequence=useRef(0);
 const load=useCallback(async()=>{try{setView(await contentApi<StillsView>(base));setError('');}catch(e){setError(message(e));}},[base]);
 useEffect(()=>{void load();},[load,storyboardRevision]);
 const running=view?activeRun(view):undefined;
 // While a run is working the stills arrive one by one; look again every few seconds.
 useEffect(()=>{if(!running)return;const timer=window.setInterval(()=>{void load();},4000);return()=>window.clearInterval(timer);},[running,load]);
 const check=useCallback(async(target:{sceneIds?:string[]},choice:{quality:string;characterId:string;products:string[];anchor:boolean})=>{
  const turn=++sequence.current;setChecking(true);setRefusal('');
  try{const found=await contentApi<StillsEstimate>(`${base}/estimate?${estimateQuery({sceneIds:target.sceneIds,imageQuality:choice.quality,characterId:choice.characterId||undefined,productAssetIds:choice.products,anchor:choice.anchor})}`);if(turn===sequence.current){setEstimate(found);setEventId(crypto.randomUUID());}}
  catch(e){if(turn===sequence.current){setEstimate(null);setRefusal(message(e));}}
  finally{if(turn===sequence.current)setChecking(false);}
 },[base]);
 function open(target:{sceneIds?:string[]}){
  setPanel(target);setEstimate(null);setAcknowledged(false);setNotice('');void check(target,{quality,characterId,products,anchor});
  // Approved characters are offered once, the first time the cost is checked.
  if(characters===null)void contentApi<{characters:{id:string;name:string;status?:string}[]}>(`/projects/${projectId}/studio/characters`).then(found=>setCharacters(found.characters.filter(c=>!c.status||c.status==='approved').map(c=>({id:c.id,name:c.name})))).catch(()=>setCharacters([]));
 }
 const choose=(patch:{quality?:string;characterId?:string;products?:string[];anchor?:boolean})=>{const next={quality:patch.quality??quality,characterId:patch.characterId??characterId,products:patch.products??products,anchor:patch.anchor??anchor};setQuality(next.quality);setCharacterId(next.characterId);setProducts(next.products);setAnchor(next.anchor);if(panel)void check(panel,next);};
 async function generate(){
  if(!estimate)return;setBusy(true);setRefusal('');
  try{await contentApi(`${base}/runs`,'POST',runBody(estimate,eventId||crypto.randomUUID(),acknowledged));setPanel(null);setEstimate(null);await load();}
  catch(e){setRefusal(message(e));}
  finally{setBusy(false);}
 }
 async function sendForReview(){
  setBusy(true);setError('');setNotice('');
  try{const made=await contentApi<{strip:{assetId:string}}>(`${base}/strip`,'POST',{});if(await onSendStrip(made.strip.assetId))await load();}
  catch(e){setError(message(e));}
  finally{setBusy(false);}
 }
 async function reconcile(runId:string,sceneId:string,outcome:'not_charged'|'charged',holdMicros?:number){
  const typed=charged[runId+sceneId]??'',costMicros=outcome==='charged'?Math.round(Number(typed)*1000000):undefined;
  if(outcome==='charged'&&(!Number.isFinite(costMicros)||costMicros!<0||(holdMicros!==undefined&&costMicros!>holdMicros))){setError(`Enter what the provider charged for this request, in dollars, up to ${holdMicros!==undefined?money(holdMicros):'the amount that was set aside'}.`);return;}
  setBusy(true);setError('');
  try{await contentApi(`${base}/reconcile`,'POST',{runId,sceneId,outcome,...(costMicros!==undefined?{costMicros}:{})});setCharged(current=>{const next={...current};delete next[runId+sceneId];return next;});setNotice('Recorded.');await load();}
  catch(e){setError(message(e));}
  finally{setBusy(false);}
 }
 if(!view)return <div className={block}><h4 className="text-sm font-semibold">Stills</h4>{error?<p role="alert" className="text-sm text-destructive">{error}</p>:<p role="status" className="text-sm text-muted-foreground">Loading the stills…</p>}</div>;
 const summary=stillsSummary(view),readiness=reviewReadiness(view),position=(sceneId:string)=>view.scenes.find(s=>s.sceneId===sceneId)?.position,latest=view.runs[0],open_=uncertainStills(view);
 const mayGenerate=view.capabilities.generate&&!locked&&!blocked&&!running&&uploadsEnabled,target=panel?.sceneIds?.length===1?position(panel.sceneIds[0]!):undefined;
 return <div className={block}>
  <h4 className="text-sm font-semibold">Stills</h4>
  <p className="text-sm text-muted-foreground">{summary.line}</p>
  <p className="text-xs text-muted-foreground">One still is generated for each scene, from its visual direction, in the reel&apos;s vertical frame (9:16). Each still is kept with its scene, so it can later be the first frame of that scene&apos;s clip.</p>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {latest&&<p role="status" className={`text-sm ${latest.state==='failed'||latest.state==='uncertain'?'text-amber-700 dark:text-amber-300':'text-muted-foreground'}`}>{runLine(latest,position)}{latest.costMicros!==undefined&&latest.state!=='queued'&&latest.state!=='running'?` Charged so far for this run: ${money(latest.costMicros)}.`:''}</p>}
  {open_.map((item,n)=><div key={item.runId+item.sceneId} className="space-y-2 rounded-md border border-amber-300 p-2 text-sm">
   <p>Scene {position(item.sceneId)??'removed'}: the request was sent but its outcome is not known{item.holdMicros!==undefined?`, so ${money(item.holdMicros)} stays set aside`:''}.{view.capabilities.reconcile?' Check the image provider\u2019s usage page, then record what happened.':''}</p>
   {view.capabilities.reconcile?<div className="flex flex-wrap items-end gap-2">
    <Button type="button" size="sm" variant="outline" disabled={busy} aria-label={`Scene ${position(item.sceneId)??'removed'} was not charged`} onClick={()=>void reconcile(item.runId,item.sceneId,'not_charged')}>It was not charged</Button>
    <label htmlFor={`${field}-charged-${n}`} className="grid gap-1 text-xs">Charged for scene {position(item.sceneId)??'removed'}, in dollars<Input id={`${field}-charged-${n}`} inputMode="decimal" className="h-8 w-28" value={charged[item.runId+item.sceneId]??''} onChange={e=>setCharged(current=>({...current,[item.runId+item.sceneId]:e.target.value}))} placeholder="0.04"/></label>
    <Button type="button" size="sm" variant="outline" disabled={busy||!(charged[item.runId+item.sceneId]??'').trim()} aria-label={`Record the charge for scene ${position(item.sceneId)??'removed'}`} onClick={()=>void reconcile(item.runId,item.sceneId,'charged',item.holdMicros)}>Record the charge</Button>
   </div>:<p className="text-xs text-muted-foreground">An organisation owner records what happened.</p>}
  </div>)}
  {view.scenes.length>0&&<ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{view.scenes.map(scene=>{const marks=stillMarks(scene.still,view.review);return <li key={scene.sceneId} className="space-y-1">
   {scene.drawn?<div className="flex aspect-[9/16] items-center justify-center rounded-md border border-dashed bg-muted/40 p-2 text-center text-xs text-muted-foreground">A card Maple draws when the video is put together. No still is needed.</div>
    :scene.still?<Still projectId={projectId} file={scene.still} alt={`Still for scene ${scene.position}`}/>:<div className="flex aspect-[9/16] items-center justify-center rounded-md border border-dashed bg-muted/40 p-2 text-center text-xs text-muted-foreground">No still yet</div>}
   <p className="text-xs font-medium">Scene {scene.position}</p>
   {!scene.drawn&&scene.still&&marks.map(mark=><p key={mark} className={`text-xs ${mark==='Approved'?'text-muted-foreground':'text-amber-700 dark:text-amber-300'}`}>{mark}</p>)}
   {view.capabilities.generate&&!scene.drawn&&<Button type="button" size="sm" variant="ghost" className="h-auto min-h-8 w-full justify-start whitespace-normal px-2 py-1 text-left text-xs" disabled={!mayGenerate} aria-label={scene.still?`Generate the still for scene ${scene.position} again`:`Generate the still for scene ${scene.position}`} onClick={()=>open({sceneIds:[scene.sceneId]})}><RefreshCw className="size-3.5"/>{scene.still?'Generate again':'Generate this still'}</Button>}
  </li>;})}</ol>}
  {view.capabilities.generate?<div className="flex flex-wrap items-center gap-2">
   {summary.todo.length>0&&<Button type="button" size="sm" disabled={!mayGenerate} onClick={()=>open({})}><Sparkles className="size-4"/>Generate stills with AI</Button>}
   {!uploadsEnabled&&<p className="text-xs text-muted-foreground">Private uploads are switched off in this environment, so stills cannot be stored here.</p>}
   {blocked&&<p className="text-xs text-muted-foreground">Save the asset register or style notes first.</p>}
  </div>:view.capabilities.reason&&<p className="text-xs text-muted-foreground">{view.capabilities.reason}</p>}
  {panel&&<div className="space-y-3 rounded-md border bg-muted/30 p-3" role="group" aria-label="Generate stills with AI">
   <p className="text-sm font-medium">{target?`Generate the still for scene ${target} again`:'Generate stills with AI'}</p>
   {checking&&<p role="status" className="text-sm text-muted-foreground">Checking the cost…</p>}
   {refusal&&<p role="alert" className="text-sm text-destructive">{refusal}</p>}
   {estimate&&!checking&&<>
    <div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">What it costs</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{estimateLines(estimate).map(line=><li key={line}>{line}</li>)}</ul></div>
    {estimate.reviewNotice&&<label className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300"><input type="checkbox" className="mt-1" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/><span>{estimate.reviewNotice} Generate anyway.</span></label>}
   </>}
   <details className="text-sm" onToggle={e=>setOptionsOpen(e.currentTarget.open)}><summary className="cursor-pointer">More options</summary><div className="mt-2 grid gap-3 sm:grid-cols-2">
    <label htmlFor={`${field}-quality`} className="grid gap-1">Quality<select id={`${field}-quality`} className="rounded-md border bg-background p-2" value={quality} onChange={e=>choose({quality:e.target.value})}>{stillQualities.map(q=><option key={q.id} value={q.id}>{q.label}</option>)}</select></label>
    <label htmlFor={`${field}-character`} className="grid gap-1">Character<select id={`${field}-character`} className="rounded-md border bg-background p-2" value={characterId} onChange={e=>choose({characterId:e.target.value})}><option value="">No character</option>{(characters??[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="flex items-start gap-2 sm:col-span-2"><input type="checkbox" className="mt-1" checked={anchor} onChange={e=>choose({anchor:e.target.checked})}/><span>Send the first still with the ones after it, so the scenes share one look. Sets aside a little more for each later still.</span></label>
    <fieldset className="grid gap-2 sm:col-span-2"><legend className="text-sm">Product images (up to {productImageLimit})</legend>
     <p className="text-xs text-muted-foreground">Choose pictures of the product from the images uploaded to this item. The product is then drawn to match them. Each one sets aside a little more for every still.</p>
     {!optionsOpen?null:view.productCandidates?.length?<ul className="flex flex-wrap gap-3">{view.productCandidates.map((image,n)=>{const chosen=products.includes(image.assetId);return <li key={image.assetId} className="w-20 space-y-1">
      <Still projectId={projectId} file={image} alt={`Uploaded image ${n+1}`}/>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={chosen} disabled={!chosen&&products.length>=productImageLimit} onChange={e=>choose({products:e.target.checked?[...products,image.assetId]:products.filter(id=>id!==image.assetId)})}/>Use image {n+1}</label>
     </li>;})}</ul>:<p className="text-xs text-muted-foreground">No uploaded image on this item can be used yet. Upload a PNG, JPEG or WebP of 4 MiB or less to the item first.</p>}
    </fieldset>
   </div></details>
   <div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" disabled={!estimate||checking||busy||(!!estimate.reviewNotice&&!acknowledged)} onClick={()=>void generate()}><Sparkles className="size-4"/>{estimate?confirmLabel(estimate):'Generate stills'}</Button>
    <Button type="button" size="sm" variant="outline" disabled={checking||busy} onClick={()=>void check(panel,{quality,characterId,products,anchor})}>Check the cost again</Button>
    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>{setPanel(null);setEstimate(null);setRefusal('');}}>Not now</Button>
   </div>
   <p className="text-xs text-muted-foreground">Checking the cost asks for a figure and sets nothing aside. Nothing is generated until you confirm.</p>
  </div>}
  {view.capabilities.compose&&view.scenes.length>0&&<div className="space-y-1">
   <Button type="button" size="sm" variant="outline" disabled={!readiness.ready||busy||locked||blocked||!uploadsEnabled} onClick={()=>void sendForReview()}><Send className="size-4"/>Send these stills for review</Button>
   {readiness.reason&&<p className="text-xs text-muted-foreground">{readiness.reason}</p>}
  </div>}
 </div>;
}
