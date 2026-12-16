import request from "supertest";
import { beforeEach, expect, it } from "vitest";
import { createApp } from "../app.js";
import { signAccessToken } from "../middleware/auth.js";
import { AccessRole } from "../modules/access/model.js";
import { AdminUser } from "../modules/auth/admin.model.js";

const app = createApp();
type Account = { id: string; revision: number; assignments: { roleId: string; projectIds: string[] | null }[] };
let owner: string, member: string, basic: string, sales: string;
const call = (method: "get" | "patch", path: string) => request(app)[method]("/api/v1/access" + path).auth(owner, { type: "bearer" });
const listed = async () => ((await call("get", "/roles")).body.accounts as Account[]).find((a) => a.id === member)!;
beforeEach(async () => {
  const o = await AdminUser.create({ name: "Owner", email: "owner@example.test", passwordHash: "unused", role: "owner" });
  owner = signAccessToken({ sub: o.id, email: o.email, role: "owner", ver: 0 });
  basic = (await AccessRole.create({ name: "Basic", grants: [{ resource: "directory", action: "read", scope: "all" }] })).id;
  sales = (await AccessRole.create({ name: "Sales Rep", grants: [{ resource: "leads", action: "read", scope: "own" }] })).id;
  // As an invitation leaves an account: one role already on it.
  member = (await AdminUser.create({ name: "New hire", email: "hire@example.test", passwordHash: "unused", role: "member", accessVersion: 1, accessRoles: [{ roleId: basic, projectIds: null }] })).id;
});

it("accepts back exactly what Settings was given, with a role added, again and again", async () => {
  const save = async (change: (a: Account["assignments"]) => Account["assignments"]) => {
    const account = await listed();
    return call("patch", `/accounts/${member}/roles`).send({ revision: account.revision, assignments: change(account.assignments) });
  };
  const added = await save((a) => [...a, { roleId: sales, projectIds: null }]);
  expect([added.status, added.body.error]).toEqual([200, undefined]);
  const back = await save((a) => a.filter((b) => b.roleId === basic));
  expect([back.status, back.body.error]).toEqual([200, undefined]);
  expect((await listed()).assignments).toEqual([{ roleId: basic, projectIds: null }]);
  // Settings may also work from the answer to a save, or from the preview of someone's access.
  expect(back.body.item.assignments).toEqual([{ roleId: basic, projectIds: null }]);
  expect((await call("get", `/accounts/${member}/effective`)).body.assignments).toEqual([{ roleId: basic, projectIds: null }]);
});
it("still refuses anything it does not know", async () => {
  const { revision } = await listed();
  const res = await call("patch", `/accounts/${member}/roles`).send({ revision, assignments: [{ roleId: sales, projectIds: null, scope: "all" }] });
  expect(res.status).toBe(400);
});
