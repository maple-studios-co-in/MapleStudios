import { migrateAccess } from "../modules/access/migrate.js";
import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Employee } from "../modules/team/team.model.js";
import { signAccessToken } from "../middleware/auth.js";
const app = createApp(),
  root = "/api/v1/business";
const ids = {
  owner: "100000000000000000000001",
  member: "100000000000000000000002",
  other: "100000000000000000000003",
};
const headers = (who: keyof typeof ids) => ({
  authorization: `Bearer ${signAccessToken({ sub: ids[who], email: `${who}@example.com`, role: who === "owner" ? "owner" : "member", ver: 1 })}`,
});
beforeEach(async () => {
  for (const who of Object.keys(ids) as (keyof typeof ids)[]) {
    await AdminUser.create({
      _id: ids[who],
      name: who,
      email: `${who}@example.com`,
      role: who === "owner" ? "owner" : "member",
      passwordHash: "unused",
      tokenVersion: 1,
    });
    await Employee.create({
      name: who,
      email: `${who}@example.com`,
      contractStart: "2026-12-01",
      status: "active",
    });
  }
});
async function project() {
  const c = await request(app)
    .post(root + "/clients")
    .set(headers("owner"))
    .send({
      name: "Example client",
      contactName: "Sam",
      email: "sam@example.com",
      billingAddress: "Private billing address",
      notes: "Private notes",
    });
  expect(c.status).toBe(201);
  const p = await request(app)
    .post(root + "/projects")
    .set(headers("owner"))
    .send({
      clientId: c.body.item.id,
      title: "New website",
      scope: "Design and build",
      startDate: "2026-12-01",
      dueDate: "2026-12-31",
      assigneeIds: [ids.member],
    });
  expect(p.status).toBe(201);
  await migrateAccess({apply:true});
  return p.body.item;
}
async function deliverable() {
  const p = await project();
  const d = await request(app)
    .post(`${root}/projects/${p.id}/deliverables`)
    .set(headers("owner"))
    .send({
      title: "Homepage",
      description: "Approved scope",
      assigneeId: ids.member,
      dueDate: "2026-12-15",
    });
  expect(d.status).toBe(201);
  return { p, d: d.body.item };
}
describe("business project workspace", () => {
  it("requires individual accounts", async () => {
    expect((await request(app).get(root + "/projects")).status).toBe(401);
  });
  it("creates clients/projects and filters member access without private client fields", async () => {
    const p = await project();
    const list = await request(app)
      .get(root + "/projects")
      .set(headers("member"));
    expect(list.status).toBe(200);
    expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([p.id]);
    expect(JSON.stringify(list.body)).not.toMatch(
      /Private billing|Private notes|sam@example/,
    );
    expect(
      (
        await request(app)
          .get(root + "/clients")
          .set(headers("member"))
      ).status,
    ).toBe(403);
    expect(
      (await request(app).get(`${root}/projects/${p.id}`).set(headers("other")))
        .status,
    ).toBe(404);
  });
  it("rejects impossible dates, unknown clients and inactive assignments", async () => {
    const p = await project();
    for (const patch of [
      { dueDate: "2026-02-30" },
      { startDate: "2027-01-01" },
      { assigneeIds: ["100000000000000000000099"] },
    ])
      expect(
        (
          await request(app)
            .patch(`${root}/projects/${p.id}`)
            .set(headers("owner"))
            .send({ ...patch, revision: 0 })
        ).status,
      ).toBe(400);
    expect(
      (
        await request(app)
          .post(root + "/projects")
          .set(headers("owner"))
          .send({
            clientId: "100000000000000000000099",
            title: "Missing",
            startDate: "2026-12-01",
            dueDate: "2026-12-31",
            assigneeIds: [],
          })
      ).status,
    ).toBe(400);
    await Employee.updateOne(
      { email: "member@example.com" },
      { $set: { status: "inactive" } },
    );
    expect(
      (
        await request(app)
          .patch(`${root}/projects/${p.id}`)
          .set(headers("owner"))
          .send({ assigneeIds: [ids.member], revision: 0 })
      ).status,
    ).toBe(400);
  });
  it("uses revisions and revokes project access after removal", async () => {
    const p = await project();
    const changed = await request(app)
      .patch(`${root}/projects/${p.id}`)
      .set(headers("owner"))
      .send({ revision: 0, assigneeIds: [] });
    expect(changed.status).toBe(200);
    expect(changed.body.item.revision).toBe(1);
    expect(
      (
        await request(app)
          .patch(`${root}/projects/${p.id}`)
          .set(headers("owner"))
          .send({ revision: 0, title: "Stale" })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .get(`${root}/projects/${p.id}`)
          .set(headers("member"))
      ).status,
    ).toBe(404);
  });
  it("members update only their own assigned deliverables", async () => {
    const { d } = await deliverable();
    expect(
      (
        await request(app)
          .patch(`${root}/deliverables/${d.id}`)
          .set(headers("member"))
          .send({ revision: 0, dueDate: "2027-01-01" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`${root}/deliverables/${d.id}`)
          .set(headers("other"))
          .send({ revision: 0, status: "in-progress" })
      ).status,
    ).toBe(404);
    const r = await request(app)
      .patch(`${root}/deliverables/${d.id}`)
      .set(headers("member"))
      .send({ revision: 1, status: "in-progress", note: "Working on design" });
    expect(r.status).toBe(200);
    expect(r.body.item.status).toBe("in-progress");
  });
  it("requires submission evidence and ties client decisions to the current version", async () => {
    const { d } = await deliverable();
    expect(
      (
        await request(app)
          .patch(`${root}/deliverables/${d.id}`)
          .set(headers("member"))
          .send({ revision: 0, status: "in-review" })
      ).status,
    ).toBe(400);
    const submitted = await request(app)
      .patch(`${root}/deliverables/${d.id}`)
      .set(headers("member"))
      .send({
        revision: 0,
        status: "in-review",
        submissionReference: "https://example.com/review/v1",
      });
    expect(submitted.status).toBe(200);
    expect(submitted.body.item.submissionVersion).toBe(1);
    const decision = {
      revision: 1,
      submissionVersion: 1,
      decision: "approved",
      approverName: "Sam",
      decisionDate: "2026-01-01",
      evidenceReference: "Client email thread 123",
    };
    expect(
      (
        await request(app)
          .post(`${root}/deliverables/${d.id}/decision`)
          .set(headers("member"))
          .send(decision)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`${root}/deliverables/${d.id}/decision`)
          .set(headers("owner"))
          .send({ ...decision, submissionVersion: 0 })
      ).status,
    ).toBe(409);
    const approved = await request(app)
      .post(`${root}/deliverables/${d.id}/decision`)
      .set(headers("owner"))
      .send(decision);
    expect(approved.status).toBe(200);
    expect(approved.body.item.status).toBe("approved");
    expect(approved.body.item.history.at(-1).evidenceReference).toBe(
      "Client email thread 123",
    );
    const edit = await request(app)
      .patch(`${root}/deliverables/${d.id}`)
      .set(headers("owner"))
      .send({ revision: 2, description: "Changed scope" });
    expect(edit.status).toBe(200);
    expect(edit.body.item.status).toBe("in-progress");
    expect(edit.body.item.currentApproval).toBeNull();
    expect(
      edit.body.item.history.some(
        (h: { action: string }) => h.action === "approved",
      ),
    ).toBe(true);
  });
  it("rejects unsafe submission links and prevents approving non-submitted work", async () => {
    const { d } = await deliverable();
    expect(
      (
        await request(app)
          .patch(`${root}/deliverables/${d.id}`)
          .set(headers("member"))
          .send({
            revision: 0,
            status: "in-review",
            submissionReference: "javascript:alert(1)",
          })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`${root}/deliverables/${d.id}/decision`)
          .set(headers("owner"))
          .send({
            revision: 0,
            submissionVersion: 0,
            decision: "approved",
            approverName: "Sam",
            decisionDate: "2026-01-01",
            evidenceReference: "email",
          })
      ).status,
    ).toBe(409);
  });
  it("archives a client without deleting its project and blocks new work for it", async () => {
    const p = await project();
    const r = await request(app)
      .patch(`${root}/clients/${p.clientId}`)
      .set(headers("owner"))
      .send({ revision: 0, status: "archived" });
    expect(r.status).toBe(200);
    expect(
      (await request(app).get(`${root}/projects/${p.id}`).set(headers("owner")))
        .status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(root + "/projects")
          .set(headers("owner"))
          .send({
            clientId: p.clientId,
            title: "New",
            startDate: "2026-12-01",
            dueDate: "2026-12-31",
            assigneeIds: [],
          })
      ).status,
    ).toBe(400);
  });
});

it("creates an undated internal project and enforces viewer access", async () => {
  const response = await request(app)
    .post(root + "/projects")
    .set(headers("owner"))
    .send({
      title: "Studio tooling",
      kind: "internal",
      memberships: [{ userId: ids.member, role: "viewer" }],
    });
  expect(response.status).toBe(201);
  const path = root + "/projects/" + response.body.item.id;
  await migrateAccess({apply:true});
  const detail = await request(app).get(path).set(headers("member"));
  expect(detail.body.item.capabilities.contribute).toBe(false);
  expect(
    (
      await request(app)
        .get(path + "/people")
        .set(headers("other"))
    ).status,
  ).toBe(404);
  expect(
    (
      await request(app)
        .patch(path)
        .set(headers("owner"))
        .send({
          revision: 0,
          repositories: [
            {
              id: "repo",
              name: "Private",
              url: "https://token@example.com/repo",
            },
          ],
        })
    ).status,
  ).toBe(400);
});

it("requires accepted work to pass through review, validates scope and preserves revision history", async () => {
  const p = await project(),
    path = root + "/projects/" + p.id;
  await request(app)
    .patch(path)
    .set(headers("owner"))
    .send({
      revision: 0,
      memberships: [
        { userId: ids.member, role: "contributor" },
        { userId: ids.other, role: "lead" },
      ],
    })
    .expect(200);
  await AdminUser.updateMany({role:"member"},{$set:{accessVersion:0}});
  await migrateAccess({apply:true});
  const milestone = (
    await request(app)
      .post(path + "/milestones")
      .set(headers("other"))
      .send({ title: "First release" })
      .expect(201)
  ).body.item;
  const task = (
    await request(app)
      .post(path + "/tasks")
      .set(headers("other"))
      .send({
        title: "Prepare release",
        assigneeId: ids.member,
        milestoneId: milestone.id,
      })
      .expect(201)
  ).body.item;
  const taskPath = path + "/tasks/" + task.id;
  await request(app)
    .patch(taskPath)
    .set(headers("member"))
    .send({ revision: 0, status: "blocked" })
    .expect(400);
  await request(app)
    .patch(taskPath)
    .set(headers("member"))
    .send({ revision: 0, status: "done" })
    .expect(403);
  await request(app)
    .patch(taskPath)
    .set(headers("member"))
    .send({
      revision: 0,
      status: "in-review",
      reference: "feature/release",
      comment: "Ready for review.",
    })
    .expect(200);
  await request(app)
    .patch(taskPath)
    .set(headers("other"))
    .send({ revision: 0, status: "done" })
    .expect(409);
  const accepted = await request(app)
    .patch(taskPath)
    .set(headers("other"))
    .send({ revision: 1, status: "done" })
    .expect(200);
  expect(
    accepted.body.item.history.map((x: { action: string }) => x.action),
  ).toEqual(["created", "updated", "accepted"]);
  await request(app)
    .patch(taskPath)
    .set(headers("member"))
    .send({ revision: 2, reference: "other" })
    .expect(409);
});

it("revokes former deliverable authors and hides infrastructure in lists and details", async () => {
  const { p, d } = await deliverable(),
    path = root + "/projects/" + p.id;
  await request(app)
    .patch(path)
    .set(headers("owner"))
    .send({
      revision: 0,
      memberships: [{ userId: ids.member, role: "viewer" }],
      environments: [
        {
          id: "dev",
          name: "Development",
          type: "development",
          url: "https://example.org",
          service: "private-service-ref",
          notes: "internal deployment notes",
        },
      ],
    })
    .expect(200);
  // Explicit role replacement accompanies the membership change; membership names alone do not grant/revoke actions.
  await AdminUser.updateMany({role:"member"},{$set:{accessVersion:0}});
  await migrateAccess({apply:true});
  for (const endpoint of [path, root + "/projects"]) {
    const visible = await request(app)
      .get(endpoint)
      .set(headers("member"))
      .expect(200);
    expect(JSON.stringify(visible.body)).not.toMatch(
      /private-service-ref|internal deployment notes/,
    );
    expect(JSON.stringify(visible.body)).not.toContain("https://example.org");
  }
  await request(app)
    .patch(root + "/deliverables/" + d.id)
    .set(headers("member"))
    .send({ revision: 0, status: "in-progress" })
    .expect(404);
  await AdminUser.updateOne({ _id: ids.member }, { $set: { active: false } });
  await request(app)
    .get(path + "/people")
    .set(headers("member"))
    .expect(401);
});

it("rejects internal client documents and records client checklist/contact data", async () => {
  const p = await request(app)
    .post(root + "/projects")
    .set(headers("owner"))
    .send({ kind: "internal", title: "Internal product" })
    .expect(201);
  for (const kind of ["invoice", "confidentiality"])
    await request(app)
      .post(root + "/drafts")
      .set(headers("owner"))
      .send({ projectId: p.body.item.id, kind })
      .expect(400);
  const contact = { name: "Operational owner", primary: true };
  const c = await request(app)
    .post(root + "/clients")
    .set(headers("owner"))
    .send({
      name: "New client",
      contacts: [contact],
      checklist: [{ key: "scope", done: true }],
    })
    .expect(201);
  expect(c.body.item.checklist).toEqual([{ key: "scope", done: true }]);
  await request(app)
    .patch(root + "/clients/" + c.body.item.id)
    .set(headers("owner"))
    .send({ revision: 0, contacts: [contact, contact] })
    .expect(400);
});

it("migrates old assignments once without reviving a removed membership", async () => {
  const { Project } = await import("../modules/business/business.model.js");
  const { migrateMemberships } = await import(
    "../modules/business/migrate-memberships.js"
  );
  const legacy = await Project.create({
    title: "Legacy",
    assigneeIds: [ids.member],
  });
  const removed = await Project.create({
    title: "Removed",
    memberships: [],
    assigneeIds: [ids.member],
  });
  await migrateAccess({apply:true});
  const visible = async () =>
    (
      await request(app)
        .get(root + "/projects")
        .set(headers("member"))
        .expect(200)
    ).body.items.map((p: { id: string }) => p.id);
  expect(await visible()).toEqual([String(legacy._id)]);
  expect(await migrateMemberships(false)).toMatchObject({
    eligible: 1,
    changed: 0,
  });
  expect(await migrateMemberships(true)).toMatchObject({
    eligible: 1,
    changed: 1,
  });
  expect(await migrateMemberships(true)).toMatchObject({
    eligible: 0,
    changed: 0,
  });
  expect((await Project.findById(legacy._id))?.memberships?.[0]?.role).toBe(
    "contributor",
  );
  expect(await visible()).toEqual([String(legacy._id)]);
  await request(app)
    .get(root + "/projects/" + removed._id)
    .set(headers("member"))
    .expect(404);
});

it("keeps legacy clients and assignments usable when onboarding is disabled", async () => {
  const previous = process.env.PROJECT_ONBOARDING_ENABLED;
  process.env.PROJECT_ONBOARDING_ENABLED = "false";
  try {
    const p = await project(),
      path = root + "/projects/" + p.id;
    await request(app)
      .post(root + "/PrOjEcTs/")
      .set(headers("owner"))
      .send({ kind: "internal", title: "Disabled" })
      .expect(404);
    await request(app)
      .patch(root + "/PrOjEcTs/" + p.id)
      .set(headers("owner"))
      .send({ revision: 0, memberships: [] })
      .expect(404);
    await request(app)
      .post(root + "/ClIeNtS/")
      .set(headers("owner"))
      .send({ name: "Disabled contacts", contacts: [] })
      .expect(404);
    await request(app)
      .patch(root + "/ClIeNtS/" + p.clientId)
      .set(headers("owner"))
      .send({ revision: 0, checklist: [] })
      .expect(404);
    await request(app).get(path).set(headers("member")).expect(200);
    await request(app)
      .get(path + "/tasks")
      .set(headers("member"))
      .expect(404);
    await request(app)
      .post(root + "/projects")
      .set(headers("owner"))
      .send({ kind: "internal", title: "Disabled" })
      .expect(404);
    await request(app)
      .patch(path)
      .set(headers("owner"))
      .send({ revision: 0, assigneeIds: [] })
      .expect(200);
    await request(app).get(path).set(headers("member")).expect(404);
  } finally {
    if (previous === undefined) delete process.env.PROJECT_ONBOARDING_ENABLED;
    else process.env.PROJECT_ONBOARDING_ENABLED = previous;
  }
});

it.each(["account", "employee"])(
  "rejects activation after a draft lead's %s is deactivated",
  async (type) => {
    const draft = await request(app)
      .post(root + "/projects")
      .set(headers("owner"))
      .send({
        title: "Draft",
        kind: "internal",
        status: "draft",
        scope: "Delivery",
        startDate: "2026-12-01",
        dueDate: "2026-12-31",
        memberships: [{ userId: ids.member, role: "lead" }],
      })
      .expect(201);
    if (type === "account")
      await AdminUser.updateOne(
        { _id: ids.member },
        { $set: { active: false } },
      );
    else
      await Employee.updateOne(
        { email: "member@example.com" },
        { $set: { status: "inactive" } },
      );
    const path = root + "/projects/" + draft.body.item.id;
    await request(app)
      .patch(path)
      .set(headers("owner"))
      .send({ revision: 0, status: "active" })
      .expect(400);
    expect(
      (await request(app).get(path).set(headers("owner")).expect(200)).body.item
        .status,
    ).toBe("draft");
  },
);

it("records revisioned scope changes visible in the project overview", async () => {
  const p = await project(),
    path = root + "/projects/" + p.id;
  await request(app)
    .patch(path)
    .set(headers("owner"))
    .send({ revision: 0, scope: "Revised scope" })
    .expect(200);
  await request(app)
    .patch(path)
    .set(headers("owner"))
    .send({ revision: 0, scope: "Lost update" })
    .expect(409);
  await request(app)
    .patch(path)
    .set(headers("owner"))
    .send({ revision: 1, scope: "Revised scope" })
    .expect(200);
  const item = (await request(app).get(path).set(headers("member")).expect(200))
    .body.item;
  expect(item.scopeHistory).toEqual([
    {
      revision: 1,
      actor: "owner@example.com",
      at: expect.any(String),
      previous: p.scope,
      current: "Revised scope",
    },
  ]);
  const list = await request(app)
    .get(root + "/projects")
    .set(headers("member"))
    .expect(200);
  expect(JSON.stringify(list.body)).not.toContain("Design and build");
});

it("archives old scope revisions and keeps editing beyond the old limit", async () => {
  const p = await project();
  const { Project } = await import("../modules/business/business.model.js");
  const history = Array.from({ length: 500 }, (_, i) => ({
    revision: i + 1,
    previous: String(i),
    current: String(i + 1),
    actor: "owner@example.com",
    at: new Date(),
  }));
  await Project.updateOne(
    { _id: p.id },
    { $set: { scopeHistory: history, scope: "500", revision: 500 } },
  );
  const path = root + "/projects/" + p.id;
  const newest = (
    await request(app)
      .patch(path)
      .set(headers("owner"))
      .send({ revision: 500, scope: "501" })
      .expect(200)
  ).body.item.scopeHistory;
  expect(newest).toHaveLength(10);
  expect(newest[0].revision).toBe(492);
  for (const before of [493, 492, 11]) {
    const page = (
      await request(app)
        .get(path + "/scope-history?before=" + before)
        .set(headers("member"))
        .expect(200)
    ).body.items;
    expect(page.map((h: { revision: number }) => h.revision)).toEqual(
      Array.from({ length: 10 }, (_, i) => before - 1 - i),
    );
  }
  await request(app)
    .get(path + "/scope-history?before=492")
    .set(headers("other"))
    .expect(404);
});

it("returns bounded work summaries and pages item history newest first", async () => {
  const p = await project(),
    path = root + "/projects/" + p.id + "/tasks";
  const milestone = (
    await request(app)
      .post(root + "/projects/" + p.id + "/milestones")
      .set(headers("owner"))
      .send({ title: "Linked milestone" })
      .expect(201)
  ).body.item;
  const t = (
    await request(app)
      .post(path)
      .set(headers("owner"))
      .send({
        title: "Audit work",
        milestoneId: milestone.id,
        description: "Detail only",
        assigneeId: ids.member,
      })
      .expect(201)
  ).body.item;
  await request(app)
    .post(path)
    .set(headers("owner"))
    .send({ title: "Second task" })
    .expect(201);
  await request(app)
    .patch(path + "/" + t.id)
    .set(headers("member"))
    .send({
      revision: 0,
      status: "in-review",
      reference: "feature/manual",
      comment: "Ready",
    })
    .expect(200);
  const summary = (
    await request(app)
      .get(path + "?page=1&limit=1")
      .set(headers("member"))
      .expect(200)
  ).body;
  expect(summary.items).toHaveLength(1);
  expect(summary.meta.pages).toBe(2);
  expect(summary.items[0]).not.toHaveProperty("history");
  expect(summary.items[0]).not.toHaveProperty("description");
  const detail = (
    await request(app)
      .get(path + "/" + t.id)
      .set(headers("member"))
      .expect(200)
  ).body.item;
  expect(detail.milestoneTitle).toBe("Linked milestone");
  expect(detail.description).toBe("Detail only");
  expect(detail).not.toHaveProperty("history");
  const events = path + "/" + t.id + "/history?limit=1&page=";
  const newest = (
    await request(app)
      .get(events + "1")
      .set(headers("member"))
      .expect(200)
  ).body;
  expect(newest.meta.pages).toBe(2);
  expect(newest.items).toHaveLength(1);
  expect(newest.items[0]).toMatchObject({
    action: "updated",
    status: "in-review",
    comment: "Ready",
    reference: "feature/manual",
    changed: expect.arrayContaining(["status", "reference"]),
  });
  expect(
    (
      await request(app)
        .get(events + "2")
        .set(headers("member"))
        .expect(200)
    ).body.items[0].action,
  ).toBe("created");
  await request(app)
    .get(events + "1")
    .set(headers("other"))
    .expect(404);
});
