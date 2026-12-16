"use client";

import { useRef, useState, type DragEvent } from "react";
import { MotionConfig, motion } from "motion/react";
import { FileText, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { today } from "../business/api";
import { AssigneeField, DueField, DueText, PriorityField, moveTask, type OpenTask } from "./fields";
import { Avatar, StatusGlyph } from "./glyphs";
import QuickAdd from "./QuickAdd";
import { groupTasks, moveTo, startable, type Person, type Task, type TaskStatus } from "./task-logic";
import type { ProjectContext, TaskStore } from "./useTasks";

const DONE_SHOWN = 12;
export default function BoardView({ tasks, store, context, people, titles, openId, open, onAdd, closedIds }: {
  tasks: Task[]; store: TaskStore; context?: ProjectContext; people: Person[]; titles?: Map<string, string>; openId?: string; open: OpenTask; onAdd?: (title: string, status: TaskStatus) => Promise<unknown>; closedIds?: Set<string>;
}) {
  // The ref answers at once, so a quick flick is accepted; the state follows a frame later and only changes the look.
  const held = useRef<Task>(undefined);
  const [dragging, setDragging] = useState<Task>(), [over, setOver] = useState<TaskStatus>(), [allDone, setAllDone] = useState(false), [wide, setWide] = useState(false);
  const closed = (t: Task) => !!context?.closed || !!closedIds?.has(t.projectId);
  const columns = groupTasks(tasks, "status", today(), { people });
  function enter(e: DragEvent, to: TaskStatus) {
    if (!held.current || moveTo(held.current, to, closed(held.current)) === "no") return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (over !== to) setOver(to);
  }
  function drop(e: DragEvent, to: TaskStatus) {
    e.preventDefault();
    const task = held.current;
    release();
    if (task) moveTask(store, task, to, open, closed(task));
  }
  function release() {
    held.current = undefined;
    setDragging(undefined);
    setOver(undefined);
  }
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 520, damping: 42 }}>
      <div className="quiet-scroll -mx-5 flex snap-x scroll-px-5 items-stretch gap-2.5 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:snap-none sm:px-8" role="list" aria-label="Board">
        {columns.map((column) => {
          const status = column.key as TaskStatus, all = status === "done" ? [...column.tasks].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")) : column.tasks;
          const shown = status === "done" && !allDone ? all.slice(0, DONE_SHOWN) : all;
          const can = dragging && status !== dragging.status && moveTo(dragging, status, closed(dragging)) !== "no";
          const events = { onDragEnter: (e: DragEvent) => enter(e, status), onDragOver: (e: DragEvent) => enter(e, status), onDrop: (e: DragEvent) => drop(e, status), onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === status ? undefined : o)); } };
          const look = cn("rounded-2xl bg-[#f6f3f5] transition-[background-color,box-shadow,opacity] duration-150", dragging && !can && status !== dragging.status && "opacity-45", can && "bg-[#f8eef1]", over === status && "bg-[#f6e3e9] shadow-[inset_0_0_0_2px_#a94c62]");
          // Being blocked is the exception, so its column takes no room until it is needed.
          if (status === "blocked" && !all.length && !wide) return (
            <section key={status} role="listitem" aria-label="Blocked, no tasks" {...events} className={cn(look, "w-11 shrink-0")}>
              <button type="button" onClick={() => setWide(true)} title="Blocked: no tasks" className="flex h-full w-full flex-col items-center gap-2 rounded-2xl pt-3.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><StatusGlyph status="blocked" /><span className="[writing-mode:vertical-rl]">Blocked</span></button>
            </section>
          );
          return (
            <section key={status} role="listitem" aria-label={`${column.label}, ${all.length} ${all.length === 1 ? "task" : "tasks"}`} {...events} className={cn(look, "flex min-h-[320px] w-[84vw] shrink-0 snap-start flex-col p-2 sm:w-auto sm:min-w-[208px] sm:max-w-[380px] sm:flex-1")}>
              <h3 className="flex min-h-9 items-center gap-2 px-2 text-sm font-semibold"><StatusGlyph status={status} />{column.label}<span className="font-normal tabular-nums text-muted-foreground">{all.length || ""}</span></h3>
              <ul className="mt-1 space-y-2">
                {shown.map((t) => <Card key={t.id} task={t} store={store} context={context} people={people} project={titles?.get(t.projectId)} open={open} selected={t.id === openId} closed={closed(t)} dragging={dragging?.id === t.id} onDrag={(task) => { held.current = task; requestAnimationFrame(() => { if (held.current) setDragging(task); }); }} onEnd={release} />)}
              </ul>
              {all.length > shown.length ? <button type="button" onClick={() => setAllDone(true)} className="mt-2 min-h-9 rounded-lg px-2 text-left text-sm text-muted-foreground hover:bg-[#ebe6e9]">Show {all.length - shown.length} more</button> : null}
              {onAdd && startable(status) ? <QuickAdd className="mt-2" onAdd={(title) => onAdd(title, status)} /> : null}
            </section>
          );
        })}
      </div>
    </MotionConfig>
  );
}

function Card({ task, store, context, people, project, open, selected, closed, dragging, onDrag, onEnd }: { task: Task; store: TaskStore; context?: ProjectContext; people: Person[]; project?: string; open: OpenTask; selected: boolean; closed: boolean; dragging: boolean; onDrag: (t: Task) => void; onEnd: () => void }) {
  const person = (id: string) => people.find((p) => p.id === id) ?? (id ? { id, name: "Former teammate" } : undefined);
  const movable = !closed && !task.archived && !task.contentItemId && (task.capabilities.update || task.capabilities.review);
  return (
    <motion.li layout="position" layoutId={task.id}>
      <article draggable={movable} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", task.title); onDrag(task); }} onDragEnd={onEnd}
        className={cn("group relative rounded-xl bg-white p-3 shadow-[0_1px_2px_rgba(60,30,42,0.09),0_0_0_1px_rgba(60,30,42,0.05)] transition-shadow hover:shadow-[0_4px_14px_-4px_rgba(60,30,42,0.2),0_0_0_1px_rgba(60,30,42,0.08)]", movable && "sm:cursor-grab sm:active:cursor-grabbing", selected && "shadow-[0_0_0_2px_#a94c62]", dragging && "opacity-40", task.archived && "opacity-60")}>
        {project ? <p className="mb-1 truncate text-xs text-muted-foreground">{project}</p> : null}
        <button type="button" data-task={task.id} onClick={() => open(task.id)} className={cn("block w-full break-words text-left text-sm font-medium leading-[1.45] outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring", task.status === "done" && "text-muted-foreground")}>{task.title}</button>
        {task.status === "blocked" && task.blockedReason ? <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-[#9b3328]">{task.blockedReason}</p> : null}
        <div className="mt-2 flex min-h-7 items-center gap-1.5">
          {task.priority !== "normal" ? <PriorityField store={store} task={task} closed={closed} className="relative z-10 -ml-1 size-7" /> : null}
          {task.dueDate ? <span className="relative z-10 -ml-1">{task.status === "done" ? <DueText task={task} /> : <DueField store={store} task={task} closed={closed} className="min-h-7" />}</span> : null}
          {task.comments ? <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground" title={`${task.comments} ${task.comments === 1 ? "comment" : "comments"}`}><MessageSquare className="size-3.5" aria-hidden="true" />{task.comments}<span className="sr-only"> comments</span></span> : null}
          {task.contentItemId ? <FileText className="size-3.5 text-muted-foreground" aria-label="Content piece" /> : null}
          <span className="relative z-10 ml-auto flex items-center -space-x-1.5">
            {task.status === "in-review" && task.reviewerId ? <span title={`Reviewer: ${person(task.reviewerId)?.name}`} className="rounded-[9px] ring-2 ring-white"><Avatar person={person(task.reviewerId)} size={24} /><span className="sr-only">Reviewer: {person(task.reviewerId)?.name}</span></span> : null}
            <AssigneeField store={store} task={task} context={context} person={person(task.assigneeId)} className="size-7" />
          </span>
        </div>
      </article>
    </motion.li>
  );
}
