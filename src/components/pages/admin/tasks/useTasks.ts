"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, all, message, type Membership, type Project } from "../business/api";
import { TeamRequestError } from "../team/api";
import type { Person, Task } from "./task-logic";

export type TaskFields = Partial<Pick<Task, "title" | "status" | "priority" | "dueDate" | "assigneeId" | "reviewerId" | "milestoneId" | "blockedReason">> & { description?: string; reference?: string };
export const taskPath = (t: Pick<Task, "projectId" | "id">) => `/projects/${t.projectId}/tasks/${t.id}`;
// The server's answer carries the whole record; lists keep only what they show.
const slim = (item: Task & { history?: unknown }): Task => { const task = { ...item }; delete task.history; return task; };

/**
 * A list of tasks that can be changed in place. A change shows at once and is saved behind it, one at a time for each
 * task. If someone else changed the same task meanwhile, the change is saved again on top of theirs, unless both touched
 * the same detail: then theirs is kept and the person is told.
 */
export function useTasks(load: () => Promise<Task[]>) {
  const [rows, setRows] = useState<Task[]>();
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const saved = useRef(new Map<string, Task>()), pending = useRef(new Map<string, TaskFields[]>()), queue = useRef(new Map<string, Promise<unknown>>());
  const publish = useCallback(() => setRows([...saved.current.values()].map((t) => Object.assign({}, t, ...(pending.current.get(t.id) ?? [])))), []);

  const reload = useCallback(async () => {
    try {
      const items = await load();
      saved.current = new Map(items.map((t) => [t.id, t]));
      publish();
      setError("");
    } catch (e) { setError(message(e)); }
  }, [load, publish]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  const change = useCallback((id: string, fields: TaskFields, extra: { comment?: string; base?: TaskFields } = {}) => {
    pending.current.set(id, [...(pending.current.get(id) ?? []), fields]);
    publish();
    const run = async () => {
      const send = (revision: number) => api<{ item: Task }>(taskPath(saved.current.get(id)!), "PATCH", { revision, ...fields, ...(extra.comment ? { comment: extra.comment } : {}) });
      try {
        const before = saved.current.get(id)!;
        let item: Task;
        try { item = (await send(before.revision)).item; } catch (e) {
          if (!(e instanceof TeamRequestError) || e.status !== 409) throw e;
          const { item: theirs } = await api<{ item: Task & TaskFields }>(taskPath(before));
          if (theirs.revision === before.revision) throw e; // A rule refused it, not a clash.
          const started = { ...before, ...extra.base } as Record<string, unknown>;
          const clash = (Object.keys(fields) as (keyof TaskFields)[]).some((k) => (theirs[k] ?? "") !== (started[k] ?? ""));
          saved.current.set(id, slim({ ...before, ...theirs, comments: before.comments, capabilities: { ...before.capabilities, ...theirs.capabilities } }));
          if (clash) throw new Error("Someone else just changed this. Their version is shown; yours was not saved.");
          item = (await send(theirs.revision)).item;
        }
        saved.current.set(id, slim(item));
      } catch (e) {
        setNotice(message(e));
        throw e;
      } finally {
        pending.current.set(id, (pending.current.get(id) ?? []).filter((p) => p !== fields));
        publish();
      }
    };
    const next = (queue.current.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
    queue.current.set(id, next);
    // Callers that only fire and forget have the notice; those that wait can still tell it failed.
    next.catch(() => {});
    return next;
  }, [publish]);

  const add = useCallback(async (projectId: string, fields: TaskFields & { title: string }) => {
    const { item } = await api<{ item: Task }>(`/projects/${projectId}/tasks`, "POST", fields);
    saved.current.set(item.id, slim(item));
    publish();
    return item;
  }, [publish]);
  const drop = useCallback((id: string) => { saved.current.delete(id); publish(); }, [publish]);

  return { rows, error, notice, setNotice, reload, change, add, drop };
}
export type TaskStore = ReturnType<typeof useTasks>;

export type Milestone = { id: string; title: string; description?: string; dueDate: string; status: string; revision: number; archived?: boolean; capabilities?: Record<string, boolean> };
export type ProjectContext = { project: Project; people: Person[]; members: Person[]; milestones: Milestone[]; closed: boolean };
export const contextOf = (project: Project, people: Person[], milestones: Milestone[]): ProjectContext => ({
  project, people, milestones, closed: ["archived", "completed"].includes(project.status),
  members: people.filter((p) => project.memberships.some((m: Membership) => m.userId === p.id && m.role !== "viewer")),
});
/** What the task panel needs to know about a task's project. Kept while the page is open. */
export function useProjectContext(projectId: string | undefined, given?: ProjectContext) {
  const [known, setKnown] = useState<Record<string, ProjectContext>>({});
  const [failed, setFailed] = useState("");
  const has = !!given || !projectId || !!known[projectId];
  useEffect(() => {
    if (has || !projectId) return;
    let current = true;
    setFailed("");
    api<{ item: Project; people: Person[] }>(`/projects/${projectId}`)
      .then(async ({ item, people }) => contextOf(item, people, item.capabilities.milestonesRead ? await all<Milestone>(`/projects/${projectId}/milestones`) : []))
      .then((context) => { if (current) setKnown((k) => ({ ...k, [projectId]: context })); })
      .catch((e) => { if (current) setFailed(message(e)); });
    return () => { current = false; };
  }, [has, projectId]);
  return { context: given ?? (projectId ? known[projectId] : undefined), failed };
}

export type Reviewer = Person & { manager?: boolean };
export const reviewersFor = async (projectId: string, assigneeId: string) =>
  (await api<{ items: Reviewer[] }>(`/projects/${projectId}/task-reviewers${assigneeId ? `?assigneeId=${assigneeId}` : ""}`)).items;
/** Giving work to someone else also clears a reviewer who may not review that person, rather than failing to save. */
export async function assignTo(store: TaskStore, task: Task, assigneeId: string) {
  const keep = !task.reviewerId || (assigneeId !== task.reviewerId && (await reviewersFor(task.projectId, assigneeId).catch(() => [])).some((r) => r.id === task.reviewerId));
  return store.change(task.id, { assigneeId, ...(keep ? {} : { reviewerId: "" }) });
}
