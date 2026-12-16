/** What the task screens know about a task, and the rules they share. The server decides every change; these only avoid offering one it would refuse. */
export type TaskStatus = "backlog" | "ready" | "in-progress" | "in-review" | "done" | "blocked";
export type Priority = "low" | "normal" | "high" | "urgent";
export type Rights = { update: boolean; assign: boolean; review: boolean };
export type Task = {
  id: string; projectId: string; title: string; status: TaskStatus; priority: Priority; dueDate: string; assigneeId: string; reviewerId: string;
  milestoneId: string; blockedReason: string; contentItemId?: string; revision: number; archived?: boolean; updatedAt?: string; comments: number; capabilities: Rights;
};
export type Person = { id: string; name: string };
export type GroupBy = "status" | "assignee" | "priority" | "due" | "milestone" | "project";

export const statuses: { id: TaskStatus; label: string }[] = [
  { id: "backlog", label: "Backlog" }, { id: "ready", label: "Ready" }, { id: "in-progress", label: "In progress" },
  { id: "blocked", label: "Blocked" }, { id: "in-review", label: "In review" }, { id: "done", label: "Done" },
];
export const priorities: { id: Priority; label: string }[] = [
  { id: "urgent", label: "Urgent" }, { id: "high", label: "High" }, { id: "normal", label: "Normal" }, { id: "low", label: "Low" },
];
export const statusLabel = (id: string) => statuses.find((s) => s.id === id)?.label ?? id;
/** Columns a new task may start in. */
export const startable = (status: string): status is "backlog" | "ready" | "in-progress" => ["backlog", "ready", "in-progress"].includes(status);

/**
 * Whether this person may move a task, and what the move needs first: a reason for a block, or a comment when work is
 * sent back. Work reaches Done only from review, by someone who may review it.
 */
export type Move = "no" | "yes" | "reason" | "comment";
export function moveTo(task: Task, to: TaskStatus, closed = false): Move {
  if (to === task.status || closed || task.archived || task.contentItemId) return "no";
  const { update, review } = task.capabilities;
  if (to === "done") return task.status === "in-review" && review ? "yes" : "no";
  if (task.status === "in-review" && to === "in-progress" && review) return "comment";
  if (task.status === "done" && !review) return "no";
  if (!update) return "no";
  return to === "blocked" ? "reason" : "yes";
}

/** The one thing that usually happens next, so nobody has to know the workflow. */
export function nextStep(task: Task, closed = false): { to: TaskStatus; label: string } | null {
  const step = ({ backlog: ["in-progress", "Start work"], ready: ["in-progress", "Start work"], "in-progress": ["in-review", "Send for review"], blocked: ["in-progress", "Unblock and continue"], "in-review": ["done", "Approve"], done: ["in-progress", "Reopen"] } as const)[task.status];
  return moveTo(task, step[0], closed) === "no" ? null : { to: step[0], label: step[1] };
}

const DAY = 86_400_000;
const utc = (date: string) => Date.parse(date + "T00:00:00Z");
export const addDays = (date: string, days: number) => new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
export function dueLabel(date: string, today: string): string {
  if (!date) return "";
  const days = Math.round((utc(date) - utc(today)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) return new Date(utc(date)).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
  return new Date(utc(date)).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: "UTC" });
}
export const isOverdue = (task: Pick<Task, "dueDate" | "status">, today: string) => !!task.dueDate && task.dueDate < today && task.status !== "done";
/** Quick choices for a due date: the coming days people actually name. */
export function dueChoices(today: string): { date: string; label: string; hint: string }[] {
  const day = new Date(utc(today)).getUTCDay();
  const rows = [{ date: today, label: "Today" }, { date: addDays(today, 1), label: "Tomorrow" }];
  // Saturday is a working day at Maple, so the week ends there.
  if (day > 0 && day < 5) rows.push({ date: addDays(today, 6 - day), label: "End of this week" });
  rows.push({ date: addDays(today, (8 - day) % 7 || 7), label: "Next Monday" });
  return rows.filter((row, i) => rows.findIndex((r) => r.date === row.date) === i).map((row) => ({ ...row, hint: new Date(utc(row.date)).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) }));
}

const rank = (p: string) => Math.max(0, priorities.findIndex((x) => x.id === p));
/** Soonest first, then most urgent. Undated work follows dated work. */
export const byUrgency = (a: Task, b: Task) =>
  (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || rank(a.priority) - rank(b.priority) || a.title.localeCompare(b.title);

export type DueBucket = "overdue" | "today" | "week" | "later" | "none" | "done";
const dueBuckets: Record<DueBucket, string> = { overdue: "Overdue", today: "Today", week: "Next 7 days", later: "Later", none: "No date", done: "Done" };
export function dueBucket(task: Task, today: string): DueBucket {
  if (task.status === "done") return "done";
  if (!task.dueDate) return "none";
  if (task.dueDate < today) return "overdue";
  if (task.dueDate === today) return "today";
  return task.dueDate <= addDays(today, 7) ? "week" : "later";
}

export type Group = { key: string; label: string; tasks: Task[] };
export function groupTasks(tasks: Task[], by: GroupBy, today: string, names: { people: Person[]; milestones?: { id: string; title: string }[]; projects?: { id: string; title: string }[] }): Group[] {
  const fixed: Record<string, { key: string; label: string }[]> = {
    status: statuses.map((s) => ({ key: s.id, label: s.label })),
    priority: priorities.map((p) => ({ key: p.id, label: p.label })),
    due: (Object.keys(dueBuckets) as DueBucket[]).map((key) => ({ key, label: dueBuckets[key] })),
  };
  const keyOf = (t: Task) => (by === "status" ? t.status : by === "priority" ? t.priority : by === "due" ? dueBucket(t, today) : by === "assignee" ? t.assigneeId || "" : by === "milestone" ? t.milestoneId || "" : t.projectId);
  const found = new Map<string, Task[]>();
  for (const t of [...tasks].sort(byUrgency)) found.set(keyOf(t), [...(found.get(keyOf(t)) ?? []), t]);
  if (fixed[by]) return fixed[by].map((g) => ({ ...g, tasks: found.get(g.key) ?? [] }));
  const list = by === "assignee" ? names.people.map((p) => ({ id: p.id, title: p.name })) : by === "milestone" ? names.milestones ?? [] : names.projects ?? [];
  const missing = by === "assignee" ? "Former teammate" : by === "milestone" ? "Another milestone" : "Another project";
  return [...found].map(([key, rows]) => ({ key, label: key ? list.find((x) => x.id === key)?.title ?? missing : by === "assignee" ? "Unassigned" : "No milestone", tasks: rows }))
    .sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || a.label.localeCompare(b.label));
}

export type Filters = { q: string; people: string[]; priority: string; milestone: string; project: string; archived: boolean };
export const noFilters: Filters = { q: "", people: [], priority: "", milestone: "", project: "", archived: false };
export const filterTasks = (tasks: Task[], f: Filters) => tasks.filter((t) =>
  (f.archived || !t.archived) && (!f.people.length || f.people.includes(t.assigneeId || "")) && (!f.priority || t.priority === f.priority) &&
  (!f.milestone || t.milestoneId === f.milestone) && (!f.project || t.projectId === f.project) && (!f.q.trim() || t.title.toLowerCase().includes(f.q.trim().toLowerCase())));
