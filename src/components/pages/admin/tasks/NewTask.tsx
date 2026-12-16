"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { message, today } from "../business/api";
import { Avatar, PriorityGlyph, StatusGlyph } from "./glyphs";
import { DuePicker, Picker } from "./Picker";
import { dueLabel, priorities, startable, statusLabel, statuses, type Priority, type Task } from "./task-logic";
import { reviewersFor, useProjectContext, type ProjectContext, type Reviewer, type TaskStore } from "./useTasks";

const chip = "inline-flex min-h-9 max-w-full items-center gap-2 rounded-lg border border-input px-2.5 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const blank = { title: "", description: "", status: "backlog" as Task["status"], priority: "normal" as Priority, dueDate: "", assigneeId: "", reviewerId: "", milestoneId: "" };

export default function NewTask({ store, me, given, projects, onClose, onMade }: { store: TaskStore; me?: string; given?: ProjectContext; projects?: { id: string; title: string }[]; onClose: () => void; onMade: (task: Task) => void }) {
  const [projectId, setProjectId] = useState(given?.project.id ?? (projects?.length === 1 ? projects[0].id : ""));
  const { context, failed } = useProjectContext(projectId || undefined, given);
  const [draft, setDraft] = useState(blank), [reviewers, setReviewers] = useState<Reviewer[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), [made, setMade] = useState("");
  const set = (patch: Partial<typeof blank>) => setDraft((d) => ({ ...d, ...patch }));
  const assigns = !!context?.project.capabilities.tasksAssign;
  // Without the right to assign, a task is always the person's own; the server does the same.
  const assigneeId = assigns ? draft.assigneeId : me ?? "";
  useEffect(() => {
    if (!context) return;
    let current = true;
    reviewersFor(context.project.id, assigneeId).then((list) => {
      if (!current) return;
      setReviewers(list);
      setDraft((d) => (d.reviewerId && (d.reviewerId === assigneeId || !list.some((r) => r.id === d.reviewerId)) ? { ...d, reviewerId: "" } : d));
    }).catch(() => {});
    return () => { current = false; };
  }, [context, assigneeId]);
  async function save(another: boolean) {
    if (!draft.title.trim() || !projectId || busy) return;
    setBusy(true);
    setError("");
    try {
      const task = await store.add(projectId, { ...draft, title: draft.title.trim(), assigneeId });
      if (!another) return onMade(task);
      setMade(`“${task.title}” added.`);
      set({ title: "", description: "" });
      requestAnimationFrame(() => document.getElementById("new-task-title")?.focus());
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  const person = context?.members.find((p) => p.id === assigneeId), reviewer = reviewers.find((r) => r.id === draft.reviewerId);
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="maple-studio gap-0 rounded-2xl p-0 sm:max-w-[620px]" onInteractOutside={(e) => { if (draft.title.trim() || draft.description.trim()) e.preventDefault(); }}>
        <form onSubmit={(e) => { e.preventDefault(); void save(false); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(false); } }}>
          <div className="px-5 pt-5">
            <DialogTitle className="text-sm font-medium text-muted-foreground">New task{given ? ` in ${given.project.title}` : ""}</DialogTitle>
            <DialogDescription className="sr-only">Only a title is needed. The rest can be added later.</DialogDescription>
            <input id="new-task-title" autoFocus required maxLength={200} value={draft.title} aria-label="Title" placeholder="What needs doing?" onChange={(e) => set({ title: e.target.value })} className="mt-3 w-full bg-transparent text-xl font-semibold tracking-[-0.01em] outline-none placeholder:text-[#a49aa0]" />
            <textarea value={draft.description} maxLength={4000} rows={3} aria-label="Description" placeholder="Add details" onChange={(e) => set({ description: e.target.value })} className="field-sizing-content mt-2 max-h-60 min-h-20 w-full resize-none bg-transparent text-[15px] leading-7 outline-none placeholder:text-[#a49aa0]" />
          </div>
          <div className="flex flex-wrap gap-2 px-5 pb-4">
            {projects ? <Picker label="Project" value={projectId} options={projects.map((p) => ({ value: p.id, label: p.title }))} onPick={(id) => { setProjectId(id); set({ assigneeId: "", reviewerId: "", milestoneId: "" }); }} className={chip}><span className="truncate">{projects.find((p) => p.id === projectId)?.title ?? "Choose a project"}</span></Picker> : null}
            <Picker label={`Status: ${statusLabel(draft.status)}`} value={draft.status} options={statuses.filter((s) => startable(s.id)).map((s) => ({ value: s.id, label: s.label, icon: <StatusGlyph status={s.id} /> }))} onPick={(v) => set({ status: v as Task["status"] })} className={chip}><StatusGlyph status={draft.status} />{statusLabel(draft.status)}</Picker>
            {context ? <>
              {assigns ? <Picker label="Assignee" value={assigneeId} options={[...context.members.map((p) => ({ value: p.id, label: p.name, icon: <Avatar person={p} size={22} /> })), { value: "", label: "Nobody yet", icon: <Avatar size={22} /> }]} onPick={(v) => set({ assigneeId: v })} className={chip}><Avatar person={person} size={20} />{person?.name ?? "Assign to"}</Picker> : null}
              <Picker label="Reviewer" value={draft.reviewerId} options={[...reviewers.filter((r) => r.id !== assigneeId).map((r) => ({ value: r.id, label: r.name, icon: <Avatar person={r} size={22} />, hint: r.manager ? "Manager" : undefined })), { value: "", label: "Nobody yet", icon: <Avatar size={22} /> }]} onPick={(v) => set({ reviewerId: v })} className={chip}>{reviewer ? <><Avatar person={reviewer} size={20} />{reviewer.name}</> : "Reviewer"}</Picker>
            </> : null}
            <DuePicker value={draft.dueDate} today={today()} onPick={(dueDate) => set({ dueDate })} className={chip}>{draft.dueDate ? dueLabel(draft.dueDate, today()) : "Due date"}</DuePicker>
            <Picker label="Priority" value={draft.priority} options={priorities.map((p) => ({ value: p.id, label: p.label, icon: <PriorityGlyph priority={p.id} /> }))} onPick={(v) => set({ priority: v as Priority })} className={chip}><PriorityGlyph priority={draft.priority} />{priorities.find((p) => p.id === draft.priority)?.label}</Picker>
            {context?.milestones.length ? <Picker label="Milestone" value={draft.milestoneId} options={[...context.milestones.filter((m) => !m.archived).map((m) => ({ value: m.id, label: m.title })), { value: "", label: "No milestone" }]} onPick={(v) => set({ milestoneId: v })} className={chip}><span className="truncate">{context.milestones.find((m) => m.id === draft.milestoneId)?.title ?? "Milestone"}</span></Picker> : null}
          </div>
          {error || failed ? <p role="alert" className="px-5 pb-3 text-sm text-destructive">{error || failed}</p> : null}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
            <p role="status" className="mr-auto min-w-0 truncate text-sm text-muted-foreground">{made}</p>
            <button type="button" disabled={busy || !draft.title.trim() || !projectId} onClick={() => void save(true)} className="min-h-9 rounded-lg px-3 text-sm font-medium text-accent-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">Add and start another</button>
            <button type="submit" disabled={busy || !draft.title.trim() || !projectId} className="min-h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none transition-transform hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-40">{busy ? "Adding…" : "Add task"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
