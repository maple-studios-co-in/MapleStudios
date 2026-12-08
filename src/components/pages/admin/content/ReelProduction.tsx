"use client";

import {useEffect,useId,useRef,useState,type ChangeEvent,type RefObject} from 'react';
import Image from 'next/image';
import {Check,ClipboardCopy,Eye,FileUp,Plus,Save,Send,Trash2,Undo2,Upload} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {contentApi,readAsset,uploadAsset} from './api';
import {message} from '../business/api';
import {ReelStills} from './ReelStills';
import {ReelClips} from './ReelClips';
import {ReelEdit} from './ReelEdit';
import {cleanRegister,cueSheetProblem,cuesByScene,registerProblems,seconds,stillsLabels,type Reel,type ReelWire,type RegisterAsset} from './reel-plan';

/**
 * The record kept around a reel that is rendered outside Maple: stills review, the final MP4,
 * the asset register with its credits, the sound cue sheet and the house-style notes.
 * `run` performs one server write and returns an error message, or null when it succeeded.
 */
type Props={/** False where the server has not switched video generation on: a reel with no takes then has nothing to edit. */videoClips?:boolean;reel:Reel;viewerId:string;capabilities:ReelWire['capabilities'];projectId:string;path:string;locked:boolean;run:(work:()=>Promise<ReelWire>)=>Promise<string|null>;onDirty:(dirty:boolean)=>void};
const block='space-y-3 rounded-lg border p-3';
const when=(at:string)=>new Date(at).toLocaleString();

export function ReelProduction({videoClips,reel,viewerId,capabilities,projectId,path,locked,run,onDirty}:Props){
 const [assets,setAssets]=useState<RegisterAsset[]>(reel.assets),[notes,setNotes]=useState(reel.styleNotes),[dirty,setDirty]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[progress,setProgress]=useState<number|null>(null);
 const [uploadsEnabled,setUploadsEnabled]=useState(false),[review,setReview]=useState(''),[acknowledged,setAcknowledged]=useState(false);
 const [strip,setStrip]=useState<{round:number;url:string}|null>(null);
 // Counts changes to the takes and the chosen takes, so the edit reads them again.
 const [clipsVersion,setClipsVersion]=useState(0);
 const stripFile=useRef<HTMLInputElement>(null),finalFile=useRef<HTMLInputElement>(null),cueFile=useRef<HTMLInputElement>(null);
 const field=useId(),itemPath=`/projects/${projectId}/items/${reel.itemId}`;
 useEffect(()=>{let cancelled=false;void contentApi<{uploadsEnabled:boolean}>('/config').then(config=>{if(!cancelled)setUploadsEnabled(config.uploadsEnabled);}).catch(()=>{});return()=>{cancelled=true;};},[]);
 // Drafts follow the saved record until the maker edits them.
 useEffect(()=>{if(!dirty){setAssets(reel.assets);setNotes(reel.styleNotes);}},[reel.revision,reel.assets,reel.styleNotes,dirty]);
 useEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
 useEffect(()=>()=>onDirty(false),[onDirty]);
 useEffect(()=>()=>{if(strip)URL.revokeObjectURL(strip.url);},[strip]);
 const who=(id:string)=>id===viewerId?'you':'a teammate';
 const status=reel.stills.status,latest=reel.stills.rounds.at(-1),waiting=status==='requested'&&latest;
 const canWrite=capabilities.edit&&!locked&&!dirty,canUpload=canWrite&&capabilities.upload&&uploadsEnabled;
 const problems=registerProblems(assets),grouped=cuesByScene(reel.scenes,reel.cues);
 const refuse=(problem:string)=>{setNotice('');setError(problem);};
 async function write(work:()=>Promise<ReelWire>,done:string){setError('');setNotice('');const failure=await run(work);if(failure)setError(failure);else setNotice(done);setProgress(null);return !failure;}
 const edit=(next:RegisterAsset[])=>{setAssets(next);setDirty(true);setNotice('');};
 const change=(index:number,patch:Partial<RegisterAsset>)=>edit(assets.map((asset,i)=>i===index?{...asset,...patch}:asset));
 async function sendStrip(file:File){if(!['image/jpeg','image/png','image/webp'].includes(file.type)){refuse('A stills strip is one JPEG, PNG or WebP image.');return;}await write(async()=>{setProgress(0);const asset=await uploadAsset(itemPath,file,setProgress);return contentApi<ReelWire>(path+'/stills','POST',{revision:reel.revision,assetId:asset.id});},'Stills strip sent for review.');}
 async function decide(decision:'approve'|'return'){if(!latest)return;if(await write(()=>contentApi<ReelWire>(`${path}/stills/${decision}`,'POST',{revision:reel.revision,round:latest.round,...(review.trim()?{notes:review.trim()}:{})}),decision==='approve'?'Stills approved.':'Stills returned with your notes.'))setReview('');}
 async function attachFinal(file:File){if(file.type!=='video/mp4'){refuse('The final reel is one MP4 video.');return;}const override=!reel.finalMp4.stillsApproved;if(await write(async()=>{setProgress(0);const asset=await uploadAsset(itemPath,file,setProgress);return contentApi<ReelWire>(path+'/final','POST',{revision:reel.revision,assetId:asset.id,...(override?{acknowledgeUnapprovedStills:true}:{})});},override?'Final MP4 attached to the channel draft. The stills override was recorded under your name.':'Final MP4 attached to the channel draft.'))setAcknowledged(false);}
 async function importCues(file:File){const problem=cueSheetProblem(file);if(problem){refuse(problem);return;}if(reel.cues.length&&!window.confirm(`Replace the ${reel.cues.length} saved cues with this sheet?`))return;const csv=await file.text();await write(()=>contentApi<ReelWire>(path+'/cues/import','POST',{revision:reel.revision,csv}),'Cue sheet imported.');}
 async function saveRecord(){if(await write(()=>contentApi<ReelWire>(path+'/record','PUT',{revision:reel.revision,assets:cleanRegister(assets,reel.scenes),styleNotes:notes}),'Asset register and style notes saved.'))setDirty(false);}
 async function viewStrip(round:number,assetId:string){const asset=reel.stills.assets.find(a=>a.id===assetId);if(!asset){refuse('This stills image is no longer stored.');return;}setError('');try{const blob=await readAsset(projectId,asset,new AbortController().signal);setStrip({round,url:URL.createObjectURL(blob)});}catch(e){refuse(message(e));}}
 async function copy(text:string){try{await navigator.clipboard.writeText(text);setNotice('Copied.');}catch{refuse('Copying is not available in this browser. Select the text and copy it.');}}
 const pick=(input:RefObject<HTMLInputElement|null>,use:(file:File)=>Promise<void>)=>(event:ChangeEvent<HTMLInputElement>)=>{const file=event.target.files?.[0];if(input.current)input.current.value='';if(file)void use(file);};
 return <section className="space-y-4 rounded-xl border bg-card p-4" aria-label="Reel production record">
  <div><h3 className="font-semibold">Production record</h3><p className="mt-1 text-sm text-muted-foreground">The reel is rendered and mixed outside Maple. Keep its review, assets, credits and sound cues here so the record stays with the content item.</p></div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {progress!==null&&<p role="status" className="text-sm text-muted-foreground">Uploading {progress}% · Keep this panel open.</p>}
  {dirty&&<p className="text-xs text-amber-700 dark:text-amber-300">Unsaved asset register or style notes · Save them before other actions here.</p>}
  {!uploadsEnabled&&capabilities.upload&&<p className="text-xs text-muted-foreground">Private uploads are switched off in this environment, so stills and the final MP4 cannot be attached here.</p>}

  <ReelStills projectId={projectId} path={path} storyboardRevision={reel.storyboardRevision} locked={locked} blocked={dirty} uploadsEnabled={uploadsEnabled}
   onSendStrip={assetId=>write(()=>contentApi<ReelWire>(path+'/stills','POST',{revision:reel.revision,assetId}),'Stills sent for review.')}/>

  <ReelClips projectId={projectId} itemId={reel.itemId} channel={reel.channel} onChanged={()=>setClipsVersion(version=>version+1)} path={path} storyboardRevision={reel.storyboardRevision} revision={reel.revision} locked={locked} blocked={dirty} uploadsEnabled={uploadsEnabled}
   onSavePlan={plan=>write(()=>contentApi<ReelWire>(path+'/clips/plan','PUT',{revision:reel.revision,plan}),'Clip plan saved.')}/>

  <ReelEdit projectId={projectId} itemId={reel.itemId} path={path} revision={reel.revision} refresh={clipsVersion} clipsOffered={videoClips!==false} locked={locked} blocked={dirty} uploadsEnabled={uploadsEnabled} stillsApproved={reel.finalMp4.stillsApproved}
   onAttachFinal={assetId=>write(()=>contentApi<ReelWire>(path+'/final','POST',{revision:reel.revision,assetId,...(reel.finalMp4.stillsApproved?{}:{acknowledgeUnapprovedStills:true})}),reel.finalMp4.stillsApproved?'Final MP4 attached to the channel draft.':'Final MP4 attached to the channel draft. The stills override was recorded under your name.')}/>

  <div className={block}>
   <h4 className="text-sm font-semibold">Stills review</h4>
   <p className={`text-sm ${status==='approved'?'text-muted-foreground':'text-amber-700 dark:text-amber-300'}`}>{stillsLabels[status]}</p>
   <p className="text-xs text-muted-foreground">Send the stills above for review, or upload a strip made outside Maple: render stills at the seconds in question and tile them into one image. Each round is kept.</p>
   {status!=='requested'&&status!=='approved'&&capabilities.edit&&<><input ref={stripFile} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Stills strip image" onChange={pick(stripFile,sendStrip)}/><Button type="button" size="sm" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal text-left" disabled={!canUpload} onClick={()=>stripFile.current?.click()}><Send className="size-4"/>Upload a stills strip and request review</Button></>}
   {waiting&&capabilities.review&&<div className="space-y-2">
    {latest.requestedBy===viewerId&&<p className="text-xs text-muted-foreground">You sent this strip. Only an organisation owner can decide their own strip, and must record a reason below.</p>}
    {latest.flags.length>0&&<details className="text-sm"><summary className="cursor-pointer text-amber-700 dark:text-amber-300">{latest.flags.length} open flag{latest.flags.length===1?'':'s'} when this strip was sent</summary><ul className="mt-1 list-disc pl-5 text-muted-foreground">{latest.flags.map(flag=><li key={flag}>{flag}</li>)}</ul></details>}
    <label htmlFor={`${field}-review`} className="grid gap-1 text-sm">Notes for the maker<Textarea id={`${field}-review`} maxLength={2000} value={review} disabled={locked} placeholder="Required when returning the strip" onChange={e=>setReview(e.target.value)}/></label>
    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={locked||dirty} onClick={()=>void decide('approve')}><Check className="size-4"/>Approve stills</Button><Button type="button" size="sm" variant="outline" disabled={locked||dirty||!review.trim()} onClick={()=>void decide('return')}><Undo2 className="size-4"/>Return with notes</Button></div>
   </div>}
   {waiting&&!capabilities.review&&<p className="text-xs text-muted-foreground">A teammate with review access approves the strip or returns it with notes.</p>}
   {reel.stills.rounds.length>0&&<ol className="space-y-2 text-sm">{[...reel.stills.rounds].reverse().map(round=><li key={round.round} className="rounded-md border p-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">Round {round.round} · {round.status==='requested'?'Waiting for review':round.status==='approved'?'Approved':'Returned'}{round.storyboardRevision!==reel.storyboardRevision?' · earlier storyboard':''}</span>{capabilities.export&&<Button type="button" size="sm" variant="ghost" onClick={()=>void viewStrip(round.round,round.assetId)}><Eye className="size-4"/>View strip</Button>}</div>
    <p className="text-xs text-muted-foreground">Sent by {who(round.requestedBy)} · {when(round.requestedAt)}{round.decidedBy&&round.decidedAt?` · Decided by ${who(round.decidedBy)} · ${when(round.decidedAt)}`:''}</p>
    {round.notes&&<p className="mt-1 whitespace-pre-wrap">{round.notes}</p>}
    {strip?.round===round.round&&<div className="mt-2 overflow-x-auto rounded-md border bg-muted"><Image src={strip.url} alt={`Stills strip for round ${round.round}`} width={1600} height={480} unoptimized className="h-auto max-h-[480px] w-auto max-w-none"/></div>}
   </li>)}</ol>}
  </div>

  <div className={block}>
   <h4 className="text-sm font-semibold">Final MP4</h4>
   {reel.finalMp4.assetId&&!reel.finalMp4.stillsApproved&&<p role="alert" className="text-sm text-amber-700 dark:text-amber-300">An MP4 is attached to this channel draft, but the stills for this storyboard are not approved. {reel.finalMp4.overrideRecorded?'The override is recorded below.':'No override is recorded for this file: either it was attached while the stills were approved and the storyboard has changed since, or it was attached from the channel uploads.'}</p>}
   {reel.finalMp4.assetId&&reel.finalMp4.stillsApproved&&<p className="text-sm text-muted-foreground">An MP4 is attached to this channel draft and the stills for this storyboard are approved.{reel.finalMp4.overrideRecorded?' It was attached before they were approved; that override is recorded below.':''}</p>}
   {!reel.finalMp4.assetId&&<p className="text-sm text-muted-foreground">No MP4 is attached to this channel draft yet.</p>}
   {capabilities.edit&&<>
    {!reel.finalMp4.stillsApproved&&<label className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300"><input type="checkbox" className="mt-1" checked={acknowledged} disabled={!canUpload} onChange={e=>setAcknowledged(e.target.checked)}/><span>Stills are not approved for this storyboard. Attach the final MP4 anyway; my name and the time are recorded as an override.</span></label>}
    <input ref={finalFile} type="file" accept="video/mp4" className="hidden" aria-label="Final MP4" onChange={pick(finalFile,attachFinal)}/>
    <Button type="button" size="sm" variant="outline" disabled={!canUpload||(!reel.finalMp4.stillsApproved&&!acknowledged)} onClick={()=>finalFile.current?.click()}><Upload className="size-4"/>Upload and attach the final MP4</Button>
    <p className="text-xs text-muted-foreground">Up to 250 MiB. It replaces an MP4 already on the draft and starts a fresh channel review when one was under way. Uploading from the channel tab still works, but shows no stills warning.</p>
   </>}
   {reel.finalMp4.overrides.length>0&&<ul className="space-y-1 text-xs text-muted-foreground">{reel.finalMp4.overrides.map(o=><li key={o.at+o.assetId}>Override · {who(o.by)} attached an MP4 on {when(o.at)} · stills then: {o.stills==='none'?'not sent':o.stills} · storyboard revision {o.storyboardRevision}</li>)}</ul>}
  </div>

  <div className={block}>
   <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">Asset register</h4><span className="text-xs text-muted-foreground">{assets.length}/60 assets</span></div>
   <p className="text-xs text-muted-foreground">List every photo, model, logo, screenshot, music track or sound used. Maple does not fetch or check the files; an asset with no licence is flagged.</p>
   {assets.map((asset,index)=><fieldset key={asset.id} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2" disabled={!capabilities.edit||locked}>
    <legend className="sr-only">Asset {index+1}</legend>
    <label htmlFor={`${field}-${asset.id}-what`} className="grid gap-1 text-sm">What it is<Input id={`${field}-${asset.id}-what`} maxLength={200} value={asset.description} placeholder="Server rack photo" onChange={e=>change(index,{description:e.target.value})}/></label>
    <label htmlFor={`${field}-${asset.id}-url`} className="grid gap-1 text-sm">Source link<Input id={`${field}-${asset.id}-url`} maxLength={2048} value={asset.sourceUrl} placeholder="https://" onChange={e=>change(index,{sourceUrl:e.target.value})}/></label>
    <label htmlFor={`${field}-${asset.id}-licence`} className="grid gap-1 text-sm">Licence<Input id={`${field}-${asset.id}-licence`} maxLength={300} value={asset.licence} placeholder="Creative Commons Attribution 2.0" onChange={e=>change(index,{licence:e.target.value})}/></label>
    <label htmlFor={`${field}-${asset.id}-code`} className="grid gap-1 text-sm">Licence short code<Input id={`${field}-${asset.id}-code`} maxLength={40} value={asset.licenceCode} placeholder="CC BY 2.0" onChange={e=>change(index,{licenceCode:e.target.value})}/></label>
    <label htmlFor={`${field}-${asset.id}-credit`} className="grid gap-1 text-sm sm:col-span-2">Credit text<Input id={`${field}-${asset.id}-credit`} maxLength={300} value={asset.credit} placeholder="Photo: name of the author" onChange={e=>change(index,{credit:e.target.value})}/></label>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:col-span-2"><span className="text-muted-foreground">Used in</span>{reel.scenes.map((scene,sceneIndex)=><label key={scene.id} className="flex items-center gap-1"><input type="checkbox" checked={asset.sceneIds.includes(scene.id)} onChange={e=>change(index,{sceneIds:e.target.checked?[...asset.sceneIds,scene.id]:asset.sceneIds.filter(id=>id!==scene.id)})}/>Scene {sceneIndex+1}</label>)}<Button type="button" size="icon" variant="ghost" className="ml-auto" aria-label={`Remove asset ${index+1}`} onClick={()=>edit(assets.filter((_,i)=>i!==index))}><Trash2 className="size-4"/></Button></div>
   </fieldset>)}
   {problems.map(problem=><p key={problem} role="alert" className="text-sm text-destructive">{problem}</p>)}
   <label htmlFor={`${field}-notes`} className="grid gap-1 text-sm">House-style notes<Textarea id={`${field}-notes`} maxLength={4000} value={notes} disabled={!capabilities.edit||locked} placeholder="Grounds and colours, caption typeface, device frames, motion and camera rules for the outside pipeline" onChange={e=>{setNotes(e.target.value);setDirty(true);setNotice('');}}/></label>
   {capabilities.edit&&<div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={locked||assets.length>=60} onClick={()=>edit([...assets,{id:crypto.randomUUID(),description:'',sourceUrl:'',licence:'',licenceCode:'',credit:'',sceneIds:[]}])}><Plus className="size-4"/>Add asset</Button><Button type="button" size="sm" disabled={locked||!dirty||problems.length>0} onClick={()=>void saveRecord()}><Save className="size-4"/>Save register and notes</Button>{dirty&&<Button type="button" size="sm" variant="ghost" disabled={locked} onClick={()=>setDirty(false)}>Discard changes</Button>}</div>}
   {reel.credits.line&&reel.credits.block&&<div className="grid gap-2">
    <label htmlFor={`${field}-line`} className="grid gap-1 text-sm">Credits line<Input id={`${field}-line`} readOnly value={reel.credits.line}/></label>
    <label htmlFor={`${field}-block`} className="grid gap-1 text-sm">Credits for the caption<Textarea id={`${field}-block`} readOnly value={reel.credits.block}/></label>
    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="ghost" onClick={()=>void copy(reel.credits.line!)}><ClipboardCopy className="size-4"/>Copy line</Button><Button type="button" size="sm" variant="ghost" onClick={()=>void copy(reel.credits.block!)}><ClipboardCopy className="size-4"/>Copy caption block</Button></div>
    <p className="text-xs text-muted-foreground">Built from the saved register. Paste it into the channel caption yourself; Maple does not edit the caption.</p>
   </div>}
  </div>

  <div className={block}>
   <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">Sound cue sheet</h4><span className="text-xs text-muted-foreground">{reel.cues.length}/300 cues</span></div>
   <p className="text-xs text-muted-foreground">Import a CSV with the columns time (seconds), cue, bus (voice, music or sfx) and note. Excel .xlsx files are not read: export the sheet as CSV first. Importing replaces the saved cues. Maple keeps the list; it does not play, mix or master audio.</p>
   {capabilities.edit&&<div className="flex flex-wrap gap-2"><input ref={cueFile} type="file" accept=".csv,text/csv" className="hidden" aria-label="Cue sheet CSV" onChange={pick(cueFile,importCues)}/><Button type="button" size="sm" variant="outline" disabled={!canWrite} onClick={()=>cueFile.current?.click()}><FileUp className="size-4"/>Import cue sheet (.csv)</Button>{reel.cues.length>0&&<Button type="button" size="sm" variant="ghost" disabled={!canWrite} onClick={()=>{if(window.confirm('Remove all saved cues?'))void write(()=>contentApi<ReelWire>(path+'/record','PUT',{revision:reel.revision,cues:[]}),'Cues removed.');}}><Trash2 className="size-4"/>Remove cues</Button>}</div>}
   {reel.cues.length>0&&<details className="text-sm"><summary className="cursor-pointer">Cues against the scene timeline</summary><div className="mt-2 space-y-2">
    {grouped.groups.map(group=><div key={group.sceneId}><p className="font-medium">Scene {group.index+1} · {seconds(group.startMs)} to {seconds(group.endMs)} · {group.cues.length} cue{group.cues.length===1?'':'s'}</p>{group.cues.length>0&&<ul className="text-muted-foreground">{group.cues.map((cue,i)=><li key={i}>{seconds(cue.timeMs)} · {cue.name}{cue.bus?` · ${cue.bus}`:''}{cue.note?` · ${cue.note}`:''}</li>)}</ul>}</div>)}
    {grouped.after.length>0&&<div><p className="font-medium text-amber-700 dark:text-amber-300">After the end of the storyboard · {grouped.after.length} cue{grouped.after.length===1?'':'s'}</p><ul className="text-muted-foreground">{grouped.after.map((cue,i)=><li key={i}>{seconds(cue.timeMs)} · {cue.name}{cue.bus?` · ${cue.bus}`:''}{cue.note?` · ${cue.note}`:''}</li>)}</ul></div>}
   </div></details>}
  </div>
 </section>;
}
