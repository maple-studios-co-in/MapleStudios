import type { PolicyRequest } from "../access/policy.js";
import { logger } from "../../lib/logger.js";
import { AdminUser } from "../auth/admin.model.js";
import { can } from "../access/policy.js";
import { managerEmails } from "../team/reporting.js";
import { actorOf, asPerson, notify, settle } from "./notify.js";

type TaskState = { _id: unknown; projectId: string; title: string; status: string; assigneeId?: string | null; reviewerId?: string | null; blockedReason?: string | null; contentItemId?: string | null; history?: { actor?: string | null; comment?: string | null }[] };
type Project = { title: string; memberships: readonly { userId: string; role: string }[] };
const accounts = async (emails: string[]) => {
  const found = new Map((await AdminUser.find({ email: { $in: emails } }).select("email")).map((u) => [u.email, u.id as string]));
  return emails.map((e) => found.get(e)).filter((id): id is string => !!id);
};

/**
 * Who hears about a change to a task. `before` is null for a new one. A task that follows a content piece is left to the
 * content piece, which tells its own people.
 */
export async function taskNotices(req: PolicyRequest, project: Project, before: TaskState | null, task: TaskState, comment: string | undefined, reviewers: () => Promise<{ id: string }[]>) {
  if (task.contentItemId) return;
  try {
    const actor = await actorOf(req), who = actor.name || "Someone", taskId = String(task._id), about = `task:${taskId}`;
    const base = { area: "tasks" as const, projectId: task.projectId, about, href: `/admin/projects/${task.projectId}?tab=work-board&task=${taskId}` };
    const moved = before?.status !== task.status, assigned = (before?.assigneeId || "") !== (task.assigneeId || "");
    const told = new Set<string>();
    const tell = async (ids: (string | null | undefined)[], notice: Omit<Parameters<typeof notify>[2], keyof typeof base>) => {
      const fresh = ids.filter((id): id is string => !!id && !told.has(id));
      fresh.forEach((id) => told.add(id));
      await notify(fresh, actor, { ...base, ...notice });
    };
    const managers = async () => accounts(await managerEmails(task.assigneeId));

    if (assigned) {
      if (before?.assigneeId) await settle(about, ["assigned", "returned"], before.assigneeId);
      if (task.status !== "done") await tell([task.assigneeId], { kind: "assigned", title: `${who} gave you “${task.title}”`, body: project.title });
    }
    if (before?.status === "in-review" && moved) {
      await settle(about, ["review"]);
      if (task.status === "done") await tell([task.assigneeId], { kind: "approved", title: `${who} approved “${task.title}”`, body: project.title });
      else if (comment) await tell([task.assigneeId], { kind: "returned", title: `${who} asked for changes on “${task.title}”`, body: comment });
    }
    if (task.status === "in-review" && (moved || (before?.reviewerId || "") !== (task.reviewerId || ""))) {
      if (!moved && before?.reviewerId) await settle(about, ["review"], before.reviewerId);
      // The chosen reviewer; or the nearest manager who may decide; or, so that work never waits unseen, anyone who may.
      let ids = task.reviewerId ? [task.reviewerId] : [];
      if (!ids.length) {
        const able = (await reviewers()).map((r) => r.id).filter((id) => id !== task.assigneeId);
        const nearest = (await managers()).find((id) => able.includes(id));
        ids = nearest ? [nearest] : able;
      }
      await tell(ids, { kind: "review", title: `“${task.title}” is ready for your review`, body: `${who} · ${project.title}` });
    }
    if (before?.status === "blocked" && moved) await settle(about, ["blocked"]);
    if (moved && task.status === "blocked") {
      const nearest = (await managers())[0];
      const ids = nearest ? [nearest] : project.memberships.filter((m) => m.role === "lead").map((m) => m.userId);
      await tell(await readers(ids, task), { kind: "blocked", title: `“${task.title}” is blocked`, body: task.blockedReason ?? "" });
    }
    if (comment) {
      // The people on the task, and those who have joined its conversation, if they can still open it.
      const spoke = await accounts([...new Set((before?.history ?? []).filter((h) => h.comment && h.actor).map((h) => h.actor!))]);
      await tell(await readers([task.assigneeId, task.reviewerId, ...spoke], task), {
        kind: "comment", title: `${who} commented on “${task.title}”`, body: comment, many: (n) => `${n} new comments on “${task.title}”`,
      });
    }
  } catch (err) {
    logger.error({ err, task: String(task._id) }, "notify: task");
  }
}

async function readers(ids: (string | null | undefined)[], task: TaskState) {
  const people = await AdminUser.find({ _id: { $in: [...new Set(ids.filter(Boolean))] } }).select("email role");
  const ok = await Promise.all(people.map((u) => can(asPerson(u), "tasks", "read", { projectId: task.projectId, ownerId: [task.assigneeId, task.reviewerId].includes(u.id) ? u.id : undefined })));
  return people.filter((_, i) => ok[i]).map((u) => u.id as string);
}
