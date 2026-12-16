import request from "supertest";
import { beforeEach, expect, it } from "vitest";
import { createApp } from "../app.js";
import { signAccessToken } from "../middleware/auth.js";
import { AccessRole } from "../modules/access/model.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Lead } from "../modules/leads/lead.model.js";
import { Segment } from "../modules/leads/segment.model.js";

const app = createApp();
let repId: string, tokens: Record<string, string>;
type Row = { id: string; name: string; group: string; active: boolean; leads: number };
const call = (who: string, method: "get" | "post" | "patch", path = "") => request(app)[method]("/api/v1/admin/leads/offers" + path).auth(tokens[who]!, { type: "bearer" });
const names = async (who = "owner") => ((await call(who, "get")).body.items as Row[]);
beforeEach(async () => {
  const role = await AccessRole.create({ name: "Rep", grants: ["read", "update"].map((action) => ({ resource: "leads", action, scope: "own" })) });
  const make = async (name: string, role: string, roles: string[] = []) => {
    const a = await AdminUser.create({ name, email: `${name}@example.test`, passwordHash: "unused", role, accessRoles: roles.map((roleId) => ({ roleId, projectIds: null })) });
    return [a.id as string, signAccessToken({ sub: a.id, email: a.email, role, ver: 0 })] as const;
  };
  const [owner, rep, none] = [await make("owner", "owner"), await make("rep", "member", [role.id]), await make("none", "member")];
  repId = rep[0];
  tokens = { owner: owner[1], rep: rep[1], none: none[1] };
});

it("starts filled once, even when two people open it first together", async () => {
  await Promise.all([names(), names("rep"), names()]);
  const rows = await names();
  expect(rows.length).toBe(16);
  expect(new Set(rows.map((r) => r.name)).size).toBe(16);
  expect(rows.map((r) => r.name)).toEqual(expect.arrayContaining(["Voice agent", "Marketing agents", "Dubbing and translation", "Fabrication intelligence", "Dundies"]));
});
it("counts only the leads a person may see, and only lets those who assign leads change the list", async () => {
  await Lead.create([{ firstName: "A", email: "a@example.test", ownerId: repId, tags: ["shoku"] }, { firstName: "B", email: "b@example.test", tags: ["Shoku"] }]);
  const of = async (who: string) => (await names(who)).find((r) => r.name === "Shoku")!.leads;
  expect([await of("owner"), await of("rep")]).toEqual([2, 1]);
  expect((await call("none", "get")).status).toBe(403);
  expect((await call("rep", "post").send({ name: "Voice demo", group: "ai" })).status).toBe(403);
  expect((await call("rep", "patch", "/shoku").send({ active: false })).status).toBe(403);
});
it("adds, refuses twins, removes and brings back without touching any lead", async () => {
  const made = await call("owner", "post").send({ name: "  SEO   audits ", group: "service" });
  expect([made.status, made.body.item.name]).toEqual([201, "SEO audits"]);
  expect((await call("owner", "post").send({ name: "seo AUDITS", group: "ai" })).status).toBe(409);
  for (const name of ["a,b", "x", "y".repeat(41)]) expect((await call("owner", "post").send({ name, group: "ai" })).status).toBe(400);
  const lead = await Lead.create({ firstName: "A", email: "a@example.test", tags: ["SEO audits", "vip"] });
  expect((await call("owner", "patch", `/${made.body.item.id}`).send({ active: false })).body.item.active).toBe(false);
  expect((await Lead.findById(lead.id))!.tags).toEqual(["SEO audits", "vip"]);
  const again = await call("owner", "post").send({ name: "SEO audits", group: "service" });
  expect([again.status, again.body.error]).toEqual([409, "SEO audits was removed earlier. Bring it back instead."]);
  expect((await call("owner", "patch", `/${made.body.item.id}`).send({ active: true })).body.item.active).toBe(true);
  expect((await call("owner", "patch", "/missing").send({ active: true })).status).toBe(404);
});
it("a new name follows through to leads and segments, once each", async () => {
  await Lead.create([{ firstName: "A", email: "a@example.test", tags: ["voice agent", "vip"] }, { firstName: "B", email: "b@example.test", tags: ["Voice agent", "Calling agent"] }, { firstName: "C", email: "c@example.test", tags: ["Voice agents abroad"] }]);
  await Segment.create({ name: "Callers", filter: { tags: ["Voice agent"], city: "Pune" } });
  expect((await call("owner", "patch", "/voice-agent").send({ name: "Calling agent" })).status).toBe(200);
  const tags = async (email: string) => [...(await Lead.findOne({ email }))!.tags].sort();
  expect(await tags("a@example.test")).toEqual(["Calling agent", "vip"]);
  expect(await tags("b@example.test")).toEqual(["Calling agent"]);
  expect(await tags("c@example.test")).toEqual(["Voice agents abroad"]);
  expect((await Segment.findOne({ name: "Callers" }))!.filter).toEqual({ tags: ["Calling agent"], city: "Pune" });
  // Only the capitals change: the tag must survive its own clean-up.
  expect((await call("owner", "patch", "/voice-agent").send({ name: "Calling Agent" })).status).toBe(200);
  expect(await tags("b@example.test")).toEqual(["Calling Agent"]);
  expect((await call("owner", "patch", "/voice-agent").send({ name: "shoku" })).status).toBe(409);
});
