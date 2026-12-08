"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Columns3, List, Plus, RefreshCw, Search, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdmin } from "../AdminShell";
import { all, api, message, type Person, type Project } from "../business/api";
import { contentApi, dayKey, getItems, isAccessDenied, summarizeItem, type ItemSummary } from "./api";
import CreativeFlow, {creativeStages} from "./CreativeFlow";
import {productionStageCounts,matchesProductionStage,type CreativeStage} from "./creative-flow";
import ItemEditor from "./ItemEditor";
import CarouselQuickStart from "./CarouselQuickStart";
import {canAccess} from "@/lib/admin/permissions";
import IdeaInbox from "./IdeaInbox";
import ProjectPublishing from "./ProjectPublishing";
import { Choice, option, statusOptions, channelOptions, WorkBoard, WorkCalendar, WorkList, type Row } from "./views";

type WorkspaceView = "topics" | "production" | "review" | "calendar" | "publishing";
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
  const [projectId, setProjectId] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  const clearProjects = useCallback((error: unknown) => {
    setConfig(undefined);
    setProjects(undefined);
    setProjectId("");
    setError(message(error));
  }, []);


  useEffect(() => {
    let active = true;
    Promise.all([contentApi<{ uploadsEnabled: boolean }>("/config"), all<Project>("/projects")])
      .then(([config, projects]) => {
        if (!active) return;
        setConfig(config);
        setProjects(projects);
        setProjectId((current) => projects.some(({ id }) => id === current) ? current : projects.find(p => p.id === new URLSearchParams(window.location.search).get("project"))?.id ?? projects.find(p=>p.id==="6b0edcdd63642319d8242c9b")?.id ?? projects[0]?.id ?? "");
      })
      .catch((error) => { if (active) clearProjects(error); });
    return () => { active = false; };
  }, [clearProjects, reload]);

  return (
    <div className="maple-workspace maple-studio min-w-0 space-y-5 text-foreground">
      {error ? (
        <Card><CardContent className="space-y-3"><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" onClick={() => { setError(""); setReload((current) => current + 1); }}>Retry</Button></CardContent></Card>
      ) : !projects ? (
        <Skeleton className="h-48" aria-label="Loading projects" />
      ) : !projects.length ? (
        <Card><CardContent className="space-y-2"><h2 className="font-medium">No available projects</h2><p className="text-sm text-muted-foreground">Content items belong to a project. Select one when it becomes available to you.</p></CardContent></Card>
      ) : (
        <div className="space-y-5">
          {(() => {
            const switcher = <Choice label="Project" labelHidden={!!projectSlot} value={projectId} className={projectSlot ? "w-full" : "max-w-sm"} onChange={id => { setProjectId(id); const url = new URL(window.location.href); url.searchParams.set("project", id); url.searchParams.delete("item"); window.history.replaceState(null, "", url); }}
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
  const [view, setView] = useState("board");
  // The extra filters open below the row that holds their button, so nothing in that row moves.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [flowFilter,setFlowFilter]=useState<CreativeStage|null>(null);
  const [search, setSearch] = useState("");
  const [mine, setMine] = useState(false);
  const [reviewStatus, setReviewStatus] = useState("in_review");
  const [channel, setChannel] = useState("all");
  const [assignee, setAssignee] = useState("all");
  const [status, setStatus] = useState("active");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [active, setActive] = useState<Row | null>();
  // The one-box start: its dialog, and what it asks the item view to open with.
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
          if (found) setActive({item:found,variant:found.variants[0]});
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

  function open(row: Row | null) {
    if (loading || error) return;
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
    .filter((item) => !search || item.title.toLowerCase().includes(search.toLowerCase()))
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

  const hasFilters = !!(flowFilter || search || mine || channel !== "all" || assignee !== "all" || status !== "active" || start || end);
  const stageCounts=productionStageCounts(items);
  const pending = items.filter(i=>!i.archived).flatMap(i=>i.variants).filter(v=>v.status==="in_review").length;
  const openItem = async (id:string) => {
    try {
      const latest=await getItems(projectId);
      setData(current=>current&&({...current,items:latest}));
      const found=latest.find(i=>i.id===id);
      if(found)open({item:found,variant:found.variants[0]});
      else setError("This production item is no longer available to your account.");
    }catch(e){setError(message(e));}
  };

  // One clear way to start a carousel, beside the full form that covers every format and field.
  const newContent = project.capabilities.createContent && <div className="flex flex-wrap gap-2">
    <Button disabled={loading||!!error} onClick={()=>setQuickOpen(true)}><Sparkles className="size-4" aria-hidden="true"/>Make a carousel</Button>
    <Button variant="outline" disabled={loading||!!error} onClick={()=>open(null)}><Plus className="size-4" aria-hidden="true"/>New content</Button>
  </div>;
  return (
    <div className="min-w-0 space-y-5 outline-none" ref={fallback} tabIndex={-1}>
      {actionSlot && newContent && createPortal(newContent, actionSlot)}
      {workspaceView === "topics" ? <>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        {projectId === "6b0edcdd63642319d8242c9b" && canAccess(account,"ideas","read") ? <IdeaInbox project={project} people={people} onOpen={id=>void openItem(id)}/> : <p className="rounded-lg border border-dashed p-8 text-sm text-muted-foreground">The topic library is available for Maple Studios Marketing. Use New content in Production for this project.</p>}
      </> : workspaceView === "publishing" ? <>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <ProjectPublishing projectId={projectId} rows={items.flatMap(item => item.variants.map(variant => ({ item, variant })))} person={person} onOpen={open} onAccessLost={onAccessLost} onRefresh={refresh} refreshing={loading} revision={items.map(item => `${item.id}:${item.revision}`).join(",")} />
      </> : <>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight">{workspaceView==="review"?"Review queue":workspaceView==="calendar"?"Content calendar":"Production"}</h2><p className="mt-1 text-sm text-muted-foreground">{workspaceView==="review"?`${pending} waiting for review`:workspaceView==="calendar"?"See what is planned and what still needs a date.":`${items.filter(i=>!i.archived).length} active creatives`}</p></div>
          <div className="flex shrink-0 gap-2"><Button variant="outline" size="icon" aria-label="Refresh planner" disabled={loading} onClick={refresh}><RefreshCw className={loading?"size-4 animate-spin motion-reduce:animate-none":"size-4"} aria-hidden="true"/></Button>{!actionSlot&&newContent}</div>
        </div>
        {workspaceView === "production" && <section aria-label="Production flow" className="space-y-2">
          <CreativeFlow value={flowFilter} facts={{brief:`${stageCounts.brief} need a platform`,script:`${stageCounts.production} drafts`,design:'Work on visuals',review:`${stageCounts.review} awaiting review`,publish:`${stageCounts.approved} ready to publish`}} onChange={stage=>{setFlowFilter(stage);setStatus("active");}}/>
          {flowFilter && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{flowFilter === 'script' || flowFilter === 'design' ? 'Script and Design share the drafts in production.' : `${creativeStages.find(stage=>stage.id===flowFilter)?.label} stage selected`}</span><Button type="button" variant="ghost" size="sm" onClick={()=>{setFlowFilter(null);setStatus("active");}}>Show all stages</Button></div>}
        </section>}
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-48 flex-1"><Search className="absolute bottom-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true"/><Input aria-label="Search creatives" className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search creatives…"/></div>
          <Choice label="Platform" value={channel} onChange={setChannel} className="w-40" options={[option("all","All platforms"),...channelOptions]}/>
          {workspaceView === "review" && <Choice label="Assigned to" value={assignee} onChange={setAssignee} className="w-48" options={[option("all","Everyone"),option("unassigned","Unassigned"),...people.map(p=>option(p.id,person(p.id)))]}/>}
          <Button variant={mine?"secondary":"outline"} aria-pressed={mine} onClick={()=>setMine(!mine)}><UserRound className="size-4"/>My work</Button>
        </div>
        {workspaceView==="review"?<div className="max-w-full overflow-x-auto"><div className="studio-segments inline-flex gap-1 rounded-lg p-1" role="group" aria-label="Review status">{[["in_review","Awaiting approval"],["changes_requested","Changes requested"],["approved","Approved"]].map(([value,label])=><Button key={value} size="sm" className="whitespace-nowrap" variant={reviewStatus===value?"secondary":"ghost"} aria-pressed={reviewStatus===value} onClick={()=>setReviewStatus(value)}>{label}</Button>)}</div></div>:<div className="flex flex-wrap items-center justify-between gap-3">
          {workspaceView==="production"&&<div className="studio-segments flex gap-1 rounded-lg p-1"><Button size="sm" variant={view==="board"?"secondary":"ghost"} aria-pressed={view==="board"} onClick={()=>setView("board")}><Columns3 className="size-4"/>Board</Button><Button size="sm" variant={view==="list"?"secondary":"ghost"} aria-pressed={view==="list"} onClick={()=>setView("list")}><List className="size-4"/>List</Button></div>}
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" aria-expanded={filtersOpen} aria-controls="content-more-filters" onClick={()=>setFiltersOpen(open=>!open)}><SlidersHorizontal className="size-3.5" aria-hidden="true"/>{filtersOpen?"Hide filters":"More filters"}{status!=="active"||assignee!=="all"||start||end?" · Applied":""}</Button>
          {filtersOpen&&<div id="content-more-filters" className="flex basis-full flex-wrap items-end gap-3 rounded-lg border p-3"><Choice label="Assigned to" value={assignee} onChange={setAssignee} className="w-48" options={[option("all","Everyone"),option("unassigned","Unassigned"),...people.map(p=>option(p.id,person(p.id)))]}/><Choice label="Status" value={status} onChange={value=>{setFlowFilter(null);setStatus(value);}} options={[option("active","All active statuses"),...statusOptions,option("archived","Archived")]}/><div className="space-y-2"><Label htmlFor="content-range-start">Scheduled from (IST)</Label><Input type="date" id="content-range-start" value={start} max={end||undefined} onChange={e=>setStart(e.target.value)}/></div><div className="space-y-2"><Label htmlFor="content-range-end">Scheduled through (IST)</Label><Input type="date" id="content-range-end" value={end} min={start||undefined} onChange={e=>setEnd(e.target.value)}/></div><Button variant="ghost" onClick={()=>{setFlowFilter(null);setStatus("active");setAssignee("all");setStart("");setEnd("");}}>Reset filters</Button></div>}
        </div>}
        {error&&<p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error} Showing last loaded results.</p>}
        {!rows.length && workspaceView !== "calendar" ? <div className="space-y-2 rounded-xl border border-dashed px-5 py-8">
          <h3 className="font-medium">{!items.length ? project.capabilities.createContent ? 'Start your first creative' : 'No creatives yet' : workspaceView === 'review' ? 'No creatives in this review view' : 'No creatives match this view'}</h3>
          <p className="text-sm text-muted-foreground">{!items.length ? project.capabilities.createContent ? 'Save a brief, then write, design and send it for review.' : 'Creatives will appear here when your team adds them.' : hasFilters ? 'Clear the filters or choose another stage to see more work.' : workspaceView === 'review' ? 'Choose another review status above to see more work.' : 'Your team’s active creatives will appear here.'}</p>
          {!!items.length && hasFilters && <Button variant="outline" size="sm" onClick={()=>{setFlowFilter(null);setSearch("");setMine(false);setChannel("all");setAssignee("all");setStatus("active");setStart("");setEnd("");}}>Clear filters</Button>}
          {!items.length && project.capabilities.createContent && <div className="flex flex-wrap gap-2"><Button size="sm" disabled={loading||!!error} onClick={()=>setQuickOpen(true)}><Sparkles className="size-4" aria-hidden="true"/>Make a carousel</Button><Button size="sm" variant="outline" disabled={loading||!!error} onClick={()=>open(null)}><Plus className="size-4" aria-hidden="true"/>New content</Button></div>}
        </div> : workspaceView==="calendar"?<WorkCalendar rows={rows} onOpen={open} person={person}/>:workspaceView==="review"?<WorkList rows={rows} onOpen={open} person={person}/>:view==="board"?<WorkBoard rows={rows} onOpen={open} person={person}/>:<WorkList rows={rows} onOpen={open} person={person}/>}
      </>}
      {project.capabilities.createContent && <CarouselQuickStart open={quickOpen} onOpenChange={setQuickOpen} projectId={projectId} account={account} onOther={() => { setQuickOpen(false); open(null); }}
        ownerId={project.capabilities.assignContent && project.memberships.some(membership => membership.userId === account.id && membership.role !== "viewer") ? account.id : undefined}
        onCreated={(item, chosen) => {
          const summary = summarizeItem(item);
          setData(current => current && ({ ...current, items: [...current.items.filter(entry => entry.id !== item.id), summary] }));
          setQuickOpen(false);
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setOpening(chosen);
          setActive({ item: summary, variant: summary.variants[0] });
        }} />}
      {active !== undefined && (
        <ItemEditor project={project} people={people} currentUser={account} uploadsEnabled={uploadsEnabled} initial={active} start={opening}
          onSave={(item) => {
            if(item.deleted){setData(current=>current&&({...current,items:current.items.filter(entry=>entry.id!==item.id)}));return;}
            const summary = summarizeItem(item);
            setData((current) => current && ({
              ...current,
              items: current.items.some((entry) => entry.id === item.id)
                ? current.items.map((entry) => entry.id === item.id ? summary : entry)
                : [...current.items, summary],
            }));
          }}
          onAccessLost={onAccessLost}
          onClose={() => { setActive(undefined); setOpening(undefined); }}
          restoreFocus={() => (opener.current?.isConnected ? opener.current : fallback.current)?.focus()}
        />
      )}
    </div>
  );
}
