import { afterEach, beforeEach, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import { setMailProvider, type MailMessage } from "../lib/mail/provider.js";
import { signAccessToken } from "../middleware/auth.js";
import { AccessRole } from "../modules/access/model.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Project } from "../modules/business/business.model.js";
import { Employee } from "../modules/team/team.model.js";
import { Notification } from "../modules/notify/notification.model.js";
import { EMAIL_AFTER_MS, sendNoticeEmails } from "../modules/notify/notify-email.js";

const app = createApp();
const id: Record<string, string> = {}, token: Record<string, string> = {};
let projectId = "", path = "";
const call = (who: string, method: "get" | "post" | "patch" | "put", url: string, body?: object) => {
  const r = request(app)[method]("/api/v1" + url).auth(token[who]!, { type: "bearer" });
  return body ? r.send(body) : r;
};
const bell = async (who: string) => (await call(who, "get", "/team/notifications").expect(200)).body;
const unread = async (who: string) => (await bell(who)).items.filter((n: { unread: boolean }) => n.unread).map((n: { kind: string; title: string }) => `${n.kind}: ${n.title}`);
const create = async (who: string, body: object) => (await call(who, "post", path, body).expect(201)).body.item as { id: string; revision: number };
const change = (who: string, t: string, revision: number, body: object) => call(who, "patch", `${path}/${t}`, { revision, ...body });

beforeEach(async () => {
  const read: [string, string, string][] = [["projects", "read", "project"], ["tasks", "read", "project"]];
  const sets: Record<string, [string, string, string][]> = {
    lead: [...read, ["tasks", "create", "project"], ["tasks", "update", "project"], ["tasks", "assign", "project"], ["tasks", "review", "project"]],
    maker: [...read, ["tasks", "update", "own"]], other: read,
    content: [["projects", "read", "project"], ["content", "read", "project"], ["content", "update", "project"], ["content", "create", "project"], ["content", "assign", "project"], ["content", "submit", "project"], ["content", "review", "project"]],
    writer: [["projects", "read", "project"], ["content", "read", "project"], ["content", "update", "own"], ["content", "submit", "own"]],
  };
  for (const name of ["owner", ...Object.keys(sets)]) {
    const role = sets[name] && await AccessRole.create({ name, grants: sets[name]!.map(([resource, action, scope]) => ({ resource, action, scope })) });
    const u = await AdminUser.create({ name, email: name + "@example.test", passwordHash: "unused", role: name === "owner" ? "owner" : "member", accessVersion: 1, accessRoles: role ? [{ roleId: role.id, projectIds: null }] : [] });
    id[name] = u.id;
    token[name] = signAccessToken({ sub: u.id, email: u.email, role: u.role, ver: 0 });
  }
  const lead = await Employee.create({ name: "lead", email: "lead@example.test", status: "active" });
  for (const name of ["maker", "other", "content", "writer"]) await Employee.create({ name, email: name + "@example.test", status: "active", managerId: name === "maker" ? lead.id : "" });
  projectId = (await Project.create({ title: "App", kind: "internal", status: "active", memberships: Object.keys(sets).map((n) => ({ userId: id[n], role: n === "lead" ? "lead" : "contributor" })) })).id;
  path = `/business/projects/${projectId}/tasks`;
});
afterEach(() => { setMailProvider(null); vi.restoreAllMocks(); });

it("tells the person given a task, and never the person who did it", async () => {
  await create("lead", { title: "Build", assigneeId: id.maker });
  expect(await unread("maker")).toEqual(["assigned: lead gave you “Build”"]);
  await create("lead", { title: "Mine", assigneeId: id.lead });
  expect(await unread("lead")).toEqual([]);
  expect(await unread("other")).toEqual([]);
});

it("moves with a task that is given to someone else", async () => {
  const t = await create("lead", { title: "Build", assigneeId: id.maker });
  await change("lead", t.id, 0, { assigneeId: id.other }).expect(200);
  expect(await unread("maker")).toEqual([]);
  expect(await unread("other")).toEqual(["assigned: lead gave you “Build”"]);
});

it("asks the nearest manager when no reviewer was chosen, and the chosen one when there is", async () => {
  const t = await create("lead", { title: "Build", assigneeId: id.maker });
  await change("maker", t.id, 0, { status: "in-review" }).expect(200);
  expect(await unread("lead")).toEqual(["review: “Build” is ready for your review"]);
  expect(await unread("owner")).toEqual([]);
  const s = await create("lead", { title: "Named", assigneeId: id.other, reviewerId: id.lead });
  await change("lead", s.id, 0, { status: "in-review" }).expect(200);
  expect(await unread("other")).toEqual(["assigned: lead gave you “Named”"]);
});

it("falls back to whoever may review, so work without a manager never waits unseen", async () => {
  const t = await create("lead", { title: "Orphan", assigneeId: id.other });
  await Project.updateOne({ _id: projectId }, { $push: { memberships: { userId: id.owner, role: "contributor" } } });
  await change("lead", t.id, 0, { status: "in-review" }).expect(200);
  expect(await unread("owner")).toEqual(["review: “Orphan” is ready for your review"]);
});

it("returns a decision to the maker and clears the review for everyone", async () => {
  const t = await create("lead", { title: "Build", assigneeId: id.maker });
  await change("maker", t.id, 0, { status: "in-review" }).expect(200);
  await change("owner", t.id, 1, { status: "in-progress", comment: "Add a test" }).expect(200);
  expect(await unread("lead")).toEqual([]);
  const notice = (await bell("maker")).items.find((n: { kind: string }) => n.kind === "returned");
  expect(notice).toMatchObject({ title: "owner asked for changes on “Build”", body: "Add a test", unread: true, href: `/admin/projects/${projectId}?tab=work-board&task=${t.id}` });
  expect((await unread("maker")).filter((n: string) => n.startsWith("comment"))).toEqual([]);
  await change("maker", t.id, 2, { status: "in-review" }).expect(200);
  await change("lead", t.id, 3, { status: "done" }).expect(200);
  expect(await unread("maker")).toContain("approved: lead approved “Build”");
});

it("gathers comments into one line for the people on the task and those who have spoken", async () => {
  const t = await create("lead", { title: "Build", assigneeId: id.maker });
  await change("lead", t.id, 0, { comment: "First" }).expect(200);
  await change("lead", t.id, 1, { comment: "Second" }).expect(200);
  expect(await unread("maker")).toContain("comment: 2 new comments on “Build”");
  await change("maker", t.id, 2, { comment: "Reply" }).expect(200);
  expect(await unread("lead")).toEqual(["comment: maker commented on “Build”"]);
  expect(await unread("other")).toEqual([]);
});

it("tells the manager what is blocked and why, and clears it when work goes on", async () => {
  const t = await create("lead", { title: "Build", assigneeId: id.maker });
  await change("maker", t.id, 0, { status: "blocked", blockedReason: "No account yet" }).expect(200);
  expect((await bell("lead")).items[0]).toMatchObject({ kind: "blocked", title: "“Build” is blocked", body: "No account yet" });
  await change("maker", t.id, 1, { status: "in-progress" }).expect(200);
  expect(await unread("lead")).toEqual([]);
});

it("hides notices about a project someone has left, and from anyone else", async () => {
  const t = await create("lead", { title: "Secret", assigneeId: id.maker });
  const own = (await bell("maker")).items[0].id;
  await call("other", "post", "/team/notifications/read", { ids: [own] }).expect(200);
  expect((await bell("maker")).unread).toBe(1);
  await Project.updateOne({ _id: projectId }, { $pull: { memberships: { userId: id.maker } } });
  expect(await bell("maker")).toMatchObject({ items: [], unread: 0 });
  expect((await request(app).get("/api/v1/team/notifications")).status).toBe(401);
  expect(t.id).toBeTruthy();
});

it("marks as read by what was opened, or up to a moment", async () => {
  const t = await create("lead", { title: "A", assigneeId: id.maker });
  await create("lead", { title: "B", assigneeId: id.maker });
  await call("maker", "post", "/team/notifications/read", { about: "task:" + t.id }).expect(200);
  expect(await unread("maker")).toEqual(["assigned: lead gave you “B”"]);
  const until = new Date().toISOString();
  await new Promise((r) => setTimeout(r, 5));
  await create("lead", { title: "C", assigneeId: id.maker });
  await call("maker", "post", "/team/notifications/read", { until }).expect(200);
  expect(await unread("maker")).toEqual(["assigned: lead gave you “C”"]);
  expect((await call("maker", "post", "/team/notifications/read", {})).status).toBe(400);
});

it("follows a content piece to its maker and its reviewers, not to people on development tasks", async () => {
  const base = `/content/projects/${projectId}/items`;
  const item = (await call("content", "post", base, { title: "Launch post", channels: ["instagram"], ownerId: id.writer }).expect(201)).body.item;
  expect(await unread("writer")).toEqual(["assigned: content gave you “Launch post”"]);
  const sent = await call("writer", "post", `${base}/${item.id}/variants/instagram/submit`, { revision: 0, variantRevision: 0 });
  expect(sent.status, sent.text).toBe(200);
  expect(await unread("content")).toEqual(["review: “Launch post” is ready for your review"]);
  expect(await unread("lead")).toEqual([]);
  await call("content", "post", `${base}/${item.id}/variants/instagram/changes`, { revision: 1, variantRevision: 1, reason: "Shorter please" }).expect(200);
  expect((await bell("writer")).items[0]).toMatchObject({ kind: "returned", body: "Shorter please" });
});

it("tells only people who may see applications, without naming the applicant", async () => {
  const resume = Buffer.from("%PDF-1.7\nx\n%%EOF").toString("base64");
  const apply = () => request(app).post("/api/v1/careers/applications").send({ jobId: "j", jobSlug: "designer", jobTitle: "Designer", name: "Asha Private", email: "asha@example.test", phone: "9000000000", consent: true, resume });
  await apply().expect(201);
  expect(await unread("owner")).toEqual(["application: New application for Designer"]);
  await apply().expect(201);
  expect(await unread("owner")).toEqual(["application: 2 new applications for Designer"]);
  expect(await unread("lead")).toEqual([]);
  expect(JSON.stringify(await Notification.find())).not.toContain("Asha");
});

it("emails what is still unread after a while, once, and honours the person's choice", async () => {
  const sent: MailMessage[] = [];
  setMailProvider({ name: "resend", send: async (m) => { sent.push(m); return { id: "1" }; } });
  const later = () => new Date(Date.now() + EMAIL_AFTER_MS + 1000);
  // No key: nothing is queued, so nothing floods out on the day one is added.
  await create("lead", { title: "Before", assigneeId: id.maker });
  await sendNoticeEmails(later());
  expect(sent).toEqual([]);
  Object.assign(env, { mailLive: true, MAIL_FROM_EMAIL: "hello@example.test" });
  // A key on its own, added for something else, must not start these.
  await create("lead", { title: "Key only", assigneeId: id.maker });
  await sendNoticeEmails(later());
  expect(sent).toEqual([]);
  expect((await call("maker", "get", "/team/notifications")).body.email.available).toBe(false);
  Object.assign(env, { STAFF_NOTICE_EMAILS: "true" });
  try {
    await Notification.deleteMany({});
    const t = await create("lead", { title: "Fix <b>this</b>", assigneeId: id.maker });
    await create("lead", { title: "Second", assigneeId: id.maker });
    await create("lead", { title: "Quiet", assigneeId: id.other });
    await sendNoticeEmails();
    expect(sent).toEqual([]);
    await call("other", "patch", "/team/notifications/settings", { email: false }).expect(200);
    await sendNoticeEmails(later());
    await sendNoticeEmails(later());
    expect(sent.map((m) => [m.to, m.subject])).toEqual([["maker@example.test", "2 things need you in Maple"]]);
    expect(sent[0]!.html).not.toContain("<b>this</b>");
    expect(sent[0]!.text).toContain(`task=${t.id}`);
    await create("lead", { title: "Read first", assigneeId: id.maker });
    await call("maker", "post", "/team/notifications/read", { until: new Date(Date.now() + 1000).toISOString() }).expect(200);
    await sendNoticeEmails(later());
    expect(sent.length).toBe(1);
  } finally { Object.assign(env, { mailLive: false, MAIL_FROM_EMAIL: undefined, STAFF_NOTICE_EMAILS: "false" }); }
});

it("never lets a failed notice undo the work", async () => {
  vi.spyOn(Notification, "findOneAndUpdate").mockImplementation(() => { throw new Error("down"); });
  const t = await create("lead", { title: "Still saved", assigneeId: id.maker });
  expect(t.id).toBeTruthy();
});

it("reads posts handed over in one go as one line, and a later one on its own", async () => {
  const base = `/content/projects/${projectId}/items`, give = (title: string) => call("content", "post", base, { title, channels: ["instagram"], ownerId: id.writer }).expect(201);
  await give("First"); await give("Second"); await give("Third");
  expect(await unread("writer")).toEqual(["assigned: content gave you 3 posts"]);
  expect((await bell("writer")).items[0].href).toBe(`/admin/content?project=${projectId}&view=production`);
  // An older handover has been seen as its own piece of news and is left alone.
  await Notification.updateMany({ userId: id.writer }, { $set: { at: new Date(Date.now() - 11 * 60_000) } });
  await give("Fourth");
  expect((await unread("writer")).sort()).toEqual(["assigned: content gave you 3 posts", "assigned: content gave you “Fourth”"]);
});
