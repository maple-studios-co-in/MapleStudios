"use client";

import {useCallback,useEffect,useId,useState} from 'react';
import {Check,KeyRound,LoaderCircle,Unplug} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Input} from '@/components/ui/input';
import {contentApi} from '../content/api';
import {connectionBadge,connectionLines,connectionTerms,keyProblem,type VideoConnectionView} from './video-connection';

/**
 * A person's own video connection: one API key of their own. It is tested with a free call before it is saved,
 * it is never shown again, and only the person it belongs to can use, replace or remove it.
 */
const path='/studio/connectors/video';
function message(error:unknown){return error instanceof Error?error.message:'The connection could not be updated. Please try again.';}

export function VideoConnectionCard({compact=false,onChange}:{compact?:boolean;onChange?:(view:VideoConnectionView)=>void}){
 const field=useId();
 const [view,setView]=useState<VideoConnectionView>(),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[key,setKey]=useState(''),[entering,setEntering]=useState(false);
 const apply=useCallback((next:VideoConnectionView)=>{setView(next);onChange?.(next);},[onChange]);
 useEffect(()=>{let live=true;void contentApi<VideoConnectionView>(path).then(found=>{if(live)apply(found);}).catch(e=>{if(live)setError(message(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[apply]);
 async function action(work:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(message(e));}finally{setBusy(false);}}
 const provider=view?.providers[0],connection=view?.connection??null,off=view?.enabled===false;
 async function save(){
  const problem=keyProblem(key);if(problem){setError(problem);return;}
  if(!provider)return;
  await action(async()=>{apply(await contentApi<VideoConnectionView>(path,'PUT',{provider:provider.id,apiKey:key.trim()}));setKey('');setEntering(false);setNotice('Google accepted the key and it is saved. The test was free.');});
 }
 // Where video generation is not switched on there is nothing to connect. A key saved earlier is still shown, so its owner can take it out.
 if(off&&!connection)return null;
 return <article className={compact?'space-y-3 rounded-md border p-3':'flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6'} aria-label="Video connection">
  <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3">{!compact&&<span aria-hidden="true" className="flex size-11 items-center justify-center rounded-xl border bg-muted/50"><KeyRound className="size-5"/></span>}<div><h2 className={compact?'text-sm font-semibold':'font-semibold'}>{provider?.name??'Video'}</h2><p className="text-xs text-muted-foreground">Your own API key</p></div></div><Badge variant="secondary">{connectionBadge(view,loading)}</Badge></div>
  <div className="flex-1 space-y-2">
   {!compact&&<p className="text-sm leading-relaxed">Generate video clips for a reel with your own key.</p>}
   {provider&&connectionTerms(provider).map(line=><p key={line} className="text-xs leading-relaxed text-muted-foreground">{line}</p>)}
   {connection&&connectionLines(connection).map((line,n)=><p key={line} role={n===1&&!connection.test.ok?'alert':undefined} className={`rounded-lg p-3 text-xs ${n===1&&(!connection.test.ok||connection.test.modelListed===false)?'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100':'bg-muted/50 text-muted-foreground'}`}>{line}</p>)}
  </div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {off&&<p role="status" className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">Generating video with your own key is not switched on for this workspace yet, so this key is not used. You can remove it.</p>}
  {view&&!off&&(entering||!connection)&&<form className="grid gap-2" onSubmit={e=>{e.preventDefault();void save();}}>
   <label htmlFor={`${field}-key`} className="grid gap-1 text-sm">{connection?'New API key':'API key'}<Input id={`${field}-key`} type="password" autoComplete="off" spellCheck={false} value={key} disabled={busy} onChange={e=>setKey(e.target.value)} placeholder="Paste the key from Google AI Studio"/></label>
   <p className="text-xs text-muted-foreground">Saving tests the key with a free call to Google. A key Google refuses is not saved.</p>
   <div className="flex flex-wrap gap-2"><Button type="submit" size={compact?'sm':'default'} disabled={busy||!key.trim()}>{busy?<LoaderCircle className="size-4 animate-spin"/>:<Check className="size-4"/>}{connection?'Test and replace the key':'Test and save the key'}</Button>{connection&&<Button type="button" size={compact?'sm':'default'} variant="ghost" disabled={busy} onClick={()=>{setEntering(false);setKey('');setError('');}}>Keep the saved key</Button>}</div>
  </form>}
  {view&&connection&&(off||!entering)&&<div className="flex flex-wrap items-center gap-2">
   {!off&&<Button type="button" size={compact?'sm':'default'} variant="outline" disabled={busy} onClick={()=>void action(async()=>{apply(await contentApi<VideoConnectionView>(path+'/test','POST',{}));setNotice('Tested again. The test is free.');})}>{busy?<LoaderCircle className="size-4 animate-spin"/>:<Check className="size-4"/>}Test the key</Button>}
   {!off&&<Button type="button" size={compact?'sm':'default'} variant="outline" disabled={busy} onClick={()=>{setEntering(true);setNotice('');}}><KeyRound className="size-4"/>Replace the key</Button>}
   <Button type="button" size={compact?'sm':'default'} variant="outline" disabled={busy} onClick={()=>void action(async()=>{apply(await contentApi<VideoConnectionView>(path,'DELETE'));setNotice('Your key was removed from Maple. Clips already made are kept. You can also delete the key in Google AI Studio.');})}><Unplug className="size-4"/>Remove the key</Button>
  </div>}
  {!view&&!loading&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void action(async()=>apply(await contentApi<VideoConnectionView>(path)))}>Retry</Button>}
 </article>;
}
