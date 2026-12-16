"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Archive, ArrowUpRight, Lightbulb, Link2, Plus, RefreshCw, RotateCcw, Search, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { type Person, type Project, message } from "../business/api";
import { contentApi, formatInstant } from "./api";
import {selectClass,checkboxClass} from "./studio/types";
import { Choice, option, channelOptions } from "./views";
import { formatsFor } from "./DeliveryControls";
import TopicImport from "./TopicImport";
import TopicReferences from "./TopicReferences";

type Idea={sourceImportIds?:string[];_id:string;revision?:number;title:string;angle:string;state:string;archived?:boolean;deleted?:boolean;createdAt:string;sources:{id:string;title:string;url:string;publishedAt:string}[];referenceUrl?:string;referenceDraft?:string;provenance?:{provider:string};hasProductionHistory:boolean;activeProduction:boolean};
type Job={_id:string;state:string;ideaId?:string;channel?:string;format?:string;itemId?:string;error?:string};
type Data={ideas:Idea[];deliveries:Job[];capabilities:Record<string,boolean>;meta:{page:number;pages:number;total:number}};
type Editor={idea?:Idea;title:string;angle:string;links:string};
const deliveryLabels:Record<string,string>={queued:"Waiting to draft",running:"Preparing draft",generated:"Draft ready to finish",applying:"Creating task",complete:"Ready in production",failed:"Needs attention"};
const sourceCount=(idea:Idea)=>new Set([...idea.sources.map(source=>source.id),...(idea.sourceImportIds??[])]).size;
const topicState=(idea:Idea)=>idea.deleted?"Removed":idea.archived?"Archived":idea.state==="dismissed"?"Dismissed":idea.state==="selected"?"In production":"New topic";

export default function IdeaInbox({project,people,onOpen}:{project:Project;people:Person[];onOpen:(id:string)=>void}) {
  const [data,setData]=useState<Data>();
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
  const [view,setView]=useState("active"),[page,setPage]=useState(1),[search,setSearch]=useState(""),[query,setQuery]=useState("");
  const [selected,setSelected]=useState<string>(),[editor,setEditor]=useState<Editor>();
  const root=`/projects/${project.id}`;
  const url=`${root}/idea-library?view=${view}&page=${page}&q=${encodeURIComponent(query)}`;
  const currentUrl=useRef(url),requestSequence=useRef(0);
  if(currentUrl.current!==url){currentUrl.current=url;requestSequence.current++;}
  useEffect(()=>{const timer=setTimeout(()=>{setQuery(search);setPage(1);},300);return()=>clearTimeout(timer);},[search]);
  const refresh=useCallback(async()=>{
    if(currentUrl.current!==url)return;
    const sequence=++requestSequence.current;
    try {
      const result=await contentApi<Data>(url);
      if(currentUrl.current===url&&requestSequence.current===sequence){if(page>result.meta.pages)setPage(result.meta.pages);else setData(result);setError("");}
      return result;
    }catch(error){if(currentUrl.current===url&&requestSequence.current===sequence)throw error;}
    finally{if(currentUrl.current===url&&requestSequence.current===sequence)setLoading(false);}
  },[url,page]);
  useEffect(()=>{
    let active=true;const sequence=++requestSequence.current;
    setLoading(true);setData(undefined);
    const current=()=>active&&currentUrl.current===url&&requestSequence.current===sequence;
    contentApi<Data>(url).then(result=>{if(current()){if(page>result.meta.pages)setPage(result.meta.pages);else setData(result);setError("");}})
      .catch(e=>{if(current())setError(message(e));}).finally(()=>{if(current())setLoading(false);});
    return()=>{active=false;};
  },[url,page]);
  const hasJobs=data?.deliveries.some(j=>["queued","running","generated","applying"].includes(j.state));
  useEffect(()=>{if(!hasJobs||busy)return;const timer=setInterval(()=>void refresh().catch(e=>setError(message(e))),15000);return()=>clearInterval(timer);},[refresh,hasJobs,busy]);
  async function action(path:string,body:unknown={},method="POST",success="Saved.") {
    if(busy)return false;
    requestSequence.current++;
    setBusy(true);setError("");setNotice("");
    try{await contentApi(root+path,method,body);setNotice(success);try{await refresh();}catch(e){setError("Saved successfully, but the list could not refresh. Use Refresh topics. "+message(e));}return true;}
    catch(e){setError(message(e));return false;}finally{setBusy(false);}
  }
  async function lifecycle(idea:Idea,actionName:"dismiss"|"restore"){
    if(await action(`/ideas/${encodeURIComponent(idea._id)}/${actionName}`,{revision:idea.revision??0},"POST",actionName==="dismiss"?"Topic moved to Dismissed. Existing production work is retained.":"Topic restored."))setSelected(undefined);
  }
  const members=people.filter(p=>project.memberships?.some(m=>m.userId===p.id&&m.role!=="viewer"));
  const active=data?.ideas.find(i=>i._id===selected),caps=data?.capabilities??{};
  return <section className="space-y-5" aria-label="Topics">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-semibold tracking-tight">Topics</h2><p className="mt-1 text-sm text-muted-foreground">Read the angle and check the source before choosing a format. Dismiss anything that doesn’t fit.</p></div>
      <div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh topics" disabled={busy||loading} onClick={()=>void refresh().catch(e=>setError(message(e)))}><RefreshCw className="size-4"/></Button>{caps.create&&<Button onClick={()=>setEditor({title:"",angle:"",links:""})}><Plus className="size-4"/>Add topic</Button>}</div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="studio-segments flex flex-wrap gap-1 rounded-lg p-1" aria-label="Topic lists">{[["active","Active"],["dismissed","Dismissed"]].map(([value,label])=><Button key={value} size="sm" variant={view===value?"secondary":"ghost"} aria-pressed={view===value} onClick={()=>{setView(value);setPage(1);setSelected(undefined);}}>{label}</Button>)}<select aria-label="Older topics" className="max-w-32 rounded-md bg-transparent px-2 text-xs" value={["archived","deleted"].includes(view)?view:""} onChange={e=>{if(e.target.value){setView(e.target.value);setPage(1);}}}><option value="" disabled>Older topics</option><option value="archived">Archived</option><option value="deleted">Removed</option></select></div>
      <div className="relative min-w-52 flex-1 sm:max-w-xs"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground"/><Input aria-label="Search topics" className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search topics…"/></div>
    </div>
    {error&&<p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
    {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {loading?<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(i=><Skeleton key={i} className="h-52"/>)}</div>:data?.ideas.length?<>
      <div className="grid gap-4 lg:grid-cols-2">{data.ideas.map(idea=><article key={idea._id} className="studio-topic-card group flex flex-col rounded-xl border bg-card">
        <button className="flex flex-1 flex-col gap-3 p-4 text-left focus-visible:outline-2 focus-visible:outline-ring" onClick={()=>setSelected(idea._id)}>
          <span className="flex w-full items-center justify-between"><span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">{idea.provenance?.provider==="manual"?<Lightbulb className="size-4"/>:<Sparkles className="size-4"/>}</span><Badge variant="outline">{topicState(idea)}</Badge></span>
          <h3 className="text-lg font-semibold leading-6 tracking-tight wrap-anywhere">{idea.title}</h3><div className="space-y-1"><span className="block text-xs font-semibold text-primary">{idea.provenance?.provider==="manual"?"Your brief":"Why this could work"}</span><p className="line-clamp-5 text-sm leading-6 wrap-anywhere">{idea.angle}</p></div>
          {idea.sources[0]&&<span className="line-clamp-2 text-xs text-muted-foreground">Based on {idea.sources[0].title}</span>}
          <span className="mt-auto flex w-full items-center gap-3 pt-1 text-xs text-muted-foreground"><span>{idea.provenance?.provider==="manual"?"Your idea":"AI suggestion"}</span><span className="flex items-center gap-1"><Link2 className="size-3"/>{sourceCount(idea)===0?"No sources":sourceCount(idea)===1?"1 source":`${sourceCount(idea)} sources`}</span><ArrowUpRight className="ml-auto size-4"/></span>
        </button>
        <div className="flex items-center justify-between border-t bg-muted/25 px-3 py-2"><Button size="sm" variant="ghost" onClick={()=>setSelected(idea._id)}>Review idea</Button>{view==="active"&&caps.dismiss&&<Button size="sm" variant="ghost" disabled={busy||idea.activeProduction} onClick={()=>void lifecycle(idea,"dismiss")} title={idea.activeProduction?"Wait for the draft job to finish":undefined}><Archive className="size-3.5"/>Dismiss</Button>}{view!=="active"&&caps.restore&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void lifecycle(idea,"restore")}><RotateCcw className="size-3.5"/>Restore</Button>}</div>
      </article>)}</div>
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>{data.meta.total} topics · Page {page} of {data.meta.pages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page<=1||busy} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button size="sm" variant="outline" disabled={page>=data.meta.pages||busy} onClick={()=>setPage(p=>p+1)}>Next</Button></div></div>
    </>:<div className="rounded-xl border border-dashed p-10 text-center"><Lightbulb className="mx-auto mb-3 size-7 text-muted-foreground"/><h3 className="font-medium">{view==="dismissed"?"No dismissed topics":"No topics here yet"}</h3><p className="mt-2 text-sm text-muted-foreground">{view==="dismissed"?"Dismissed topics stay here until you restore them.":query?"Try a different search.":"Add your own idea, or wait for the next generated batch."}</p></div>}
    <Sheet open={!!active} onOpenChange={open=>{if(!open&&!busy)setSelected(undefined);}}><SheetContent overlayClassName="bg-black/20" className="maple-studio w-full overflow-y-auto sm:max-w-xl"><div className="studio-drawer-accent" aria-hidden="true"/><SheetHeader><SheetTitle>{active?.title??"Topic"}</SheetTitle><SheetDescription>{active?topicState(active):"Topic details"}</SheetDescription></SheetHeader>{active&&<div className="space-y-5 p-5">{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}<TopicDetail key={active._id} idea={active} jobs={data!.deliveries.filter(j=>j.ideaId===active._id)} members={members} caps={caps} busy={busy} action={action} onOpen={id=>{setSelected(undefined);onOpen(id);}} onEdit={()=>{setEditor({idea:active,title:active.title,angle:active.angle,links:active.sources.map(s=>s.url).join("\n")});setSelected(undefined);}} lifecycle={name=>lifecycle(active,name)} root={root} onReferencesUpdated={async()=>{await refresh();}}/></div>}</SheetContent></Sheet>
    <Dialog open={!!editor} onOpenChange={open=>{if(!open&&!busy)setEditor(undefined);}}><DialogContent className="maple-studio max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{editor?.idea?"Edit topic":"Add your own topic"}</DialogTitle><DialogDescription>Write a brief or import a source, then confirm the topic for your team.</DialogDescription></DialogHeader>{editor&&<TopicImport writeOnly={!!editor.idea} key={editor.idea?._id??"new"} root={root} onBusyChange={setBusy} onCreated={async()=>{setEditor(undefined);setView("active");setPage(1);setSearch("");setQuery("");await refresh();}} write={<form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(await action(editor.idea?`/ideas/${encodeURIComponent(editor.idea._id)}`:"/ideas",{title:editor.title,angle:editor.angle,sourceUrls:editor.links.split("\n").map(s=>s.trim()).filter(Boolean),...(editor.idea?{revision:editor.idea.revision??0}:{})},editor.idea?"PATCH":"POST","Topic saved.")){setEditor(undefined);setView("active");setPage(1);setSearch("");setQuery("");}}}>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <label className="grid gap-2 text-sm">Title<Input required maxLength={240} value={editor.title} disabled={busy} onChange={e=>setEditor({...editor,title:e.target.value})}/></label>
      <label className="grid gap-2 text-sm">Brief / angle<Textarea required maxLength={2000} className="min-h-32" value={editor.angle} disabled={busy} onChange={e=>setEditor({...editor,angle:e.target.value})}/></label>
      <details><summary className="cursor-pointer text-sm text-muted-foreground">Add source links (optional)</summary><Textarea aria-label="Source links" className="mt-3" placeholder="One HTTPS link per line" value={editor.links} disabled={busy} onChange={e=>setEditor({...editor,links:e.target.value})}/></details>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditor(undefined)}>Cancel</Button><Button disabled={busy}>{busy?"Saving…":"Save topic"}</Button></div>
    </form>}/>}</DialogContent></Dialog>
  </section>;
}

function TopicDetail({idea,jobs,members,caps,busy,action,onOpen,onEdit,lifecycle,root,onReferencesUpdated}:{idea:Idea;jobs:Job[];members:Person[];caps:Record<string,boolean>;busy:boolean;action:(path:string,body?:unknown,method?:string,success?:string)=>Promise<boolean>;onOpen:(id:string)=>void;onEdit:()=>void;lifecycle:(name:"dismiss"|"restore")=>Promise<void>;root:string;onReferencesUpdated:()=>Promise<void>}){
  const [channel,setChannel]=useState("instagram"),[format,setFormat]=useState("reel"),[maker,setMaker]=useState("");
  const formatTouched=useRef(false);
  useEffect(()=>{let live=true;void contentApi<{defaults:{format:string}}>(root+'/creative-defaults').then(r=>{if(live&&!formatTouched.current)setFormat(r.defaults.format);}).catch(()=>{});return()=>{live=false;};},[root]);
  const [history,setHistory]=useState<{action:string;at:string;revision:number}[]>(),[historyError,setHistoryError]=useState("");
  const allowed=formatsFor(channel),chosen=allowed.some(f=>f.value===format)?format:allowed[0].value;
  const matching=jobs.find(j=>j.channel===channel&&j.format===chosen),recoverable=matching&&["failed","generated"].includes(matching.state);
  const inactive=idea.state==="dismissed"||idea.archived||idea.deleted;
  return <>
    <h3 className="text-sm font-semibold">{idea.provenance?.provider==="manual"?"Brief":"Suggested angle"}</h3><p className="whitespace-pre-wrap text-sm leading-6">{idea.angle}</p>
    <div className="flex flex-wrap gap-2">{!inactive&&caps.update&&idea.state==="new"&&!idea.hasProductionHistory&&<Button size="sm" variant="outline" onClick={onEdit}>Edit topic</Button>}{!inactive&&caps.dismiss&&<Button size="sm" variant="outline" disabled={busy||idea.activeProduction} onClick={()=>void lifecycle("dismiss")}><Archive className="size-4"/>Dismiss topic</Button>}{inactive&&caps.restore&&<Button size="sm" disabled={busy} onClick={()=>void lifecycle("restore")}><RotateCcw className="size-4"/>Restore topic</Button>}</div>
    {inactive&&<p className="text-xs text-muted-foreground">Retained with its history. Existing production items have not been removed.</p>}
    {!!jobs.length&&<section className="space-y-2"><h3 className="text-sm font-semibold">Production</h3>{jobs.map(j=><div key={j._id} className="flex items-center justify-between gap-3 rounded-lg border p-3"><div className="text-sm"><p className="capitalize">{j.channel} · {j.format}</p><p className="mt-1 text-xs text-muted-foreground">{deliveryLabels[j.state]??"Needs attention"}</p>{j.error&&<p role="status" className="mt-1 text-xs">{j.error}</p>}</div>{j.state==="complete"&&j.itemId&&<Button size="sm" variant="outline" onClick={()=>onOpen(j.itemId!)}>Open draft</Button>}</div>)}</section>}
    {!inactive&&caps.select&&<details className="rounded-lg border p-3" open={!jobs.length||undefined}><summary className="cursor-pointer text-sm font-medium">{jobs.length?"Create another format":"Plan this topic"}</summary><div className="mt-4 space-y-4"><div className="grid gap-3 sm:grid-cols-2"><Choice label="Platform" value={channel} onChange={setChannel} options={channelOptions}/><Choice label="Format" value={chosen} onChange={v=>{formatTouched.current=true;setFormat(v);}} options={allowed}/></div><Choice label="Owner" value={maker||"none"} onChange={setMaker} options={[option("none","Choose a teammate"),...members.map(p=>option(p.id,p.name))]}/><Button className="w-full" disabled={busy||!maker||maker==="none"||(!!matching&&!recoverable)||!!(recoverable&&!caps.retry)} onClick={()=>void (recoverable?action(`/automation/jobs/${encodeURIComponent(matching!._id)}/retry`,{assigneeId:maker},"POST","Draft retry queued."):action(`/ideas/${encodeURIComponent(idea._id)}/select`,{channel,format:chosen,assigneeId:maker,ideaRevision:idea.revision??0},"POST","Draft queued. It will appear in Production with an assigned task."))}>{recoverable?"Retry draft":"Create draft & assign task"}</Button><p className="text-xs text-muted-foreground">Uses the configured generator. Final approval happens after the creative is submitted.</p></div></details>}
    <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Source links ({idea.sources.length})</summary><div className="mt-3 space-y-3">{idea.sources.map(s=><div key={s.id} className="text-sm"><a className="underline" target="_blank" rel="noreferrer" href={s.url}>{s.title}</a>{s.publishedAt&&<p className="mt-1 text-xs text-muted-foreground">{formatInstant(s.publishedAt)}</p>}</div>)}{!idea.sources.length&&<p className="text-xs text-muted-foreground">Original topic; no source links added.</p>}{idea.referenceUrl&&<a className="text-sm underline" target="_blank" rel="noreferrer" href={idea.referenceUrl}>Original reference</a>}{idea.referenceDraft&&<p className="whitespace-pre-wrap text-sm">{idea.referenceDraft}</p>}</div></details>
    <TopicReferences root={root} ideaId={idea._id} revision={idea.revision??0} canEdit={!inactive&&!!caps.update&&idea.state==="new"&&!idea.hasProductionHistory} onUpdated={onReferencesUpdated}/>
    {caps.feedback&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Feedback for future topics</summary><form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void action("/editorial/feedback",{eventId:crypto.randomUUID(),ideaId:idea._id,outcome:f.get("outcome"),tags:f.getAll("tags"),reason:f.get("reason")},"POST","Feedback saved.");}}><label className="grid gap-2 text-sm">Assessment<select name="outcome" className={selectClass+" w-auto max-w-full"}><option value="useful">Useful</option><option value="not_relevant">Not relevant</option><option value="repeated">Repeated topic</option><option value="unsupported">Needs stronger evidence</option></select></label><div className="flex flex-wrap gap-3">{[["shorter","Shorter"],["clearer","Clearer"],["less_hype","Less hype"],["stronger_sources","Stronger sources"],["more_practical","More practical"],["avoid_repetition","Avoid repetition"]].map(([tag,label])=><label key={tag} className="flex gap-2 text-xs"><input type="checkbox" className={checkboxClass} name="tags" value={tag}/>{label}</label>)}</div><Textarea name="reason" aria-label="Feedback notes" placeholder="Optional notes" maxLength={2000}/><Button size="sm" disabled={busy}>Save feedback</Button></form></details>}
    <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium" onClick={()=>{if(!history)void contentApi<{history:{action:string;at:string;revision:number}[]}>(`${root}/ideas/${encodeURIComponent(idea._id)}/history`).then(r=>setHistory(r.history)).catch(e=>setHistoryError(message(e)));}}>Topic history</summary><div className="mt-3 space-y-2">{historyError&&<p className="text-sm text-destructive">{historyError}</p>}{history?.length?history.map((h,i)=><p key={i} className="text-xs text-muted-foreground">{h.action.replaceAll("_"," ")} · {formatInstant(h.at)} · v{h.revision}</p>):<p className="text-xs text-muted-foreground">{history?"No recorded changes.":"Loading history…"}</p>}</div></details>
  </>;
}
