"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type Person, type Project, message } from "../business/api";
import { contentApi, formatInstant } from "./api";
import { Choice, option, channelOptions } from "./views";
type Settings={enabled:boolean;provider:string;time:string;count:number;monthlyUsd:number;managerId:string;brief:string;revision:number};
type Idea={_id:string;title:string;angle:string;state:string;sources:{id:string;title:string;url:string;publishedAt:string}[];referenceUrl?:string;referenceDraft?:string};
type Job={_id:string;kind:string;state:string;error?:string;createdAt:string;ideaId?:string;channel?:string;format?:string;itemId?:string};
type Data={config:Settings|null;manager:{id:string;name:string;pending:boolean}|null;ideas:Idea[];deliveries:Job[];jobs:Job[];budgetMicros:number;providers:{id:string;model:string;configured:boolean}[]};
const formats=[option("reel","Reel"),option("carousel","Carousel"),option("story","Story"),option("image","Image post"),option("text","Text post")];
export default function IdeaInbox({project,people,currentUserId,canConfigure,onOpen}:{project:Project;people:Person[];currentUserId:string;canConfigure:boolean;onOpen:(id:string)=>void}) {
  const [data,setData]=useState<Data>();const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
  const root=`/projects/${project.id}`;
  const refresh=useCallback(async()=>{try{setData(await contentApi<Data>(root+"/automation"));setError("");}catch(e){setError(message(e));}},[root]);
  useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),15000);return()=>clearInterval(timer);},[refresh]);
  async function action(path:string,body:unknown={},method="POST") {setBusy(true);setNotice("");try{await contentApi(root+path,method,body);await refresh();setNotice(path.endsWith("select")?"Selected. The draft job will create the production item and assigned task.":"Saved.");}catch(e){setError(message(e));}finally{setBusy(false);}}
  const members=people.filter(p=>project.memberships?.some(m=>m.userId===p.id&&m.role!=="viewer"));
  const leads=members.filter(p=>project.memberships?.some(m=>m.userId===p.id&&m.role==="lead"));
  const config=data?.config??{enabled:false,provider:"anthropic",time:"09:00",count:10,monthlyUsd:10,managerId:currentUserId,brief:"Timely AI and technology news for Maple Studios. Calm explainers, useful implications, clear distinction between evidence and rumour. Prioritize original publisher sources.",revision:0};
  return <Card className="border-emerald-700/25 bg-emerald-50/20 dark:bg-emerald-950/10"><CardContent className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Daily topic inbox</h2><p className="text-sm text-muted-foreground">Select a topic, platform, format and maker. Each selection becomes a separate production task.</p></div><Button variant="outline" onClick={()=>void refresh()} disabled={busy}>Refresh topics</Button></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
    {!data?<p className="text-sm text-muted-foreground">Loading the topic inbox…</p>:<>
      <p className="text-sm text-muted-foreground">{data.manager&&<>Content manager: {data.manager.name}{data.manager.pending?" (invitation sent)":""} · </>}{config.enabled?`${config.count} topics at ${config.time} IST daily`:'Daily generation is paused'} · Budget used or reserved: ${(data.budgetMicros/1000000).toFixed(2)} / ${config.monthlyUsd} this month</p>
      {canConfigure&&<details className="rounded-md border bg-background p-3"><summary className="cursor-pointer text-sm font-medium">Generation settings</summary><form key={JSON.stringify(data.config)} className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void action('/automation',{revision:config.revision,enabled:f.get('enabled')==='on',provider:String(f.get('provider')),time:String(f.get('time')),count:Number(f.get('count')),monthlyUsd:Number(f.get('monthlyUsd')),managerId:String(f.get('managerId')),brief:String(f.get('brief'))},'PUT');}}>
        <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Provider<select name="provider" className="block w-full rounded-md border bg-background p-2" defaultValue={config.provider}>{data.providers.map(p=><option value={p.id} key={p.id} disabled={!p.configured}>{p.id==='anthropic'?'Claude':'OpenAI'} · {p.model}{!p.configured?' (key needed)':''}</option>)}</select></label>
        <label className="space-y-1 text-sm">Content manager<select name="managerId" className="block w-full rounded-md border bg-background p-2" defaultValue={config.managerId}>{data.manager&&!leads.some(p=>p.id===data.manager!.id)&&<option value={data.manager.id}>{data.manager.name}{data.manager.pending?" (setup pending)":""}</option>}{leads.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
        <label className="space-y-1 text-sm">Time (India)<Input type="time" name="time" required defaultValue={config.time}/></label><label className="space-y-1 text-sm">Topics per day<Input type="number" min={1} max={10} name="count" required defaultValue={config.count}/></label>
        <label className="space-y-1 text-sm">Monthly API cap (USD)<Input type="number" min={1} max={100} name="monthlyUsd" required defaultValue={config.monthlyUsd}/></label></div>
        <Label htmlFor="editorial-brief">Editorial brief</Label><Textarea id="editorial-brief" name="brief" minLength={10} maxLength={2000} required defaultValue={config.brief}/>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={config.enabled}/>Enable daily generation</label>
        <p className="text-xs text-muted-foreground">The same budget covers topic and script generation. Failed calls with uncertain charges retain a reservation. API keys stay on the server.</p><Button disabled={busy}>Save settings</Button>
      </form></details>}
      {project.capabilities.managePlan&&config.enabled&&<Button variant="outline" disabled={busy} onClick={()=>void action('/automation/run')}>Generate today’s topics</Button>}
      <p className="text-xs text-muted-foreground">Uses fresh OpenAI, Google AI, DeepMind, Microsoft Research, TechCrunch and Ars Technica feed entries from the last 72 hours. Fewer than {config.count} topics may appear when there isn’t enough fresh evidence. Publisher claims still need editorial verification.</p>
      <div className="space-y-3">{data.ideas.filter(i=>i.state!=="dismissed").map(idea=><Topic key={idea._id} idea={idea} jobs={data.deliveries.filter(j=>j.ideaId===idea._id)} members={members} canManage={project.capabilities.managePlan} busy={busy} select={body=>action(`/ideas/${encodeURIComponent(idea._id)}/select`,body)} retry={(jobId,assigneeId)=>action(`/automation/jobs/${encodeURIComponent(jobId)}/retry`,{assigneeId})} dismiss={()=>action(`/ideas/${encodeURIComponent(idea._id)}/dismiss`)} onOpen={onOpen}/>)}{!data.ideas.some(i=>i.state!=="dismissed")&&<p className="rounded-md border bg-background p-5 text-sm text-muted-foreground">No topics waiting yet. The next successful daily run will appear here.</p>}</div>
      <details className="rounded-md border bg-background p-3"><summary className="cursor-pointer text-sm font-medium">Recent generation jobs</summary><ul className="mt-3 space-y-2 text-sm">{data.jobs.map(j=><li key={j._id}>{formatInstant(j.createdAt)} · {j.kind==='ideas'?'Topic batch':`${j.channel} ${j.format} draft`} · {j.state}{j.error&&<p className="text-muted-foreground">{j.error}</p>}{project.capabilities.managePlan&&j.state==='failed'&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void action(`/automation/jobs/${encodeURIComponent(j._id)}/retry`)}>Retry generation (uses API budget)</Button>}{j.state==='complete'&&j.itemId&&<Button size="sm" variant="link" onClick={()=>onOpen(j.itemId!)}>Open production item</Button>}</li>)}</ul></details>
    </>}
  </CardContent></Card>;
}
function Topic({idea,jobs,members,canManage,busy,select,retry,dismiss,onOpen}:{idea:Idea;jobs:Job[];members:Person[];canManage:boolean;busy:boolean;select:(body:unknown)=>Promise<void>;retry:(jobId:string,assigneeId:string)=>Promise<void>;dismiss:()=>Promise<void>;onOpen:(id:string)=>void}) {
 const [channel,setChannel]=useState("instagram"),[format,setFormat]=useState("reel"),[maker,setMaker]=useState("");
 const allowed=formats.filter(f=>channel==='x'?['image','text'].includes(f.value):channel==='linkedin'?!['reel','story'].includes(f.value):channel==='instagram'?f.value!=='text':true);
 const matching=jobs.find(j=>j.channel===channel&&j.format===(allowed.some(f=>f.value===format)?format:allowed[0].value));
 const recoverable=matching&&["failed","generated"].includes(matching.state);
 const chosen=allowed.some(f=>f.value===format)?format:allowed[0].value;
 return <article className="space-y-3 rounded-lg border bg-background p-4"><div><h3 className="font-medium">{idea.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{idea.angle}</p></div>
 <ul className="space-y-1 text-xs">{idea.sources.map(s=><li key={s.id}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a> · {formatInstant(s.publishedAt)}</li>)}</ul>
 {idea.referenceUrl&&<a href={idea.referenceUrl} target="_blank" rel="noreferrer" className="text-sm underline">Original Google Doc</a>}
 {idea.referenceDraft&&<details><summary className="cursor-pointer text-sm">Existing reference draft (unapproved)</summary><p className="mt-2 whitespace-pre-wrap text-sm">{idea.referenceDraft}</p></details>}
 {jobs.map(j=><p key={j._id} className="text-xs">{j.channel} / {j.format}: {j.state} {j.state==='complete'&&j.itemId&&<button className="underline" onClick={()=>onOpen(j.itemId!)}>Open production item</button>}</p>)}
 {canManage&&<div className="space-y-3"><div className="grid gap-3 sm:grid-cols-3"><Choice label="Platform" value={channel} onChange={setChannel} options={channelOptions}/><Choice label="Format" value={chosen} onChange={setFormat} options={allowed}/><Choice label="Designer / editor" value={maker} onChange={setMaker} options={[option('','Choose a maker'),...members.map(p=>option(p.id,p.name))]}/></div><div className="flex flex-wrap gap-2"><Button disabled={busy||!maker||(!!matching&&!recoverable)} onClick={()=>void (recoverable?retry(matching!._id,maker):select({channel,format:chosen,assigneeId:maker}))}>{recoverable?"Retry draft with selected maker":"Approve topic & create task"}</Button>{idea.state==='new'&&<Button variant="ghost" disabled={busy} onClick={()=>void dismiss()}>Dismiss</Button>}</div></div>}
 </article>;
}
