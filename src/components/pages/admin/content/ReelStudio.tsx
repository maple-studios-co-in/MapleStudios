"use client";

import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowDown,ArrowUp,Download,Film,Pause,Play,Plus,RefreshCw,Save,Trash2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {contentApi,type Channel,type Item} from './api';
import {message} from '../business/api';
import {drawReelPreview,mp4Mime,renderReelMp4} from './reel-renderer';

type Scene={id:string;durationMs:number;onScreenText:string;narration:string;visualDirection:string};
type SavedVersion={revision:number;scenes:Scene[];updatedAt:string};
type Reel={schemaVersion:1;itemId:string;channel:Channel;title:string;revision:number;scenes:Scene[];versions:SavedVersion[];sourceChanged:boolean};
type Wire={reel:Reel;capabilities:{edit:boolean;export:boolean}};
type Props={item:Item;projectId:string;channel:Channel;active:boolean;canEdit:boolean;otherDirty:boolean;onSaved:(channel?:Channel)=>Promise<void>;reportDirty:(section:string,dirty:boolean)=>void;onBusy:(busy:boolean)=>void};
const emptyScene=():Scene=>({id:crypto.randomUUID(),durationMs:5000,onScreenText:'',narration:'',visualDirection:''});
function download(content:string,name:string,type:string){downloadBlob(new Blob([content],{type}),name);}
function downloadBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function ReelStudio({item,projectId,channel,active,canEdit,otherDirty,onSaved,reportDirty,onBusy}:Props){
 const [data,setData]=useState<Wire|null>(null),[scenes,setScenes]=useState<Scene[]>([]),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[stale,setStale]=useState(false);
 const [previewError,setPreviewError]=useState<string|null>(null);
 const [selected,setSelected]=useState(0),[playing,setPlaying]=useState(false),[elapsed,setElapsed]=useState(0);
 const canvasRef=useRef<HTMLCanvasElement>(null),renderController=useRef<AbortController|null>(null);
 const [renderProgress,setRenderProgress]=useState<number|null>(null),[mp4Supported,setMp4Supported]=useState(false);
 useEffect(()=>{setMp4Supported(typeof MediaRecorder!=='undefined'&&!!mp4Mime(type=>MediaRecorder.isTypeSupported(type)));return()=>renderController.current?.abort();},[]);
 const dirtyRef=useRef(dirty);dirtyRef.current=dirty;
 const revisionRef=useRef(data?.reel.revision);revisionRef.current=data?.reel.revision;
 const field=useId(),path=`/projects/${projectId}/items/${item.id}/reel/${channel}`;
 useEffect(()=>{reportDirty('reel',dirty);},[dirty,reportDirty]);
 useEffect(()=>()=>reportDirty('reel',false),[reportDirty]);
 useEffect(()=>{
  if(!active)return;
  if(dirtyRef.current){setStale(revisionRef.current!==item.revision);return;}
  let cancelled=false;setError('');setData(null);setScenes([]);
  void contentApi<Wire>(path).then(value=>{if(cancelled)return;setData(value);setScenes(value.reel.scenes);setStale(false);setSelected(0);setElapsed(0);}).catch(e=>{if(!cancelled){setData(null);setError(message(e));}});
  return()=>{cancelled=true;};
 },[path,item.revision,active,reload]);
 useEffect(()=>{if(!active)setPlaying(false);},[active]);
 const total=scenes.reduce((sum,s)=>sum+s.durationMs,0);
 useEffect(()=>{if(!playing)return;const start=performance.now();const timer=window.setInterval(()=>{const time=performance.now()-start;setElapsed(Math.min(total,time));if(time>=total)setPlaying(false);},50);return()=>window.clearInterval(timer);},[playing,total]);
 let offset=0;const previewIndex=playing?scenes.findIndex(s=>{offset+=s.durationMs;return elapsed<offset;}):selected;
 const current=scenes[Math.max(0,previewIndex)]??scenes[0];
 useEffect(()=>{const ctx=canvasRef.current?.getContext('2d');if(ctx&&current)setPreviewError(drawReelPreview(ctx,current,Math.max(0,previewIndex),scenes.length));else setPreviewError(null);},[current,previewIndex,scenes.length]);
 const dataMatches=!!data&&data.reel.channel===channel&&data.reel.itemId===item.id;
 const editable=dataMatches&&canEdit&&data?.capabilities.edit&&!busy&&!stale&&!otherDirty;
 const valid=scenes.length>0&&scenes.length<=20&&total<=180000&&scenes.every(s=>Number.isSafeInteger(s.durationMs)&&s.durationMs>=500&&s.durationMs<=30000);
 const update=(next:Scene[])=>{setScenes(next);setDirty(true);setPlaying(false);setNotice('');setSelected(index=>Math.min(index,Math.max(0,next.length-1)));};
 const change=(index:number,patch:Partial<Scene>)=>update(scenes.map((s,i)=>i===index?{...s,...patch}:s));
 const move=(index:number,delta:number)=>{const next=[...scenes];[next[index],next[index+delta]]=[next[index+delta],next[index]];update(next);setSelected(index+delta);};
 async function action(work:()=>Promise<void>){setBusy(true);onBusy(true);setError('');setNotice('');setPlaying(false);try{await work();}catch(e){setError(message(e));}finally{setBusy(false);onBusy(false);}}
 async function save(restoreRevision?:number){if(!data||!dataMatches)return;await action(async()=>{const result=await contentApi<Wire>(path+(restoreRevision===undefined?'':'/restore'),restoreRevision===undefined?'PUT':'POST',{revision:data.reel.revision,...(restoreRevision===undefined?{scenes}:{restoreRevision})});setData(result);setScenes(result.reel.scenes);dirtyRef.current=false;setDirty(false);setStale(false);setNotice(restoreRevision===undefined?'Storyboard saved. Upload the edited MP4 when production is ready.':'Saved version restored as a new draft.');await onSaved(channel);});}
 async function exportFile(captions:boolean){if(!dataMatches)return;await action(async()=>{const result=await contentApi<{package:unknown;captionsSrt:string|null;warnings:string[]}>(path+'/export');if(captions){if(!result.captionsSrt)throw Error('Add narration to at least one scene to export captions.');download(result.captionsSrt,`reel-${channel}-${item.id}.srt`,'application/x-subrip');}else download(JSON.stringify(result,null,2),`reel-${channel}-${item.id}.json`,'application/json');setNotice('Exported the saved storyboard. Verify timing against the final recording.');});}
 async function renderVideo(){if(!dataMatches)return;await action(async()=>{const result=await contentApi<{package:{scenes:Scene[]}}>(path+'/export');const controller=new AbortController();renderController.current=controller;setRenderProgress(0);try{const blob=await renderReelMp4(result.package.scenes,controller.signal,setRenderProgress);downloadBlob(blob,`reel-${channel}-${item.id}.mp4`);setNotice('Silent template MP4 exported. Review it, add narration or footage in your editor if needed, then upload the final MP4.');}finally{renderController.current=null;setRenderProgress(null);}});}
 return <section className="space-y-4 rounded-xl border bg-card p-4" aria-label="Reel storyboard">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="flex items-center gap-2 font-semibold"><Film className="size-4"/>Reel storyboard</h3><p className="mt-1 text-sm text-muted-foreground">Plan each scene, preview the sequence, and hand off copy and timing to your editor.</p></div><span className="text-xs text-muted-foreground">{scenes.length}/20 scenes · {(total/1000).toFixed(1)} sec</span></div>
  {previewError&&<p role="alert" className="text-sm text-destructive">Preview: {previewError} Your scene draft is preserved.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {otherDirty&&<p className="text-sm text-muted-foreground">Save changes in the other sections before editing the storyboard.</p>}
  {stale&&<p role="alert" className="text-sm text-destructive">The creative changed while this draft was open. Copy any changes you want to keep, then discard and reload.</p>}
  {data?.reel.sourceChanged&&<p className="text-sm text-muted-foreground">The saved script changed since these scenes were created. Check the narration or create a new draft from the saved script.</p>}
  <div className="flex flex-wrap gap-2">
   <Button type="button" variant="outline" size="sm" disabled={!editable||dirty} onClick={()=>void action(async()=>{const result=await contentApi<{scenes:Scene[]}>(path+'/draft','POST',{revision:data!.reel.revision});update(result.scenes);setNotice('Draft scenes created from the saved script. Add on-screen copy and visual directions, check timing, then save.');})}><RefreshCw className="size-4"/>{scenes.length?'New draft from script':'Create scenes from script'}</Button>
   <Button type="button" variant="outline" size="sm" disabled={!editable||scenes.length>=20} onClick={()=>{update([...scenes,emptyScene()]);setSelected(scenes.length);}}><Plus className="size-4"/>Add scene</Button>
   <Button type="button" size="sm" disabled={!editable||!dirty||!valid} onClick={()=>void save()}><Save className="size-4"/>Save storyboard</Button>
   <Button type="button" variant="ghost" size="sm" disabled={busy||otherDirty} onClick={()=>{dirtyRef.current=false;setDirty(false);setPlaying(false);setData(null);setReload(n=>n+1);}}>{dirty?'Discard & reload':'Reload'}</Button>
  </div>
  {!data&&!error&&<p className="text-sm text-muted-foreground">Loading storyboard…</p>}
  {!scenes.length&&data&&<p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">Save the channel script first, then create a scene draft. You can also start with a blank scene.</p>}
  {scenes.length>0&&<div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
   <div className="space-y-3">{scenes.map((scene,index)=><article key={scene.id} className={`space-y-3 rounded-lg border p-3 ${selected===index?'border-primary/50':''}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="ghost" size="sm" onClick={()=>{setSelected(index);setPlaying(false);}}>Scene {index+1}</Button><div className="flex gap-1"><Button type="button" size="icon" variant="ghost" aria-label={`Move scene ${index+1} up`} disabled={!editable||index===0} onClick={()=>move(index,-1)}><ArrowUp className="size-4"/></Button><Button type="button" size="icon" variant="ghost" aria-label={`Move scene ${index+1} down`} disabled={!editable||index===scenes.length-1} onClick={()=>move(index,1)}><ArrowDown className="size-4"/></Button><Button type="button" size="icon" variant="ghost" aria-label={`Delete scene ${index+1}`} disabled={!editable} onClick={()=>update(scenes.filter((_,i)=>i!==index))}><Trash2 className="size-4"/></Button></div></div>
    <label htmlFor={`${field}-${scene.id}-duration`} className="grid gap-1 text-sm">Duration (seconds)<Input id={`${field}-${scene.id}-duration`} type="number" min={0.5} max={30} step={0.1} value={scene.durationMs/1000} disabled={!editable} onChange={e=>change(index,{durationMs:Math.round(Number(e.target.value)*1000)})}/></label>
    <label htmlFor={`${field}-${scene.id}-text`} className="grid gap-1 text-sm">On-screen text<Textarea id={`${field}-${scene.id}-text`} maxLength={240} value={scene.onScreenText} disabled={!editable} placeholder="A short headline viewers can read" onChange={e=>change(index,{onScreenText:e.target.value})}/></label>
    <label htmlFor={`${field}-${scene.id}-narration`} className="grid gap-1 text-sm">Narration<Textarea id={`${field}-${scene.id}-narration`} maxLength={2000} value={scene.narration} disabled={!editable} placeholder="The words to record for this scene" onChange={e=>change(index,{narration:e.target.value})}/></label>
    <label htmlFor={`${field}-${scene.id}-visual`} className="grid gap-1 text-sm">Visual direction<Textarea id={`${field}-${scene.id}-visual`} maxLength={2000} value={scene.visualDirection} disabled={!editable} placeholder="Footage, composition, movement or illustration notes" onChange={e=>change(index,{visualDirection:e.target.value})}/></label>
   </article>)}</div>
   <div className="space-y-3 lg:sticky lg:top-4 lg:self-start"><canvas ref={canvasRef} width={1080} height={1920} className="aspect-[9/16] w-full rounded-xl bg-[#200906]" role="img" aria-label={`Scene ${Math.max(0,previewIndex)+1}: ${current?.onScreenText||'Add on-screen text'}`}/><Button type="button" variant="outline" className="w-full" disabled={!valid} onClick={()=>{setElapsed(0);setPlaying(v=>!v);}}>{playing?<Pause className="size-4"/>:<Play className="size-4"/>}{playing?'Pause preview':'Play storyboard'}</Button><p className="text-xs text-muted-foreground">Silent template preview. Visual direction is an editor note; footage and narration audio are not included.</p></div>
  </div>}
  {scenes.length>0&&!valid&&<p role="alert" className="text-sm text-destructive">Use 0.5–30 seconds per scene, up to 180 seconds in total.</p>}
  {!!data?.reel.versions.length&&<label className="grid gap-1 text-sm">Restore a saved storyboard<select className="h-9 rounded-md border bg-background px-3 text-sm" value="" disabled={!editable||dirty} onChange={e=>{if(e.target.value)void save(Number(e.target.value));}}><option value="">Choose a version</option>{[...data.reel.versions].reverse().map(v=><option key={v.revision} value={v.revision}>Revision {v.revision} · {new Date(v.updatedAt).toLocaleString()}</option>)}</select></label>}
  <div className="flex flex-wrap gap-2 border-t pt-4"><Button type="button" size="sm" variant="outline" disabled={!dataMatches||!mp4Supported||!data?.capabilities.export||busy||dirty||otherDirty||!data.reel.scenes.length||data.reel.scenes.some(s=>!s.onScreenText.trim())} onClick={()=>void renderVideo()}><Film className="size-4"/>Silent template MP4</Button><Button type="button" size="sm" variant="outline" disabled={!dataMatches||!data?.capabilities.export||busy||dirty||otherDirty||!data.reel.scenes.length} onClick={()=>void exportFile(false)}><Download className="size-4"/>Production package</Button><Button type="button" size="sm" variant="outline" disabled={!dataMatches||!data?.capabilities.export||busy||dirty||otherDirty||!data.reel.scenes.some(s=>s.narration.trim())} onClick={()=>void exportFile(true)}><Download className="size-4"/>Captions (.srt)</Button></div>
  {renderProgress!==null&&createPortal(<div role="dialog" aria-modal="true" aria-label="Rendering silent template MP4" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"><div className="space-y-4 rounded-xl border bg-background p-6 shadow-xl"><p role="status" className="text-sm">Rendering {Math.round(renderProgress*100)}% · Keep this tab visible.</p><Button autoFocus type="button" variant="outline" onClick={()=>renderController.current?.abort()}>Cancel render</Button></div></div>,document.body)}
  <p className="text-xs text-muted-foreground">{mp4Supported?'MP4 export uses the fixed text-card template, with no audio or footage. Add on-screen text to every scene. Rendering takes the reel duration, up to 180 seconds and 100 MiB.':'This browser does not support MP4 recording. Use the production package and captions in your video editor.'}</p>
  <p className="text-xs text-muted-foreground">Saving starts a fresh review when needed. Export contains the saved scene plan and approximate caption cues. Attach the finished MP4 in the channel uploads before review.</p>
 </section>;
}
