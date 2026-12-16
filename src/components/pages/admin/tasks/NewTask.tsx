"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { message, today } from "../business/api";
import { Avatar, PriorityGlyph, StatusGlyph } from "./glyphs";
import { DuePicker, Picker } from "./Picker";
import { dueLabel, priorities, startable, statusLabel, statuses, type Priority, type Task } from "./task-logic";
import { reviewersFor, useProjectContext, type ProjectContext, type Reviewer, type TaskStore } from "./useTasks";

const chip = "inline-flex min-h-9 max-w-full items-center gap-2 rounded-lg border border-input px-2.5 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const blank = { title: "", description: "", status: "backlog" as Task["status"], priority: "normal" as Priority, dueDate: "", assigneeId: "", reviewerId: "", milestoneId: "" };

export default function NewTask({ store, me, given, projects, startProject, onClose, onMade }: { store: TaskStore; me?: string; given?: ProjectContext; projects?: { id: string; title: string }[]; startProject?: string; onClose: () => void; onMade: (task: Task) => void }) {
  const [projectId, setProjectId] = useState(given?.project.id ?? projects?.find((p) => p.id === startProject)?.id ?? (projects?.length === 1 ? projects[0].id : ""));
  const { context, failed } = useProjectContext(projectId || undefined, given);
  const [draft, setDraft] = useState(blank), [reviewers, setReviewers] = useState<Reviewer[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), [said, setSaid] = useState(""), [tried, setTried] = useState(false);
  const opener = useRef<HTMLElement>(null), first = useRef(projects && !projectId ? "new-task-project" : "new-task-title");
  const set = (patch: Partial<typeof blank>) => setDraft((d) => ({ ...d, ...patch }));
  const assigns = !!context?.project.capabilities.tasksAssign;
  // Without the right to assign, a task is always the person's own; the server does the same.
  const assigneeId = assigns ? draft.assigneeId : me ?? "";
  const needsProject = tried && !projectId, needsTitle = tried && !draft.title.trim();

  // Choices carry over to another project only where they still hold there. Someone who is not on it is let go, and said so.
  const leaving = context && assigns && draft.assigneeId && !context.members.some((p) => p.id === draft.assigneeId);
  useEffect(() => {
    if (!leaving) return;
    setDraft((d) => ({ ...d, assigneeId: "", reviewerId: "" }));
    setSaid(`The assignee is not on ${context.project.title}, so choose again.`);
  }, [leaving, context]);
  useEffect(() => {
    if (!context || leaving) return;
    let current = true;
    reviewersFor(context.project.id, assigneeId).then((list) => {
      if (!current) return;
      setReviewers(list);
      setDraft((d) => (d.reviewerId && (d.reviewerId === assigneeId || !list.some((r) => r.id === d.reviewerId)) ? { ...d, reviewerId: "" } : d));
    }).catch(() => { if (current) { setReviewers([]); setDraft((d) => ({ ...d, reviewerId: "" })); } });
    return () => { current = false; };
  }, [context, assigneeId, leaving]);

  async function save(another: boolean) {
    if (busy) return;
    const missing = !projectId ? "new-task-project" : !draft.title.trim() ? "new-task-title" : "";
    if (missing) { setTried(true); document.getElementById(missing)?.focus(); return; }
    if (!context || leaving) return;
    setBusy(true);
    setError("");
    try {
      const task = await store.add(projectId, { ...draft, title: draft.title.trim(), assigneeId });
      if (!another) return onMade(task);
      setSaid(`“${task.title}” added.`);
      setTried(false);
      set({ title: "", description: "" });
      requestAnimationFrame(() => document.getElementById("new-task-title")?.focus());
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  const person = context?.members.find((p) => p.id === assigneeId), reviewer = reviewers.find((r) => r.id === draft.reviewerId), project = projects?.find((p) => p.id === projectId);
  const waiting = !!projectId && !context && !failed;
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="maple-studio max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-[620px]" onInteractOutside={(e) => { if (draft.title.trim() || draft.description.trim()) e.preventDefault(); }}
        onOpenAutoFocus={(e) => { e.preventDefault(); opener.current = document.activeElement as HTMLElement; document.getElementById(first.current)?.focus(); }}
        onCloseAutoFocus={(e) => { e.preventDefault(); if (document.activeElement === document.body && opener.current?.isConnected) opener.current.focus(); }}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void save(false); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(false); } }}>
          <div className="px-5 pt-5">
            <DialogTitle className="text-base font-semibold">New task{given ? ` in ${given.project.title}` : ""}</DialogTitle>
            <DialogDescription className="sr-only">{projects ? "Project and title are needed." : "Only a title is needed."} The rest can be added later.</DialogDescription>
            {projects ? (
              <div className="mt-4">
                <Label>Project</Label>
                <Picker id="new-task-project" label={`Project, required: ${project?.title ?? "none chosen"}`} problem={needsProject ? "new-task-project-problem" : undefined} value={projectId} options={projects.map((p) => ({ value: p.id, label: p.title }))} onPick={(id) => { setProjectId(id); setSaid(""); set({ milestoneId: "" }); }}
                  className={cn(chip, "mt-1.5 min-h-11 w-full justify-between px-3 text-[15px]", needsProject && "border-destructive")}><span className={cn("truncate", !project && "text-muted-foreground")}>{project?.title ?? "Choose a project"}</span><ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></Picker>
                {needsProject ? <p id="new-task-project-problem" className="mt-1.5 text-sm text-destructive">Choose the project this belongs to.</p> : null}
              </div>
            ) : null}
            <label className="mt-4 block"><Label>Title</Label>
              <input id="new-task-title" aria-required="true" aria-invalid={needsTitle || undefined} aria-describedby={needsTitle ? "new-task-title-problem" : undefined} maxLength={200} value={draft.title} placeholder="What needs doing?" onChange={(e) => set({ title: e.target.value })} className={cn("mt-1.5 h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25", needsTitle && "border-destructive")} /></label>
            {needsTitle ? <p id="new-task-title-problem" className="mt-1.5 text-sm text-destructive">Give the task a title.</p> : null}
            <label className="mt-4 block"><span className="text-sm font-medium">Description</span>
              <textarea value={draft.description} maxLength={4000} rows={3} placeholder="What is needed, and how you will know it is finished" onChange={(e) => set({ description: e.target.value })} className="field-sizing-content mt-1.5 max-h-52 min-h-20 w-full resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-[15px] leading-6 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25" /></label>
          </div>
          <div className="flex flex-wrap gap-2 px-5 pb-4 pt-4">
            {context ? <>
              {assigns ? <Picker label={`Assignee: ${person?.name ?? "nobody"}`} value={assigneeId} options={[...context.members.map((p) => ({ value: p.id, label: p.name, icon: <Avatar person={p} size={22} /> })), { value: "", label: "Nobody yet", icon: <Avatar size={22} /> }]} onPick={(v) => { setSaid(""); set({ assigneeId: v }); }} className={chip}><Avatar person={person} size={20} />{person?.name ?? "Assign to"}</Picker> : null}
              <Picker label={`Reviewer: ${reviewer?.name ?? "nobody"}`} value={draft.reviewerId} options={[...reviewers.filter((r) => r.id !== assigneeId).map((r) => ({ value: r.id, label: r.name, icon: <Avatar person={r} size={22} />, hint: r.manager ? "Manager" : undefined })), { value: "", label: "Nobody yet", icon: <Avatar size={22} /> }]} onPick={(v) => set({ reviewerId: v })} className={chip}>{reviewer ? <><Avatar person={reviewer} size={20} />{reviewer.name}</> : "Reviewer"}</Picker>
            </> : null}
            <DuePicker value={draft.dueDate} today={today()} onPick={(dueDate) => set({ dueDate })} className={chip}>{draft.dueDate ? dueLabel(draft.dueDate, today()) : "Due date"}</DuePicker>
            <Picker label={`Priority: ${priorities.find((p) => p.id === draft.priority)?.label}`} value={draft.priority} options={priorities.map((p) => ({ value: p.id, label: p.label, icon: <PriorityGlyph priority={p.id} /> }))} onPick={(v) => set({ priority: v as Priority })} className={chip}><PriorityGlyph priority={draft.priority} />{priorities.find((p) => p.id === draft.priority)?.label}</Picker>
            <Picker label={`Status: ${statusLabel(draft.status)}`} value={draft.status} options={statuses.filter((s) => startable(s.id)).map((s) => ({ value: s.id, label: s.label, icon: <StatusGlyph status={s.id} /> }))} onPick={(v) => set({ status: v as Task["status"] })} className={chip}><StatusGlyph status={draft.status} />{statusLabel(draft.status)}</Picker>
            {context?.milestones.length ? <Picker label={`Milestone: ${context.milestones.find((m) => m.id === draft.milestoneId)?.title ?? "none"}`} value={draft.milestoneId} options={[...context.milestones.filter((m) => !m.archived).map((m) => ({ value: m.id, label: m.title })), { value: "", label: "No milestone" }]} onPick={(v) => set({ milestoneId: v })} className={chip}><span className="truncate">{context.milestones.find((m) => m.id === draft.milestoneId)?.title ?? "Milestone"}</span></Picker> : null}
          </div>
          {!projectId ? <p className="px-5 pb-4 text-sm text-muted-foreground">Choose a project to pick who does it and who reviews it.</p> : null}
          {error || failed ? <p role="alert" className="px-5 pb-3 text-sm text-destructive">{error || failed}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
            <p role="status" className="min-w-0 flex-1 basis-40 text-sm text-muted-foreground">{waiting ? "Loading the people on this project…" : said}</p>
            <button type="button" disabled={busy || waiting} onClick={() => void save(true)} className="min-h-9 rounded-lg px-3 text-sm font-medium text-accent-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">Add and start another</button>
            <button type="submit" disabled={busy || waiting} className="min-h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none transition-transform hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-40">{busy ? "Adding…" : "Add task"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
const Label = ({ children }: { children: string }) => <span className="text-sm font-medium">{children} <span className="font-normal text-muted-foreground">(required)</span></span>;
