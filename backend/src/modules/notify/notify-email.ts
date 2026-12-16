import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { getMailProvider } from "../../lib/mail/provider.js";
import { registerTick } from "../../lib/scheduler.js";
import { AdminUser } from "../auth/admin.model.js";
import { JobApplication } from "../careers/application.model.js";
import { Notification } from "./notification.model.js";
import { visibleTo } from "./notification.routes.js";
import { asPerson } from "./notify.js";

/** Long enough that someone already in Maple reads it there and gets no email at all. */
export const EMAIL_AFTER_MS = 5 * 60_000;
const KEEP_DAYS = 90;
const safe = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One email for each person, with everything still unread. Claimed before sending, so a restart can miss one but never repeat it. */
export async function sendNoticeEmails(now = new Date()) {
  const due = { email: "queued", readAt: null, at: { $lte: new Date(now.getTime() - EMAIL_AFTER_MS) } } as const;
  await Notification.updateMany({ email: "queued", readAt: { $ne: null } }, { $set: { email: "none" } });
  for (const userId of await Notification.distinct("userId", due)) {
    const person = await AdminUser.findById(userId).select("name email role active setupPending notificationEmail");
    const rows = await Notification.find({ ...due, userId }).sort({ at: 1 }).limit(20);
    const ids = rows.map((r) => r._id);
    const open = person && person.active !== false && !person.setupPending && person.notificationEmail !== false ? await visibleTo(asPerson(person), rows) : [];
    if (!person || !open.length) { await Notification.updateMany({ _id: { $in: ids } }, { $set: { email: "none" } }); continue; }
    await Notification.updateMany({ _id: { $in: ids }, email: "queued" }, { $set: { email: "sending" } });
    const site = new URL(env.PUBLIC_BASE_URL).origin, foot = "You get these about your own work in Maple. To stop them, open the bell in Maple and turn off emails.";
    const subject = (open.length === 1 ? open[0]!.title : `${open.length} things need you in Maple`).replace(/[\r\n]+/g, " ");
    try {
      await getMailProvider().send({
        to: person.email,
        from: { name: env.MAIL_FROM_NAME, email: env.MAIL_FROM_EMAIL ?? "" },
        subject,
        text: [`Hello ${person.name},`, "", ...open.map((n) => `${n.title}\n${site}${n.href}\n`), foot].join("\n"),
        html: `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.6;color:#28211c;max-width:560px"><p>Hello ${safe(person.name)},</p>${open.map((n) => `<p style="margin:18px 0"><a href="${safe(site + n.href)}" style="color:#842b40;font-weight:600">${safe(n.title)}</a>${n.body && n.area !== "applications" ? `<br><span style="color:#686068">${safe(n.body)}</span>` : ""}</p>`).join("")}<p style="margin-top:28px;font-size:14px;color:#686068">${foot}</p></div>`,
      });
      await Notification.updateMany({ _id: { $in: ids }, email: "sending" }, { $set: { email: "sent" } });
    } catch (err) {
      logger.error({ err }, "notify: email failed");
      await Notification.updateMany({ _id: { $in: ids }, email: "sending" }, { $set: { email: "failed" } });
    }
  }
}

let ready = false;
registerTick("staff-notices", async (now) => {
  // Production does not build indexes when it starts, so the ones these lists rely on are made here, once.
  if (!ready) { await Notification.createIndexes(); await JobApplication.createIndexes(); ready = true; }
  if (env.mailLive && env.MAIL_FROM_EMAIL) await sendNoticeEmails(now);
  await Notification.deleteMany({ at: { $lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } });
});
