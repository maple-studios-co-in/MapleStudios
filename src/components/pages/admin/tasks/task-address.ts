import type { Filters, GroupBy, Priority, Task } from "./task-logic";

/** What the Tasks page is showing. It lives in the address, so a reload, Back or a return from Content lands on the same work. */
export type Place = { view: "mine" | "everyone"; layout?: "board" | "list"; by?: GroupBy; filters: Filters; task?: string };

const layouts = ["board", "list"], groupings = ["status", "assignee", "priority", "due", "milestone", "project"], priorities = ["urgent", "high", "normal", "low"];
const isId = (v: string) => /^[a-f\d]{24}$/i.test(v);
const one = <T extends string>(v: string | null, allowed: string[]) => (v && allowed.includes(v) ? (v as T) : undefined);
const id = (v: string | null) => (v && isId(v) ? v.toLowerCase() : "");

/** Anything the address should not hold is ignored rather than trusted. */
export function readPlace(params: URLSearchParams): Place {
  const people = (params.get("people") ?? "").split(",").filter((p) => p === "none" || isId(p)).map((p) => (p === "none" ? "" : p.toLowerCase()));
  return {
    view: params.get("view") === "everyone" ? "everyone" : "mine", layout: one(params.get("layout"), layouts), by: one(params.get("by"), groupings), task: id(params.get("task")) || undefined,
    filters: { q: (params.get("q") ?? "").slice(0, 200), people: [...new Set(people)], priority: one<Priority>(params.get("priority"), priorities) ?? "", milestone: "", project: id(params.get("project")), archived: params.get("archived") === "1" },
  };
}

export function tasksPath({ view, layout, by, filters: f, task }: Place): string {
  const query = new URLSearchParams();
  if (view === "everyone") {
    query.set("view", view);
    if (layout) query.set("layout", layout);
    if (by) query.set("by", by);
    if (f.q.trim()) query.set("q", f.q);
    if (f.people.length) query.set("people", f.people.map((p) => p || "none").join(","));
    if (f.priority) query.set("priority", f.priority);
    if (f.project) query.set("project", f.project);
    if (f.archived) query.set("archived", "1");
  }
  if (task) query.set("task", task);
  return "/admin/tasks" + (query.size ? "?" + query : "");
}

type Linked = Pick<Task, "projectId" | "contentItemId">;
/** The content piece a task follows, and the way back to the list it was opened from. */
export function contentPath(task: Linked, returnTo?: string): string {
  const query = new URLSearchParams({ view: "production", project: task.projectId, item: task.contentItemId ?? "" });
  if (returnTo) query.set("returnTo", returnTo);
  return "/admin/content?" + query;
}

/** Content writes its own address into a task's link and description. The Open in Content button already goes there. */
export function isContentLink(value: string, task: Linked): boolean {
  if (!task.contentItemId || !/^(https?:\/\/|\/)\S+$/i.test(value.trim())) return false;
  try {
    const url = new URL(value.trim(), "https://maplestudios.ai");
    return url.pathname === "/admin/content" && url.searchParams.get("item") === task.contentItemId;
  } catch { return false; }
}
export const withoutContentLink = (text: string, task: Linked) => text.split("\n").filter((line) => !isContentLink(line, task)).join("\n").trimEnd();
