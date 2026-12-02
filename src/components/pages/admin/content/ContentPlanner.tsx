"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Columns3, List, Plus, RefreshCw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdmin } from "../AdminShell";
import { all, api, message, type Person, type Project } from "../business/api";
import { contentApi, dayKey, getItems, isAccessDenied, summarizeItem, type ItemSummary } from "./api";
import ItemEditor from "./ItemEditor";
import {canAccess} from "@/lib/admin/permissions";
import IdeaInbox from "./IdeaInbox";
import ProjectPublishing from "./ProjectPublishing";
import { Choice, option, statusOptions, channelOptions, WorkBoard, WorkCalendar, WorkList, type Row } from "./views";

type ProjectData = { items: ItemSummary[]; people: Person[]; project: Project };
type Account = NonNullable<ReturnType<typeof useAdmin>["account"]>;

export default function ContentPlanner({ workspaceView = "production" }: { workspaceView?: "production" | "publishing" }) {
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
    <div className="maple-workspace min-w-0 space-y-6 bg-background text-foreground">
      {error ? (
        <Card><CardContent className="space-y-3"><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" onClick={() => { setError(""); setReload((current) => current + 1); }}>Retry</Button></CardContent></Card>
      ) : !projects ? (
        <Skeleton className="h-48" aria-label="Loading projects" />
      ) : !projects.length ? (
        <Card><CardContent className="space-y-2"><h2 className="font-medium">No available projects</h2><p className="text-sm text-muted-foreground">Content items belong to a project. Select one when it becomes available to you.</p></CardContent></Card>
      ) : (
        <div className="space-y-5">
          <Choice label="Project" value={projectId} className="max-w-sm" onChange={id => { setProjectId(id); const url = new URL(window.location.href); url.searchParams.set("project", id); url.searchParams.delete("item"); window.history.replaceState(null, "", url); }}
            options={projects.map((project) => option(project.id, project.title))} />
          {projectId && account && config && <ProjectContent key={projectId} projectId={projectId} uploadsEnabled={config.uploadsEnabled} account={account} onAccessLost={clearProjects} workspaceView={workspaceView} />}
        </div>
      )}
    </div>
  );
}

function ProjectContent({ projectId, uploadsEnabled, account, onAccessLost, workspaceView }: {
  projectId: string; uploadsEnabled: boolean; account: Account; onAccessLost: (error: unknown) => void; workspaceView: "production" | "publishing";
}) {
  const [data, setData] = useState<ProjectData>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState("calendar");
  const [channel, setChannel] = useState("all");
  const [assignee, setAssignee] = useState("all");
  const [status, setStatus] = useState("active");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [active, setActive] = useState<Row | null>();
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
    .filter((item) => assignee === "all" || (assignee === "unassigned" ? !item.ownerId && !item.contributorIds.length : assignedTo(item, assignee)))
    .flatMap<Row>((item) => item.variants.length ? item.variants.map((variant) => ({ item, variant })) : [{ item }])
    .filter(({ variant }) => channel === "all" || variant?.channel === channel)
    .filter(({ variant }) => status === "active" || status === "archived" || variant?.status === status)
    .filter(({ variant }) => {
      if (!start && !end) return true;
      if (!variant?.intendedAt) return false;
      const date = dayKey(variant.intendedAt);
      return (!start || date >= start) && (!end || date <= end);
    })
    .sort(compareRows);

  const tabs = [
    ["calendar", "Calendar", CalendarDays], ["board", "Board", Columns3],
    ["list", "List", List], ["mine", "My work", UserRound],
  ] as const;

  return (
    <div className="min-w-0 space-y-5" ref={fallback} tabIndex={-1}>
      {workspaceView === "publishing" && error && <p role="alert" className="text-sm text-destructive">{error} Refresh publishing to reload the content list.</p>}
      {workspaceView === "publishing" ? <ProjectPublishing projectId={projectId} rows={items.flatMap(item => item.variants.map(variant => ({ item, variant })))} person={person} onOpen={open} onAccessLost={onAccessLost} onRefresh={refresh} refreshing={loading} revision={items.map(item => `${item.id}:${item.revision}`).join(",")} /> : <>
      {projectId === "6b0edcdd63642319d8242c9b" && canAccess(account,"ideas","read") && <IdeaInbox project={project} people={people} onOpen={async id=>{try{const latest=await getItems(projectId);setData(current=>current&&({...current,items:latest}));const found=latest.find(i=>i.id===id);if(found)setActive({item:found,variant:found.variants[0]});}catch(e){setError(message(e));}}}/>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid w-full min-w-0 gap-3 sm:flex-1 sm:grid-cols-3">
          <Choice label="Channel" value={channel} onChange={setChannel} options={[option("all", "All channels"), ...channelOptions]} />
          <Choice label="Assignee" value={assignee} onChange={setAssignee} options={[
            option("all", "All assignees"), option("unassigned", "Unassigned"),
            ...(!people.some(({ id }) => id === account.id) ? [option(account.id, "You")] : []),
            ...people.map(({ id }) => option(id, person(id))),
          ]} />
          <Choice label="Status" value={status} onChange={setStatus} options={[option("active", "All active statuses"), ...statusOptions, option("archived", "Archived")]} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" aria-label="Refresh planner" disabled={loading} onClick={refresh}><RefreshCw aria-hidden="true" /></Button>
          {project.capabilities.createContent && <Button disabled={loading || !!error} onClick={() => open(null)}><Plus aria-hidden="true" /> New item</Button>}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="content-range-start">Scheduled from (IST)</Label>
          <Input type="date" id="content-range-start" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="content-range-end">Scheduled through (IST)</Label>
          <Input type="date" id="content-range-end" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} />
        </div>
        {(start || end) && <Button variant="ghost" onClick={() => { setStart(""); setEnd(""); }}>Clear dates</Button>}
      </div>
      {start && end && start > end && <p role="alert" className="text-sm text-destructive">The end date must be on or after the start date.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error} Showing the last loaded results until refresh succeeds.</p>}
      <Tabs value={view} onValueChange={setView} className="min-w-0 gap-4">
        <div className="max-w-full overflow-x-auto pb-1">
          <TabsList aria-label="Planner views">
            {tabs.map(([value, label, Icon]) => (
              <TabsTrigger key={value} value={value}><Icon aria-hidden="true" className="hidden sm:block" />{label}</TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="calendar" forceMount className="min-w-0 data-[state=inactive]:hidden">
          <WorkCalendar rows={rows} onOpen={open} person={person} />
        </TabsContent>
        <TabsContent value="board" className="min-w-0"><WorkBoard rows={rows} onOpen={open} person={person} /></TabsContent>
        <TabsContent value="list" className="min-w-0"><WorkList rows={rows} onOpen={open} person={person} /></TabsContent>
        <TabsContent value="mine" className="min-w-0 space-y-2">
          <p className="text-sm text-muted-foreground">Items you own or contribute to on this project.</p>
          <WorkList rows={rows.filter(({ item }) => assignedTo(item, account.id))} onOpen={open} person={person} />
        </TabsContent>
      </Tabs>
      </>}
      {active !== undefined && (
        <ItemEditor project={project} people={people} currentUser={account} uploadsEnabled={uploadsEnabled} initial={active}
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
          onClose={() => setActive(undefined)}
          restoreFocus={() => (opener.current?.isConnected ? opener.current : fallback.current)?.focus()}
        />
      )}
    </div>
  );
}
