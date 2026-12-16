import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Employee } from "../modules/team/team.model.js";
import { Project } from "../modules/business/business.model.js";
import { Work } from "../modules/business/work.routes.js";
import { signAccessToken } from "../middleware/auth.js";

const app = createApp();
const id: Record<string, string> = {}, token: Record<string, string> = {};
let projectId = "", foreignId = "";
const call = (who: string, method: "get" | "post" | "patch", path: string, body?: object) => {
  const r = request(app)[method]("/api/v1" + path).auth(token[who]!, { type: "bearer" });
  return body ? r.send(body) : r;
};
const titles = (rows: { title: string }[]) => rows.map((t) => t.title).sort();
beforeEach(async () => {
  const role = await AccessRole.create({ name: "Maker", grants: [["projects", "read", "project"], ["tasks", "read", "project"], ["tasks", "create", "project"], ["tasks", "update", "own"]].map(([resource, action, scope]) => ({ resource, action, scope })) });
  for (const name of ["owner", "lead", "maker"]) {
    const u = await AdminUser.create({ name, email: name + "@example.test", passwordHash: "unused", role: name === "owner" ? "owner" : "member", accessVersion: 1, accessRoles: name === "owner" ? [] : [{ roleId: role.id, projectIds: null }] });
    id[name] = u.id;
    token[name] = signAccessToken({ sub: u.id, email: u.email, role: u.role, ver: 0 });
  }
  const lead = await Employee.create({ name: "lead", email: "lead@example.test", status: "active" });
  await Employee.create({ name: "maker", email: "maker@example.test", status: "active", managerId: lead.id });
  projectId = (await Project.create({ title: "App", kind: "internal", status: "active", memberships: ["lead", "maker"].map((n) => ({ userId: id[n], role: "contributor" })) })).id;
  foreignId = (await Project.create({ title: "Elsewhere", kind: "internal", status: "active", memberships: [] })).id;
});
const task = (over: object) => Work.create({ projectId, kind: "tasks", title: "Task", status: "ready", ...over });

it("gives each person their own work and what waits for them, and nothing from other projects", async () => {
  await task({ title: "Mine", assigneeId: id.maker });
  await task({ title: "Waiting", assigneeId: id.maker, status: "in-review" });
  await task({ title: "Not mine" });
  await task({ title: "Foreign", projectId: foreignId, assigneeId: id.maker });
  await task({ title: "Old", assigneeId: id.maker, status: "done" });
  await Work.collection.updateOne({ title: "Old" }, { $set: { updatedAt: new Date("2020-01-01") } });
  const maker = (await call("maker", "get", "/team/work").expect(200)).body;
  expect(titles(maker.tasks)).toEqual(["Mine", "Waiting"]);
  expect(maker.reviews).toEqual([]);
  expect(maker.projects).toEqual([{ id: projectId, title: "App", status: "active", canAdd: true }]);
  const lead = (await call("lead", "get", "/team/work").expect(200)).body;
  expect(titles(lead.reviews)).toEqual(["Waiting"]);
  expect(lead.people).toEqual([{ id: id.maker, name: "maker" }]);
  expect((await request(app).get("/api/v1/team/work")).status).toBe(401);
});

it("works for an Owner without an employee record, who cannot add work to a project they are not in", async () => {
  await task({ title: "For the owner", status: "in-review", assigneeId: id.maker, reviewerId: id.owner });
  const { body } = await call("owner", "get", "/team/work").expect(200);
  expect(titles(body.reviews)).toEqual(["For the owner"]);
  expect(body.projects.map((p: { title: string; canAdd: boolean }) => [p.title, p.canAdd])).toEqual([["App", false], ["Elsewhere", false]]);
});

it("stops showing work when someone is no longer active", async () => {
  await task({ title: "Mine", assigneeId: id.maker });
  await Employee.updateOne({ email: "maker@example.test" }, { status: "inactive" });
  expect((await call("maker", "get", "/team/work").expect(200)).body).toMatchObject({ tasks: [], reviews: [], projects: [] });
});

it("says on every row what this person can do and how many comments there are, without the history", async () => {
  const mine = await task({ title: "A", assigneeId: id.maker });
  await task({ title: "B", assigneeId: id.lead, status: "in-review" });
  await call("maker", "patch", `/business/projects/${projectId}/tasks/${mine.id}`, { revision: 0, comment: "First" }).expect(200);
  const changed = await call("maker", "patch", `/business/projects/${projectId}/tasks/${mine.id}`, { revision: 1, priority: "high" }).expect(200);
  expect(changed.body.item).toMatchObject({ comments: 1, revision: 2, capabilities: { update: true, assign: false, review: false } });
  const rows = (await call("maker", "get", `/business/projects/${projectId}/tasks`).expect(200)).body.items;
  expect(rows.find((t: { title: string }) => t.title === "A")).toMatchObject({ comments: 1, capabilities: { update: true, review: false } });
  expect(rows.find((t: { title: string }) => t.title === "B")).toMatchObject({ comments: 0, capabilities: { update: false, review: false } });
  expect(JSON.stringify(rows)).not.toContain("First");
  const all = (await call("owner", "get", "/team/tasks").expect(200)).body.items;
  expect(all.every((t: { capabilities: { review: boolean } }) => t.capabilities.review)).toBe(true);
});

it("names the people in a task's activity", async () => {
  const mine = await task({ assigneeId: id.maker });
  await call("maker", "patch", `/business/projects/${projectId}/tasks/${mine.id}`, { revision: 0, comment: "Hello" }).expect(200);
  const { body } = await call("lead", "get", `/business/projects/${projectId}/tasks/${mine.id}/history`).expect(200);
  expect(body.items[0]).toMatchObject({ actor: "maker@example.test", actorName: "maker", comment: "Hello" });
});

it("starts a task in an early column, never in review or done", async () => {
  const path = `/business/projects/${projectId}/tasks`;
  const made = await call("maker", "post", path, { title: "New", status: "in-progress" }).expect(201);
  expect(made.body.item).toMatchObject({ status: "in-progress", assigneeId: id.maker, capabilities: { update: true } });
  expect((await call("maker", "post", path, { title: "Plain" }).expect(201)).body.item.status).toBe("backlog");
  for (const status of ["done", "in-review", "blocked"]) expect((await call("maker", "post", path, { title: "No", status })).status).toBe(400);
});
