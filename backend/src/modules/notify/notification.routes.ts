import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/AppError.js";
import { authenticate } from "../../middleware/auth.js";
import { can, canAny, type PolicyRequest } from "../access/policy.js";
import { AdminUser } from "../auth/admin.model.js";
import { Notification, type NotificationDoc } from "./notification.model.js";

/** Only notices about things this person can still open. Losing a project takes its notices away with it. */
export async function visibleTo(req: PolicyRequest, rows: NotificationDoc[]) {
  const known = new Map<string, Promise<boolean>>();
  const opens = (n: NotificationDoc) => {
    const key = n.area + "/" + n.projectId;
    if (!known.has(key)) known.set(key, n.area === "applications" ? can(req, "applications", "read") : n.projectId ? (async () => await can(req, "projects", "read", { projectId: n.projectId }) && await can(req, n.area, "read", { projectId: n.projectId, ownerId: req.admin!.id }))() : canAny(req, n.area, "read"));
    return known.get(key)!;
  };
  const open = await Promise.all(rows.map(opens));
  return rows.filter((_, i) => open[i]);
}

export const notificationRoutes = Router();
notificationRoutes.use("/notifications", authenticate, (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next(req.admin?.legacy ? AppError.forbidden("Use your individual account.") : undefined);
});
const mailReady = () => env.mailLive && !!env.MAIL_FROM_EMAIL;

notificationRoutes.get("/notifications", async (req, res) => {
  const userId = req.admin!.id;
  const [unread, read, me] = await Promise.all([
    Notification.find({ userId, readAt: null }).sort({ at: -1 }).limit(100),
    Notification.find({ userId, readAt: { $ne: null } }).sort({ at: -1 }).limit(40),
    AdminUser.findById(userId).select("notificationEmail"),
  ]);
  const open = await visibleTo(req, [...unread, ...read]);
  const items = open.sort((a, b) => b.at.getTime() - a.at.getTime()).map((n) => ({
    id: n.id as string, kind: n.kind, about: n.about, title: n.title, body: n.body, href: n.href, actor: n.actorId ? { id: n.actorId, name: n.actorName } : null, at: n.at, unread: !n.readAt,
  }));
  res.json({ items, unread: items.filter((n) => n.unread).length, email: { available: mailReady(), on: me?.notificationEmail !== false } });
});

/** By id, by what they are about (opening a task reads its notices), or everything up to a moment, so nothing newer is missed. */
const readInput = z.union([
  z.object({ ids: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(200) }).strict(),
  z.object({ about: z.string().min(1).max(120) }).strict(),
  z.object({ until: z.string().datetime() }).strict(),
]);
notificationRoutes.post("/notifications/read", async (req, res) => {
  const input = readInput.parse(req.body);
  const which = "ids" in input ? { _id: { $in: input.ids } } : "about" in input ? { about: input.about } : { at: { $lte: new Date(input.until) } };
  await Notification.updateMany({ ...which, userId: req.admin!.id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
});
notificationRoutes.patch("/notifications/settings", async (req, res) => {
  const { email } = z.object({ email: z.boolean() }).strict().parse(req.body);
  await AdminUser.updateOne({ _id: req.admin!.id }, { $set: { notificationEmail: email } });
  res.json({ email: { available: mailReady(), on: email } });
});
