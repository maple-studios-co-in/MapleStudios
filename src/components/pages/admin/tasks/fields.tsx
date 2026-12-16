"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { today } from "../business/api";
import { cn } from "@/lib/utils";
import { Avatar, PriorityGlyph, StatusGlyph } from "./glyphs";
import { DuePicker, Picker, type Option } from "./Picker";
import { dueLabel, isOverdue, moveTo, priorities, statusLabel, statuses, type Task, type TaskStatus } from "./task-logic";
import { assignTo, reviewersFor, type ProjectContext, type Reviewer, type TaskStore } from "./useTasks";

export type OpenTask = (id: string, mode?: "comment" | "reason") => void;
const bare = "inline-flex items-center gap-2 rounded-lg outline-none transition-colors hover:bg-[#f0ecee] focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent";

/** Moves a task, or opens it first when the move needs words: why it is blocked, or what must change. */
export function moveTask(store: TaskStore, task: Task, to: TaskStatus, open: OpenTask, closed?: boolean) {
  const move = moveTo(task, to, closed);
  if (move === "yes") void store.change(task.id, { status: to, ...(task.status === "blocked" ? { blockedReason: "" } : {}) });
  else if (move !== "no") open(task.id, move);
}

export function StatusField({ store, task, open, closed, named, className }: { store: TaskStore; task: Task; open: OpenTask; closed?: boolean; named?: boolean; className?: string }) {
  const options: Option[] = statuses.map((s) => ({ value: s.id, label: s.label, icon: <StatusGlyph status={s.id} />, disabled: s.id !== task.status && moveTo(task, s.id, closed) === "no" }));
  const fixed = options.every((o) => o.value === task.status || o.disabled);
  return (
    <Picker label={`Status: ${statusLabel(task.status)}`} value={task.status} options={options} disabled={fixed} onPick={(v) => moveTask(store, task, v as TaskStatus, open, closed)} className={cn(bare, named ? "min-h-9 px-2 text-sm" : "size-8 justify-center", className)}>
      <StatusGlyph status={task.status} />{named ? statusLabel(task.status) : null}
    </Picker>
  );
}

export function PriorityField({ store, task, closed, named, className }: { store: TaskStore; task: Task; closed?: boolean; named?: boolean; className?: string }) {
  const off = closed || task.archived || task.status === "done" || !task.capabilities.update;
  return (
    <Picker label={`Priority: ${priorities.find((p) => p.id === task.priority)?.label}`} value={task.priority} disabled={off} onPick={(v) => void store.change(task.id, { priority: v as Task["priority"] })}
      options={priorities.map((p) => ({ value: p.id, label: p.label, icon: <PriorityGlyph priority={p.id} /> }))} className={cn(bare, named ? "min-h-9 px-2 text-sm" : "size-8 justify-center", className)}>
      <PriorityGlyph priority={task.priority} />{named ? priorities.find((p) => p.id === task.priority)?.label : null}
    </Picker>
  );
}

export function DueText({ task, icon = true, large }: { task: Pick<Task, "dueDate" | "status">; icon?: boolean; large?: boolean }) {
  const now = today();
  if (!task.dueDate) return null;
  const late = isOverdue(task, now);
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap tabular-nums", large ? "text-sm" : "text-xs", late ? "font-medium text-[#b3372b]" : task.dueDate === now && task.status !== "done" ? "font-medium text-[#8f5a0c]" : large ? "text-foreground" : "text-muted-foreground")}>{icon ? <CalendarDays className="size-3.5" aria-hidden="true" /> : null}{late ? <span className="sr-only">Overdue, </span> : null}<time dateTime={task.dueDate}>{dueLabel(task.dueDate, now)}</time></span>;
}
export function DueField({ store, task, closed, named, className }: { store: TaskStore; task: Task; closed?: boolean; named?: boolean; className?: string }) {
  const off = closed || task.archived || task.status === "done" || !task.capabilities.update;
  return (
    <DuePicker value={task.dueDate} today={today()} disabled={off} onPick={(dueDate) => void store.change(task.id, { dueDate })} align={named ? "start" : "end"} className={cn(bare, named ? "min-h-9 px-2 text-sm" : "min-h-8 px-1.5", className)}>
      {task.dueDate ? <DueText task={task} icon={!named} large={named} /> : named ? <span className="text-muted-foreground">Add a date</span> : off ? null : <CalendarDays className="size-4 text-[#b9afb5]" aria-hidden="true" />}
    </DuePicker>
  );
}

export function AssigneeField({ store, task, context, person, named, className }: { store: TaskStore; task: Task; context?: ProjectContext; person?: { id: string; name: string }; named?: boolean; className?: string }) {
  const off = !context || context.closed || task.archived || !!task.contentItemId || task.status === "done" || !task.capabilities.assign;
  const face = <><Avatar person={person} size={named ? 22 : 24} />{named ? (person?.name ?? <span className="text-muted-foreground">Nobody yet</span>) : null}</>;
  const name = `Assignee: ${person?.name ?? "nobody"}`;
  if (off) return <span title={person?.name ?? "Unassigned"} className={cn("inline-flex items-center gap-2", named && "min-h-9 px-2 text-sm", className)}>{named ? null : <span className="sr-only">{name}</span>}{face}</span>;
  return (
    <Picker label={name} value={task.assigneeId} align={named ? "start" : "end"} onPick={(v) => void assignTo(store, task, v)} className={cn(bare, named ? "min-h-9 px-2 text-sm" : "size-8 justify-center", className)}
      options={[...context!.members.map((p) => ({ value: p.id, label: p.name, icon: <Avatar person={p} size={22} /> })), { value: "", label: "Nobody", icon: <Avatar size={22} /> }]}>{face}</Picker>
  );
}

export function ReviewerField({ store, task, context, person }: { store: TaskStore; task: Task; context: ProjectContext; person?: { id: string; name: string } }) {
  const [list, setList] = useState<Reviewer[]>([]);
  const off = context.closed || task.archived || !!task.contentItemId || task.status === "done" || !task.capabilities.update;
  useEffect(() => {
    let current = true;
    if (!off) reviewersFor(task.projectId, task.assigneeId).then((r) => { if (current) setList(r); }).catch(() => {});
    return () => { current = false; };
  }, [off, task.projectId, task.assigneeId]);
  const face = <><Avatar person={person} size={22} />{person?.name ?? <span className="text-muted-foreground">{task.contentItemId ? "Set in Content" : "Choose a reviewer"}</span>}</>;
  if (off) return <span className="inline-flex min-h-9 items-center gap-2 px-2 text-sm">{person || task.contentItemId ? face : <span className="text-muted-foreground">None</span>}</span>;
  return <Picker label={`Reviewer: ${person?.name ?? "nobody"}`} value={task.reviewerId} onPick={(reviewerId) => void store.change(task.id, { reviewerId })} className={cn(bare, "min-h-9 px-2 text-sm")}
    options={[...list.filter((r) => r.id !== task.assigneeId).map((r) => ({ value: r.id, label: r.name, icon: <Avatar person={r} size={22} />, hint: r.manager ? "Manager" : undefined })), { value: "", label: "Nobody", icon: <Avatar size={22} /> }]}>{face}</Picker>;
}

export const Property = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[104px_minmax(0,1fr)] items-center"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="min-w-0">{children}</dd></div>
);

/** Words you can click into. Saved when you leave them, kept on screen if saving fails. */
export function TextField({ value, onSave, label, placeholder, disabled, multiline, className, required }: { value: string; onSave: (v: string) => Promise<unknown>; label: string; placeholder?: string; disabled?: boolean; multiline?: boolean; className?: string; required?: boolean }) {
  const [text, setText] = useState(value), [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); if (text === seen) setText(value); }
  const save = () => {
    const next = text.trim();
    if (required && !next) return setText(value);
    if (next !== value) void onSave(next).catch(() => {});
  };
  const Tag = multiline ? "textarea" : "input";
  return <Tag value={text} aria-label={label} placeholder={disabled ? undefined : placeholder} readOnly={disabled} maxLength={multiline ? 4000 : label === "Title" ? 200 : 1000} {...(multiline ? { rows: 3 } : {})}
    onChange={(e) => setText(e.target.value)} onBlur={save}
    onKeyDown={(e) => {
      if (e.key === "Escape") { e.stopPropagation(); setText(value); const el = e.currentTarget; requestAnimationFrame(() => el.blur()); }
      if (e.key === "Enter" && (!multiline || label === "Title" || e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur(); }
    }}
    className={cn("w-full rounded-lg bg-transparent outline-none transition-colors placeholder:text-muted-foreground", multiline && "field-sizing-content resize-none", !disabled && "hover:bg-[#f6f3f4] focus:bg-white focus:ring-2 focus:ring-ring", className)} />;
}
