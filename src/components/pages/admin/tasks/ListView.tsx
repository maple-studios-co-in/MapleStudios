"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, FileText, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { AssigneeField, DueField, PriorityField, StatusField, type OpenTask } from "./fields";
import { Avatar, PriorityGlyph, StatusGlyph } from "./glyphs";
import QuickAdd from "./QuickAdd";
import type { Group, GroupBy, Person, Priority, Task, TaskStatus } from "./task-logic";
import type { ProjectContext, TaskStore } from "./useTasks";

type Shared = { store: TaskStore; context?: ProjectContext; people: Person[]; titles?: Map<string, string>; openId?: string; open: OpenTask; closedIds?: Set<string> };
// A detail with nothing to say appears when you reach for the row.
const quiet = "max-sm:hidden sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover:opacity-100 sm:data-[state=open]:opacity-100";
/** One line for one task. Everything on the line can be changed where it stands. */
export function TaskRow({ task, store, context, people, titles, openId, open, closedIds, plain }: Shared & { task: Task; plain?: boolean }) {
  const closed = !!context?.closed || !!closedIds?.has(task.projectId);
  const person = people.find((p) => p.id === task.assigneeId) ?? (task.assigneeId ? { id: task.assigneeId, name: "Former teammate" } : undefined);
  return (
    <li className={cn("group relative flex min-h-12 items-center gap-1 rounded-xl px-1 transition-colors hover:bg-[#f8f5f7]", openId === task.id && "bg-accent hover:bg-accent", task.archived && "opacity-60")}>
      <span className="relative z-10"><StatusField store={store} task={task} open={open} closed={closed} /></span>
      <div className="min-w-0 flex-1 py-2 sm:flex sm:items-center sm:gap-3">
        <button type="button" data-task={task.id} onClick={() => open(task.id)} className={cn("block min-w-0 text-left text-[15px] leading-6 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring sm:truncate", task.status === "done" && "text-muted-foreground")}>{task.title}</button>
        <span className="flex min-w-0 shrink-0 items-center gap-3 text-xs text-muted-foreground sm:max-w-[40%]">
          {titles ? <span className="truncate">{titles.get(task.projectId)}</span> : null}
          {task.contentItemId ? <FileText className="size-3.5 shrink-0" aria-label="Content piece" /> : null}
          {task.comments ? <span className="inline-flex shrink-0 items-center gap-1 tabular-nums"><MessageSquare className="size-3.5" aria-hidden="true" />{task.comments}<span className="sr-only"> comments</span></span> : null}
        </span>
      </div>
      <span className="relative z-10 flex shrink-0 items-center gap-0.5">
        <PriorityField store={store} task={task} closed={closed} className={cn(task.priority === "normal" && quiet)} />
        <span className="flex min-w-[88px] justify-end max-sm:min-w-0"><DueField store={store} task={task} closed={closed} className={cn(!task.dueDate && quiet)} /></span>
        {plain ? null : <AssigneeField store={store} task={task} context={context} person={person} className="ml-1 size-8 justify-center" />}
      </span>
    </li>
  );
}

export function Section({ title, icon, count, children, startClosed, tone, action }: { title: string; icon?: ReactNode; count: number; children: ReactNode; startClosed?: boolean; tone?: string; action?: ReactNode }) {
  const [open, setOpen] = useState(!startClosed);
  return (
    <section aria-label={title} className="group/section">
      <div className="flex items-center">
        <h2 className="min-w-0 flex-1"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring", tone)}>
          {icon}<span className="truncate">{title}</span><span className="font-normal tabular-nums text-muted-foreground">{count}</span>
          <ChevronDown aria-hidden="true" className={cn("size-4 text-muted-foreground transition-transform", !open && "-rotate-90", open && "opacity-0 group-hover/section:opacity-100")} />
        </button></h2>
        {action}
      </div>
      {open ? children : null}
    </section>
  );
}

/** Finished work stays with its group, out of the way until asked for. */
function Rows({ tasks, whole, ...shared }: Shared & { tasks: Task[]; whole: boolean }) {
  const [all, setAll] = useState(whole);
  const done = tasks.filter((t) => t.status === "done"), shown = all ? [...tasks.filter((t) => t.status !== "done"), ...done] : tasks.filter((t) => t.status !== "done");
  return <>
    <ul className="divide-y divide-[#f0ebee]">{shown.map((t) => <TaskRow key={t.id} task={t} {...shared} />)}</ul>
    {done.length && !whole ? <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><StatusGlyph status="done" size={14} />{all ? "Hide" : "Show"} {done.length} done</button> : null}
  </>;
}

export default function ListView({ groups, by, onAdd, ...shared }: Shared & { groups: Group[]; by: GroupBy; onAdd?: (title: string, group: Group) => Promise<unknown> }) {
  const icon = (g: Group) => by === "status" ? <StatusGlyph status={g.key as TaskStatus} /> : by === "priority" ? <PriorityGlyph priority={g.key as Priority} /> : by === "assignee" ? <Avatar size={20} person={g.key ? shared.people.find((p) => p.id === g.key) ?? { id: g.key, name: g.label } : undefined} /> : undefined;
  return (
    <div className="space-y-5">
      {groups.filter((g) => g.tasks.length || (by === "status" && onAdd && g.key === "backlog")).map((g) => (
        <Section key={g.key || "none"} title={g.label} icon={icon(g)} count={(g.key === "done" ? g.tasks : g.tasks.filter((t) => t.status !== "done")).length} startClosed={g.key === "done"}>
          <Rows tasks={g.tasks} whole={g.key === "done"} {...shared} />
          {onAdd && g.key !== "done" && !(by === "status" && ["blocked", "in-review"].includes(g.key)) && !(by === "due" && g.key === "overdue") ? <QuickAdd className="mt-1 px-1" onAdd={(title) => onAdd(title, g)} /> : null}
        </Section>
      ))}
    </div>
  );
}
