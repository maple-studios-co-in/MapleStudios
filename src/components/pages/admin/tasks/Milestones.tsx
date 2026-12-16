"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { api, message, today } from "../business/api";
import { Select } from "../business/WorkspaceForm";
import RecordLifecycle from "../business/RecordLifecycle";
import { dueLabel, type Task } from "./task-logic";
import type { Milestone, ProjectContext } from "./useTasks";

const Ring = ({ part }: { part: number }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0"><circle cx="8" cy="8" r="6.2" fill="none" stroke="#ddd3d8" strokeWidth="2" /><circle cx="8" cy="8" r="6.2" fill="none" stroke="#2d8058" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${part * 38.96} 38.96`} transform="rotate(-90 8 8)" opacity={part ? 1 : 0} /></svg>;

/** Milestones as filters that show their own progress: choose one to see only its tasks, choose it again to see all. */
export default function Milestones({ context, tasks, value, onPick, onChanged }: { context: ProjectContext; tasks: Task[]; value: string; onPick: (id: string) => void; onChanged: () => void }) {
  const [editing, setEditing] = useState<Milestone | "new">();
  const list = context.milestones.filter((m) => !m.archived), canAdd = !!context.project.capabilities.milestonesCreate && !context.closed;
  if (!list.length && !canAdd) return null;
  const chosen = list.find((m) => m.id === value);
  async function edit(m: Milestone) { try { setEditing((await api<{ item: Milestone }>(`/projects/${context.project.id}/milestones/${m.id}`)).item); } catch { setEditing(m); } }
  return (
    <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]" role="group" aria-label="Milestones">
      {list.map((m) => {
        const own = tasks.filter((t) => t.milestoneId === m.id && !t.archived), done = own.filter((t) => t.status === "done").length;
        return <button key={m.id} type="button" aria-pressed={value === m.id} onClick={() => onPick(value === m.id ? "" : m.id)} title={`${m.title}: ${done} of ${own.length} tasks done${m.dueDate ? `, due ${dueLabel(m.dueDate, today())}` : ""}`}
          className={cn("flex min-h-9 max-w-[260px] shrink-0 items-center gap-2 rounded-full px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", value === m.id ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-[#f5f2f4] hover:text-foreground")}><Ring part={own.length ? done / own.length : 0} /><span className="truncate">{m.title}</span><span className="tabular-nums opacity-80">{done}/{own.length}</span></button>;
      })}
      {chosen ? <button type="button" onClick={() => void edit(chosen)} className="min-h-9 shrink-0 rounded-full px-3 text-sm text-accent-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Edit milestone</button> : null}
      {canAdd ? <button type="button" onClick={() => setEditing("new")} className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground outline-none hover:bg-[#f5f2f4] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden="true" />Milestone</button> : null}
      {editing ? <Editor key={editing === "new" ? "new" : editing.id} item={editing === "new" ? undefined : editing} context={context} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); onChanged(); }} /> : null}
    </div>
  );
}

function Editor({ item, context, onClose, onSaved }: { item?: Milestone; context: ProjectContext; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState({ title: item?.title ?? "", description: item?.description ?? "", dueDate: item?.dueDate ?? "", status: item?.status ?? "planned" });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const path = `/projects/${context.project.id}/milestones`, editable = !context.closed && !item?.archived && (item ? !!item.capabilities?.update : true);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try { await api(item ? `${path}/${item.id}` : path, item ? "PATCH" : "POST", { ...draft, ...(item ? { revision: item.revision } : {}) }); onSaved(); } catch (x) { setError(message(x)); setBusy(false); }
  }
  const label = "grid gap-1.5 text-sm font-medium";
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="maple-studio rounded-2xl">
        <DialogTitle>{item ? "Milestone" : "New milestone"}</DialogTitle>
        <DialogDescription>A milestone groups related tasks and shows how many are done.</DialogDescription>
        <form onSubmit={save} className="space-y-4">
          <fieldset disabled={busy || !editable} className="space-y-4">
            <label className={label}>Title<Input required autoFocus maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
            <label className={label}>Description<Textarea rows={3} maxLength={4000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Due date<Input type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} /></label>
              <label className={label}>Status<Select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} options={[{ value: "planned", label: "Planned" }, { value: "active", label: "Active" }, { value: "done", label: "Done" }]} /></label>
            </div>
          </fieldset>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {item ? <RecordLifecycle path={`${path}/${item.id}`} revision={item.revision} archived={item.archived} capabilities={item.capabilities} reload={onSaved} /> : <span />}
            {editable ? <button type="submit" disabled={busy} className="min-h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50">{busy ? "Saving…" : item ? "Save milestone" : "Add milestone"}</button> : null}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
