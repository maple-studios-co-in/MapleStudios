"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { today } from "../business/api";
import { useAdmin } from "../AdminShell";
import { teamRequest } from "../team/api";
import { StatusGlyph } from "./glyphs";
import { Section, TaskRow } from "./ListView";
import { DuePicker, Picker } from "./Picker";
import QuickAdd from "./QuickAdd";
import TaskPanel, { type Mode } from "./TaskPanel";
import TaskWorkspace, { Notice, useStillThere } from "./TaskWorkspace";
import { byUrgency, dueBucket, dueLabel, type DueBucket, type Person, type Task } from "./task-logic";
import { tasksPath, type Place } from "./task-address";
import { useAddress } from "./useAddress";
import { useProjectContext, useTasks } from "./useTasks";

type Work = { tasks: Task[]; reviews: Task[]; projects: { id: string; title: string; status: string; canAdd: boolean }[]; people: Person[] };
type Page = { items: Task[]; projects: { id: string; title: string; status: string }[]; people: Person[]; meta: { pages: number } };

export default function TasksHome() {
  const { account } = useAdmin();
  const { place, go } = useAddress();
  const owner = account?.role === "owner", view = owner ? place.view : "mine";
  if (!account) return null;
  const tab = (id: Place["view"], label: string) => <button type="button" aria-pressed={view === id} onClick={() => { if (view !== id) go({ view: id, task: undefined }); }} className={cn("rounded-lg text-[26px] font-semibold tracking-[-0.02em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", view === id ? "text-foreground" : "text-[#a1969c] hover:text-foreground")}>{label}</button>;
  return (
    <div className="maple-workspace maple-studio text-foreground">
      {owner ? <h1 className="mb-5 flex gap-5">{tab("mine", "My work")}{tab("everyone", "Everyone")}</h1> : <h1 className="mb-5 text-[26px] font-semibold tracking-[-0.02em]">My work</h1>}
      {view === "mine" ? <MyWork me={account.id ?? ""} place={place} go={go} /> : <Everyone me={account.id ?? ""} place={place} go={go} />}
    </div>
  );
}

type At = { me: string; place: Place; go: (patch: Partial<Place>) => void };
const order: { key: DueBucket; title: string; tone?: string }[] = [{ key: "overdue", title: "Overdue", tone: "text-[#b3372b]" }, { key: "today", title: "Today" }, { key: "week", title: "Next 7 days" }, { key: "later", title: "Later" }, { key: "none", title: "No date" }];
function MyWork({ me, place, go }: At) {
  const [info, setInfo] = useState<Omit<Work, "tasks" | "reviews">>({ projects: [], people: [] });
  const store = useTasks(useCallback(async () => {
    const work = await teamRequest<Work>("/team/work");
    setInfo(work);
    return [...work.reviews, ...work.tasks];
  }, []));
  const [mode, setMode] = useState<Mode>("say"), openId = place.task;
  useStillThere(store, openId, go);
  const rows = store.rows ?? [], now = today();
  const task = rows.find((t) => t.id === openId);
  const { context, failed } = useProjectContext(task?.projectId);
  const titles = useMemo(() => new Map(info.projects.map((p) => [p.id, p.title])), [info.projects]);
  const people = useMemo(() => [...new Map([...info.people, ...(context?.people ?? [])].map((p) => [p.id, p])).values()], [info.people, context]);
  const open = (id: string, m: Mode = "say") => { go({ task: id }); setMode(m); };

  if (!store.rows) return store.error ? <p role="alert" className="text-sm text-destructive">{store.error} <button type="button" className="underline underline-offset-4" onClick={() => void store.reload()}>Try again</button></p>
    : <div role="status" aria-label="Loading your work" className="max-w-[920px] space-y-3"><Skeleton className="h-5 w-72" />{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 rounded-xl" />)}</div>;

  const mine = rows.filter((t) => t.assigneeId === me).sort(byUrgency);
  const reviews = rows.filter((t) => t.status === "in-review" && t.assigneeId !== me && t.capabilities.review);
  const doing = mine.filter((t) => !["in-review", "done"].includes(t.status)), waiting = mine.filter((t) => t.status === "in-review"), done = mine.filter((t) => t.status === "done");
  const late = doing.filter((t) => dueBucket(t, now) === "overdue").length, due = doing.filter((t) => dueBucket(t, now) === "today").length;
  const facts = [late && `${late} overdue`, due && `${due} due today`, reviews.length && `${reviews.length} waiting for your review`].filter(Boolean);
  const list = (tasks: Task[], plain = true) => <ul className="divide-y divide-[#f0ebee]">{tasks.map((t) => <TaskRow key={t.id} task={t} store={store} people={people} titles={titles} openId={openId} open={open} plain={plain} />)}</ul>;
  const addable = info.projects.filter((p) => p.canAdd);
  return (
    <div className="max-w-[920px]">
      <p className="-mt-3 mb-5 text-[15px] text-muted-foreground">{facts.length ? facts.join(", ") + "." : doing.length ? `${doing.length} ${doing.length === 1 ? "task" : "tasks"} on your list, nothing due today.` : "Nothing needs you right now."}</p>
      {store.error ? <p role="alert" className="mb-4 text-sm text-destructive">{store.error}</p> : null}
      {addable.length ? <AddMine projects={addable} onAdd={(projectId, title, dueDate) => store.add(projectId, { title, assigneeId: me, status: "ready", ...(dueDate ? { dueDate } : {}) })} /> : null}
      <div className="mt-6 space-y-6">
        {reviews.length ? <div className="-mx-2 rounded-2xl bg-[#fbf6ec] px-2 py-1.5"><Section title="Needs your review" icon={<StatusGlyph status="in-review" />} count={reviews.length}>{list(reviews, false)}</Section></div> : null}
        {order.map(({ key, title, tone }) => { const tasks = doing.filter((t) => dueBucket(t, now) === key); return tasks.length ? <Section key={key} title={title} count={tasks.length} tone={tone}>{list(tasks)}</Section> : null; })}
        {waiting.length ? <Section title="Waiting for a reviewer" icon={<StatusGlyph status="in-review" />} count={waiting.length}>{list(waiting)}</Section> : null}
        {done.length ? <Section title="Done in the last two weeks" icon={<StatusGlyph status="done" />} count={done.length} startClosed>{list(done)}</Section> : null}
        {!mine.length && !reviews.length ? <div className="py-10"><h2 className="font-medium">Your list is empty</h2><p className="mt-1.5 max-w-md text-[15px] leading-6 text-muted-foreground">{addable.length ? "Add something above, or wait for work to be assigned to you." : "Tasks appear here when someone assigns them to you or asks for your review."}</p></div> : null}
      </div>
      {task ? <TaskPanel task={task} store={store} context={context} failed={failed} me={me} names={people} mode={mode} onMode={setMode} onClose={() => go({ task: undefined })} projectTitle={titles.get(task.projectId)} returnTo={tasksPath({ ...place, view: "mine" })} /> : null}
      <Notice store={store} />
    </div>
  );
}

function AddMine({ projects, onAdd }: { projects: { id: string; title: string }[]; onAdd: (projectId: string, title: string, dueDate: string) => Promise<unknown> }) {
  const [projectId, setProjectId] = useState(projects[0].id), [dueDate, setDueDate] = useState("");
  const chip = "inline-flex min-h-9 max-w-52 items-center rounded-lg px-2.5 text-sm text-muted-foreground outline-none hover:bg-[#ebe6e9] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div className="flex flex-wrap items-start gap-1 rounded-2xl bg-[#f5f2f4] p-1.5">
      <QuickAdd label="Add a task for yourself" className="min-w-[220px] flex-1" onAdd={(title) => onAdd(projectId, title, dueDate)} />
      <Picker label="Project for the new task" align="end" value={projectId} options={projects.map((p) => ({ value: p.id, label: p.title }))} onPick={setProjectId} className={chip}><span className="truncate">{projects.find((p) => p.id === projectId)?.title}</span></Picker>
      <DuePicker value={dueDate} today={today()} align="end" onPick={setDueDate} className={chip}>{dueDate ? dueLabel(dueDate, today()) : "No date"}</DuePicker>
    </div>
  );
}

const MOST_PAGES = 10;
function Everyone({ me, place, go }: At) {
  const [info, setInfo] = useState<{ projects: Page["projects"]; people: Person[]; cut: boolean }>({ projects: [], people: [], cut: false });
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const store = useTasks(useCallback(async () => {
    const first = await teamRequest<Page>("/team/tasks?limit=100&page=1");
    const rest = await Promise.all(Array.from({ length: Math.min(first.meta.pages, MOST_PAGES) - 1 }, (_, i) => teamRequest<Page>(`/team/tasks?limit=100&page=${i + 2}`)));
    if (live.current) setInfo({ projects: first.projects, people: first.people, cut: first.meta.pages > MOST_PAGES });
    return [first, ...rest].flatMap((p) => p.items);
  }, []));
  return <>{info.cut ? <p className="mb-3 text-sm text-muted-foreground">Showing the first {MOST_PAGES * 100} tasks. Open a project to see all of its work.</p> : null}<TaskWorkspace store={store} me={me} people={info.people} projects={info.projects} memory="maple-tasks:everyone" start={{ view: "list", by: "assignee" }} place={place} onPlace={go} /></>;
}
