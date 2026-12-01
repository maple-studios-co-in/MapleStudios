import { it, expect, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Project, Client } from "../modules/business/business.model.js";
import { Employee } from "../modules/team/team.model.js";
import { signAccessToken } from "../middleware/auth.js";
import { db, items } from "../modules/content/storage.js";
import { createItem, newVariant } from "../modules/content/workflow.js";
import {
  captureEditorialContext,
  withEditorialContext,
} from "../modules/content/learning.js";
import { MARKETING_PROJECT_ID as projectId } from "../modules/content/references.js";
const app = createApp();
const token = (id: string, role: "owner" | "member") =>
  signAccessToken({ sub: id, email: role + "@example.test", role, ver: 0 });
beforeEach(async () => {
  for (const name of [
    "content_items",
    "content_editorial_state",
    "content_references",
    "content_learning_rules",
    "content_learning_profiles",
    "content_ai_settings",
    "content_control",
    "content_learning_examples",
  ])
    await db().collection(name).deleteMany({});
});
it("rejects zero-grant client mutations", async () => {
  const user = await AdminUser.create({
    name: "No access",
    email: "member@example.test",
    role: "member",
    passwordHash: "unused",
  });
  const client = await Client.create({ name: "Protected client" });
  const result = await request(app)
    .patch("/api/v1/business/clients/" + client.id)
    .auth(token(user.id, "member"), { type: "bearer" })
    .send({ revision: 0, name: "Unauthorized replacement" });
  expect(result.status).toBe(403);
  expect((await Client.findById(client.id))?.name).toBe("Protected client");
});
it("does not disclose contract fields through a normal employee update", async () => {
  const role = await AccessRole.create({
    name: "Name editor",
    grants: [{ resource: "employees", action: "update", scope: "all" }],
  });
  const user = await AdminUser.create({
    name: "Editor",
    email: "member@example.test",
    role: "member",
    passwordHash: "unused",
    accessRoles: [{ roleId: role.id, projectIds: null }],
  });
  const employee = await Employee.create({
    name: "Employee",
    email: "employee@example.test",
    contractStart: "2026-12-01",
    contractStatus: "signed",
    contractReference: "Private test reference",
  });
  const result = await request(app)
    .patch("/api/v1/team/employees/" + employee.id)
    .auth(token(user.id, "member"), { type: "bearer" })
    .send({ name: "Changed name" });
  expect(result.status).toBe(200);
  expect(result.body.item.contractReference).toBeUndefined();
});
it("does not commit approval revocation while a materialization lease is using the example", async () => {
  const owner = await AdminUser.create({
    name: "Owner",
    email: "owner@example.test",
    role: "owner",
    passwordHash: "unused",
  });
  await Project.create({
    _id: projectId,
    title: "Marketing",
    kind: "internal",
    status: "draft",
  });
  const item = createItem(
    projectId,
    { title: "Example", channels: ["instagram"], format: "reel" },
    owner.id,
  );
  const v = newVariant("instagram");
  v.status = "approved";
  v.approvedBy = owner.id;
  v.snapshot = {
    ...v,
    title: item.title,
    brief: "",
    campaign: "",
    audience: "",
    format: "reel",
    version: 1,
    briefRevision: 0,
    submittedAt: new Date().toISOString(),
    submittedBy: owner.id,
    script: "Approved example",
  };
  item.variants = [v];
  const inserted = await items().insertOne(item);
  const snapshot = await captureEditorialContext(projectId);
  let release!: () => void, entered!: () => void;
  const ready = new Promise<void>((r) => (entered = r)),
    wait = new Promise<void>((r) => (release = r));
  const apply = withEditorialContext(snapshot, async () => {
    entered();
    await wait;
    return "applied";
  });
  await ready;
  try {
    const result = await request(app)
      .put(
        "/api/v1/content/projects/" +
          projectId +
          "/items/" +
          inserted.insertedId +
          "/variants/instagram",
      )
      .auth(token(owner.id, "owner"), { type: "bearer" })
      .send({ revision: 0, variantRevision: 0, script: "Revoked example" });
    expect(result.status).toBe(409);
    expect(
      (await items().findOne({ _id: inserted.insertedId }))?.variants[0]
        ?.status,
    ).toBe("approved");
  } finally {
    release();
    await apply;
  }
});
