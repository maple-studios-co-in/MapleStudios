import { beforeEach, describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { db, items } from "../modules/content/storage.js";
import { createItem, newVariant } from "../modules/content/workflow.js";
import {
  createReference,
  updateReference,
  referenceHistory,
  MARKETING_PROJECT_ID,
} from "../modules/content/references.js";
import {
  captureEditorialContext,
  assertEditorialContextCurrent,
  recordFeedback,
  proposeRules,
  activateRule,
  rollbackProfile,
  profile,
  excludeExample,
  listLearningExamples,
  updateCandidateRule,
} from "../modules/content/learning.js";
const projectId = MARKETING_PROJECT_ID,
  actor = new mongoose.mongo.ObjectId().toHexString();
beforeEach(async () => {
  for (const name of [
    "content_editorial_state",
    "content_references",
    "content_reference_revisions",
    "content_learning_rules",
    "content_learning_profiles",
    "content_learning_feedback",
    "content_learning_examples",
    "content_learning_runs",
    "content_items",
    "content_ideas",
    "content_ai_settings",
    "content_control",
  ])
    await db().collection(name).deleteMany({});
});
async function reference() {
  return createReference(
    projectId,
    {
      title: "Voice",
      purpose: "brand_voice",
      content: "Use clear practical language",
      enabled: true,
    },
    actor,
  );
}
async function signal(target: string) {
  await db()
    .collection("content_ideas")
    .insertOne({ _id: target, projectId, title: target, state: "new" });
  return recordFeedback(
    projectId,
    {
      eventId: target,
      ideaId: target,
      outcome: "changes_requested",
      tags: ["less_hype"],
      reason: "Avoid exaggerated promises",
    },
    actor,
  );
}
async function approved() {
  const item = createItem(
    projectId,
    { title: "Approved example", channels: ["instagram"], format: "reel" },
    actor,
  );
  const v = newVariant("instagram");
  v.status = "approved";
  v.approvedBy = actor;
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
    submittedBy: actor,
    script: "Approved useful example",
  };
  item.variants = [v];
  const result = await items().insertOne(item);
  return result.insertedId.toHexString();
}
describe("editorial references and learning", () => {
  it("keeps immutable reference revisions and invalidates captured context when disabled", async () => {
    const ref = await reference();
    const snapshot = await captureEditorialContext(projectId);
    expect(snapshot.context).toContain("clear practical");
    await assertEditorialContextCurrent(snapshot);
    await updateReference(
      projectId,
      ref._id,
      { revision: 1, enabled: false },
      actor,
    );
    await expect(assertEditorialContextCurrent(snapshot)).rejects.toThrow(
      /changed|refresh/i,
    );
    expect((await captureEditorialContext(projectId)).context).not.toContain(
      "clear practical",
    );
    expect(
      (await referenceHistory(projectId, ref._id)).map((x) => x.revision),
    ).toEqual([2, 1]);
  });
  it("rejects stale edits and scopes reference writes", async () => {
    const ref = await reference();
    await updateReference(
      projectId,
      ref._id,
      { revision: 1, content: "New voice" },
      actor,
    );
    await expect(
      updateReference(
        projectId,
        ref._id,
        { revision: 1, enabled: false },
        actor,
      ),
    ).rejects.toThrow(/refresh|changed/i);
    await expect(
      createReference(
        new mongoose.mongo.ObjectId().toHexString(),
        { title: "Wrong", purpose: "brand_voice", content: "text" },
        actor,
      ),
    ).rejects.toThrow();
  });
  it("uses only current approved examples and revocation blocks inflight context", async () => {
    const itemId = await approved();
    await items().insertOne(
      createItem(
        projectId,
        { title: "Unapproved secret", channels: ["instagram"] },
        actor,
      ),
    );
    const snapshot = await captureEditorialContext(
      projectId,
      "reel",
      "instagram",
    );
    expect(snapshot.context).toContain("Approved useful");
    expect(snapshot.context).not.toContain("Unapproved secret");
    await excludeExample(projectId, itemId, "instagram", 1, true, actor);
    await expect(assertEditorialContextCurrent(snapshot)).rejects.toThrow();
    expect((await captureEditorialContext(projectId)).context).not.toContain(
      "Approved useful",
    );
  });
  it("requires three distinct targets, records immutable feedback, never autoactivates and supports rollback", async () => {
    await signal("one");
    await signal("two");
    expect((await proposeRules(projectId, actor)).rules).toHaveLength(0);
    await signal("three");
    const result = await proposeRules(projectId, actor);
    expect(result.rules).toHaveLength(1);
    expect(result.rules[0].status).toBe("candidate");
    expect((await proposeRules(projectId, actor)).rules).toHaveLength(0);
    expect(
      (await captureEditorialContext(projectId)).ruleRevisions,
    ).toHaveLength(0);
    await activateRule(projectId, result.rules[0]._id, 1, actor);
    expect((await profile(projectId)).version).toBe(1);
    expect(
      (await captureEditorialContext(projectId)).ruleRevisions,
    ).toHaveLength(1);
    await rollbackProfile(projectId, 0, 1, actor);
    expect((await profile(projectId)).version).toBe(2);
    expect(
      (await captureEditorialContext(projectId)).ruleRevisions,
    ).toHaveLength(0);
    const event = await recordFeedback(
      projectId,
      {
        eventId: "one",
        ideaId: "one",
        outcome: "changes_requested",
        tags: ["less_hype"],
        reason: "Avoid exaggerated promises",
      },
      actor,
    );
    expect(event.ideaId).toBe("one");
    await expect(
      recordFeedback(
        projectId,
        {
          eventId: "one",
          ideaId: "one",
          outcome: "useful",
          tags: [],
          reason: "Changed",
        },
        actor,
      ),
    ).rejects.toThrow(/immutable|different/i);
  });
});

import express from "express";
import request from "supertest";
import { editorialRoutes } from "../modules/content/editorial.routes.js";
import { errorHandler } from "../middleware/error.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Project } from "../modules/business/business.model.js";
import { signAccessToken } from "../middleware/auth.js";
import {
  rules,
  createManualRule,
  learningMetrics,
} from "../modules/content/learning.js";
const app = express();
app.use(express.json());
app.use("/content", editorialRoutes);
app.use(errorHandler);
const base = "/content/projects/" + projectId + "/editorial";
describe("scoped editorial API and evidence boundaries", () => {
  it("keeps reference CRUD permissions separate, honors project caps and revokes roles immediately", async () => {
    await Project.create({
      _id: projectId,
      title: "Marketing",
      kind: "internal",
      status: "active",
    });
    const role = await AccessRole.create({
      name: "Reference reader",
      grants: [{ resource: "references", action: "read", scope: "all" }],
    });
    const member = await AdminUser.create({
      name: "Reader",
      email: "reader@example.test",
      role: "member",
      passwordHash: "unused",
      accessRoles: [{ roleId: role.id, projectIds: [projectId] }],
    });
    const token = signAccessToken({
      sub: member.id,
      email: member.email,
      role: "member",
      ver: 0,
    });
    expect((await request(app).get(base + "/references")).status).toBe(401);
    expect(
      (
        await request(app)
          .get(base + "/references")
          .auth(token, { type: "bearer" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(base + "/references")
          .auth(token, { type: "bearer" })
          .send({ title: "No", purpose: "background", content: "No" })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(base + "/feedback")
          .auth(token, { type: "bearer" })
      ).status,
    ).toBe(403);
    await AdminUser.updateOne(
      { _id: member.id },
      {
        $set: {
          accessRoles: [
            {
              roleId: role.id,
              projectIds: [new mongoose.mongo.ObjectId().toHexString()],
            },
          ],
        },
      },
    );
    expect(
      (
        await request(app)
          .get(base + "/references")
          .auth(token, { type: "bearer" })
      ).status,
    ).toBe(403);
    await AdminUser.updateOne(
      { _id: member.id },
      { $set: { accessRoles: [{ roleId: role.id, projectIds: [projectId] }] } },
    );
    await AccessRole.updateOne(
      { _id: role.id },
      { $set: { status: "disabled" } },
    );
    expect(
      (
        await request(app)
          .get(base + "/references")
          .auth(token, { type: "bearer" })
      ).status,
    ).toBe(403);
  });
  it("suspends reference-derived active rules and rejects rollback to revoked evidence", async () => {
    const ref = await reference();
    const r = await createManualRule(
      projectId,
      {
        text: "Write clear copy",
        referenceRevisions: [{ id: ref._id, revision: 1 }],
      },
      actor,
    );
    await activateRule(projectId, r._id, 1, actor);
    const captured = await captureEditorialContext(projectId);
    expect(captured.ruleRevisions).toHaveLength(1);
    await updateReference(
      projectId,
      ref._id,
      { revision: 1, enabled: false },
      actor,
    );
    expect((await rules().findOne({ _id: r._id }))?.status).toBe("suspended");
    expect(
      (await captureEditorialContext(projectId)).ruleRevisions,
    ).toHaveLength(0);
    await expect(assertEditorialContextCurrent(captured)).rejects.toThrow();
    await expect(rollbackProfile(projectId, 1, 1, actor)).rejects.toThrow(
      /revoked/,
    );
  });
  it("does not count repeated feedback on one target as three signals", async () => {
    await signal("one");
    for (const eventId of ["again", "third"])
      await recordFeedback(
        projectId,
        {
          eventId,
          ideaId: "one",
          outcome: "changes_requested",
          tags: ["less_hype"],
        },
        actor,
      );
    expect((await proposeRules(projectId, actor)).rules).toHaveLength(0);
    expect((await learningMetrics(projectId)).smallSample).toBe(true);
  });
  it("bounds multilingual context, excludes drafts, and keeps source URLs as unfetched snapshot metadata", async () => {
    for (let i = 0; i < 6; i++)
      await createReference(
        projectId,
        {
          title: "Source " + i,
          purpose: "background",
          content: "आ".repeat(11000),
          enabled: true,
          sourceUrl: "https://127.0.0.1/private",
        },
        actor,
      );
    const context = await captureEditorialContext(projectId);
    expect(Buffer.byteLength(context.context, "utf8")).toBeLessThan(24000);
    expect(context.referenceRevisions.length).toBeGreaterThan(0);
    expect(context.context).toContain("not current factual evidence");
  });
  it("rejects feedback on changed or unapproved snapshots and blocks direct approval revocation", async () => {
    const itemId = await approved(),
      captured = await captureEditorialContext(projectId);
    await items().updateOne(
      { _id: new mongoose.mongo.ObjectId(itemId) },
      {
        $set: {
          "variants.0.status": "in_production",
          "variants.0.snapshot": null,
          "variants.0.approvedBy": null,
        },
        $inc: { revision: 1 },
      },
    );
    await expect(assertEditorialContextCurrent(captured)).rejects.toThrow(
      /example changed/,
    );
    await expect(
      recordFeedback(
        projectId,
        {
          eventId: "fake",
          itemId,
          itemRevision: 1,
          channel: "instagram",
          version: 0,
          outcome: "approved",
        },
        actor,
      ),
    ).rejects.toThrow(/approved/);
  });
});

import { recoverEditorialLock } from "../modules/content/references.js";
import { changedWordRatio } from "../modules/content/learning.js";
import { randomUUID } from "node:crypto";
it("attributes feedback to originating generation and reports a bounded edit metric", async () => {
  const itemId = await approved();
  await db()
    .collection("content_ai_jobs")
    .insertOne({
      projectId,
      kind: "draft",
      itemId,
      channel: "instagram",
      model: "fixture-model",
      editorialContext: { profileVersion: 7 },
      result: { script: "Approved useful example" },
    });
  const event = await recordFeedback(
    projectId,
    {
      eventId: "accepted",
      itemId,
      itemRevision: 0,
      channel: "instagram",
      version: 1,
      outcome: "approved",
    },
    actor,
  );
  expect(event.profileVersion).toBe(7);
  expect(event.profileAttribution).toBe("generation");
  const metrics = await learningMetrics(projectId);
  expect(metrics.editMagnitude.meanChangedWordRatio).toBe(0);
  expect(metrics.editMagnitude.sampleSize).toBe(1);
  expect(changedWordRatio("one two three", "one three")).toBeCloseTo(1 / 3);
  expect(changedWordRatio("", "")).toBe(0);
});
it("fails closed while a mutation is interrupted and requires exact offline recovery", async () => {
  const token = randomUUID();
  await db()
    .collection("content_editorial_state")
    .insertOne({ _id: projectId, revision: 3, profileVersion: 0, busy: token });
  await expect(captureEditorialContext(projectId)).rejects.toThrow(/changing/);
  await expect(
    recoverEditorialLock(
      projectId,
      { expectedRevision: 2, expectedToken: token, workersStopped: true },
      actor,
    ),
  ).rejects.toThrow(/changed/);
  await recoverEditorialLock(
    projectId,
    { expectedRevision: 3, expectedToken: token, workersStopped: true },
    actor,
  );
  expect((await captureEditorialContext(projectId)).revision).toBe(4);
});

import { withEditorialContext } from "../modules/content/learning.js";
it("serializes short materialization with reference disabling without invalidating the held snapshot", async () => {
  const ref = await reference();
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
    await expect(
      updateReference(
        projectId,
        ref._id,
        { revision: 1, enabled: false },
        actor,
      ),
    ).rejects.toThrow(/changing/);
  } finally {
    release();
  }
  expect(await apply).toBe("applied");
  await assertEditorialContextCurrent(snapshot);
  await updateReference(
    projectId,
    ref._id,
    { revision: 1, enabled: false },
    actor,
  );
  await expect(
    withEditorialContext(snapshot, async () => {
      throw Error("must not apply");
    }),
  ).rejects.toThrow(/changed/);
});

it("lists feedback summaries without revealing underlying creative snapshots to a learning-only role", async () => {
  await Project.create({
    _id: projectId,
    title: "Marketing",
    kind: "internal",
    status: "active",
  });
  const role = await AccessRole.create({
    name: "Learning reviewer",
    grants: [{ resource: "learning", action: "read", scope: "all" }],
  });
  const member = await AdminUser.create({
    name: "Reviewer",
    email: "learning@example.test",
    role: "member",
    passwordHash: "unused",
    accessRoles: [{ roleId: role.id, projectIds: [projectId] }],
  });
  const token = signAccessToken({
    sub: member.id,
    email: member.email,
    role: "member",
    ver: 0,
  });
  await signal("learning-signal");
  const response = await request(app)
    .get(base + "/feedback")
    .auth(token, { type: "bearer" });
  expect(response.status).toBe(200);
  expect(response.body.feedback).toHaveLength(1);
  expect(response.body.feedback[0].targetSnapshot).toBeUndefined();
  expect(response.body.feedback[0].reason).toBe("Avoid exaggerated promises");
  expect(
    (await db().collection("content_learning_feedback").findOne({ projectId }))
      ?.targetSnapshot,
  ).toBeDefined();
});

describe("editorial library management", () => {
  it("lists excluded approved examples for restoration without exposing unapproved drafts", async () => {
    const itemId = await approved();
    await items().insertOne(createItem(projectId, {title: "Private unapproved draft", channels: ["instagram"]}, actor));
    expect(await listLearningExamples(projectId)).toEqual([expect.objectContaining({itemId, excluded: false, script: "Approved useful example"})]);
    await excludeExample(projectId, itemId, "instagram", 1, true, actor);
    expect(await listLearningExamples(projectId)).toEqual([expect.objectContaining({itemId, excluded: true})]);
    await items().updateOne({_id: new mongoose.mongo.ObjectId(itemId)}, {$set: {deleted: true}});
    expect(await listLearningExamples(projectId)).toEqual([]);
  });
  it("edits candidate preferences with revisions and preserves prior text in history", async () => {
    const rule = await createManualRule(projectId, {text: "Use short sentences"}, actor);
    const updated = await updateCandidateRule(projectId, rule._id, {revision: rule.revision, text: "Use concise everyday language"}, actor);
    expect(updated).toMatchObject({revision: 2, status: "candidate", text: "Use concise everyday language"});
    expect(await db().collection("content_learning_rule_revisions").findOne({ruleId:rule._id, revision:1})).toMatchObject({snapshot:expect.objectContaining({text:"Use short sentences"})});
    await expect(updateCandidateRule(projectId, rule._id, {revision: 1, text: "Stale edit"}, actor)).rejects.toThrow();
    await activateRule(projectId, rule._id, 2, actor);
    await expect(updateCandidateRule(projectId, rule._id, {revision: 2, text: "Silent change to active rule"}, actor)).rejects.toThrow();
  });
});
it("guards example text and candidate edits with separate scoped permissions", async()=>{
  await Project.create({_id:projectId,title:"Marketing",kind:"internal",status:"active"});
  const role=await AccessRole.create({name:"Learning reader",grants:[{resource:"learning",action:"read",scope:"all"}]});
  const member=await AdminUser.create({name:"Learning reader",email:"learning-controls@example.test",role:"member",passwordHash:"unused",accessRoles:[{roleId:role.id,projectIds:[projectId]}]});
  const token=signAccessToken({sub:member.id,email:member.email,role:"member",ver:0});
  await approved();const candidate=await createManualRule(projectId,{text:"Use everyday language"},actor);
  expect((await request(app).get(base+"/examples").auth(token,{type:"bearer"})).status).toBe(403);
  expect((await request(app).patch(base+"/rules/"+candidate._id).auth(token,{type:"bearer"}).send({revision:1,text:"Use simple examples"})).status).toBe(403);
  role.grants.push({resource:"content",action:"read",scope:"all"},{resource:"learning",action:"propose",scope:"all"});await role.save();
  expect((await request(app).get(base+"/examples").auth(token,{type:"bearer"})).body.examples).toHaveLength(1);
  expect((await request(app).patch(base+"/rules/"+candidate._id).auth(token,{type:"bearer"}).send({revision:1,text:"Use simple examples"})).status).toBe(200);
  const other=new mongoose.mongo.ObjectId().toHexString();await Project.create({_id:other,title:"Other",kind:"internal",status:"active"});
  expect((await request(app).get(base.replace(projectId,other)+"/examples").auth(token,{type:"bearer"})).status).toBe(403);
});

it("hides retained editorial data after project deletion",async()=>{
  await Project.create({_id:projectId,title:"Marketing",kind:"internal",status:"archived",deleted:true});
  const owner=await AdminUser.create({name:"Owner",email:"deleted-project-owner@example.test",role:"owner",passwordHash:"unused"});
  const token=signAccessToken({sub:owner.id,email:owner.email,role:"owner",ver:0});
  expect((await request(app).get(base+"/references").auth(token,{type:"bearer"})).status).toBe(404);
});
