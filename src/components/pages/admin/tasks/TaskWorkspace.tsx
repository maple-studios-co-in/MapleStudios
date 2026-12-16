"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Columns3, ListTree, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { today } from "../business/api";
import BoardView from "./BoardView";
import ListView from "./ListView";
import Milestones from "./Milestones";
import NewTask from "./NewTask";
import TaskPanel, { type Mode } from "./TaskPanel";
import { Avatar, PriorityGlyph } from "./glyphs";
import { Picker } from "./Picker";
import { filterTasks, groupTasks, noFilters, priorities, startable, type Filters, type Group, type GroupBy, type Person, type Task, type TaskStatus } from "./task-logic";
import { tasksPath, type Place } from "./task-address";
import { useProjectContext, type ProjectContext, type TaskStore } from "./useTasks";

type View = { view: "board" | "list"; by: GroupBy };
/** How someone last looked at a list. A private window or a full store simply means the default. */
function useRemembered(key: string, start: View): [View, (patch: Partial<View>) => void] {
  const [value, setValue] = useState(start);
  useEffect(() => { try { const kept = JSON.parse(localStorage.getItem(key) ?? "null"); if (["board", "list"].includes(kept?.view) && typeof kept.by === "string") setValue(kept); } catch {} }, [key]);
  return [value, (patch) => setValue((v) => { const next = { ...v, ...patch }; try { localStorage.setItem(key, JSON.stringify(next)); } catch {} return next; })];
}
export const typing = (e: KeyboardEvent) => e.metaKey || e.ctrlKey || e.altKey || !!(e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable],[role=dialog],[role=listbox]");
export function Notice({ store }: { store: Pick<TaskStore, "notice" | "setNotice"> }) {
  return <div role="status" className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4">{store.notice ? <p className="pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl bg-[#2b2327] px-4 py-3 text-sm leading-5 text-white shadow-[0_12px_32px_-8px_rgba(60,30,42,0.5)]">{store.notice}<button type="button" aria-label="Dismiss" className="-mr-1 rounded p-1 hover:bg-white/10" onClick={() => store.setNotice("")}><X className="size-4" aria-hidden="true" /></button></p> : null}</div>;
}

/** A link can point at a task that has since gone, or that this person does not see here. Say so, rather than open nothing. */
export function useStillThere(store: TaskStore, id: string | undefined, go: (patch: Partial<Place>) => void) {
  const checked = useRef(false), { rows, setNotice } = store;
  useEffect(() => {
    if (!rows || checked.current) return;
    checked.current = true;
    if (id && !rows.some((t) => t.id === id)) { setNotice("That task is not in this list."); go({ task: undefined }); }
  }, [rows, id, go, setNotice]);
}

/** On the Tasks page the view lives in the address, given here as `place`. Inside a project it is kept only while the page is open. */
export default function TaskWorkspace({ store, me, people, context, projects, memory, start, openAtStart, newAtStart, onMilestones, place, onPlace }: {
  store: TaskStore; me?: string; people: Person[]; context?: ProjectContext; projects?: { id: string; title: string; status: string }[]; memory: string; start: View; openAtStart?: string; newAtStart?: boolean; onMilestones?: () => void; place?: Place; onPlace?: (patch: Partial<Place>) => void;
}) {
  const [kept, keep] = useRemembered(memory, start);
  const [own, setOwn] = useState<Place>({ view: "everyone", filters: noFilters, task: openAtStart });
  const goOwn = useCallback((patch: Partial<Place>) => setOwn((p) => ({ ...p, ...patch })), []);
  const at = place ?? own, go = onPlace ?? goOwn;
  const filters = at.filters, openId = at.task, view = at.layout ?? kept.view, by = at.by ?? kept.by;
  const remember = (patch: Partial<View>) => { keep(patch); go({ ...(patch.view ? { layout: patch.view } : {}), ...(patch.by ? { by: patch.by } : {}) }); };
  const [mode, setMode] = useState<Mode>("say"), [creating, setCreating] = useState(!!newAtStart);
  useStillThere(store, openId, go);
  const search = useRef<HTMLInputElement>(null);
  const rows = store.rows, task = rows?.find((t) => t.id === openId);
  const other = useProjectContext(task && !context ? task.projectId : undefined);
  const titles = useMemo(() => (projects ? new Map(projects.map((p) => [p.id, p.title])) : undefined), [projects]);
  const closedIds = useMemo(() => new Set(projects?.filter((p) => ["archived", "completed"].includes(p.status)).map((p) => p.id)), [projects]);
  const milestones = context?.milestones;
  const openProjects = projects?.filter((p) => !closedIds.has(p.id));
  const canAdd = context ? !!context.project.capabilities.tasksCreate && !context.closed : !!openProjects?.length;
  const open = (id: string, m: Mode = "say") => { go({ task: id }); setMode(m); };
  const set = (patch: Partial<Filters>) => go({ filters: { ...filters, ...patch } });
  const clear = () => go({ filters: noFilters });

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (e.key === "/") { e.preventDefault(); search.current?.focus(); }
      if (e.key.toLowerCase() === "c" && canAdd) { e.preventDefault(); setCreating(true); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [canAdd]);

  if (!rows) return store.error ? <p role="alert" className="py-8 text-sm text-destructive">{store.error} <button type="button" className="underline underline-offset-4" onClick={() => void store.reload()}>Try again</button></p>
    : <div role="status" aria-label="Loading tasks" className="flex gap-2.5 overflow-hidden pt-16">{[3, 2, 4, 1, 2].map((n, i) => <div key={i} className="min-w-[208px] flex-1 space-y-2 rounded-2xl bg-[#f5f2f4] p-2"><Skeleton className="m-2 h-4 w-20" />{Array.from({ length: n }, (_, k) => <Skeleton key={k} className="h-20 rounded-xl bg-white" />)}</div>)}</div>;

  const visible = filterTasks(rows, filters);
  const faces = [...people.filter((p) => rows.some((t) => t.assigneeId === p.id && !t.archived))].sort((a, b) => Number(b.id === me) - Number(a.id === me) || a.name.localeCompare(b.name));
  const unassigned = rows.some((t) => !t.assigneeId && !t.archived);
  const active = filters.people.length || filters.priority || filters.milestone || filters.project || filters.q || filters.archived;
  const groupings: { value: GroupBy; label: string }[] = [{ value: "status", label: "Status" }, { value: "assignee", label: "Person" }, { value: "due", label: "Due date" }, { value: "priority", label: "Priority" }, ...(projects ? [{ value: "project" as const, label: "Project" }] : []), ...(milestones?.length ? [{ value: "milestone" as const, label: "Milestone" }] : [])];
  const grouping = groupings.some((g) => g.value === by) ? by : "status";
  const groups = groupTasks(visible, grouping, today(), { people, milestones, projects });
  const togglePerson = (id: string) => set({ people: filters.people.includes(id) ? filters.people.filter((p) => p !== id) : [...filters.people, id] });
  const addTo = context && canAdd ? (title: string, extra: Partial<Task> = {}) => store.add(context.project.id, { title, ...(context.project.capabilities.tasksAssign ? {} : { assigneeId: me }), ...(filters.milestone ? { milestoneId: filters.milestone } : {}), ...extra }) : undefined;
  const inGroup = (g: Group): Partial<Task> => grouping === "status" ? { status: startable(g.key) ? g.key : "backlog" } : grouping === "priority" ? { priority: g.key as Task["priority"] } : grouping === "milestone" ? { milestoneId: g.key } : grouping === "assignee" && context?.project.capabilities.tasksAssign && context.members.some((m) => m.id === g.key) ? { assigneeId: g.key } : grouping === "due" && g.key === "today" ? { dueDate: today() } : {};
  const tool = "inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:bg-[#f5f2f4] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="text-foreground">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <label className="relative max-sm:w-full"><span className="sr-only">Search tasks</span><Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input ref={search} type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") { set({ q: "" }); e.currentTarget.blur(); } }} placeholder="Search" className="h-9 w-full rounded-lg bg-[#f5f2f4] pl-9 pr-3 text-sm outline-none transition-[width,box-shadow] duration-200 placeholder:text-muted-foreground focus:bg-white focus:ring-2 focus:ring-ring sm:w-40 sm:focus:w-60" /></label>
        {faces.length ? <div className="flex items-center px-1" role="group" aria-label="Show work by person">
          {faces.slice(0, 7).map((p) => <button key={p.id} type="button" aria-pressed={filters.people.includes(p.id)} onClick={() => togglePerson(p.id)} title={p.id === me ? `${p.name} (you)` : p.name} className={cn("relative -ml-1 rounded-[11px] outline-none ring-2 ring-white transition-transform first:ml-0 hover:z-10 hover:-translate-y-0.5 focus-visible:z-10 focus-visible:ring-ring", filters.people.includes(p.id) && "z-10 ring-primary")}><Avatar person={p} size={30} /><span className="sr-only">{p.name}</span></button>)}
          {unassigned ? <button type="button" aria-pressed={filters.people.includes("")} onClick={() => togglePerson("")} title="Nobody yet" className={cn("relative -ml-1 rounded-[11px] bg-white outline-none ring-2 ring-white hover:z-10 focus-visible:z-10 focus-visible:ring-ring", filters.people.includes("") && "z-10 ring-primary")}><Avatar size={30} /><span className="sr-only">Nobody yet</span></button> : null}
          {faces.length > 7 ? <Picker many label="More people" value={filters.people} options={faces.slice(7).map((p) => ({ value: p.id, label: p.name, icon: <Avatar person={p} size={22} /> }))} onPick={togglePerson} className={cn(tool, "ml-1 px-2")}>+{faces.length - 7}</Picker> : null}
        </div> : null}
        {projects ? <Picker label="Project" value={filters.project} options={[{ value: "", label: "All projects" }, ...projects.map((p) => ({ value: p.id, label: p.title }))]} onPick={(project) => set({ project })} className={cn(tool, filters.project && "bg-accent text-accent-foreground")}><span className="max-w-40 truncate">{titles?.get(filters.project) ?? "Project"}</span></Picker> : null}
        <Picker label="Filter by priority" value={filters.priority || (filters.archived ? "archived" : "")} options={[{ value: "", label: "Any priority" }, ...priorities.map((p) => ({ value: p.id, label: p.label, icon: <PriorityGlyph priority={p.id} /> })), { value: "archived", label: filters.archived ? "Hide archived" : "Show archived" }]} onPick={(v) => set(v === "archived" ? { archived: !filters.archived } : { priority: v })} className={cn(tool, (filters.priority || filters.archived) && "bg-accent text-accent-foreground")}><SlidersHorizontal className="size-4" aria-hidden="true" />{priorities.find((p) => p.id === filters.priority)?.label ?? (filters.archived ? "With archived" : "Filter")}</Picker>
        {active ? <button type="button" className={cn(tool, "text-accent-foreground")} onClick={clear}>Clear</button> : null}
        <div className="ml-auto flex items-center gap-1.5">
          {view === "list" ? <Picker label="Group by" align="end" value={grouping} options={groupings} onPick={(v) => remember({ by: v as GroupBy })} className={cn(tool, "whitespace-nowrap")}>By {groupings.find((g) => g.value === grouping)?.label.toLowerCase()}</Picker> : null}
          <div className="flex rounded-lg bg-[#f5f2f4] p-0.5" role="group" aria-label="View">
            {([["board", "Board", Columns3], ["list", "List", ListTree]] as const).map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => remember({ view: id })} className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-md px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", view === id ? "bg-white font-medium shadow-[0_1px_2px_rgba(60,30,42,0.14)]" : "text-muted-foreground hover:text-foreground")}><Icon className="size-4" aria-hidden="true" /><span className="max-sm:sr-only">{label}</span></button>)}
          </div>
          {canAdd ? <button type="button" onClick={() => setCreating(true)} title="New task (C)" className="ml-1 inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground outline-none transition-[background-color,transform] hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98]"><Plus className="size-4" aria-hidden="true" />New task</button> : null}
        </div>
      </div>
      {context ? <div className="mt-2"><Milestones context={context} tasks={rows} value={filters.milestone} onPick={(milestone) => set({ milestone })} onChanged={() => onMilestones?.()} /></div> : null}
      {store.error ? <p role="alert" className="mt-3 text-sm text-destructive">{store.error}</p> : null}

      <div className="mt-4">
        {active && !visible.length ? <div className="py-16 text-center"><p className="font-medium">No tasks match</p><button type="button" className="mt-2 text-sm text-accent-foreground underline underline-offset-4" onClick={clear}>Show all tasks</button></div>
          : !rows.some((t) => !t.archived) && view === "list" && !addTo ? <p className="py-16 text-center text-muted-foreground">No tasks yet.</p>
          : view === "board" ? <BoardView tasks={visible} store={store} context={context} people={people} titles={titles} openId={openId} open={open} closedIds={closedIds} onAdd={addTo ? (title, status: TaskStatus) => addTo(title, { status }) : undefined} />
          : <ListView groups={groups} by={grouping} store={store} context={context} people={people} titles={titles} openId={openId} open={open} closedIds={closedIds} onAdd={addTo ? (title, g) => addTo(title, inGroup(g)) : undefined} />}
      </div>
      {task ? <TaskPanel task={task} store={store} context={context ?? other.context} failed={other.failed} me={me} names={people} mode={mode} onMode={setMode} onClose={() => go({ task: undefined })} projectTitle={titles?.get(task.projectId)} returnTo={place ? tasksPath({ ...place, layout: view, by: grouping }) : undefined} /> : null}
      {creating ? <NewTask store={store} me={me} given={context} projects={context ? undefined : openProjects} startProject={filters.project} onClose={() => setCreating(false)} onMade={(t) => { setCreating(false); open(t.id); }} /> : null}
      <Notice store={store} />
    </div>
  );
}
