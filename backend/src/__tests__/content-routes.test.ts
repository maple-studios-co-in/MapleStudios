import { migrateAccess } from "../modules/access/migrate.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createServer, request as httpRequest } from "node:http";
import { once } from "node:events";
import { createApp } from "../app.js";
import { Project } from "../modules/business/business.model.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Employee } from "../modules/team/team.model.js";
import { signAccessToken } from "../middleware/auth.js";
import { db } from "../modules/content/storage.js";
const app = createApp();
const png = Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"),
  Buffer.alloc(64),
]);
const root = "/api/v1/content/projects/";
const oid = () => new mongoose.mongo.ObjectId().toHexString();
const owner = oid(),
  member = oid(),
  foreign = oid();
const token = (id: string) =>
  "Bearer " +
  signAccessToken({
    sub: id,
    email: id + "@example.test",
    role: id === owner ? "owner" : "member",
    ver: 0,
  });
let base: string, other: string, item: string;
beforeEach(async () => {
  for (const name of [
    "content_items",
    "content_assets",
    "content_control",
    "content_media.files",
    "content_media.chunks",
  ])
    await db().collection(name).deleteMany({});
  for (const id of [owner, member, foreign]) {
    await AdminUser.create({
      _id: id,
      name: id,
      email: id + "@example.test",
      role: id === owner ? "owner" : "member",
      passwordHash: "unused",
    });
    if (id !== owner)
      await Employee.create({
        name: id,
        email: id + "@example.test",
        status: "active",
        contractStart: "2025-01-01",
      });
  }
  const project = await Project.create({
    kind: "internal",
    title: "Sample",
    status: "draft",
    memberships: [{ userId: member, role: "contributor" }],
  });
  const otherProject = await Project.create({
    kind: "internal",
    title: "Other",
    status: "draft",
    memberships: [{ userId: foreign, role: "lead" }],
  });
  await migrateAccess({apply:true});
  base = root + project.id;
  other = root + otherProject.id;
  const created = await request(app)
    .post(base + "/items")
    .set("Authorization", token(owner))
    .send({
      title: "Sample post",
      ownerId: member,
      channels: ["x", "linkedin"],
    });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  item = base + "/items/" + created.body.item.id;
});
afterEach(() => vi.unstubAllEnvs());
describe("project-scoped content", () => {
  it("saves a separate script and rejects a stale script revision", async () => {
    const saved = await request(app).put(item + "/variants/x")
      .set("Authorization", token(member))
      .send({ revision: 0, variantRevision: 0, script: "Slide 1: Hook\nSlide 2: Evidence", caption: "Caption" });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const detail = await request(app).get(item).set("Authorization", token(member));
    expect(detail.body.item.variants.find((v: {channel: string}) => v.channel === "x").script).toBe("Slide 1: Hook\nSlide 2: Evidence");
    const stale = await request(app).put(item + "/variants/x")
      .set("Authorization", token(member))
      .send({ revision: 0, variantRevision: 0, script: "Overwritten script" });
    expect(stale.status).toBe(409);
    const tooLong = await request(app).put(item + "/variants/x")
      .set("Authorization", token(member))
      .send({ revision: 1, variantRevision: 1, script: "x".repeat(20001) });
    expect(tooLong.status).toBe(400);
  });
  it("projects small planner rows and returns complete evidence only on detail", async () => {
    const note = "private historical note";
    await request(app)
      .post(item + "/comments")
      .set("Authorization", token(member))
      .send({ revision: 0, text: note });
    const rows = await request(app)
      .get(base + "/items")
      .set("Authorization", token(member));
    expect(rows.status).toBe(200);
    const row = rows.body.items[0];
    expect(Object.keys(row).sort()).toEqual(
      [
        "id",
        "projectId",
        "title",
        "campaign",
        "format",
        "deadline",
        "ownerId",
        "contributorIds",
        "archived",
        "revision",
        "variants",
      ].sort(),
    );
    expect(Object.keys(row.variants[0]).sort()).toEqual(
      ["channel", "status", "intendedAt", "revision"].sort(),
    );
    expect(JSON.stringify(row)).not.toContain(note);
    const detail = await request(app)
      .get(item)
      .set("Authorization", token(member));
    expect(detail.body.item.comments[0].text).toBe(note);
    expect(detail.body.item.history.length).toBeGreaterThan(0);
  });
  it("restricts list, assignment, viewer edits and disabled identity", async () => {
    expect(
      (
        await request(app)
          .get(base + "/items")
          .set("Authorization", token(foreign))
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(other + "/items")
          .set("Authorization", token(owner))
      ).body.items,
    ).toEqual([]);
    expect(
      (
        await request(app)
          .patch(item)
          .set("Authorization", token(owner))
          .send({ revision: 0, ownerId: foreign })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(item)
          .set("Authorization", token(member))
          .send({ revision: 0, ownerId: member })
      ).status,
    ).toBe(403);
    await Project.updateOne(
      { _id: base.split("/").at(-1) },
      { $set: { "memberships.0.role": "viewer" } },
    );
    // Replace the explicit role assignment as well as the descriptive membership role.
    await AdminUser.updateOne({_id:member},{$set:{accessVersion:0}});
    await migrateAccess({apply:true});
    expect(
      (
        await request(app)
          .post(item + "/comments")
          .set("Authorization", token(member))
          .send({ revision: 0, text: "Comment" })
      ).status,
    ).toBe(403);
    await Employee.updateOne(
      { email: member + "@example.test" },
      { status: "inactive" },
    );
    expect(
      (await request(app).get(item).set("Authorization", token(member))).status,
    ).toBe(403);
    await AdminUser.updateOne({ _id: owner }, { active: false });
    expect(
      (await request(app).get(item).set("Authorization", token(owner))).status,
    ).toBe(401);
  });
  it("tracks results only for a published version with publish permission and a current revision", async () => {
    const log = (user:string, revision:number, publishedAt:string, views=200) => request(app).put(item + "/results/x")
      .set("Authorization", token(user)).send({ revision, publishedAt, views, interactions: 9 });
    expect((await log(owner, 0, new Date().toISOString())).status).toBe(409);
    const act = (action:string,rev:number,extra={}) => request(app).post(item+"/variants/x/"+action)
      .set("Authorization",token(action==="submit"?member:owner)).send({revision:rev,variantRevision:rev,...extra});
    await act("submit",0); await act("approve",1);
    const live = await act("publish",2,{publishedUrl:"https://example.test/coffee"});
    const original=live.body.item.variants[0].publications;
    const when=original[0].publishedAt;
    expect((await log(member,3,when)).status).toBe(403);
    expect((await log(owner,3,when,0)).status).toBe(400);
    expect((await log(owner,3,when)).status).toBe(200);
    expect((await log(owner,3,when)).status).toBe(409);
    const updated=await log(owner,4,when,310);
    expect(updated.body.item.results).toHaveLength(1);
    expect(updated.body.item.results[0].views).toBe(310);
    expect(updated.body.item.variants[0].publications).toEqual(original);
  });
  it("enforces review transitions, stale revisions and immutable published history on the HTTP path", async () => {
    const action = (
      name: string,
      who: string,
      revision: number,
      variantRevision: number,
      extra = {},
    ) =>
      request(app)
        .post(item + "/variants/x/" + name)
        .set("Authorization", token(who))
        .send({ revision, variantRevision, ...extra });
    expect(
      (
        await action("publish", owner, 0, 0, {
          publishedUrl: "https://example.test/post",
        })
      ).status,
    ).toBe(409);
    expect((await action("submit", member, 0, 0)).status).toBe(200);
    expect((await action("approve", member, 1, 1)).status).toBe(403);
    expect((await action("approve", owner, 1, 0)).status).toBe(409);
    expect((await action("approve", owner, 1, 1)).status).toBe(200);
    const comment = await request(app)
      .post(item + "/comments")
      .set("Authorization", token(member))
      .send({ revision: 2, text: "Looks good" });
    expect(comment.body.item.variants[0].status).toBe("approved");
    const published = await action("publish", owner, 3, 2, {
      publishedUrl: "https://example.test/post",
    });
    expect(published.status).toBe(200);
    const edited = await request(app)
      .put(item + "/variants/x")
      .set("Authorization", token(member))
      .send({ revision: 4, variantRevision: 3, caption: "Second draft" });
    expect(edited.body.item.variants[0].publications).toEqual(
      published.body.item.variants[0].publications,
    );
    expect(edited.body.item.variants[1].status).toBe("idea");
    expect(
      (
        await request(app)
          .post(item + "/archive")
          .set("Authorization", token(owner))
          .send({ revision: 5 })
      ).status,
    ).toBe(200);
    expect((await action("submit", member, 6, 4)).status).toBe(409);
  });
  it("validates raw uploads, reserves quota, locks evidence to the item and revokes downloads", async () => {
    const send = (bytes: Buffer, mime = "image/png") =>
      request(app)
        .post(item + "/assets")
        .set("Authorization", token(member))
        .set("Content-Type", mime)
        .send(bytes);
    expect((await send(png, "image/svg+xml")).status).toBe(415);
    expect((await send(Buffer.alloc(25 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await send(Buffer.alloc(25))).status).toBe(400);
    expect(await db().collection("content_media.chunks").countDocuments()).toBe(
      0,
    );
    vi.stubEnv("CONTENT_QUOTA_BYTES", String(png.length));
    const concurrent = await Promise.all([send(png), send(png)]);
    expect(concurrent.map((r) => r.status).sort()).toEqual([201, 413]);
    const r = concurrent.find((r) => r.status === 201)!;
    const url = base + "/assets/" + r.body.asset.id;
    expect(
      (await request(app).get(url).set("Authorization", token(member))).body,
    ).toEqual(png);
    expect(
      (
        await request(app)
          .get(other + "/assets/" + r.body.asset.id)
          .set("Authorization", token(owner))
      ).status,
    ).toBe(404);
    const second = await request(app)
      .post(base + "/items")
      .set("Authorization", token(owner))
      .send({ title: "Another item" });
    expect(
      (
        await request(app)
          .put(base + "/items/" + second.body.item.id + "/variants/x")
          .set("Authorization", token(owner))
          .send({ revision: 0, variantRevision: 0, assets: [r.body.asset.id] })
      ).status,
    ).toBe(400);
    await Project.updateOne(
      { _id: base.split("/").at(-1) },
      { $set: { memberships: [] } },
    );
    expect(
      (await request(app).get(url).set("Authorization", token(member))).status,
    ).toBe(404);
  });
  it("cleans interrupted streaming uploads and releases the reservation", async () => {
    const server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const addr = server.address() as { port: number };
      const req = httpRequest({
        host: "127.0.0.1",
        port: addr.port,
        path: item + "/assets",
        method: "POST",
        headers: { authorization: token(member), "content-type": "image/png" },
      });
      req.on("error", () => {});
      req.write(Buffer.concat([png, Buffer.alloc(300000)]));
      await vi.waitFor(async () =>
        expect(
          await db().collection("content_media.chunks").countDocuments(),
        ).toBeGreaterThan(0),
      );
      req.destroy();
      await vi.waitFor(async () =>
        expect(
          await db().collection("content_media.chunks").countDocuments(),
        ).toBe(0),
      );
      await vi.waitFor(async () =>
        expect(
          (
            await db()
              .collection("content_control")
              .findOne({ _id: "quota" as never })
          )?.bytes,
        ).toBe(0),
      );
      expect(await db().collection("content_assets").countDocuments()).toBe(0);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  it("keeps reads available while writes and uploads are paused", async () => {
    await db()
      .collection("content_control")
      .updateOne(
        { _id: "gate" as never },
        { $set: { pauseUntil: new Date(Date.now() + 60000) } },
      );
    expect(
      (await request(app).get(item).set("Authorization", token(owner))).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(item + "/comments")
          .set("Authorization", token(member))
          .send({ revision: 0, text: "Wait" })
      ).status,
    ).toBe(503);
    expect(
      (
        await request(app)
          .post(item + "/assets")
          .set("Authorization", token(member))
          .set("Content-Type", "image/png")
          .send(png)
      ).status,
    ).toBe(503);
  });
});

describe('editorial selection',()=>{
 it('reserves the provider for Marketing, restricts selection to leads, and deduplicates production',async()=>{
  const {marketingProject,settings,ideas,jobs}=await import('../modules/content/automation.js');
  for(const c of [settings(),ideas(),jobs()])await c.deleteMany({});
  await Project.create({_id:marketingProject,title:'Maple Studios Marketing',kind:'internal',status:'planned',memberships:[{userId:member,role:'contributor'}]});
  const url=root+marketingProject;
  await settings().insertOne({_id:marketingProject,enabled:true,authorizedBy:owner,provider:'anthropic',time:'09:00',count:10,monthlyUsd:10,managerId:owner,brief:'Calm explainers about AI and technology',revision:0});
  await ideas().insertOne({_id:'topic-1',projectId:marketingProject,title:'Evidence-led idea',angle:'Useful context',sources:[],createdAt:new Date().toISOString(),managerId:owner,state:'new',provenance:{provider:'test',model:'test',runId:'test'}});
  expect((await request(app).post(url+'/ideas/topic-1/select').set('Authorization',token(member)).send({channel:'instagram',format:'reel',assigneeId:member})).status).toBe(403);
  expect((await request(app).post(url+'/ideas/topic-1/select').set('Authorization',token(owner)).send({channel:'instagram',format:'reel',assigneeId:foreign})).status).toBe(400);
  const body={channel:'instagram',format:'reel',assigneeId:member};
  const selected=await request(app).post(url+'/ideas/topic-1/select').set('Authorization',token(owner)).send(body);
  expect(selected.status,JSON.stringify(selected.body)).toBe(200);
  const again=await request(app).post(url+'/ideas/topic-1/select').set('Authorization',token(owner)).send(body);
  expect(again.body.job.itemId).toBe(selected.body.job.itemId);
  expect(await jobs().countDocuments({})).toBe(1);
  await jobs().updateOne({_id:selected.body.job._id},{$set:{state:'failed',error:'Temporary provider error'}});
  const retried=await request(app).post(url+'/automation/jobs/'+encodeURIComponent(selected.body.job._id)+'/retry').set('Authorization',token(owner)).send({assigneeId:member});
  expect(retried.status,JSON.stringify(retried.body)).toBe(200);
  expect((await jobs().findOne({_id:selected.body.job._id}))?.state).toBe('queued');
  expect((await request(app).get(other+'/automation').set('Authorization',token(owner))).status).toBe(403);
 });
});
