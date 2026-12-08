"use client";

import {useCallback,useEffect,useId,useState} from 'react';
import {ArrowDown,ArrowUp,Clapperboard,Film,Play,Save,Trash2,Type} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {contentApi,readAsset,uploadAsset} from './api';
import {message} from '../business/api';
import {activeRender,cutMs,drawCard,drawOverlay,editBody,editFromChosen,editMs,editProblems,editSpeeds,missingLine,overlayPlaces,readyRender,renderLine,sourceLine,
 type EditCut,type EditRender,type EditSound,type EditView,type OverlayPlace} from './reel-edit';

/**
 * Putting the reel together: the chosen takes in order as cuts, each with its in and out points, speed, text and join,
 * rendered into one MP4 on the server. Text is drawn here, by Maple, and uploaded as an image before the render; the
 * server never draws text. A render sends nothing to any provider and costs nothing.
 */
type Props={projectId:string;itemId:string;path:string;revision:number;locked:boolean;blocked:boolean;uploadsEnabled:boolean;stillsApproved:boolean;onAttachFinal:(assetId:string)=>Promise<boolean>};
const block='space-y-3 rounded-lg border p-3';
const seconds=(ms:number)=>Math.round(ms/100)/10;

/** The finished video. It is private and can be many megabytes, so it is fetched only when the person asks to play it. */
function Rendered({projectId,render}:{projectId:string;render:EditRender}){
 const [src,setSrc]=useState(''),[state,setState]=useState<'idle'|'loading'|'failed'>('idle');
 useEffect(()=>()=>{if(src)URL.revokeObjectURL(src);},[src]);
 async function play(){
  if(!render.assetId||!render.size){setState('failed');return;}
  setState('loading');
  try{const blob=await readAsset(projectId,{id:render.assetId,mime:'video/mp4',size:render.size},new AbortController().signal);setSrc(URL.createObjectURL(blob));setState('idle');}
  catch{setState('failed');}
 }
 if(src)return <video src={src} controls playsInline preload="metadata" aria-label="The finished video" className="aspect-[9/16] w-48 rounded-md border bg-black"/>;
 return <Button type="button" size="sm" variant="outline" disabled={state==='loading'} onClick={()=>void play()}><Play className="size-4"/>{state==='loading'?'Loading…':state==='failed'?'It could not be loaded. Try again':'Play the finished video'}</Button>;
}

export function ReelEdit({projectId,itemId,path,revision,locked,blocked,uploadsEnabled,stillsApproved,onAttachFinal}:Props){
 const base=path+'/edit',field=useId(),itemPath=`/projects/${projectId}/items/${itemId}`;
 const [view,setView]=useState<EditView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 // The edit as it is being worked on. It follows the saved one until the person changes it.
 const [cuts,setCuts]=useState<EditCut[]|null>(null),[sound,setSound]=useState<EditSound>({kind:'none'}),[dirty,setDirty]=useState(false);
 // The text being typed for one cut, or for a new card, and where it goes.
 const [text,setText]=useState<Record<string,string>>({}),[place,setPlace]=useState<OverlayPlace>('lower'),[card,setCard]=useState(''),[cardSeconds,setCardSeconds]=useState(2);
 const load=useCallback(async()=>{try{setView(await contentApi<EditView>(base));setError('');}catch(e){setError(message(e));}},[base]);
 useEffect(()=>{void load();},[load,revision]);
 useEffect(()=>{if(view&&!dirty){setCuts(view.edit?.cuts??null);setSound(view.edit?.sound??{kind:'none'});}},[view,dirty]);
 const running=view?activeRender(view):undefined;
 useEffect(()=>{if(!running)return;const timer=window.setInterval(()=>{void load();},4000);return()=>window.clearInterval(timer);},[running,load]);
 async function act(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(message(e));}finally{setBusy(false);}}
 if(!view)return <div className={block}><h4 className="text-sm font-semibold">Edit and render</h4>{error?<p role="alert" className="text-sm text-destructive">{error}</p>:<p role="status" className="text-sm text-muted-foreground">Loading the edit…</p>}</div>;
 const dissolve=view.tools.available&&view.tools.dissolve,may=view.capabilities.edit&&!locked&&!blocked,list=cuts??[];
 const problems=cuts?editProblems(list,view.takes,view.limits,dissolve):[],ready=readyRender(view),latest=view.renders[0];
 const change=(next:EditCut[])=>{setCuts(next);setDirty(true);setNotice('');};
 const patch=(index:number,part:Partial<EditCut>)=>change(list.map((cut,i)=>i===index?{...cut,...part}:cut));
 const move=(index:number,by:number)=>{const next=[...list],[cut]=next.splice(index,1);next.splice(index+by,0,cut!);change(next);};
 function start(){const first=editFromChosen(view!.takes,()=>crypto.randomUUID());if(!first.cuts.length){setError('Choose a take for at least one scene first.');return;}setCuts(first.cuts);setSound(first.talking?{kind:'asset',assetId:first.talking.assetId,startMs:0}:{kind:'none'});setDirty(true);setNotice([`A first edit from the chosen takes: ${first.cuts.length} cut${first.cuts.length===1?'':'s'}.`,missingLine(first.missing),first.talking?'The sound is the talking take’s.':''].filter(Boolean).join(' '));}
 /** Draws text with Maple's renderer onto a frame of the reel's size and uploads the image to the item. */
 async function image(draw:(ctx:CanvasRenderingContext2D)=>void,name:string){
  const canvas=document.createElement('canvas');canvas.width=view!.limits.width;canvas.height=view!.limits.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('This browser cannot draw the text. Try another browser.');
  draw(ctx);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('The text could not be drawn.');
  return (await uploadAsset(itemPath,new File([blob],name,{type:'image/png'}),()=>{})).id;
 }
 const addText=(index:number)=>act(async()=>{const words=(text[list[index]!.id]??'').trim();if(!words)throw Error('Type the text first.');const assetId=await image(ctx=>{drawOverlay(ctx,words,place);},'overlay.png');patch(index,{overlay:{assetId,fadeMs:Math.min(300,Math.floor(cutMs(list[index]!)/2))}});setText(current=>({...current,[list[index]!.id]:''}));});
 const addCard=()=>act(async()=>{const words=card.trim();if(!words)throw Error('Type the card’s text first.');const assetId=await image(ctx=>{drawCard(ctx,words);},'card.png');change([...list,{id:crypto.randomUUID(),source:{kind:'image',assetId},inMs:0,outMs:Math.round(cardSeconds*1000),speed:1,join:'cut'}]);setCard('');});
 const save=()=>act(async()=>{const saved=await contentApi<{edit:NonNullable<EditView['edit']>}>(base,'PUT',{revision:view.edit?.revision??0,edit:editBody(list,sound)});setDirty(false);setNotice('Edit saved.');setView({...view,edit:saved.edit});});
 const render=()=>act(async()=>{await contentApi(`${base}/renders`,'POST',{eventId:crypto.randomUUID(),revision:view.edit!.revision});setNotice('The video is being put together. It appears here when it is ready.');await load();});
 const talking=view.takes.filter(take=>take.audio);
 return <div className={block}>
  <h4 className="text-sm font-semibold">Edit and render</h4>
  <p className="text-xs text-muted-foreground">Put the chosen takes in order as cuts, trim them, add text, and render one {view.limits.width}×{view.limits.height} MP4 on the server. Rendering sends nothing to an AI provider and costs nothing. Text is drawn by Maple before the render, so it comes out exactly as written.</p>
  {!view.tools.available&&<p role="status" className="rounded-md border border-amber-300 p-2 text-sm text-amber-700 dark:text-amber-300">{view.tools.reason} You can still make and save the edit.</p>}
  {view.tools.available&&!view.tools.dissolve&&<p className="text-xs text-muted-foreground">The video tool on this server has no dissolve, so every join is a hard cut.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {may&&<div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant={cuts?'outline':'default'} disabled={busy} onClick={()=>{if(cuts&&!window.confirm('Replace the cuts with a new edit from the chosen takes?'))return;start();}}><Film className="size-4"/>{cuts?'Start again from the chosen takes':'Start an edit from the chosen takes'}</Button></div>}
  {cuts&&<>
   <ol className="space-y-2">{list.map((cut,index)=>{const n=index+1,isImage=cut.source.kind==='image';return <li key={cut.id} className="space-y-2 rounded-md border p-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Cut {n} <span className="font-normal text-muted-foreground">· {sourceLine(cut,view.takes)} · {seconds(cutMs(cut))} s on screen{cut.overlay?' · has text':''}</span></p>
     {may&&<div className="flex gap-1">
      <Button type="button" size="sm" variant="ghost" className="h-8 px-2" disabled={index===0} aria-label={`Move cut ${n} earlier`} onClick={()=>move(index,-1)}><ArrowUp className="size-3.5"/></Button>
      <Button type="button" size="sm" variant="ghost" className="h-8 px-2" disabled={index===list.length-1} aria-label={`Move cut ${n} later`} onClick={()=>move(index,1)}><ArrowDown className="size-3.5"/></Button>
      <Button type="button" size="sm" variant="ghost" className="h-8 px-2" aria-label={`Remove cut ${n}`} onClick={()=>change(list.filter((_,i)=>i!==index))}><Trash2 className="size-3.5"/></Button>
     </div>}</div>
    <fieldset className="grid gap-2 sm:grid-cols-4" disabled={!may}><legend className="sr-only">Cut {n}</legend>
     {!isImage&&<label htmlFor={`${field}-in-${index}`} className="grid gap-1 text-xs">Start, seconds<Input id={`${field}-in-${index}`} type="number" min={0} step={0.1} className="h-8" value={seconds(cut.inMs)} onChange={e=>patch(index,{inMs:Math.max(0,Math.round(Number(e.target.value)*1000))})}/></label>}
     <label htmlFor={`${field}-out-${index}`} className="grid gap-1 text-xs">{isImage?'Held for, seconds':'End, seconds'}<Input id={`${field}-out-${index}`} type="number" min={0.1} step={0.1} className="h-8" value={seconds(cut.outMs)} onChange={e=>patch(index,{outMs:Math.max(0,Math.round(Number(e.target.value)*1000))})}/></label>
     {!isImage&&<label htmlFor={`${field}-speed-${index}`} className="grid gap-1 text-xs">Speed<select id={`${field}-speed-${index}`} className="h-8 rounded-md border bg-background px-2" value={cut.speed} onChange={e=>patch(index,{speed:Number(e.target.value)})}>{editSpeeds.map(speed=><option key={speed} value={speed}>{speed}×</option>)}</select></label>}
     {index>0&&<label htmlFor={`${field}-join-${index}`} className="grid gap-1 text-xs">Joins cut {index} with<select id={`${field}-join-${index}`} className="h-8 rounded-md border bg-background px-2" value={cut.join} onChange={e=>patch(index,{join:e.target.value as EditCut['join'],...(e.target.value==='dissolve'?{joinMs:cut.joinMs??500}:{})})}><option value="cut">A hard cut</option>{dissolve&&<option value="dissolve">A dissolve</option>}</select></label>}
    </fieldset>
    {may&&(cut.overlay
     ?<Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" aria-label={`Remove the text from cut ${n}`} onClick={()=>patch(index,{overlay:undefined})}>Remove the text</Button>
     :<div className="flex flex-wrap items-end gap-2">
      <label htmlFor={`${field}-text-${index}`} className="grid flex-1 gap-1 text-xs">Text over cut {n}<Input id={`${field}-text-${index}`} className="h-8" maxLength={240} value={text[cut.id]??''} onChange={e=>setText(current=>({...current,[cut.id]:e.target.value}))}/></label>
      <label htmlFor={`${field}-place-${index}`} className="grid gap-1 text-xs">Where<select id={`${field}-place-${index}`} className="h-8 rounded-md border bg-background px-2" value={place} onChange={e=>setPlace(e.target.value as OverlayPlace)}>{overlayPlaces.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
      <Button type="button" size="sm" variant="outline" className="h-8" disabled={busy||!uploadsEnabled||!(text[cut.id]??'').trim()} aria-label={`Add the text to cut ${n}`} onClick={()=>void addText(index)}><Type className="size-3.5"/>Add the text</Button>
     </div>)}
   </li>;})}</ol>
   {may&&<div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2">
    <label htmlFor={`${field}-card`} className="grid flex-1 gap-1 text-xs">A text card (an opening line, a price, an end card)<Input id={`${field}-card`} className="h-8" maxLength={240} value={card} onChange={e=>setCard(e.target.value)}/></label>
    <label htmlFor={`${field}-card-seconds`} className="grid gap-1 text-xs">Held for, seconds<Input id={`${field}-card-seconds`} type="number" min={view.limits.cutMinSeconds} max={view.limits.cutMaxSeconds} step={0.1} className="h-8 w-24" value={cardSeconds} onChange={e=>setCardSeconds(Number(e.target.value))}/></label>
    <Button type="button" size="sm" variant="outline" className="h-8" disabled={busy||!uploadsEnabled||!card.trim()} onClick={()=>void addCard()}><Type className="size-3.5"/>Add the card</Button>
   </div>}
   <label htmlFor={`${field}-sound`} className="grid gap-1 text-sm sm:max-w-md">Sound<select id={`${field}-sound`} className="rounded-md border bg-background p-2" disabled={!may} value={sound.kind==='asset'?sound.assetId:''} onChange={e=>{setSound(e.target.value?{kind:'asset',assetId:e.target.value,startMs:0}:{kind:'none'});setDirty(true);}}>
    <option value="">No sound</option>{talking.map(take=><option key={take.id} value={take.assetId}>The sound of scene {take.position??'removed'}&apos;s {take.kind==='talking'?'talking take':'take'} ({(take.durationMs/1000).toFixed(1)} s)</option>)}</select></label>
   <p className="text-xs text-muted-foreground">The sound of one take runs under the whole video from its start, which is how a presenter keeps talking over cutaways. A music track is not taken as an audio file yet.</p>
   <p className="text-sm">The edit lasts {(editMs(list,dissolve)/1000).toFixed(1)} s in {list.length} cut{list.length===1?'':'s'}.{dirty?' Not saved.':''}</p>
   {problems.map(problem=><p key={problem} role="alert" className="text-sm text-destructive">{problem}</p>)}
   {may&&<div className="flex flex-wrap gap-2">
    <Button type="button" size="sm" disabled={busy||!dirty||problems.length>0} onClick={()=>void save()}><Save className="size-4"/>Save the edit</Button>
    <Button type="button" size="sm" variant="outline" disabled={busy||dirty||!view.edit||!!running||!view.capabilities.render||!view.tools.available||!uploadsEnabled} onClick={()=>void render()}><Clapperboard className="size-4"/>Render the video</Button>
   </div>}
  </>}
  {!cuts&&!view.takes.some(take=>take.chosen)&&<p className="text-xs text-muted-foreground">Choose a take for each scene under Clips, then start an edit here.</p>}
  {latest&&<p role="status" className={`text-sm ${latest.state==='failed'?'text-amber-700 dark:text-amber-300':'text-muted-foreground'}`}>{renderLine(latest)}</p>}
  {ready&&<div className="flex flex-wrap items-start gap-3">
   <Rendered projectId={projectId} render={ready}/>
   {view.capabilities.edit&&<div className="space-y-1"><Button type="button" size="sm" disabled={busy||locked||blocked||dirty} onClick={()=>void act(async()=>{if(await onAttachFinal(ready.assetId!))setNotice('The finished video is attached to the channel draft as its final MP4.');})}>Attach it as the final MP4</Button>
    {!stillsApproved&&<p className="text-xs text-amber-700 dark:text-amber-300">The stills strip for this storyboard is not approved. Attaching records that under your name.</p>}</div>}
  </div>}
 </div>;
}
