import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessAudit, AccessRole } from "../modules/access/model.js";
import { Employee } from "../modules/team/team.model.js";
import { Project } from "../modules/business/business.model.js";
import { Work } from "../modules/business/work.routes.js";
import { signAccessToken } from "../middleware/auth.js";

const app = createApp();
type Scope = "all" | "project" | "own";
const acc: Record<string, string> = {}, emp: Record<string, string> = {}, tokens: Record<string, string> = {};
let projectId = "";
const call = (who: string, method: "get" | "post" | "patch" | "delete", path: string, body?: object) => {
  const r = request(app)[method]("/api/v1" + path).auth(tokens[who]!, { type: "bearer" });
  return body ? r.send(body) : r;
};
const setManager = (who: string, employee: string, manager: string) => call(who, "patch", "/team/employees/" + emp[employee], { managerId: manager ? emp[manager] : "" });
const decide = (who: string, id: string, revision: number, status = "done", comment?: string) =>
  call(who, "patch", `/business/projects/${projectId}/tasks/${id}`, { revision, status, ...(comment ? { comment } : {}) });
const submitted = async (assignee = "maker", reviewer = "") =>
  (await Work.create({ projectId, kind: "tasks", title: "Task", status: "in-review", assigneeId: acc[assignee], reviewerId: reviewer ? acc[reviewer] : "" })).id as string;
const inbox = async (who: string) => (await call(who, "get", "/team/self").expect(200)).body.reviews.map((t: { id: string }) => t.id);

/** boss > lead > maker. Only "owner" may approve by role; nobody else here holds tasks.review. */
beforeEach(async () => {
  const read: [string, string, Scope][] = [["projects", "read", "project"], ["tasks", "read", "project"]];
  const roles: Record<string, [string, string, Scope][]> = {
    maker: [...read, ["tasks", "update", "own"]], lead: read, boss: read, peer: read,
    content: [["projects", "read", "project"], ["content", "read", "project"], ["content", "review", "project"]],
    outsider: read, hr: [["directory", "read", "all"], ["employees", "read", "all"], ["employees", "update", "all"], ["employees", "delete", "all"], ["employees", "archive", "all"]],
    member: [["directory", "read", "all"], ["employees", "update", "own"]],
  };
  for (const name of ["owner", ...Object.keys(roles)]) {
    const role = roles[name] && await AccessRole.create({ name, grants: roles[name]!.map(([resource, action, scope]) => ({ resource, action, scope })) });
    const user = await AdminUser.create({ name, email: name + "@example.test", passwordHash: "unused", role: name === "owner" ? "owner" : "member", accessVersion: 1, accessRoles: role ? [{ roleId: role.id, projectIds: null }] : [] });
    acc[name] = user.id;
    emp[name] = (await Employee.create({ name, email: user.email, title: name + " title", status: "active", contractReference: "private-ref" })).id;
    tokens[name] = signAccessToken({ sub: user.id, email: user.email, role: user.role, ver: 0 });
  }
  projectId = (await Project.create({ title: "Dev", kind: "internal", status: "active", memberships: ["maker", "lead", "boss", "peer", "content"].map((n) => ({ userId: acc[n], role: n === "boss" ? "viewer" : "contributor" })) })).id;
  await Employee.updateOne({ _id: emp.maker }, { managerId: emp.lead });
  await Employee.updateOne({ _id: emp.lead }, { managerId: emp.boss });
});

it("lets only people who may update every employee set a manager, and records it", async () => {
  await setManager("hr", "peer", "lead").expect(200);
  expect((await Employee.findById(emp.peer))?.managerId).toBe(emp.lead);
  expect(await AccessAudit.findOne({ operation: "employees.manager" })).toMatchObject({ target: emp.peer, before: { managerId: "" }, after: { managerId: emp.lead } });
  expect((await setManager("member", "member", "boss")).status).toBe(403);
  expect((await setManager("lead", "peer", "lead")).status).toBe(403);
  await call("hr", "patch", "/team/employees/" + emp.peer, { title: "Same manager" }).expect(200);
  expect((await Employee.findById(emp.peer))?.managerId).toBe(emp.lead);
  await setManager("hr", "peer", "").expect(200);
});

it("refuses self, loops and people who have left", async () => {
  expect((await setManager("owner", "boss", "boss")).status).toBe(400);
  expect((await setManager("owner", "lead", "maker")).status).toBe(400);
  expect((await setManager("owner", "boss", "maker")).status).toBe(400);
  await Employee.updateOne({ _id: emp.peer }, { status: "inactive" });
  expect((await setManager("owner", "boss", "peer")).status).toBe(400);
  expect((await call("owner", "patch", "/team/employees/" + emp.boss, { managerId: "0".repeat(24) })).status).toBe(400);
  expect((await Employee.findById(emp.boss))?.managerId).toBe("");
});

it("two changes at the same moment never leave a circle", async () => {
  for (let i = 0; i < 5; i++) {
    await Employee.updateMany({ _id: { $in: [emp.peer, emp.boss] } }, { managerId: "" });
    await Promise.all([setManager("owner", "peer", "boss"), setManager("owner", "boss", "peer")]);
    const [a, b] = await Promise.all([Employee.findById(emp.peer), Employee.findById(emp.boss)]);
    expect(a!.managerId === emp.boss && b!.managerId === emp.peer).toBe(false);
  }
});

it("shows lines and titles in the directory without contract details", async () => {
  const { body } = await call("member", "get", "/team/employees").expect(200);
  const maker = body.items.find((e: { id: string }) => e.id === emp.maker);
  expect(maker).toMatchObject({ name: "maker", title: "maker title", managerId: emp.lead, left: false });
  expect(JSON.stringify(body.items.filter((e: { id: string }) => e.id !== emp.member))).not.toContain("private-ref");
  expect(body.capabilities).toEqual({ directory: true, setManager: false });
  expect((await call("hr", "get", "/team/employees")).body.capabilities.setManager).toBe(true);
});

it("lets the manager and the people above them approve, and nobody beside them", async () => {
  let id = await submitted();
  expect((await decide("peer", id, 0)).status).toBe(403);
  expect((await decide("maker", id, 0)).status).toBe(403);
  expect((await decide("lead", id, 0, "in-progress")).status).toBe(400);
  await decide("lead", id, 0, "in-progress", "Please add tests").expect(200);
  id = await submitted();
  await decide("boss", id, 0).expect(200);
  expect((await Work.findById(id))?.history.at(-1)).toMatchObject({ action: "accepted", actor: "boss@example.test" });
  const own = await submitted("lead");
  expect((await decide("lead", own, 0)).status).toBe(403);
  expect((await decide("maker", own, 0)).status).toBe(403);
  await decide("boss", own, 0).expect(200);
});

it("gives a manager the decision only, not edits", async () => {
  const id = await submitted();
  const path = `/business/projects/${projectId}/tasks/${id}`;
  expect((await call("lead", "get", path)).body.item.capabilities).toMatchObject({ review: true, update: false, assign: false });
  expect((await call("lead", "patch", path, { revision: 0, title: "Changed" })).status).toBe(403);
  expect((await call("lead", "patch", path, { revision: 0, comment: "Only a comment" })).status).toBe(403);
  expect((await call("lead", "patch", path, { revision: 0, assigneeId: acc.peer })).status).toBe(403);
});

it("never opens a project or development tasks the manager could not already open", async () => {
  const id = await submitted();
  await setManager("owner", "maker", "outsider").expect(200);
  expect((await decide("outsider", id, 0)).status).toBe(404);
  expect(await inbox("outsider")).toEqual([]);
  await setManager("owner", "maker", "content").expect(200);
  // The gate hides the task altogether.
  expect((await decide("content", id, 0)).status).toBe(404);
  expect((await call("content", "get", `/business/projects/${projectId}/tasks/${id}`)).status).toBe(404);
  const names = async () => (await call("owner", "get", `/business/projects/${projectId}/task-reviewers?assigneeId=${acc.maker}`)).body.items.map((u: { name: string }) => u.name);
  expect(await names()).toEqual([]);
  expect((await call("owner", "get", "/team/employees")).status).toBe(200);
  expect((await call("lead", "get", "/team/payroll")).status).toBe(403);
});

it("does not let a development manager approve linked content", async () => {
  const id = await submitted();
  await Work.updateOne({ _id: id }, { contentItemId: "linked-content" });
  expect((await decide("lead", id, 0)).status).toBe(409);
});

it("offers managers as reviewers for their people only, and keeps the named reviewer valid", async () => {
  const list = async (assignee = "") => (await call("owner", "get", `/business/projects/${projectId}/task-reviewers${assignee ? "?assigneeId=" + acc[assignee] : ""}`)).body.items;
  expect(await list()).toEqual([]);
  expect(await list("maker")).toEqual([{ id: acc.lead, name: "lead", manager: true }, { id: acc.boss, name: "boss", manager: true }]);
  expect((await list("lead")).map((u: { name: string }) => u.name)).toEqual(["boss"]);
  const path = `/business/projects/${projectId}/tasks`;
  await call("owner", "post", path, { title: "Named", assigneeId: acc.maker, reviewerId: acc.lead }).expect(201);
  expect((await call("owner", "post", path, { title: "Wrong", assigneeId: acc.maker, reviewerId: acc.peer })).status).toBe(400);
  expect((await call("owner", "post", path, { title: "Down the line", assigneeId: acc.lead, reviewerId: acc.maker })).status).toBe(400);
});

it("puts unclaimed work in the direct manager's review list, and work sent to someone in theirs", async () => {
  const open = await submitted(), named = await submitted("maker", "boss");
  expect(await inbox("lead")).toEqual([open]);
  expect(await inbox("boss")).toEqual([named]);
  expect(await inbox("peer")).toEqual([]);
});

it("keeps the line when a manager leaves: they lose the decision, those above keep it, and deletion waits", async () => {
  const id = await submitted();
  await AdminUser.updateOne({ _id: acc.lead }, { active: false });
  await Employee.updateOne({ _id: emp.lead }, { status: "inactive" });
  expect((await decide("lead", id, 0)).status).toBeGreaterThanOrEqual(401);
  expect((await call("owner", "get", "/team/employees")).body.items.find((e: { id: string }) => e.id === emp.lead).left).toBe(true);
  await decide("boss", id, 0).expect(200);
  const noAccount = await Employee.create({ name: "no account", email: "noaccount@example.test", status: "active" });
  await Employee.updateOne({ _id: emp.peer }, { managerId: noAccount.id });
  expect((await call("hr", "delete", "/team/employees/" + noAccount.id, { revision: 0 })).status).toBe(409);
});

it("stops as soon as the line is changed", async () => {
  const id = await submitted();
  await setManager("owner", "maker", "peer").expect(200);
  expect((await decide("lead", id, 0)).status).toBe(403);
  await decide("peer", id, 0).expect(200);
});
