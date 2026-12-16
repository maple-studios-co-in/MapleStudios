"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogTrigger} from '@/components/ui/dialog';
import {contentApi,formatInstant,itemCollection,toInstant,type Item} from './api';
import {selectClass} from './studio/types';
import {message} from '../business/api';
import {PlatformLogo} from './PlatformLogo';
type Account={id:string;handle:string;displayName:string};
type Job={canReschedule:boolean;id:string;accountId:string;version:number;scheduledAt:string;status:string;url?:string;externalId?:string;error?:string};
type Publishing={enabled:boolean;account:Account|null;accounts:Account[];canBindDestination:boolean;jobs:Job[]};
const labels:Record<string,string>={scheduled:'Scheduled',preparing:'Preparing media',publishing:'Publishing',published:'Published',cancelled:'Cancelled',failed:'Needs attention',uncertain:'Check Instagram'};
export default function PublishingPanel({item,onRefresh}:{item:Item;onRefresh:()=>void}){
 const [data,setData]=useState<Publishing|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[scheduleOpen,setScheduleOpen]=useState(false);
 const path=`${itemCollection(item.projectId)}/${item.id}/publishing`;
 const v=item.variants.find(v=>v.channel==='instagram');
 useEffect(()=>{let active=true;void contentApi<Publishing>(path).then(result=>{if(active)setData(result);}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[path,item.revision,refresh]);
 async function change(work:()=>Promise<unknown>){setBusy(true);setError('');try{await work();setRefresh(n=>n+1);onRefresh();setScheduleOpen(false);}catch(e){setError(message(e));}finally{setBusy(false);}}
 const current=data?.jobs.find(job=>job.version===v?.snapshot?.version);
 const mayPublish=item.capabilities?.publish&&!item.archived;
 return <section className="mt-6 space-y-3 rounded-lg border p-4" aria-label="Instagram publishing">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium"><PlatformLogo channel="instagram"/> Publishing</h3><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setRefresh(n=>n+1);onRefresh();}}>Refresh status</Button></div>
  {item.publishingLock&&<p className="text-sm text-muted-foreground">Editing is paused while this publication is in progress or awaiting a checked outcome.</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {!data?<p className="text-sm text-muted-foreground">Loading publishing status…</p>:<>
   <p className="text-sm text-muted-foreground">{data.account?`Project account: @${data.account.handle}`:'No connected Instagram account is assigned to this project.'}</p>
   {data.canBindDestination&&<Link href={`/admin/content?view=channels&project=${item.projectId}`} className="inline-block text-sm underline">Manage connected channels</Link>}
   {!data.enabled&&<p className="text-sm text-muted-foreground">Instagram publishing is not yet available. You can continue preparing and approving content.</p>}
   {data.canBindDestination&&<details className="group rounded-lg border p-3 text-sm"><summary className="flex cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden"><svg viewBox="0 0 12 12" aria-hidden="true" className="size-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>Choose project account</summary><form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();const values=new FormData(e.currentTarget);void change(()=>contentApi(`/projects/${item.projectId}/publishing-destination`,'PUT',{accountId:String(values.get('accountId'))}));}}>
    <div className="grid gap-1"><Label htmlFor={`ig-account-${item.id}`}>Connected Instagram account</Label><select id={`ig-account-${item.id}`} name="accountId" className={selectClass+" w-auto max-w-full"} defaultValue={data.account?.id||''} required><option value="" disabled>Choose account</option>{data.accounts.map(a=><option key={a.id} value={a.id}>@{a.handle} · {a.displayName}</option>)}</select></div><Button disabled={busy||!data.accounts.length} size="sm" type="submit">Assign account</Button>
   </form></details>}
   {data.enabled&&mayPublish&&v?.status==='approved'&&(!current||current.canReschedule)&&data.account&&<Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}><DialogTrigger asChild><Button disabled={busy}>Schedule approved version</Button></DialogTrigger><DialogContent className="maple-studio"><DialogHeader><DialogTitle>Schedule Instagram post</DialogTitle><DialogDescription>Version {v.snapshot?.version} will publish to @{data.account.handle}. Editing this approved version cancels its schedule.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={e=>{e.preventDefault();const values=new FormData(e.currentTarget);void change(()=>contentApi(path,'POST',{revision:item.revision,variantRevision:v.revision,accountId:String(values.get('accountId')),scheduledAt:toInstant(String(values.get('scheduledAt')))}));}}><div className="grid gap-2"><Label htmlFor={`ig-confirm-account-${item.id}`}>Destination account</Label><select name="accountId" id={`ig-confirm-account-${item.id}`} className={selectClass+" w-auto max-w-full"} required defaultValue=""><option value="" disabled>Confirm account</option><option value={data.account.id}>@{data.account.handle}</option></select></div><div className="grid gap-2"><Label htmlFor={`ig-time-${item.id}`}>Publish time (India Standard Time)</Label><Input type="datetime-local" name="scheduledAt" id={`ig-time-${item.id}`} required/></div><Button disabled={busy} type="submit">Confirm schedule</Button></form></DialogContent></Dialog>}
   {v?.status!=='approved'&&v?.status!=='published'&&!current&&<p className="text-sm text-muted-foreground">Approve the Instagram snapshot to schedule its final media.</p>}
   {!!data.jobs.length&&<ul className="divide-y">{data.jobs.map(job=><li key={job.id} className="space-y-2 py-3"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{labels[job.status]||job.status}</Badge><span className="text-sm">Version {job.version} · {formatInstant(job.scheduledAt)}</span>{job.url&&<a href={job.url} target="_blank" rel="noreferrer" className="text-sm underline">View post</a>}</div>{job.error&&<p className="text-sm text-muted-foreground">{job.error}</p>}
    {mayPublish&&job.status==='scheduled'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void change(()=>contentApi(`${path}/${encodeURIComponent(job.id)}/cancel`,'POST',{}))}>Cancel schedule</Button>}
    {mayPublish&&job.status==='uncertain'&&<Dialog><DialogTrigger asChild><Button size="sm" variant="outline">Record checked outcome</Button></DialogTrigger><DialogContent className="maple-studio"><DialogHeader><DialogTitle>Confirm what happened on Instagram</DialogTitle><DialogDescription>Check the destination account first. This records your finding and never retries the post.</DialogDescription></DialogHeader><form className="space-y-3" onSubmit={e=>{e.preventDefault();const values=new FormData(e.currentTarget),outcome=String(values.get('outcome'));void change(()=>contentApi(`${path}/${encodeURIComponent(job.id)}/reconcile`,'POST',{outcome,reason:String(values.get('reason')),...(outcome==='published'?{externalId:String(values.get('externalId')),url:String(values.get('url'))}:{})}));}}><Label htmlFor={`ig-outcome-${job.version}`}>Checked result</Label><select id={`ig-outcome-${job.version}`} name="outcome" required className={selectClass}><option value="published">Post is published</option><option value="not_published">Confirmed it was not published</option></select><Label htmlFor={`ig-url-${job.version}`}>Post link (if published)</Label><Input id={`ig-url-${job.version}`} type="url" name="url" placeholder="https://www.instagram.com/p/…"/><Label htmlFor={`ig-media-${job.version}`}>Instagram media ID (if published)</Label><Input id={`ig-media-${job.version}`} name="externalId"/><Label htmlFor={`ig-reason-${job.version}`}>What you checked</Label><Textarea id={`ig-reason-${job.version}`} name="reason" minLength={10} maxLength={1000} required/><Button disabled={busy} type="submit">Record outcome</Button></form></DialogContent></Dialog>}
   </li>)}</ul>}
  </>}
 </section>;
}
