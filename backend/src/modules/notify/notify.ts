import type { PolicyRequest } from "../access/policy.js";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { AdminUser } from "../auth/admin.model.js";
import { can } from "../access/policy.js";
import { Notification, type INotification, type NoticeKind } from "./notification.model.js";

export type Notice = Pick<INotification, "kind" | "area" | "about" | "title" | "href"> & Partial<Pick<INotification, "projectId" | "body">> & {
  /** How the line reads once several have gathered while unread. */
  many?: (count: number) => string;
};
/** Worth an email if it is still unread a few minutes later. Comments and approvals wait in the bell. */
const EMAILED: ReadonlySet<NoticeKind> = new Set(["assigned", "review", "returned", "blocked", "application"]);

/** A working mail key is not enough: sending these to staff is switched on by itself. */
export const noticeEmailsOn = () => env.mailLive && !!env.MAIL_FROM_EMAIL && env.STAFF_NOTICE_EMAILS === "true";

/**
 * Tells people, never the one who did it. Saving the work always comes first: a notice that cannot be written is logged
 * and the work stands.
 */
export async function notify(userIds: (string | null | undefined)[], actor: { id: string; name?: string } | null, notice: Notice) {
  try {
    const ids = [...new Set(userIds)].filter((id): id is string => !!id && /^[a-f0-9]{24}$/i.test(id) && id !== actor?.id);
    if (!ids.length) return;
    const people = await AdminUser.find({ _id: { $in: ids }, active: { $ne: false }, setupPending: { $ne: true } }).select("notificationEmail");
    const { many, ...fields } = notice;
    const now = new Date();
    for (const person of people) {
      const key = { userId: person.id as string, kind: notice.kind, about: notice.about, readAt: null };
      const email = noticeEmailsOn() && EMAILED.has(notice.kind) && person.notificationEmail !== false ? "queued" : "none";
      const set = { ...fields, projectId: notice.projectId ?? "", body: (notice.body ?? "").replace(/\s+/g, " ").slice(0, 240), title: notice.title.slice(0, 300), actorId: actor?.id ?? "", actorName: actor?.name ?? "", at: now, email };
      const held = await Notification.findOneAndUpdate(key, { $set: set, $inc: { count: 1 } }, { new: true });
      if (!held) await Notification.create({ ...set, userId: person.id, count: 1, readAt: null });
      else if (many) await Notification.updateOne({ _id: held._id }, { $set: { title: many(held.count).slice(0, 300) } });
    }
  } catch (err) {
    logger.error({ err, kind: notice.kind }, "notify: could not save");
  }
}

/** Clears notices that no longer ask anything of anyone, such as a review already decided by somebody else. */
export async function settle(about: string, kinds: NoticeKind[], userId?: string) {
  try {
    await Notification.updateMany({ about, kind: { $in: kinds }, readAt: null, ...(userId ? { userId } : {}) }, { $set: { readAt: new Date(), email: "none" } });
  } catch (err) {
    logger.error({ err }, "notify: could not settle");
  }
}

export const actorOf = async (req: PolicyRequest) => ({ id: req.admin!.id, name: (await AdminUser.findById(req.admin!.id).select("name"))?.name ?? "" });
export const asPerson = (u: { _id: unknown; email: string; role: string }): PolicyRequest => ({ admin: { id: String(u._id), email: u.email, role: u.role } });
/** Active people who hold a permission, for work that belongs to whoever may do it. */
export async function peopleWho(resource: string, action: string, projectId?: string, among?: string[]) {
  const people = await AdminUser.find({ active: { $ne: false }, setupPending: { $ne: true }, ...(among ? { _id: { $in: among } } : {}) }).select("email role");
  const allowed = await Promise.all(people.map((u) => can(asPerson(u), resource, action, projectId ? { projectId } : {})));
  return people.filter((_, i) => allowed[i]).map((u) => u.id as string);
}
