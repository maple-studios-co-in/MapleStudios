"use client";

import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import dynamic from 'next/dynamic';
import {ArrowDown,ArrowUp,Clapperboard,Download,Film,Flag,Pause,Play,Plus,RefreshCw,Save,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {contentApi,type Channel,type Item} from './api';
import {message} from '../business/api';
import {drawReelPreview,mp4Mime,renderReelMp4} from './reel-renderer';
import {ReelProduction} from './ReelProduction';
import {ReelTemplate} from './ReelTemplate';
import {claimStatuses,cleanScenes,planProblems,type Beat,type Claim,type ClaimStatus,type ReelWire,type Scene,type Shot} from './reel-plan';

const ReelWorkspace=dynamic(()=>import('./reel/ReelWorkspace'),{ssr:false});
type Wire=ReelWire;
type Props={onReview:()=>void;item:Item;projectId:string;channel:Channel;active:boolean;canEdit:boolean;otherDirty:boolean;onSaved:(channel?:Channel)=>Promise<void>;reportDirty:(section:string,dirty:boolean)=>void;onBusy:(busy:boolean)=>void};
const emptyScene=():Scene=>({id:crypto.randomUUID(),durationMs:5000,onScreenText:'',narration:'',visualDirection:''});
function download(content:string,name:string,type:string){downloadBlob(new Blob([content],{type}),name);}
function downloadBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function ReelStudio({onReview,item,projectId,channel,active,canEdit,otherDirty,onSaved,reportDirty,onBusy}:Props){
 const [data,setData]=useState<Wire|null>(null),[scenes,setScenes]=useState<Scene[]>([]),[beats,setBeats]=useState<Beat[]>([]),[dirty,setDirty]=useState(false),[recordDirty,setRecordDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[stale,setStale]=useState(false);
 const [previewError,setPreviewError]=useState<string|null>(null);
 const [selected,setSelected]=useState(0),[playing,setPlaying]=useState(false),[elapsed,setElapsed]=useState(0);
 const canvasRef=useRef<HTMLCanvasElement>(null),renderController=useRef<AbortController|null>(null);
 const [renderProgress,setRenderProgress]=useState<number|null>(null),[mp4Supported,setMp4Supported]=useState(false);
 useEffect(()=>{setMp4Supported(typeof MediaRecorder!=='undefined'&&!!mp4Mime(type=>MediaRecorder.isTypeSupported(type)));return()=>renderController.current?.abort();},[]);
 // Either unsaved part keeps the open draft from being replaced by a reload.
 const dirtyRef=useRef(dirty||recordDirty);dirtyRef.current=dirty||recordDirty;
 // Set after a write whose response already holds the new revision, so the item refresh does not fetch it again.
 const fresh=useRef(false);
 const revisionRef=useRef(data?.reel.revision);revisionRef.current=data?.reel.revision;
 // While the workspace is open it keeps its own state. The page behind it is brought up to date once, when it closes.
 const [manual,showManual]=useState(false);
 const [workspace,setWorkspace]=useState(false),touched=useRef(false);
 const field=useId(),path=`/projects/${projectId}/items/${item.id}/reel/${channel}`;
 useEffect(()=>{reportDirty('reel',dirty||recordDirty);},[dirty,recordDirty,reportDirty]);
 useEffect(()=>()=>reportDirty('reel',false),[reportDirty]);
 useEffect(()=>{
  if(!active)return;
  if(fresh.current&&revisionRef.current===item.revision){fresh.current=false;return;}
  fresh.current=false;
  if(dirtyRef.current){setStale(revisionRef.current!==item.revision);return;}
  let cancelled=false;setError('');setData(null);setScenes([]);setBeats([]);
  void contentApi<Wire>(path).then(value=>{if(cancelled)return;setData(value);setScenes(value.reel.scenes);setBeats(value.reel.beats);setStale(false);setSelected(0);setElapsed(0);}).catch(e=>{if(!cancelled){setData(null);setError(message(e));}});
  return()=>{cancelled=true;};
 },[path,item.revision,active,reload]);
 useEffect(()=>{if(!active)setPlaying(false);},[active]);
 const total=scenes.reduce((sum,s)=>sum+s.durationMs,0);
 useEffect(()=>{if(!playing)return;const start=performance.now();const timer=window.setInterval(()=>{const time=performance.now()-start;setElapsed(Math.min(total,time));if(time>=total)setPlaying(false);},50);return()=>window.clearInterval(timer);},[playing,total]);
 let offset=0;const previewIndex=playing?scenes.findIndex(s=>{offset+=s.durationMs;return elapsed<offset;}):selected;
 const current=scenes[Math.max(0,previewIndex)]??scenes[0];
 useEffect(()=>{const ctx=canvasRef.current?.getContext('2d');if(ctx&&current)setPreviewError(drawReelPreview(ctx,current,Math.max(0,previewIndex),scenes.length));else setPreviewError(null);},[current,previewIndex,scenes.length,manual]);
 const dataMatches=!!data&&data.reel.channel===channel&&data.reel.itemId===item.id;
 const editable=dataMatches&&canEdit&&data?.capabilities.edit&&!busy&&!stale&&!otherDirty&&!recordDirty;
 const problems=planProblems(scenes,beats);
 const valid=scenes.length>0&&scenes.length<=20&&total<=180000&&scenes.every(s=>Number.isSafeInteger(s.durationMs)&&s.durationMs>=500&&s.durationMs<=30000)&&problems.length===0;
 const update=(next:Scene[])=>{setScenes(next);setDirty(true);setPlaying(false);setNotice('');setSelected(index=>Math.min(index,Math.max(0,next.length-1)));};
 const change=(index:number,patch:Partial<Scene>)=>update(scenes.map((s,i)=>i===index?{...s,...patch}:s));
 const editBeats=(next:Beat[],nextScenes=scenes)=>{setBeats(next);update(nextScenes);};
 const changeShot=(index:number,shotIndex:number,patch:Partial<Shot>)=>change(index,{shots:(scenes[index].shots??[]).map((shot,i)=>i===shotIndex?{...shot,...patch}:shot)});
 const changeClaim=(index:number,claimIndex:number,patch:Partial<Claim>)=>change(index,{claims:(scenes[index].claims??[]).map((claim,i)=>i===claimIndex?{...claim,...patch}:claim)});
 const move=(index:number,delta:number)=>{const next=[...scenes];[next[index],next[index+delta]]=[next[index+delta],next[index]];update(next);setSelected(index+delta);};
 async function action(work:()=>Promise<void>){setBusy(true);onBusy(true);setError('');setNotice('');setPlaying(false);try{await work();}catch(e){setError(message(e));}finally{setBusy(false);onBusy(false);}}
 async function save(restoreRevision?:number){if(!data||!dataMatches)return;await action(async()=>{const result=await contentApi<Wire>(path+(restoreRevision===undefined?'':'/restore'),restoreRevision===undefined?'PUT':'POST',{revision:data.reel.revision,...(restoreRevision===undefined?{scenes:cleanScenes(scenes),beats:beats.map(b=>({id:b.id,name:b.name.trim()}))}:{restoreRevision})});fresh.current=true;setData(result);setScenes(result.reel.scenes);setBeats(result.reel.beats);dirtyRef.current=false;setDirty(false);setStale(false);setNotice(restoreRevision===undefined?'Storyboard saved. Upload the edited MP4 when production is ready.':'Saved version restored as a new draft.');await onSaved(channel);});}
 // One write to the production record. The response is the new saved state; errors go back to the panel that asked.
 async function runRecord(work:()=>Promise<Wire>){if(!dataMatches)return 'Reload the storyboard first.';setBusy(true);onBusy(true);setError('');setNotice('');setPlaying(false);try{const result=await work();fresh.current=true;setData(result);await onSaved(channel);return null;}catch(e){return message(e);}finally{setBusy(false);onBusy(false);}}
 async function exportFile(captions:boolean){if(!dataMatches)return;await action(async()=>{const result=await contentApi<{package:unknown;captionsSrt:string|null;warnings:string[]}>(path+'/export');if(captions){if(!result.captionsSrt)throw Error('Add narration to at least one scene to export captions.');download(result.captionsSrt,`reel-${channel}-${item.id}.srt`,'application/x-subrip');}else download(JSON.stringify(result,null,2),`reel-${channel}-${item.id}.json`,'application/json');setNotice('Exported the saved storyboard. Verify timing against the final recording.');});}
 async function renderVideo(){if(!dataMatches)return;await action(async()=>{const result=await contentApi<{package:{scenes:Scene[]}}>(path+'/export');const controller=new AbortController();renderController.current=controller;setRenderProgress(0);try{const blob=await renderReelMp4(result.package.scenes,controller.signal,setRenderProgress);downloadBlob(blob,`reel-${channel}-${item.id}.mp4`);setNotice('Silent template MP4 exported. Review it, add narration or footage in your editor if needed, then upload the final MP4.');}finally{renderController.current=null;setRenderProgress(null);}});}
 return <section className="space-y-4 rounded-xl border bg-card p-4" aria-label="Reel storyboard">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="flex items-center gap-2 font-semibold"><Film className="size-4"/>Reel storyboard</h3><p className="mt-1 text-sm text-muted-foreground">Build scenes from the saved copy, check the timing and prepare the video for review.</p></div><span className="text-xs text-muted-foreground">{scenes.length}/20 scenes · {(total/1000).toFixed(1)} sec</span></div>
  {item.artDirection&&<p className="rounded-lg bg-accent p-3 text-sm">{item.artDirection}</p>}
  {dataMatches&&data?.features?.team&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"><div><p className="text-sm font-semibold">Make this reel with the reel team</p><p className="mt-1 text-sm text-muted-foreground">Choose a direction, then shape the storyboard, pictures, sound and video in one place.</p></div><Button type="button" disabled={busy||dirty||recordDirty||otherDirty||stale} onClick={()=>setWorkspace(true)}><Clapperboard className="size-4"/>Open the reel workspace</Button></div>}
  {workspace&&dataMatches&&data&&<ReelWorkspace projectId={projectId} itemId={item.id} channel={channel} title={item.title} canEdit={canEdit&&data.capabilities.edit} initial={data} onChanged={async()=>{touched.current=true;}} onClose={async review=>{setWorkspace(false);setReload(n=>n+1);try{if(touched.current||review)await onSaved(channel);touched.current=false;if(review)onReview();}catch(e){setError(message(e));}}}/>}
  {previewError&&<p role="alert" className="text-sm text-destructive">Preview: {previewError} Your scene draft is preserved.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {otherDirty&&<p className="text-sm text-muted-foreground">Save changes in the other sections before editing the storyboard.</p>}
  {stale&&<p role="alert" className="text-sm text-destructive">The creative changed while this draft was open. Copy any changes you want to keep, then discard and reload.</p>}
  {!!data?.reel.flags.length&&<div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"><p className="flex items-center gap-2 font-medium"><Flag className="size-4"/>{data.reel.flags.length} open flag{data.reel.flags.length===1?'':'s'} to settle before review</p><ul className="mt-1 list-disc pl-5 text-muted-foreground">{data.reel.flags.map(flag=><li key={flag.message}>{flag.message}</li>)}</ul><p className="mt-1 text-xs text-muted-foreground">Flags come from the saved plan. They do not stop a save or a review request; they are shown to the reviewer and kept with each stills round.</p></div>}
  {data?.reel.sourceChanged&&<p className="text-sm text-muted-foreground">The saved script changed since these scenes were created. Check the narration or create a new draft from the saved script.</p>}
  {dataMatches&&data?.features?.team&&<Button type="button" variant="ghost" aria-expanded={manual} disabled={dirty||busy||recordDirty} onClick={()=>{setPlaying(false);showManual(!manual)}}>{manual?"Hide manual tools":"Manual storyboard and production tools"}</Button>}
  {(!data?.features?.team||manual)&&<>
  <div className="flex flex-wrap gap-2">
   <Button type="button" variant="outline" size="sm" disabled={!editable||dirty} onClick={()=>void action(async()=>{const result=await contentApi<{scenes:Scene[]}>(path+'/draft','POST',{revision:data!.reel.revision});update(result.scenes);setNotice('Draft scenes created from the saved script. Add on-screen copy and visual directions, check timing, then save.');})}><RefreshCw className="size-4"/>{scenes.length?'New draft from script':'Create scenes from script'}</Button>
   <Button type="button" variant="outline" size="sm" disabled={!editable||scenes.length>=20} onClick={()=>{update([...scenes,emptyScene()]);setSelected(scenes.length);}}><Plus className="size-4"/>Add scene</Button>
   <Button type="button" size="sm" disabled={!editable||!dirty||!valid} onClick={()=>void save()}><Save className="size-4"/>Save storyboard</Button>
   <Button type="button" variant="ghost" size="sm" disabled={busy||otherDirty} onClick={()=>{dirtyRef.current=false;setDirty(false);setRecordDirty(false);setPlaying(false);setData(null);setReload(n=>n+1);}}>{dirty||recordDirty?'Discard & reload':'Reload'}</Button>
  </div>
  {!data&&!error&&<p className="text-sm text-muted-foreground">Loading storyboard…</p>}
  {!scenes.length&&data&&<p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">Save the channel script first, then create a scene draft. You can also start with a blank scene.</p>}
  {recordDirty&&<p className="text-sm text-muted-foreground">Save or discard the asset register changes below before editing the storyboard.</p>}
  {data&&scenes.length>0&&<div className="space-y-2 rounded-lg border p-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">Beats</h4><Button type="button" size="sm" variant="outline" disabled={!editable||beats.length>=20} onClick={()=>editBeats([...beats,{id:crypto.randomUUID(),name:''}])}><Plus className="size-4"/>Add beat</Button></div>
   {!beats.length&&<p className="text-xs text-muted-foreground">Group scenes into named beats, such as Hook or The race. Beats are optional.</p>}
   {beats.map((beat,index)=><div key={beat.id} className="flex items-center gap-2"><Input aria-label={`Beat ${index+1} name`} maxLength={80} value={beat.name} disabled={!editable} placeholder="Hook" onChange={e=>editBeats(beats.map((b,i)=>i===index?{...b,name:e.target.value}:b))}/><span className="shrink-0 text-xs text-muted-foreground">{scenes.filter(s=>s.beatId===beat.id).length} scene{scenes.filter(s=>s.beatId===beat.id).length===1?'':'s'}</span><Button type="button" size="icon" variant="ghost" aria-label={`Delete beat ${index+1}`} disabled={!editable} onClick={()=>editBeats(beats.filter((_,i)=>i!==index),scenes.map(s=>s.beatId===beat.id?{...s,beatId:undefined}:s))}><Trash2 className="size-4"/></Button></div>)}
  </div>}
  {scenes.length>0&&<div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
   <div className="space-y-3">{scenes.map((scene,index)=><article key={scene.id} className={`space-y-3 rounded-lg border p-3 ${selected===index?'border-primary/50':''}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="ghost" size="sm" onClick={()=>{setSelected(index);setPlaying(false);}}>Scene {index+1}</Button><div className="flex gap-1"><Button type="button" size="icon" variant="ghost" aria-label={`Move scene ${index+1} up`} disabled={!editable||index===0} onClick={()=>move(index,-1)}><ArrowUp className="size-4"/></Button><Button type="button" size="icon" variant="ghost" aria-label={`Move scene ${index+1} down`} disabled={!editable||index===scenes.length-1} onClick={()=>move(index,1)}><ArrowDown className="size-4"/></Button><Button type="button" size="icon" variant="ghost" aria-label={`Delete scene ${index+1}`} disabled={!editable} onClick={()=>update(scenes.filter((_,i)=>i!==index))}><Trash2 className="size-4"/></Button></div></div>
    <label htmlFor={`${field}-${scene.id}-duration`} className="grid gap-1 text-sm">Duration (seconds)<Input id={`${field}-${scene.id}-duration`} type="number" min={0.5} max={30} step={0.1} value={scene.durationMs/1000} disabled={!editable} onChange={e=>change(index,{durationMs:Math.round(Number(e.target.value)*1000)})}/></label>
    <label htmlFor={`${field}-${scene.id}-text`} className="grid gap-1 text-sm">On-screen text<Textarea id={`${field}-${scene.id}-text`} maxLength={240} value={scene.onScreenText} disabled={!editable} placeholder="A short headline viewers can read" onChange={e=>change(index,{onScreenText:e.target.value})}/></label>
    <label htmlFor={`${field}-${scene.id}-narration`} className="grid gap-1 text-sm">Narration<Textarea id={`${field}-${scene.id}-narration`} maxLength={2000} value={scene.narration} disabled={!editable} placeholder="The words to record for this scene" onChange={e=>change(index,{narration:e.target.value})}/></label>
    <label htmlFor={`${field}-${scene.id}-visual`} className="grid gap-1 text-sm">Visual direction<Textarea id={`${field}-${scene.id}-visual`} maxLength={2000} value={scene.visualDirection} disabled={!editable} placeholder="Footage, composition, movement or illustration notes" onChange={e=>change(index,{visualDirection:e.target.value})}/></label>
    <div className="grid gap-3 sm:grid-cols-2">
     <label htmlFor={`${field}-${scene.id}-beat`} className="grid gap-1 text-sm">Beat<select id={`${field}-${scene.id}-beat`} className="h-9 rounded-md border bg-background px-3 text-sm" value={scene.beatId??''} disabled={!editable||!beats.length} onChange={e=>change(index,{beatId:e.target.value||undefined})}><option value="">No beat</option>{beats.map((beat,i)=><option key={beat.id} value={beat.id}>{beat.name.trim()||`Beat ${i+1}`}</option>)}</select></label>
     <label htmlFor={`${field}-${scene.id}-starts`} className="grid gap-1 text-sm">Starts on (voiceover word)<Input id={`${field}-${scene.id}-starts`} maxLength={120} value={scene.startsOn??''} disabled={!editable} placeholder="The word this scene cuts in on" onChange={e=>change(index,{startsOn:e.target.value})}/></label>
    </div>
    <details className="rounded-md border p-2" open={!!scene.shots?.length}><summary className="cursor-pointer text-sm font-medium">Shots · {scene.shots?.length??0}</summary><div className="mt-2 space-y-2">
     {(scene.shots??[]).map((shot,shotIndex)=><div key={shot.id} className="grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,160px)_auto]"><Input aria-label={`Scene ${index+1} shot ${shotIndex+1} start in seconds`} type="number" min={0} max={scene.durationMs/1000} step={0.1} value={shot.startMs/1000} disabled={!editable} onChange={e=>changeShot(index,shotIndex,{startMs:Math.round(Number(e.target.value)*1000)})}/><Input aria-label={`Scene ${index+1} shot ${shotIndex+1} description`} maxLength={500} value={shot.description} disabled={!editable} placeholder="What the shot shows" onChange={e=>changeShot(index,shotIndex,{description:e.target.value})}/><Input aria-label={`Scene ${index+1} shot ${shotIndex+1} starting word`} maxLength={120} value={shot.startsOn??''} disabled={!editable} placeholder="Starts on (optional)" onChange={e=>changeShot(index,shotIndex,{startsOn:e.target.value})}/><Button type="button" size="icon" variant="ghost" aria-label={`Delete scene ${index+1} shot ${shotIndex+1}`} disabled={!editable} onClick={()=>change(index,{shots:scene.shots!.filter((_,i)=>i!==shotIndex)})}><Trash2 className="size-4"/></Button></div>)}
     <p className="text-xs text-muted-foreground">Start times are seconds from the start of this scene.</p>
     <Button type="button" size="sm" variant="outline" disabled={!editable||(scene.shots?.length??0)>=12} onClick={()=>change(index,{shots:[...(scene.shots??[]),{id:crypto.randomUUID(),startMs:0,description:''}]})}><Plus className="size-4"/>Add shot</Button>
    </div></details>
    <details className="rounded-md border p-2" open={!!scene.claims?.length}><summary className="cursor-pointer text-sm font-medium">On-screen claims · {scene.claims?.length??0}{scene.claims?.some(c=>c.status==='unverified')?' · not all verified':''}</summary><div className="mt-2 space-y-3">
     {(scene.claims??[]).map((claim,claimIndex)=><div key={claim.id} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2">
      <label htmlFor={`${field}-${claim.id}-text`} className="grid gap-1 text-sm sm:col-span-2">Claim as shown on screen<Input id={`${field}-${claim.id}-text`} maxLength={300} value={claim.text} disabled={!editable} onChange={e=>changeClaim(index,claimIndex,{text:e.target.value})}/></label>
      <label htmlFor={`${field}-${claim.id}-status`} className="grid gap-1 text-sm">Status<select id={`${field}-${claim.id}-status`} className="h-9 rounded-md border bg-background px-3 text-sm" value={claim.status} disabled={!editable} onChange={e=>changeClaim(index,claimIndex,{status:e.target.value as ClaimStatus})}>{Object.entries(claimStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label htmlFor={`${field}-${claim.id}-read`} className="grid gap-1 text-sm">Date read<Input id={`${field}-${claim.id}-read`} type="date" value={claim.readOn??''} disabled={!editable} onChange={e=>changeClaim(index,claimIndex,{readOn:e.target.value})}/></label>
      <label htmlFor={`${field}-${claim.id}-source`} className="grid gap-1 text-sm sm:col-span-2">Primary source link<Input id={`${field}-${claim.id}-source`} maxLength={2048} value={claim.sourceUrl??''} disabled={!editable} placeholder="https://" onChange={e=>changeClaim(index,claimIndex,{sourceUrl:e.target.value})}/></label>
      {claim.status==='attributed'&&<label htmlFor={`${field}-${claim.id}-who`} className="grid gap-1 text-sm sm:col-span-2">Whose claim it is<Input id={`${field}-${claim.id}-who`} maxLength={120} value={claim.attributedTo??''} disabled={!editable} placeholder="The vendor or person making the claim" onChange={e=>changeClaim(index,claimIndex,{attributedTo:e.target.value})}/></label>}
      <div className="sm:col-span-2"><Button type="button" size="sm" variant="ghost" disabled={!editable} onClick={()=>change(index,{claims:scene.claims!.filter((_,i)=>i!==claimIndex)})}><Trash2 className="size-4"/>Remove claim</Button></div>
     </div>)}
     <p className="text-xs text-muted-foreground">Read each claim in its primary source. Cut what cannot be confirmed; a cut claim stays in this record and is left out of the production package.</p>
     <Button type="button" size="sm" variant="outline" disabled={!editable||(scene.claims?.length??0)>=10} onClick={()=>change(index,{claims:[...(scene.claims??[]),{id:crypto.randomUUID(),text:'',status:'unverified'}]})}><Plus className="size-4"/>Add claim</Button>
    </div></details>
   </article>)}</div>
   <div className="space-y-3 lg:sticky lg:top-4 lg:self-start"><canvas ref={canvasRef} width={1080} height={1920} className="aspect-[9/16] w-full rounded-xl bg-[#200906]" role="img" aria-label={`Scene ${Math.max(0,previewIndex)+1}: ${current?.onScreenText||'Add on-screen text'}`}/><Button type="button" variant="outline" className="w-full" disabled={!valid} onClick={()=>{setElapsed(0);setPlaying(v=>!v);}}>{playing?<Pause className="size-4"/>:<Play className="size-4"/>}{playing?'Pause preview':'Play storyboard'}</Button><p className="text-xs text-muted-foreground">Silent template preview. Visual direction is an editor note; footage and narration audio are not included.</p></div>
  </div>}
  {scenes.length>0&&!valid&&!problems.length&&<p role="alert" className="text-sm text-destructive">Use 0.5–30 seconds per scene, up to 180 seconds in total.</p>}
  {problems.map(problem=><p key={problem} role="alert" className="text-sm text-destructive">{problem}</p>)}
  {!!data?.reel.versions.length&&<label className="grid gap-1 text-sm">Restore a saved storyboard<select className="h-9 rounded-md border bg-background px-3 text-sm" value="" disabled={!editable||dirty} onChange={e=>{if(e.target.value)void save(Number(e.target.value));}}><option value="">Choose a version</option>{[...data.reel.versions].reverse().map(v=><option key={v.revision} value={v.revision}>Revision {v.revision} · {new Date(v.updatedAt).toLocaleString()}</option>)}</select></label>}
  <div className="flex flex-wrap gap-2 border-t pt-4"><Button type="button" size="sm" variant="outline" disabled={!dataMatches||!mp4Supported||!data?.capabilities.export||busy||dirty||recordDirty||otherDirty||!data.reel.scenes.length||data.reel.scenes.some(s=>!s.onScreenText.trim())} onClick={()=>void renderVideo()}><Film className="size-4"/>Silent template MP4</Button><Button type="button" size="sm" variant="outline" disabled={!dataMatches||!data?.capabilities.export||busy||dirty||recordDirty||otherDirty||!data.reel.scenes.length} onClick={()=>void exportFile(false)}><Download className="size-4"/>Production package</Button><Button type="button" size="sm" variant="outline" disabled={!dataMatches||!data?.capabilities.export||busy||dirty||recordDirty||otherDirty||!data.reel.scenes.some(s=>s.narration.trim())} onClick={()=>void exportFile(true)}><Download className="size-4"/>Captions (.srt)</Button></div>
  {renderProgress!==null&&createPortal(<div role="dialog" aria-modal="true" aria-label="Rendering silent template MP4" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"><div className="space-y-4 rounded-xl border bg-background p-6 shadow-xl"><p role="status" className="text-sm">Rendering {Math.round(renderProgress*100)}% · Keep this tab visible.</p><Button autoFocus type="button" variant="outline" onClick={()=>renderController.current?.abort()}>Cancel render</Button></div></div>,document.body)}
  <p className="text-xs text-muted-foreground">{mp4Supported?'MP4 export uses the fixed text-card template, with no audio or footage. Add on-screen text to every scene. Rendering takes the reel duration, up to 180 seconds and 100 MiB.':'This browser does not support MP4 recording. Use the production package and captions in your video editor.'}</p>
  <p className="text-xs text-muted-foreground">Saving the storyboard starts a fresh channel review when needed and makes an earlier stills approval outdated. The production package holds the saved beats, scenes, shots, claims that are not cut, the asset register, credits, sound cues and style notes in one file for the outside pipeline.</p>
  {!workspace&&dataMatches&&data&&data.features?.videoClips&&(data.capabilities.edit||data.reel.template)&&<ReelTemplate projectId={projectId} itemId={item.id} path={path} revision={data.reel.revision} hasStoryboard={data.reel.storyboardRevision!==null} applied={data.reel.template}
   canApply={data.capabilities.edit&&canEdit&&data.capabilities.upload} locked={busy||stale||otherDirty||dirty||recordDirty} run={runRecord}/>}
  {!workspace&&dataMatches&&data&&data.reel.storyboardRevision!==null&&<ReelProduction reel={data.reel} viewerId={data.viewerId} capabilities={{...data.capabilities,edit:data.capabilities.edit&&canEdit}} projectId={projectId} path={path} locked={busy||stale||otherDirty||dirty} run={runRecord} onDirty={setRecordDirty} videoClips={data.features?.videoClips!==false}/>}
  </>}
 </section>;
}
