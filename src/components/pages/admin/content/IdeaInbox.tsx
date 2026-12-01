"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { type Person, type Project, message } from "../business/api";
import { contentApi, formatInstant } from "./api";
import { Choice, option, channelOptions } from "./views";
import IdeaLibrary from "./IdeaLibrary";
type Idea={_id:string;revision?:number;title:string;angle:string;state:string;sources:{id:string;title:string;url:string;publishedAt:string}[];referenceUrl?:string;referenceDraft?:string};
type Job={_id:string;kind:string;state:string;error?:string;createdAt:string;ideaId?:string;channel?:string;format?:string;itemId?:string};
type Data={ideas:Idea[];deliveries:Job[];capabilities:{select:boolean;dismiss:boolean;retry:boolean;feedback:boolean}};
const deliveryLabels:Record<string,string>={queued:"Waiting to draft",running:"Preparing draft",generated:"Draft ready to finish",applying:"Creating production task",complete:"Production task created",failed:"Draft needs attention"};
const formats=[option("reel","Reel"),option("carousel","Carousel"),option("story","Story"),option("image","Image post"),option("text","Text post")];
export default function IdeaInbox({project,people,onOpen}:{project:Project;people:Person[];onOpen:(id:string)=>void}) {
  const [data,setData]=useState<Data>();const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
  const root=`/projects/${project.id}`;
  const refresh=useCallback(async()=>{try{setData(await contentApi<Data>(root+"/ideas"));setError("");}catch(e){setError(message(e));}},[root]);
  useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),15000);return()=>clearInterval(timer);},[refresh]);
  async function action(path:string,body:unknown={},method="POST") {setBusy(true);setNotice("");try{await contentApi(root+path,method,body);await refresh();setNotice(path.endsWith("select")?"Selected. The draft job will create the production item and assigned task.":"Saved.");}catch(e){setError(message(e));}finally{setBusy(false);}}
  const members=people.filter(p=>project.memberships?.some(m=>m.userId===p.id&&m.role!=="viewer"));
  return <Card className="border-emerald-700/25 bg-emerald-50/20 dark:bg-emerald-950/10"><CardContent className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Daily topic inbox</h2><p className="text-sm text-muted-foreground">Select a topic, platform, format and maker. Each selection becomes a separate production task.</p></div><Button variant="outline" onClick={()=>void refresh()} disabled={busy}>Refresh topics</Button></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
    {!data?<p className="text-sm text-muted-foreground">Loading the topic inbox…</p>:<>
      <div className="space-y-3">{data.ideas.filter(i=>i.state!=="dismissed").map(idea=><Topic key={idea._id} idea={idea} jobs={data.deliveries.filter(j=>j.ideaId===idea._id)} members={members} canManage={data.capabilities.select} canDismiss={data.capabilities.dismiss} canRetry={data.capabilities.retry} canFeedback={data.capabilities.feedback} feedback={body=>action('/editorial/feedback',{eventId:crypto.randomUUID(),ideaId:idea._id,...body})} busy={busy} select={body=>action(`/ideas/${encodeURIComponent(idea._id)}/select`,body)} retry={(jobId,assigneeId)=>action(`/automation/jobs/${encodeURIComponent(jobId)}/retry`,{assigneeId})} dismiss={()=>action(`/ideas/${encodeURIComponent(idea._id)}/dismiss`)} onOpen={onOpen}/>)}{!data.ideas.some(i=>i.state!=="dismissed")&&<p className="rounded-md border bg-background p-5 text-sm text-muted-foreground">No topics waiting yet. The next successful daily run will appear here.</p>}</div>

    </>}
    <IdeaLibrary projectId={project.id} onChanged={refresh}/>
  </CardContent></Card>;
}
function Topic({idea,jobs,members,canManage,canDismiss,canRetry,canFeedback,feedback,busy,select,retry,dismiss,onOpen}:{idea:Idea;jobs:Job[];members:Person[];canManage:boolean;canDismiss:boolean;canRetry:boolean;canFeedback:boolean;feedback:(body:Record<string,unknown>)=>Promise<void>;busy:boolean;select:(body:unknown)=>Promise<void>;retry:(jobId:string,assigneeId:string)=>Promise<void>;dismiss:()=>Promise<void>;onOpen:(id:string)=>void}) {
 const [channel,setChannel]=useState("instagram"),[format,setFormat]=useState("reel"),[maker,setMaker]=useState("");
 const allowed=formats.filter(f=>channel==='x'?['image','text'].includes(f.value):channel==='linkedin'?!['reel','story'].includes(f.value):channel==='instagram'?f.value!=='text':true);
 const matching=jobs.find(j=>j.channel===channel&&j.format===(allowed.some(f=>f.value===format)?format:allowed[0].value));
 const recoverable=matching&&["failed","generated"].includes(matching.state);
 const chosen=allowed.some(f=>f.value===format)?format:allowed[0].value;
 return <article className="space-y-3 rounded-lg border bg-background p-4"><div><h3 className="font-medium">{idea.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{idea.angle}</p></div>
 <ul className="space-y-1 text-xs">{idea.sources.map(s=><li key={s.id}><a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a> · {s.publishedAt?formatInstant(s.publishedAt):"Publication date unknown"}</li>)}</ul>
 {idea.referenceUrl&&<a href={idea.referenceUrl} target="_blank" rel="noreferrer" className="text-sm underline">Original Google Doc</a>}
 {idea.referenceDraft&&<details><summary className="cursor-pointer text-sm">Existing reference draft (unapproved)</summary><p className="mt-2 whitespace-pre-wrap text-sm">{idea.referenceDraft}</p></details>}
 {jobs.map(j=><p key={j._id} className="text-xs">{j.channel} / {j.format}: {deliveryLabels[j.state]??"Draft needs attention"} {j.state==='complete'&&j.itemId&&<button className="underline" onClick={()=>onOpen(j.itemId!)}>Open production item</button>}</p>)}
 {canManage&&!maker&&<p className="text-sm text-muted-foreground">Choose a designer or editor to enable approval. This also creates their production task.</p>}
 {canManage&&<div className="space-y-3"><div className="grid gap-3 sm:grid-cols-3"><Choice label="Platform" value={channel} onChange={setChannel} options={channelOptions}/><Choice label="Format" value={chosen} onChange={setFormat} options={allowed}/><Choice label="Designer / editor (required)" value={maker} onChange={setMaker} options={[option('','Choose a maker'),...members.map(p=>option(p.id,p.name))]}/></div><div className="flex flex-wrap gap-2"><Button disabled={busy||!maker||(!!matching&&!recoverable)||!!(recoverable&&!canRetry)} onClick={()=>void (recoverable?retry(matching!._id,maker):select({channel,format:chosen,assigneeId:maker,ideaRevision:idea.revision??0}))}>{recoverable?"Retry draft with selected maker":"Approve topic & create task"}</Button>{canDismiss&&idea.state==='new'&&<Button variant="ghost" disabled={busy} onClick={()=>void dismiss()}>Dismiss</Button>}</div></div>}
 {canFeedback&&<details className="border-t pt-3"><summary className="cursor-pointer text-sm">Give feedback for future topics</summary><form className="mt-3 grid gap-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void feedback({outcome:f.get('outcome'),tags:f.getAll('tags'),reason:f.get('reason')});}}><label className="grid gap-1 text-sm">Assessment<select name="outcome" className="rounded-md border bg-background p-2"><option value="useful">Useful</option><option value="not_relevant">Not relevant</option><option value="repeated">Repeated topic</option><option value="unsupported">Needs stronger evidence</option></select></label><fieldset><legend className="text-sm">What should improve?</legend><div className="mt-2 flex flex-wrap gap-3">{[['shorter','Shorter'],['clearer','Clearer'],['less_hype','Less hype'],['stronger_sources','Stronger sources'],['more_practical','More practical'],['avoid_repetition','Avoid repetition']].map(([tag,label])=><label key={tag} className="flex gap-2 text-xs"><input type="checkbox" name="tags" value={tag}/>{label}</label>)}</div></fieldset><label className="grid gap-1 text-sm">Notes<textarea name="reason" maxLength={2000} className="rounded-md border bg-background p-2"/></label><Button size="sm" disabled={busy}>Save feedback</Button></form></details>}
 </article>;
}
