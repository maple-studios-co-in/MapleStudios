import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessAudit, AccessRole } from "../modules/access/model.js";
import { JobApplication } from "../modules/careers/application.model.js";
import { signAccessToken } from "../middleware/auth.js";

const app = createApp();
const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n%\xe2\xe3\n", "latin1"), Buffer.alloc(150_000, 65), Buffer.from("\n%%EOF\n")]);
const application = (over: object = {}) => ({
  jobId: "job1", jobSlug: "ui-ux-designer", jobTitle: "UI/UX Designer", name: "Asha Example", email: "Asha@Example.test",
  phone: "+91 90000 00000", portfolioUrl: "https://example.test/work", message: "Hello", consent: true, resume: pdf.toString("base64"), ...over,
});
const apply = (over: object = {}) => request(app).post("/api/v1/careers/applications").send(application(over));
const tokens: Record<string, string> = {};
const as = (who: string, method: "get" | "patch" | "delete", path = "") =>
  request(app)[method]("/api/v1/admin/applications" + path).auth(tokens[who]!, { type: "bearer" });

beforeEach(async () => {
  const roles: Record<string, string[]> = { reader: ["read"], hr: ["read", "update", "download", "delete"], none: [] };
  for (const name of ["owner", ...Object.keys(roles)]) {
    const role = roles[name]?.length ? await AccessRole.create({ name, grants: roles[name]!.map((action) => ({ resource: "applications", action, scope: "all" })) }) : null;
    const user = await AdminUser.create({ name, email: name + "@example.test", passwordHash: "unused", role: name === "owner" ? "owner" : "member", accessVersion: 1, accessRoles: role ? [{ roleId: role.id, projectIds: null }] : [] });
    tokens[name] = signAccessToken({ sub: user.id, email: user.email, role: user.role, ver: 0 });
  }
});

it("saves a public application with its resume and gives the applicant no record details", async () => {
  const sent = await apply();
  expect(sent.status, sent.text).toBe(201);
  expect(sent.body).toEqual({ ok: true });
  const list = await as("owner", "get").expect(200);
  expect(list.headers["cache-control"]).toContain("no-store");
  expect(list.body.items[0]).toMatchObject({ name: "Asha Example", email: "asha@example.test", jobTitle: "UI/UX Designer", status: "new", resumeBytes: pdf.length });
  expect(list.body.items[0]).not.toHaveProperty("resume");
  expect(list.body.jobs).toEqual([{ id: "job1", title: "UI/UX Designer", total: 1, fresh: 1 }]);
  const file = await as("owner", "get", `/${list.body.items[0].id}/resume`).buffer().parse((res, cb) => { const parts: Buffer[] = []; res.on("data", (c) => parts.push(c)); res.on("end", () => cb(null, Buffer.concat(parts))); });
  expect(file.status).toBe(200);
  expect(file.headers["content-disposition"]).toBe('attachment; filename="resume-asha-example.pdf"');
  expect(file.headers["x-content-type-options"]).toBe("nosniff");
  expect(pdf.equals(file.body)).toBe(true);
});

it("refuses files that are not a PDF, oversized files, missing consent and unsafe links", async () => {
  expect((await apply({ resume: Buffer.from("<script>alert(1)</script>").toString("base64") })).status).toBe(400);
  expect((await apply({ resume: Buffer.from("%PDF-1.7\ncut short").toString("base64") })).status).toBe(400);
  const large = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(5 * 1024 * 1024), Buffer.from("%%EOF")]);
  expect((await apply({ resume: large.toString("base64") })).status).toBe(413);
  expect((await apply({ consent: false })).status).toBe(400);
  expect((await apply({ portfolioUrl: "javascript:alert(1)" })).status).toBe(400);
  expect((await apply({ status: "hired" })).status).toBe(400);
  expect(await JobApplication.countDocuments()).toBe(0);
});

it("accepts a resume of exactly the largest size, every time", async () => {
  const largest = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(5 * 1024 * 1024 - 14, 65), Buffer.from("%%EOF")]);
  expect(largest.length).toBe(5 * 1024 * 1024);
  for (let i = 0; i < 5; i++) expect((await apply({ resume: largest.toString("base64") })).status).toBe(201);
});

it("keeps applications to people given access, with separate rights to change, download and delete", async () => {
  await apply().expect(201);
  const id = String((await JobApplication.findOne())!._id);
  expect((await request(app).get("/api/v1/admin/applications")).status).toBe(401);
  expect((await as("none", "get")).status).toBe(403);
  const read = await as("reader", "get").expect(200);
  expect(read.body.capabilities).toEqual({ update: false, download: false, delete: false });
  expect((await as("reader", "get", `/${id}/resume`)).status).toBe(403);
  expect((await as("reader", "patch", `/${id}`).send({ revision: 0, status: "hired" })).status).toBe(403);
  expect((await as("reader", "delete", `/${id}`)).status).toBe(403);
  expect((await as("hr", "get", `/${id}/resume`)).status).toBe(200);
});

it("records review decisions once, filters them, and deletes for good without keeping personal data", async () => {
  await apply().expect(201);
  await apply({ name: "Ravi (Test)", email: "ravi@example.test" }).expect(201);
  const id = String((await JobApplication.findOne({ email: "asha@example.test" }))!._id);
  const changed = await as("hr", "patch", `/${id}`).send({ revision: 0, status: "shortlisted", note: "Strong portfolio" }).expect(200);
  expect(changed.body.item).toMatchObject({ status: "shortlisted", revision: 1 });
  expect(changed.body.item.history[0]).toMatchObject({ by: "hr@example.test", status: "shortlisted", note: "Strong portfolio" });
  expect((await as("hr", "patch", `/${id}`).send({ revision: 0, status: "rejected" })).status).toBe(409);
  expect((await as("hr", "patch", `/${id}`).send({ revision: 1 })).status).toBe(400);
  expect((await as("hr", "get", "?status=shortlisted")).body.meta.total).toBe(1);
  expect((await as("hr", "get", "?q=ravi%20(")).body.items.map((i: { name: string }) => i.name)).toEqual(["Ravi (Test)"]);
  await as("hr", "delete", `/${id}`).expect(200);
  expect(await JobApplication.findById(id)).toBeNull();
  const audit = await AccessAudit.findOne({ operation: "applications.delete" });
  expect(audit?.target).toBe(id);
  expect(JSON.stringify(audit)).not.toContain("asha");
});

it("keeps the answers to a role's own questions with the application, and refuses any other shape", async () => {
  const answers = [{ question: "Where are you based?", answer: "Delhi" }, { question: "Why do you want this role?", answer: "I like\ntalking to people." }];
  await apply({ answers }).expect(201);
  await apply({ email: "plain@example.test" }).expect(201);
  const list = await as("owner", "get").expect(200);
  expect(list.body.items.map((i: { answers: unknown }) => i.answers)).toEqual([[], answers]);
  for (const bad of ["text", [{ question: "", answer: "x" }], [{ question: "Q", answer: "" }], [{ question: "Q", answer: "x".repeat(2001) }], [{ question: "Q", answer: "A", extra: 1 }], Array.from({ length: 26 }, () => answers[0])])
    expect((await apply({ answers: bad })).status).toBe(400);
  // Applications saved before roles had questions hold no answers at all.
  await JobApplication.collection.updateMany({}, { $unset: { answers: 1 } });
  expect((await as("owner", "get").expect(200)).body.items.map((i: { answers: unknown }) => i.answers)).toEqual([[], []]);
});
