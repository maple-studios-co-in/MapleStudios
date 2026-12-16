import mongoose from "mongoose";
import { reconcileOffline } from "../../../operations/content/media.mjs";
import { beforeEach, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { signAccessToken } from "../middleware/auth.js";
import { Project } from "../modules/business/business.model.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { items, assets, db } from "../modules/content/storage.js";
import { createItem } from "../modules/content/workflow.js";
import { marketingProject as project } from "../modules/content/automation.js";

const app = createApp(),
  base = "/api/v1/content/projects/" + project;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGQAAAABJRU5ErkJggg==",
  "base64",
);
let owner: string, member: string, source: string, target: string, file: string;
const auth = (token = owner) => "Bearer " + token;
const list = (query = "", token = owner) =>
  request(app)
    .get(base + "/media" + query)
    .set("Authorization", auth(token));
const copy = (from = source, to = target, token = owner) =>
  request(app)
    .post(base + "/items/" + to + "/media/copy")
    .set("Authorization", auth(token))
    .send({ sourceId: from, assetId: file });
beforeEach(async () => {
  for (const c of await db().collections()) await c.deleteMany({});
  const role = await AccessRole.create({
    name: "Own files",
    grants: ["read", "download", "upload", "update"].map((action) => ({ resource: "content", action, scope: "own" })),
  });
  const a = await AdminUser.create({
    name: "Owner",
    email: "media@example.test",
    role: "owner",
    passwordHash: "unused",
  });
  const b = await AdminUser.create({
    name: "Maker",
    email: "maker@example.test",
    role: "member",
    passwordHash: "unused",
    accessVersion: 1,
    accessRoles: [{ roleId: role.id, projectIds: null }],
  });
  owner = signAccessToken({ sub: a.id, email: a.email, role: "owner", ver: 0 });
  member = signAccessToken({ sub: b.id, email: b.email, role: "member", ver: 0 });
  await Project.create({ _id: project, title: "Project", kind: "internal", status: "draft" });
  const add = async (title: string, id: string) =>
    String(
      (
        await items().insertOne({
          ...createItem(project, { title, format: "carousel", channels: ["instagram"] }, id),
          ownerId: id,
        })
      ).insertedId,
    );
  source = await add("Original brief", a.id);
  target = await add("Next brief", b.id);
  const uploaded = await request(app)
    .post(base + "/items/" + source + "/assets")
    .set("Authorization", auth())
    .set("Content-Type", "image/png")
    .send(png);
  expect(uploaded.status).toBe(201);
  file = uploaded.body.asset.id;
});
it("lists only public metadata of eligible files and curates by revision with literal search", async () => {
  const result = await list();
  expect(result.status).toBe(200);
  expect(result.headers["cache-control"]).toContain("no-store");
  expect(result.body.entries[0]).toMatchObject({
    id: file,
    itemId: source,
    source: "Original brief",
    favorite: false,
    revision: 0,
  });
  expect(JSON.stringify(result.body)).not.toContain("sha256");
  const patch = () =>
    request(app)
      .patch(base + "/items/" + source + "/media/" + file)
      .set("Authorization", auth())
      .send({ title: "Glass [1]", category: "product", favorite: true, revision: 0 });
  expect((await patch()).status).toBe(200);
  const stale = await patch();
  expect(stale.status, JSON.stringify(stale.body)).toBe(409);
  expect((await list("?favorite=true&category=product&q=%5B1%5D")).body.entries).toHaveLength(1);
  expect((await list("?kind=video")).body.entries).toEqual([]);
  expect((await list("?q=.*")).body.entries).toEqual([]);
});
it("copies an image to a second draft without changing the draft or duplicating bytes on retry", async () => {
  const first = await copy();
  expect(first.status).toBe(200);
  expect(first.body.asset.id).not.toBe(file);
  expect((await copy()).body.asset.id).toEqual(first.body.asset.id);
  expect(await assets().countDocuments({ itemId: target })).toBe(1);
  expect((await items().findOne({ title: "Next brief" }))?.variants[0]?.assets).toEqual([]);
  expect((await copy(target)).status).toBe(404);
});
it("checks item scope on search and copy, including a valid target with a forbidden source", async () => {
  const hidden = await list("", member);
  expect(hidden.status).toBe(200);
  expect(hidden.body.entries).toEqual([]);
  expect([403, 404]).toContain((await copy(source, target, member)).status);
  expect(await assets().countDocuments({ itemId: target })).toBe(0);
  await copy();
  expect((await list("", member)).body.entries.map((e: { itemId: string }) => e.itemId)).toEqual([target]);
});
it("omits non-item stores, archived and deleted items and rejects stale copies", async () => {
  await assets().insertOne({
    projectId: project,
    itemId: "private-brand",
    size: 123,
    mime: "image/png",
    sha256: "hidden",
    createdAt: new Date(),
  });
  await items().updateOne({ title: "Original brief" }, { $set: { archived: true } });
  expect((await list()).body.entries).toEqual([]);
  expect((await copy()).status).toBe(404);
  await db()
    .collection(items().collectionName)
    .updateOne({ title: "Original brief" }, { $set: { archived: false, deleted: true } });
  expect((await list()).body.entries).toEqual([]);
  expect((await copy()).status).toBe(404);
});

it("pages through a busy library once in decreasing id order", async () => {
  const first = await assets().findOne({ itemId: source });
  const rows = Array.from({ length: 25 }, () => ({ ...first!, _id: new mongoose.mongo.ObjectId() }));
  await assets().insertMany(rows);
  const page = await list("?kind=image");
  expect(page.body.entries).toHaveLength(24);
  const end = await list("?kind=image&before=" + page.body.next);
  expect(end.body.next).toBeNull();
  expect(end.body.entries.map((x: { id: string }) => x.id)).toEqual([String(rows[0]._id), file]);
  expect((await list("?before=invalid")).status).toBe(400);
});

it("keeps favourites through offline cleanup and reclaims a released, unreferenced copy", async () => {
  const other = (await copy()).body.asset.id;
  const mark = (id: string, parent: string, favorite: boolean) =>
    request(app)
      .patch(base + "/items/" + parent + "/media/" + id)
      .set("Authorization", auth())
      .send({ title: "", category: "general", favorite, retain: false, revision: 0 });
  expect((await mark(file, source, true)).status).toBe(200);
  expect((await mark(other, target, false)).status).toBe(200);
  await assets().updateMany({}, { $set: { createdAt: new Date(0) } });
  await reconcileOffline(db());
  expect((await list()).body.entries.map((x: { id: string }) => x.id)).toEqual([file]);
});
