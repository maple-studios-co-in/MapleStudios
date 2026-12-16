"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import {contentPath} from "./project-home";
import {CampaignStudio} from "./CampaignStudio";
import {VisualLibrary} from "./VisualLibrary";
import { Columns3, LayoutGrid, List, Plus, RefreshCw, Search, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdmin } from "../AdminShell";
import { all, api, message, type Person, type Project } from "../business/api";
import { channels, contentApi, dayKey, getItems, isAccessDenied, summarizeItem, type ItemSummary, type Channel } from "./api";

import {matchesProductionStage,type CreativeStage} from "./creative-flow";
import ItemEditor from "./ItemEditor";
import CarouselQuickStart from "./CarouselQuickStart";
import {canAccess} from "@/lib/admin/permissions";
import IdeaInbox from "./IdeaInbox";
import ProjectPublishing from "./ProjectPublishing";
import { Choice, option, statusOptions, channelOptions, WorkBoard, WorkCalendar, WorkList, type Row } from "./views";

import { formatOptions } from "./DeliveryControls";
import {calendarDate} from "./post-plan";
import { PlanPost, type PlanSeed } from "./PlanPost";
import {MediaLibrary} from "./MediaLibrary";
import {ContentInsights} from "./ContentInsights";
import { CreateContent, type QuickFormat } from "./CreateContent";
import { ProjectHome } from "./ProjectHome";
import { closeDraftPath, resolveProject, marketingProject, type PlannerView as WorkspaceView } from "./project-home";
type ProjectData = { items: ItemSummary[]; people: Person[]; project: Project };
type Account = NonNullable<ReturnType<typeof useAdmin>["account"]>;

export default function ContentPlanner({ workspaceView = "production", projectSlot, actionSlot }: {
  workspaceView?: WorkspaceView;
  /** Where the page header shows the project switcher. Without one it stays above the planner. */
  projectSlot?: HTMLElement | null;
  /** Where the page header shows the primary action. Without one it stays beside the section title. */
  actionSlot?: HTMLElement | null;
}) {
  const { account } = useAdmin();
  const [config, setConfig] = useState<{ uploadsEnabled: boolean }>();
  const [projects, setProjects] = useState<Project[]>();
  const requested = useSearchParams().get("project");
  const projectId = resolveProject(projects ?? [], requested);
  useEffect(() => {
    if (!projectId || requested === projectId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("project") !== requested) return;
    url.searchParams.set("project", projectId);
    window.history.replaceState(null, "", url);
  }, [projectId, requested]);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const clearProjects = useCallback((error: unknown) => {
    setConfig(undefined);
    setProjects(undefined);
    setError(message(error));
  }, []);


  useEffect(() => {
    let active = true;
    Promise.all([contentApi<{ uploadsEnabled: boolean }>("/config"), all<Project>("/projects")])
      .then(([config, projects]) => {
        if (!active) return;
        setConfig(config);
        setProjects(projects);
      })
      .catch((error) => { if (active) clearProjects(error); });
    return () => { active = false; };
  }, [clearProjects, reload]);

  return (
    <div className="min-w-0 space-y-5 text-foreground">
      {error ? (
        <Card><CardContent className="space-y-3"><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" onClick={() => { setError(""); setReload((current) => current + 1); }}>Retry</Button></CardContent></Card>
      ) : !projects ? (
        <Skeleton className="h-48" aria-label="Loading projects" />
      ) : !projects.length ? (
        <Card><CardContent className="space-y-2"><h2 className="font-medium">No available projects</h2><p className="text-sm text-muted-foreground">Content items belong to a project. Select one when it becomes available to you.</p></CardContent></Card>
      ) : (
        <div className="space-y-5">
          {(() => {
            const switcher = <Choice label="Project" labelHidden={!!projectSlot} value={projectId} className={projectSlot ? "w-full" : "max-w-sm"} onChange={id => { const url = new URL(window.location.href); url.searchParams.set("project", id); url.searchParams.delete("item"); url.searchParams.delete("returnTo"); if(id!==marketingProject && ["topics","saved"].includes(workspaceView)) url.searchParams.set("view","calendar"); window.history.replaceState(null, "", url); }}
              options={projects.map((project) => option(project.id, project.title))} />;
            return projectSlot ? createPortal(switcher, projectSlot) : switcher;
          })()}
          {projectId && account && config && <ProjectContent key={projectId} projectId={projectId} uploadsEnabled={config.uploadsEnabled} account={account} onAccessLost={clearProjects} workspaceView={workspaceView} actionSlot={actionSlot} />}
        </div>
      )}
    </div>
  );
}

function ProjectContent({ projectId, uploadsEnabled, account, onAccessLost, workspaceView, actionSlot }: {
  projectId: string; uploadsEnabled: boolean; account: Account; onAccessLost: (error: unknown) => void; workspaceView: WorkspaceView; actionSlot?: HTMLElement | null;
}) {
  const [data, setData] = useState<ProjectData>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState("grid");
  const [focusDay,focus] = useState<string>();
  // The extra filters open below the row that holds their button, so nothing in that row moves.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [flowFilter,setFlowFilter]=useState<CreativeStage|null>(null);
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("all");
  const [mine, setMine] = useState(false);
  const [reviewStatus, setReviewStatus] = useState("in_review");
  const params = useSearchParams();
  const router = useRouter();
  const [calendarDay,setCalendarDay]=useState(()=>calendarDate(params.get("day"),dayKey(new Date())));
  const calendar = workspaceView==="calendar";
  function selectDay(day:string){
    setCalendarDay(day);
    const url=new URL(window.location.href);
    url.searchParams.set("day",day);
    window.history.replaceState(null,"",url);
  }
  const [channel, setChannel] = useState(() => {
    const platform = params.get("platform");
    return workspaceView === "calendar" && platform && Object.hasOwn(channels,platform) ? platform : "all";
  });
  const [assignee, setAssignee] = useState("all");
  const [status, setStatus] = useState("active");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [active, setActive] = useState<Row | null>();
  // The one-box start: its dialog, and what it asks the item view to open with.
  const [planned,setPlanned] = useState<{id:string; day:string}>();
  const [plan,setPlan] = useState<PlanSeed>();
  const [initialFormat, setInitialFormat] = useState<QuickFormat>();
  const [quickOpen, setQuickOpen] = useState(false);
  const [opening, setOpening] = useState<{ styleId?: string; generate: boolean }>();
  const opener = useRef<HTMLElement | null>(null);
  const fallback = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    function checkAccess(error: unknown): never {
      if (active && isAccessDenied(error)) {
        active = false;
        onAccessLost(error);
      }
      throw error;
    }

    Promise.all([
      api<{ item: Project; people: Person[] }>(`/projects/${projectId}`).catch(checkAccess),
      getItems(projectId).catch(checkAccess),
    ])
      .then(([{ item, people }, items]) => {
        if (active) {
          setData({ project: item, people, items });
          const target = new URLSearchParams(window.location.search).get("item");
          const found = items.find(i=>i.id===target);
          if (found && reload === 0) setActive({item:found,variant:found.variants[0]});
        }
      })
      .catch((error) => { if (active) setError(message(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [onAccessLost, projectId, reload]);

  function refresh() {
    setError("");
    setLoading(true);
    setReload((current) => current + 1);
  }

  function open(row: Row | null, format?: QuickFormat) {
    if (loading || error) return;
    setInitialFormat(format);
    setOpening(undefined);
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActive(row);
  }

  if (!data && loading) return <Skeleton className="h-60" aria-label="Loading content items" />;
  if (!data) return (
    <Card><CardContent className="space-y-3">
      <p role="alert" className="text-sm text-destructive">{error}</p>
      <Button variant="outline" onClick={refresh}>Retry</Button>
    </CardContent></Card>
  );

  const { items, people, project } = data;
  const person = (id: string | null) => id === account.id ? "You" : people.find((person) => person.id === id)?.name ?? (id ? "Studio teammate" : "Unassigned");
  const assignedTo = (item: ItemSummary, id: string) => item.ownerId === id || item.contributorIds.includes(id);
  const compareRows = (first: Row, second: Row) => (first.variant?.intendedAt ?? "Z").localeCompare(second.variant?.intendedAt ?? "Z")
    || first.item.title.localeCompare(second.item.title);
  const rows = items
    .filter((item) => status === "archived" ? item.archived : !item.archived)
    .filter((item) => !search || [item.title, item.campaign].some(text => text?.toLowerCase().includes(search.trim().toLowerCase())))
    .filter(item => format === "all" || item.format === format)
    .filter((item) => !mine || assignedTo(item, account.id))
    .filter((item) => assignee === "all" || (assignee === "unassigned" ? !item.ownerId && !item.contributorIds.length : assignedTo(item, assignee)))
    .flatMap<Row>((item) => item.variants.length ? item.variants.map((variant) => ({ item, variant })) : [{ item }])
    .filter(({item,variant})=>matchesProductionStage(workspaceView,flowFilter,item,variant))
    .filter(({ variant }) => workspaceView !== "review" || variant?.status === reviewStatus)
    .filter(({ variant }) => channel === "all" || variant?.channel === channel)
    .filter(({ variant }) => workspaceView === "review" || status === "active" || status === "archived" || variant?.status === status)
    .filter(({ variant }) => {
      if (!start && !end) return true;
      if (!variant?.intendedAt) return false;
      const date = dayKey(variant.intendedAt);
      return (!start || date >= start) && (!end || date <= end);
    })
    .sort(compareRows);

  function clearCalendarFilters() {
    setStatus("active"); setSearch(""); setMine(false); setFormat("all");
    setChannel("all"); setAssignee("all"); setStart(""); setEnd("");
    const url = new URL(window.location.href);
    url.searchParams.delete("platform");
    window.history.replaceState(null, "", url);
  }

  const hasFilters = !!(flowFilter || search || format !== "all" || mine || channel !== "all" || assignee !== "all" || status !== "active" || start || end);

  const activeVariants = items.filter(i => !i.archived).flatMap(i => i.variants);
  const pending = activeVariants.filter(v => v.status === "in_review").length;
  const openItem = async (id:string) => {
    try {
      const latest=await getItems(projectId);
      setData(current=>current&&({...current,items:latest}));
      const found=latest.find(i=>i.id===id);
      if(found)open({item:found,variant:found.variants[0]});
      else setError("This production item is no longer available to your account.");
    }catch(e){setError(message(e));}
  };

  const closePath = closeDraftPath(params.toString());
  const fromTasks = closePath.startsWith("/admin/tasks");
  const unavailable = !loading && params.has("item") && !items.some(item=>item.id===params.get("item"));
  const home = workspaceView === "home";
  const ideas = projectId === marketingProject && canAccess(account,"ideas","read");
  const ownerId = project.capabilities.assignContent && project.memberships.some(m => m.userId === account.id && m.role !== "viewer") ? account.id : undefined;
  const canPlan = project.capabilities.createContent && project.capabilities.contribute;
  const plannedItem = items.find(i=>i.id===planned?.id && !i.archived);
  function create(format:QuickFormat){
    if(format==="carousel")setQuickOpen(true);
    else open(null,format);
  }
  const createPost = project.capabilities.createContent && <CreateContent disabled={loading || !!error} ideas={ideas && workspaceView!=="saved"}
    onPlan={canPlan ? format=>setPlan({day:calendar?calendarDay:dayKey(new Date()),format,channel:format==="text"?"linkedin":undefined}) : undefined}
    onCreate={create}/>;
  const newContent = <div className="flex items-center gap-2">
    {home && <Button variant="ghost" size="icon" aria-label="Refresh project" title="Refresh project" disabled={loading} onClick={refresh}>
      <RefreshCw aria-hidden className={loading ? "animate-spin motion-reduce:animate-none" : ""}/>
    </Button>}
    {createPost}
  </div>;
  const save = (item: Parameters<typeof summarizeItem>[0]) => {
    const summary = summarizeItem(item);
    setData(previous => previous && ({...previous, items: item.deleted ? previous.items.filter(v=>v.id!==item.id)
      : previous.items.some(v=>v.id===item.id) ? previous.items.map(v=>v.id===item.id?summary:v) : [...previous.items,summary]}));
  };
  return (
    <div className="min-w-0 space-y-5 outline-none" ref={fallback} tabIndex={-1}>
      {actionSlot && createPortal(newContent, actionSlot)}
      {unavailable && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
        This draft is unavailable in this project.
        <Button variant="outline" onClick={()=>router.replace(closePath)}>{fromTasks?"Return to Tasks":"Dismiss"}</Button>
      </div>}
      {plan && <PlanPost seed={plan} projectId={projectId} ownerId={ownerId} onSave={save} onPlanned={(item,day)=>{setPlanned({id:item.id,day});focus(day);if(calendar)selectDay(day);}} onAccessLost={onAccessLost} onRefresh={refresh} onClose={()=>setPlan(undefined)}/>}
      {planned && plannedItem && <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
        <span className="mr-auto min-w-0 wrap-anywhere">Planned “{plannedItem.title}” for {new Date(planned.day).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"})} · {plannedItem.variants.length} {plannedItem.variants.length===1?"platform":"platforms"}</span>
        <Button variant="outline" size="sm" disabled={loading || !!error} onClick={()=>open({item:plannedItem,variant:plannedItem.variants[0]})}>Open draft</Button>
        <Button variant="ghost" size="sm" onClick={()=>setPlanned(undefined)}>Dismiss</Button>
      </div>}
      {home ? <>
        {error && <p role="alert" className="text-sm text-destructive">{error} Showing last loaded results.</p>}
        <CampaignStudio onCalendar={day=>{
            const query=new URLSearchParams(params.toString());
            query.set("day",day);query.delete("platform");
            router.push(contentPath(query.toString(),"calendar"));
          }} create={createPost} review={canAccess(account,"content","review")?{count:pending,href:contentPath(params.toString(),"review")}:undefined} showMedia={canAccess(account,"content","download")} enabled={canAccess(account,"generation","read")} projectId={projectId}
          canCreate={!!project.capabilities.createContent} disabled={loading||!!error} onOpen={id=>void openItem(id)} onDraft={day=>{focus(day);refresh();}}/>
        <ProjectHome decides={project.capabilities.createContent && canAccess(account,"content","review")} focusDay={focusDay} items={items} userId={account.id} person={person} onOpen={open} disabled={loading || !!error} ideas={ideas}
          onPlan={canPlan ? setPlan : undefined} />
      </> : workspaceView === "media" ? (
        <MediaLibrary key={projectId} projectId={projectId} items={items} onOpen={id=>void openItem(id)}
          canManage={canAccess(account,"content","update")} canUpload={uploadsEnabled&&canAccess(account,"content","upload")} disabled={loading||!!error}/>
      ) : workspaceView === "analytics" ? <ContentInsights projectId={projectId} run={!!project.capabilities.createContent&&canAccess(account,"generation","read")} refresh={refresh} onCalendar={day=>{const query=new URLSearchParams(params.toString());query.set("day",day);router.push(contentPath(query.toString(),"calendar"));}} onOpenId={id=>void openItem(id)} items={items} onOpen={open} person={person}/> : workspaceView === "topics" || workspaceView === "saved" ? <>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        {ideas ? <IdeaInbox userId={account.id} discover={workspaceView==="topics"} project={project} people={people} onOpen={id=>void openItem(id)}/> : <p className="rounded-lg border border-dashed p-8 text-sm text-muted-foreground">Ideas are available for Maple Studios Marketing. Use Create post to start a draft here.</p>}
      </> : workspaceView === "publishing" ? <>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <ProjectPublishing projectId={projectId} rows={items.flatMap(item => item.variants.map(variant => ({ item, variant })))} person={person} onOpen={open} onAccessLost={onAccessLost} onRefresh={refresh} refreshing={loading} revision={items.map(item => `${item.id}:${item.revision}`).join(",")} />
      </> : <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {calendar?<div className="flex items-center gap-2"><Button variant={hasFilters?"secondary":"outline"} aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(!filtersOpen)}><SlidersHorizontal/>Filters{hasFilters?" applied":""}</Button>
          {hasFilters&&<Button size="sm" variant="ghost" onClick={clearCalendarFilters}>Clear</Button>}</div>:
          <div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight">{workspaceView==="review"?"Review queue":"All content"}</h2><p className="mt-1 text-sm text-muted-foreground">{workspaceView==="review"?`${pending} waiting for review`:`${items.filter(i=>!i.archived).length} active creatives`}</p></div>}
          <div className="flex flex-wrap items-center gap-2">
          {calendar&&<CampaignStudio onCalendar={day=>{clearCalendarFilters();selectDay(day);}} plannerDay={calendarDay} enabled={canAccess(account,"generation","read")} projectId={projectId} canCreate={!!project.capabilities.createContent} disabled={loading||!!error} onOpen={id=>void openItem(id)} onDraft={day=>{selectDay(day);refresh();}}/>}
          <Button variant="outline" size="icon" aria-label="Refresh planner" disabled={loading} onClick={refresh}><RefreshCw className={loading?"size-4 animate-spin motion-reduce:animate-none":"size-4"} aria-hidden="true"/></Button>{!actionSlot&&newContent}</div>
        </div>
        {(!calendar||filtersOpen)&&<><div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-48 flex-1 max-sm:basis-full"><Search className="absolute bottom-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true"/><Input aria-label="Search creatives" className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search title or campaign"/></div>
          {workspaceView==="production" && <Choice label="Stage" value={flowFilter ?? "all"} className="w-40 max-sm:grow"
            options={[option("all","All stages"),option("brief","Needs a platform"),option("design","Drafts"),option("review","In review"),option("publish","Approved")]}
            onChange={value=>{setFlowFilter(value==="all" ? null : value as CreativeStage);setStatus("active");}}/>}
          <Choice label="Format" className="w-36 max-sm:grow" value={format} onChange={setFormat} options={[option("all","All formats"),...formatOptions]} />
          <Choice label="Platform" value={channel} onChange={setChannel} className="w-40 max-sm:grow" options={[option("all","All platforms"),...channelOptions]}/>
          {workspaceView === "review" && <Choice label="Assigned to" value={assignee} onChange={setAssignee} className="w-48 max-sm:grow" options={[option("all","Everyone"),option("unassigned","Unassigned"),...people.map(p=>option(p.id,person(p.id)))]}/>}
          <Button variant={mine?"secondary":"outline"} aria-pressed={mine} onClick={()=>setMine(!mine)}><UserRound className="size-4"/>My work</Button>
        </div>
        {workspaceView === "review" ? <div className="flex flex-wrap gap-1 border-b pb-2" role="group" aria-label="Review status">
          {[["in_review","Awaiting approval"],["changes_requested","Changes requested"],["approved","Approved"]].map(([value,label]) =>
            <Button key={value} size="sm" variant={reviewStatus === value ? "secondary" : "ghost"}
              aria-pressed={reviewStatus === value} onClick={() => setReviewStatus(value)}>
              {label} <span className="text-xs text-muted-foreground tabular-nums">{activeVariants.filter(v => v.status === value).length}</span>
            </Button>)}
        </div> :<div className="flex flex-wrap items-center justify-between gap-3">
          {workspaceView==="production"&&<div className="studio-segments flex gap-1 rounded-lg p-1"><Button size="sm" variant={view==="grid"?"secondary":"ghost"} aria-pressed={view==="grid"} onClick={()=>setView("grid")}><LayoutGrid className="size-4"/>Grid</Button><Button size="sm" variant={view==="board"?"secondary":"ghost"} aria-pressed={view==="board"} onClick={()=>setView("board")}><Columns3 className="size-4"/>Board</Button><Button size="sm" variant={view==="list"?"secondary":"ghost"} aria-pressed={view==="list"} onClick={()=>setView("list")}><List className="size-4"/>List</Button></div>}
          {!calendar&&<Button type="button" variant="ghost" size="sm" className="text-muted-foreground" aria-expanded={filtersOpen} aria-controls="content-more-filters" onClick={()=>setFiltersOpen(open=>!open)}><SlidersHorizontal className="size-3.5" aria-hidden="true"/>{filtersOpen?"Hide filters":"More filters"}{status!=="active"||assignee!=="all"||start||end?" · Applied":""}</Button>}
          {filtersOpen&&<div id="content-more-filters" className="flex basis-full flex-wrap items-end gap-3 rounded-lg border p-3"><Choice label="Assigned to" value={assignee} onChange={setAssignee} className="w-48 max-sm:grow" options={[option("all","Everyone"),option("unassigned","Unassigned"),...people.map(p=>option(p.id,person(p.id)))]}/><Choice label="Status" value={status} onChange={value=>{setFlowFilter(null);setStatus(value);}} options={[option("active","All active statuses"),...statusOptions,option("archived","Archived")]}/><div className="space-y-2"><Label htmlFor="content-range-start">Planned from (IST)</Label><Input type="date" id="content-range-start" value={start} max={end||undefined} onChange={e=>setStart(e.target.value)}/></div><div className="space-y-2"><Label htmlFor="content-range-end">Planned through (IST)</Label><Input type="date" id="content-range-end" value={end} min={start||undefined} onChange={e=>setEnd(e.target.value)}/></div><Button variant="ghost" onClick={()=>{setFlowFilter(null);setStatus("active");setAssignee("all");setStart("");setEnd("");}}>Reset filters</Button></div>}
        </div>}</>}
        {error&&<p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error} Showing last loaded results.</p>}
        {!rows.length && workspaceView !== "calendar" ? <div className="space-y-2 rounded-xl border border-dashed px-5 py-8">
          <h3 className="font-medium">{!items.length ? project.capabilities.createContent ? 'Start your first creative' : 'No creatives yet' : workspaceView === 'review' ? 'No creatives in this review view' : 'No creatives match this view'}</h3>
          <p className="text-sm text-muted-foreground">{!items.length ? project.capabilities.createContent ? 'Save a brief, then write, design and send it for review.' : 'Creatives will appear here when your team adds them.' : hasFilters ? 'Clear the filters or choose another stage to see more work.' : workspaceView === 'review' ? 'Choose another review status above to see more work.' : 'Your team’s active creatives will appear here.'}</p>
          {!!items.length && hasFilters && <Button variant="outline" size="sm" onClick={()=>{setFlowFilter(null);setSearch("");setFormat("all");setMine(false);setChannel("all");setAssignee("all");setStatus("active");setStart("");setEnd("");}}>Clear filters</Button>}
          {!items.length && project.capabilities.createContent && <div className="flex flex-wrap gap-2"><Button size="sm" disabled={loading||!!error} onClick={()=>setQuickOpen(true)}><Sparkles className="size-4" aria-hidden="true"/>Make a carousel</Button><Button size="sm" variant="outline" disabled={loading||!!error} onClick={()=>open(null)}><Plus className="size-4" aria-hidden="true"/>New content</Button></div>}
        </div> : workspaceView==="calendar"?<WorkCalendar ops={{projectId,save,refresh,download:canAccess(account,"content","download"),
        canAssign:!!project.capabilities.assignContent&&canAccess(account,"content","update"),canMove:!!project.capabilities.contribute&&canAccess(account,"content","update"),
        people:people.filter(p=>project.memberships.some(m=>m.userId===p.id&&m.role!=="viewer"))}} day={calendarDay} setDay={selectDay} onPlan={canPlan && !loading && !error ? day=>setPlan({day,channel:channel==="all"?undefined:channel as Channel}) : undefined} rows={rows} onOpen={open} person={person}/>:workspaceView==="review"?<WorkList rows={rows} onOpen={open} person={person}/>:view==="grid"?<VisualLibrary rows={rows} onOpen={open}/>:view==="board"?<WorkBoard rows={rows} onOpen={open} person={person}/>:<WorkList rows={rows} onOpen={open} person={person}/>}
      </>}
      {project.capabilities.createContent && <CarouselQuickStart open={quickOpen} onOpenChange={setQuickOpen} projectId={projectId} account={account} onOther={() => { setQuickOpen(false); open(null); }}
        ownerId={ownerId}
        onCreated={(item, chosen) => {
          const summary = summarizeItem(item);
          setData(current => current && ({ ...current, items: [...current.items.filter(entry => entry.id !== item.id), summary] }));
          setQuickOpen(false);
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setOpening(chosen);
          setActive({ item: summary, variant: summary.variants[0] });
        }} />}
      {active !== undefined && (
        <ItemEditor backLabel={fromTasks?"Back to Tasks":"Back to Content"} project={project} people={people} currentUser={account} uploadsEnabled={uploadsEnabled} initial={active} initialFormat={initialFormat} start={opening}
          onSave={save}
          onAccessLost={onAccessLost}
          onClose={() => {
            setActive(undefined);
            setOpening(undefined);
            if (params.has("item")) {
              if (fromTasks) router.replace(closePath);
              else window.history.replaceState(null, "", closePath);
            }
          }}
          restoreFocus={() => (opener.current?.isConnected ? opener.current : fallback.current)?.focus()}
        />
      )}
    </div>
  );
}
