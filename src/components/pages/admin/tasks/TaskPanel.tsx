"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { canVisitAdmin } from "@/lib/admin/permissions";
import { usePhone } from "@/lib/admin/use-phone";
import { useAdmin } from "../AdminShell";
import { Popover } from "radix-ui";
import { ArrowUp, ArrowUpRight, Link2, MoreHorizontal, X } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { api, message, type List } from "../business/api";
import { readNotices } from "../notifications/Bell";
import { ago, conversation, type Entry } from "./activity";
import { AssigneeField, DueField, PriorityField, Property, ReviewerField, StatusField, TextField, moveTask } from "./fields";
import { Avatar, StatusGlyph } from "./glyphs";
import { Picker } from "./Picker";
import { nextStep, statusLabel, type Person, type Task } from "./task-logic";
import { contentPath, isContentLink, withoutContentLink } from "./task-address";
import { taskPath, type ProjectContext, type TaskStore } from "./useTasks";

type Detail = Task & { description: string; reference: string; reviewerName?: string; milestoneTitle?: string; capabilities: Task["capabilities"] & { delete?: boolean; archive?: boolean; restore?: boolean } };
export type Mode = "comment" | "reason" | "say";
const iconButton = "inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-[#f0ecee] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
const solid = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none transition-[background-color,transform] hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-50";
const quiet = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 text-sm font-medium text-accent-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** One task beside the list it came from. The list stays usable, so moving between tasks is a click, not a round trip. */
export default function TaskPanel({ task, store, context, failed, me, names, mode: asked, onMode, onClose, projectTitle, returnTo }: {
  task: Task; store: TaskStore; context?: ProjectContext; failed?: string; me?: string; names: Person[]; mode: Mode; onMode: (m: Mode) => void; onClose: () => void; projectTitle?: string; returnTo?: string;
}) {
  const [detail, setDetail] = useState<Detail>(), [error, setError] = useState("");
  const panel = useRef<HTMLDivElement>(null), phone = usePhone(), { account } = useAdmin();
  const path = taskPath(task), closed = !!context?.closed;
  const load = useCallback(async () => {
    try { setDetail((await api<{ item: Detail }>(path)).item); setError(""); } catch (e) { setError(message(e)); }
  }, [path]);
  // The revision moves with every saved change, so rights and wording follow at once.
  useEffect(() => { void load(); }, [load, task.revision]);
  const shown = useRef(task.id);
  useEffect(() => { shown.current = task.id; readNotices(`task:${task.id}`); }, [task.id]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => {
      // Back to the task's own line, which may not be where it was opened from: the list stays usable, and links open tasks too.
      const line = document.querySelector<HTMLElement>(`[data-task="${shown.current}"]`) ?? before;
      if (line?.isConnected) line.focus({ preventScroll: line === before });
    };
  }, []);

  const person = (id: string, fallback?: string) => names.find((p) => p.id === id) ?? context?.people.find((p) => p.id === id) ?? (id ? { id, name: fallback || "Former teammate" } : undefined);
  const editable = task.capabilities.update && !closed && !task.archived && task.status !== "done";
  const step = nextStep(task, closed), returning = task.status === "in-review" && task.capabilities.review && !closed && !task.contentItemId;
  const waiting = task.status === "in-review" && !returning && !task.contentItemId;

  const linked = !!task.contentItemId, opensContent = canVisitAdmin(account, "/admin/content"), description = detail?.description ?? "";

  return (
    <div ref={panel} role="dialog" aria-modal={phone || undefined} aria-label={`Task: ${task.title}`} tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.stopPropagation(); onClose(); }
        // On a phone the panel covers the page, so Tab stays inside it. Lists opened from here handle their own keys.
        if (e.key === "Tab" && phone && e.currentTarget.contains(e.target as Node)) keepInside(e);
      }}
      className="task-panel fixed inset-0 z-40 flex flex-col bg-background outline-none sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[min(560px,calc(100vw-24px))] sm:rounded-2xl sm:border sm:border-border sm:shadow-[0_24px_64px_-16px_rgba(60,30,42,0.35)]">
      <header className="flex shrink-0 items-center gap-1 px-4 pt-3 sm:px-5">
        <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{projectTitle ?? context?.project.title}</p>
        <button type="button" className={iconButton} aria-label="Copy link to this task" title="Copy link" onClick={() => void navigator.clipboard.writeText(`${location.origin}/admin/projects/${task.projectId}?tab=work-board&task=${task.id}`).then(() => store.setNotice("Link copied."), () => store.setNotice("The link could not be copied."))}><Link2 className="size-4" aria-hidden="true" /></button>
        {detail && context ? <More task={task} rights={detail.capabilities} done={(gone) => { if (gone) { store.drop(task.id); onClose(); } else void store.reload(); }} say={store.setNotice} /> : null}
        <button type="button" className={iconButton} aria-label="Close task" title="Close (Esc)" onClick={onClose}><X className="size-[18px]" aria-hidden="true" /></button>
      </header>

      <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-5">
        <TextField key={`title:${task.id}`} label="Title" value={task.title} required disabled={!editable || linked} multiline onSave={(title) => store.change(task.id, { title: title.replace(/\s*\n\s*/g, " ") })} className="-mx-2 mt-1 w-[calc(100%+16px)] px-2 py-1.5 text-[22px] font-semibold leading-[1.3] tracking-[-0.015em]" />

        {step || returning || waiting ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {step ? <button type="button" className={solid} onClick={() => moveTask(store, task, step.to, (_id, m) => onMode(m ?? "say"), closed)}>{step.label}</button> : null}
            {returning ? <button type="button" className={quiet} onClick={() => onMode("comment")}>Ask for changes</button> : null}
            {waiting ? <p className="text-sm text-muted-foreground">Waiting for {task.reviewerId ? person(task.reviewerId, detail?.reviewerName)?.name : "a reviewer"}{task.assigneeId === me && !task.reviewerId ? ". Choose one below, or your manager will see it." : ""}</p> : null}
          </div>
        ) : null}
        {task.status === "blocked" && task.blockedReason ? <p className="mt-4 rounded-xl bg-[#fbeeec] px-4 py-3 text-sm leading-6 text-[#7d2a20]"><span className="font-medium">Blocked: </span>{task.blockedReason}</p> : null}
        {linked ? (
          <div className="mt-3">
            {opensContent ? <Link className={solid} href={contentPath(task, returnTo)}>Open in Content<ArrowUpRight className="size-4" aria-hidden="true" /></Link> : null}
            <p className="mt-3 text-sm leading-6 text-muted-foreground">Content manages the title, status, assignee and reviewer.{editable ? " Change everything else here." : ""}{opensContent ? "" : " This account cannot open Content."}</p>
          </div>
        ) : null}
        {task.archived ? <p className="mt-4 rounded-xl bg-muted px-4 py-3 text-sm">This task is archived. Restore it to make changes.</p> : null}
        {closed ? <p className="mt-4 rounded-xl bg-muted px-4 py-3 text-sm">This project is {context?.project.status}. Reopen it to change its tasks.</p> : null}
        {error || failed ? <p role="alert" className="mt-4 text-sm text-destructive">{error || failed}</p> : null}

        <dl className="mt-5 space-y-0.5">
          <Property label="Status"><StatusField store={store} task={task} open={(_id, m) => onMode(m ?? "say")} closed={closed} named /></Property>
          <Property label="Assignee"><AssigneeField store={store} task={task} context={context} person={person(task.assigneeId)} named /></Property>
          <Property label="Reviewer">{context ? <ReviewerField store={store} task={task} context={context} person={person(task.reviewerId, detail?.reviewerName)} /> : <span className="px-2 text-sm">{person(task.reviewerId, detail?.reviewerName)?.name ?? "None"}</span>}</Property>
          <Property label="Due"><DueField store={store} task={task} closed={closed} named /></Property>
          <Property label="Priority"><PriorityField store={store} task={task} closed={closed} named /></Property>
          {context?.milestones.length || task.milestoneId ? (
            <Property label="Milestone">
              <Picker label="Milestone" value={task.milestoneId} disabled={!editable || !context} onPick={(milestoneId) => void store.change(task.id, { milestoneId })} className="inline-flex min-h-9 max-w-full items-center rounded-lg px-2 text-left text-sm outline-none hover:bg-[#f0ecee] focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent"
                options={[...(context?.milestones ?? []).filter((m) => !m.archived || m.id === task.milestoneId).map((m) => ({ value: m.id, label: m.title })), { value: "", label: "No milestone" }]}>
                <span className="truncate">{context?.milestones.find((m) => m.id === task.milestoneId)?.title ?? (task.milestoneId && detail?.milestoneTitle) ?? ""}</span>{!task.milestoneId ? <span className="text-muted-foreground">No milestone</span> : null}
              </Picker>
            </Property>
          ) : null}
          {detail && !isContentLink(detail.reference ?? "", task) ? <Property label="Link"><LinkField value={detail.reference ?? ""} disabled={!editable} onSave={(reference) => store.change(task.id, { reference }, { base: { reference: detail.reference ?? "" } })} /></Property> : null}
        </dl>

        <div className="mt-5">
          {detail ? <TextField key={`description:${task.id}`} label="Description" value={withoutContentLink(description, task)} multiline disabled={!editable} placeholder="Add details: what is needed, and how you will know it is finished"
            onSave={(description) => store.change(task.id, { description }, { base: { description } })} className="-mx-2 min-h-[72px] w-[calc(100%+16px)] px-2 py-2 text-[15px] leading-7" />
            : error ? null : <div className="space-y-2" role="status" aria-label="Loading task"><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-2/3" /></div>}
        </div>
        <Activity key={task.id} path={path} revision={task.revision} />
      </div>
      <Composer key={task.id} task={task} store={store} mode={asked} onMode={onMode} allowed={(task.capabilities.update || returning) && !closed && !task.archived} />
    </div>
  );
}

function keepInside(e: KeyboardEvent<HTMLDivElement>) {
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href],button,input,textarea,select,[tabindex]")].filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.offsetParent);
  const from = document.activeElement, edge = e.shiftKey ? stops[0] : stops.at(-1);
  if (from !== edge && !(e.shiftKey && from === e.currentTarget)) return;
  e.preventDefault();
  (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

function LinkField({ value, disabled, onSave }: { value: string; disabled: boolean; onSave: (v: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  if (value && !editing) return (
    <span className="flex min-h-9 items-center gap-2 px-2 text-sm">
      {/^https?:\/\//i.test(value) ? <a href={value} target="_blank" rel="noopener noreferrer" className="truncate underline underline-offset-4">{value.replace(/^https?:\/\/(www\.)?/i, "")}</a> : <span className="truncate">{value}</span>}
      {disabled ? null : <button type="button" className="shrink-0 rounded px-1 text-muted-foreground underline-offset-4 hover:underline" onClick={() => setEditing(true)}>Edit</button>}
    </span>
  );
  return disabled ? <span className="px-2 text-sm text-muted-foreground">None</span> : <div onBlur={() => setEditing(false)}><TextField label="Link" value={value} placeholder="Add a link to the work" onSave={onSave} className="min-h-9 px-2 text-sm" /></div>;
}

function More({ task, rights, done, say }: { task: Task; rights: Detail["capabilities"]; done: (gone: boolean) => void; say: (text: string) => void }) {
  const [open, setOpen] = useState(false), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const act = async (what: "archive" | "restore" | "delete") => {
    setBusy(true);
    try { await api(taskPath(task) + (what === "delete" ? "" : "/" + what), what === "delete" ? "DELETE" : "POST", { revision: task.revision }); setOpen(false); done(what === "delete"); say(what === "delete" ? "Task deleted." : what === "archive" ? "Task archived." : "Task restored."); }
    catch (e) { say(message(e)); } finally { setBusy(false); }
  };
  const main = task.archived ? rights.restore && "restore" : rights.archive && "archive";
  if (!main && !rights.delete) return null;
  const row = "flex min-h-9 w-full items-center rounded-lg px-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted disabled:opacity-50";
  return (
    <Popover.Root open={open} onOpenChange={(v) => { setOpen(v); setSure(false); }}>
      <Popover.Trigger asChild><button type="button" className={iconButton} aria-label="More actions"><MoreHorizontal className="size-[18px]" aria-hidden="true" /></button></Popover.Trigger>
      <Popover.Portal><Popover.Content align="end" sideOffset={6} onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }} className="maple-workspace maple-studio z-[60] w-60 rounded-xl border border-border bg-popover p-1 shadow-[0_12px_32px_-8px_rgba(60,30,42,0.22)] outline-none">
        {sure ? <div className="p-2 text-sm"><p>Delete this task? It leaves every list.</p><div className="mt-3 flex gap-2"><button type="button" disabled={busy} className={quiet} onClick={() => setSure(false)}>Keep it</button><button type="button" disabled={busy} className="min-h-9 rounded-lg bg-destructive px-3 text-sm font-medium text-white disabled:opacity-50" onClick={() => void act("delete")}>Delete task</button></div></div>
          : <>{main ? <button type="button" disabled={busy} className={row} onClick={() => void act(main)}>{main === "archive" ? "Archive task" : "Restore task"}</button> : null}{rights.delete ? <button type="button" disabled={busy} className={`${row} text-destructive`} onClick={() => setSure(true)}>Delete task</button> : null}</>}
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  );
}

function Activity({ path, revision }: { path: string; revision: number }) {
  const [entries, setEntries] = useState<Entry[]>(), [pages, setPages] = useState(1), [shown, setShown] = useState(1), [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null), first = useRef(true);
  useEffect(() => {
    let current = true;
    Promise.all(Array.from({ length: shown }, (_, i) => api<List<Entry>>(`${path}/history?limit=30&page=${i + 1}`)))
      .then((lists) => {
        if (!current) return;
        setEntries(lists.flatMap((l) => l.items)); setPages(lists[0].meta.pages); setError("");
        // After something new is said, show it; on opening, stay at the top with the task itself.
        if (!first.current) requestAnimationFrame(() => end.current?.scrollIntoView({ block: "nearest" }));
        first.current = false;
      }).catch((e) => { if (current) setError(message(e)); });
    return () => { current = false; };
  }, [path, revision, shown]);
  const lines = entries ? conversation(entries) : [];
  return (
    <section aria-label="Activity" className="mt-7 border-t border-border pt-5">
      <h3 className="text-sm font-semibold">Activity</h3>
      {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
      {pages > shown ? <button type="button" className="mt-2 text-sm text-accent-foreground underline-offset-4 hover:underline" onClick={() => setShown(shown + 1)}>Show earlier activity</button> : null}
      {!entries && !error ? <div className="mt-4 space-y-3"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-2/3" /></div> : null}
      <ol className="mt-4 space-y-4">
        {lines.map((l) => l.comment ? (
          <li key={l.key} className="flex gap-3">
            <Avatar person={l.who} size={32} />
            <div className="min-w-0 flex-1"><p className="flex flex-wrap items-baseline gap-x-2 text-sm"><span className="font-semibold">{l.who.name}</span>{l.text ? <span className="text-muted-foreground">{l.text}</span> : null}<When at={l.at} /></p><p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-6">{l.comment}</p></div>
          </li>
        ) : (
          <li key={l.key} className="flex items-start gap-3 text-sm text-muted-foreground"><span className="flex w-8 shrink-0 justify-center pt-[7px]" aria-hidden="true"><span className="size-1.5 rounded-full bg-[#c9bfc5]" /></span><p className="min-w-0 break-words"><span className="font-medium text-foreground">{l.who.name}</span> {l.text} <When at={l.at} /></p></li>
        ))}
      </ol>
      <div ref={end} />
    </section>
  );
}
const When = ({ at }: { at: string }) => <time dateTime={at} title={new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} className="whitespace-nowrap text-xs text-muted-foreground">{ago(at)}</time>;

function Composer({ task, store, mode, onMode, allowed }: { task: Task; store: TaskStore; mode: Mode; onMode: (m: Mode) => void; allowed: boolean }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (mode !== "say") box.current?.focus(); }, [mode]);
  // Someone who may only decide can speak when sending work back, not otherwise.
  const open = allowed && (task.capabilities.update || mode === "comment");
  if (!open) return null;
  const words = { say: ["Write a comment", "Send"], comment: ["What needs to change?", "Send back for changes"], reason: ["What is stopping this?", "Mark as blocked"] }[mode];
  async function send() {
    const said = text.trim();
    if (!said || busy) return;
    setBusy(true);
    try {
      await (mode === "reason" ? store.change(task.id, { status: "blocked", blockedReason: said }) : mode === "comment" ? store.change(task.id, { status: "in-progress" }, { comment: said }) : store.change(task.id, {}, { comment: said }));
      setText("");
      if (mode !== "say") onMode("say");
    } catch { /* The notice explains it; the words stay here. */ } finally { setBusy(false); }
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
    if (e.key === "Escape" && mode !== "say") { e.stopPropagation(); onMode("say"); }
  };
  return (
    <div className="shrink-0 border-t border-border px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
      {mode !== "say" ? <div className="mb-2 flex items-center gap-2 text-sm font-medium"><StatusGlyph status={mode === "reason" ? "blocked" : "in-progress"} />{mode === "reason" ? `Move to ${statusLabel("blocked")}` : "Send back to the maker"}<button type="button" className="ml-auto font-normal text-muted-foreground underline-offset-4 hover:underline" onClick={() => onMode("say")}>Cancel</button></div> : null}
      <div className="flex items-end gap-2 rounded-xl border border-input bg-background p-1.5 transition-shadow focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
        <textarea ref={box} rows={1} value={text} disabled={busy} maxLength={mode === "reason" ? 1000 : 2000} aria-label={words[0]} placeholder={words[0]} onChange={(e) => setText(e.target.value)} onKeyDown={keys} className="field-sizing-content max-h-40 min-h-9 w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-6 outline-none placeholder:text-muted-foreground" />
        <button type="button" disabled={busy || !text.trim()} onClick={() => void send()} aria-label={words[1]} className={mode === "say" ? "inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35" : `${solid} shrink-0`}>{mode === "say" ? <ArrowUp className="size-4" aria-hidden="true" /> : words[1]}</button>
      </div>
    </div>
  );
}
