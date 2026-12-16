import { beforeEach, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Project } from "../modules/business/business.model.js";
import { signAccessToken } from "../middleware/auth.js";
import { db } from "../modules/content/storage.js";
import {
  jobs,
  ideas,
  marketingProject as projectId,
  settings,
  selectIdea,
} from "../modules/content/automation.js";
import {
  captureEditorialContext,
  withEditorialContext,
} from "../modules/content/learning.js";
const app = createApp(),
  base = "/api/v1/content/projects/" + projectId;
let ownerToken: string;
beforeEach(async () => {
  for (const name of [
    "content_ideas",
    "content_idea_history",
    "content_ai_jobs",
    "content_editorial_state",
    "content_control",
    "content_references",
    "content_learning_rules",
    "content_learning_examples",
    "content_items",
    "content_ai_settings",
  ])
    await db().collection(name).deleteMany({});
  const owner = await AdminUser.create({
    name: "Owner",
    email: "owner@example.test",
    role: "owner",
    passwordHash: "unused",
  });
  ownerToken = signAccessToken({
    sub: owner.id,
    email: owner.email,
    role: "owner",
    ver: 0,
  });
  await Project.create({
    _id: projectId,
    kind: "internal",
    title: "Marketing",
    status: "draft",
  });
});
const call = (
  method: "get" | "post" | "patch" | "delete",
  path: string,
  token = ownerToken,
) =>
  request(app)[method](base + path)
    .auth(token, { type: "bearer" });

it("dismisses without deleting, filters dismissed topics and restores with revision history",async()=>{
  const idea=await create();
  const dismissed=await call("post",`/ideas/${idea._id}/dismiss`).send({revision:1});
  expect(dismissed.status,JSON.stringify(dismissed.body)).toBe(200);
  expect(dismissed.body.idea.state).toBe("dismissed");
  expect((await call("get","/idea-library?view=active")).body.meta.total).toBe(0);
  expect((await call("get","/idea-library?view=dismissed")).body.ideas[0]._id).toBe(idea._id);
  expect((await ideas().findOne({_id:idea._id}))?.deleted).toBe(false);
  expect((await call("post",`/ideas/${idea._id}/restore`).send({revision:1})).status).toBe(409);
  const restored=await call("post",`/ideas/${idea._id}/restore`).send({revision:2});
  expect(restored.status).toBe(200);expect(restored.body.idea.state).toBe("new");
  expect((await call("get",`/ideas/${idea._id}/history`)).body.history.some((h:{action:string})=>h.action==="dismiss")).toBe(true);
});

it("dismisses selected topics only after active jobs finish and retains their production history",async()=>{
  const idea=await create();
  await ideas().updateOne({_id:idea._id},{$set:{state:"selected"}});
  await jobs().insertOne({_id:"draft",projectId,kind:"draft",ideaId:idea._id,state:"applying",createdAt:new Date().toISOString(),provider:"anthropic"});
  expect((await call("post",`/ideas/${idea._id}/dismiss`).send({revision:1})).status).toBe(409);
  await jobs().updateOne({_id:"draft"},{$set:{state:"complete"}});
  expect((await call("post",`/ideas/${idea._id}/dismiss`).send({revision:1})).status).toBe(200);
  expect((await jobs().findOne({_id:"draft"}))?.state).toBe("complete");
  const restored=await call("post",`/ideas/${idea._id}/restore`).send({revision:2});
  expect(restored.body.idea.state).toBe("selected");
  const searched=await call("get","/idea-library?view=active&q=missing");
  expect(searched.status).toBe(200);expect(searched.body.meta.total).toBe(0);
});

it("serializes selection with topic dismissal so a draft cannot appear after the topic was dismissed",async()=>{
  const idea=await create(),owner=await AdminUser.findOne({role:"owner"});
  await settings().insertOne({_id:projectId,enabled:true,provider:"anthropic",revision:0,time:"09:00",count:1,monthlyUsd:10,managerId:owner!.id,brief:"Studio stories",authorizedBy:owner!.id});
  const snapshot=await captureEditorialContext(projectId);
  let release!:()=>void,entered!:()=>void;
  const ready=new Promise<void>(r=>{entered=r;}),wait=new Promise<void>(r=>{release=r;});
  const lease=withEditorialContext(snapshot,async()=>{entered();await wait;});
  await ready;
  try{
    await expect(selectIdea({projectId,ideaId:idea._id,ideaRevision:1,channel:"instagram",format:"reel",assigneeId:owner!.id,actor:owner!.id})).rejects.toThrow();
    expect(await jobs().countDocuments({ideaId:idea._id})).toBe(0);
    expect((await ideas().findOne({_id:idea._id}))?.state).toBe("new");
  }finally{release();await lease;}
});

it("does not retry or spend generation on a dismissed topic",async()=>{
  const idea=await create(),owner=await AdminUser.findOne({role:"owner"});
  await settings().insertOne({_id:projectId,enabled:true,provider:"anthropic",revision:0,time:"09:00",count:1,monthlyUsd:10,managerId:owner!.id,brief:"Studio stories",authorizedBy:owner!.id});
  await jobs().insertOne({_id:"failed-draft",projectId,kind:"draft",ideaId:idea._id,state:"failed",createdAt:new Date().toISOString(),provider:"anthropic",channel:"instagram",format:"reel",actor:owner!.id});
  expect((await call("post",`/ideas/${idea._id}/dismiss`).send({revision:1})).status).toBe(200);
  const retried=await call("post","/automation/jobs/failed-draft/retry").send({});
  expect(retried.status).toBe(409);
  expect((await jobs().findOne({_id:"failed-draft"}))?.state).toBe("failed");
});
async function create() {
  const result = await call("post", "/ideas").send({
    title: "Studio story",
    angle: "Show how the team plans a reel",
    sourceUrls: [],
  });
  expect(result.status).toBe(201);
  return result.body.idea;
}
it("creates, edits, archives, restores and soft-deletes topics with immutable history and stale revision rejection", async () => {
  const idea = await create();
  const update = await call("patch", "/ideas/" + idea._id).send({
    revision: 1,
    title: "Better story",
    angle: "A practical studio example",
    sourceUrls: [],
  });
  expect(update.status).toBe(200);
  expect(
    (
      await call("patch", "/ideas/" + idea._id).send({
        revision: 1,
        title: "Stale",
        angle: "old",
        sourceUrls: [],
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await call("post", "/ideas/" + idea._id + "/archive").send({
        revision: 2,
      })
    ).status,
  ).toBe(200);
  expect(
    (await call("get", "/idea-library?view=active")).body.ideas,
  ).toHaveLength(0);
  expect(
    (await call("get", "/idea-library?view=archived")).body.ideas,
  ).toHaveLength(1);
  expect(
    (
      await call("post", "/ideas/" + idea._id + "/restore").send({
        revision: 3,
      })
    ).status,
  ).toBe(200);
  expect(
    (await call("delete", "/ideas/" + idea._id).send({ revision: 4 })).status,
  ).toBe(200);
  expect((await ideas().findOne({ _id: idea._id }))?.title).toBe(
    "Better story",
  );
  expect(
    (await call("get", "/ideas/" + idea._id + "/history")).body.history.length,
  ).toBeGreaterThanOrEqual(5);
});
it("separates read/create/edit/delete grants and honors project caps", async () => {
  const role = await AccessRole.create({
    name: "Topic reader",
    grants: [{ resource: "ideas", action: "read", scope: "all" }],
  });
  const user = await AdminUser.create({
    name: "Reader",
    email: "reader@example.test",
    role: "member",
    passwordHash: "unused",
    accessRoles: [{ roleId: role.id, projectIds: [projectId] }],
  });
  const token = signAccessToken({
    sub: user.id,
    email: user.email,
    role: "member",
    ver: 0,
  });
  expect((await call("get", "/idea-library", token)).status).toBe(200);
  expect(
    (await call("post", "/ideas", token).send({ title: "No", angle: "No" }))
      .status,
  ).toBe(403);
  await AdminUser.updateOne(
    { _id: user.id },
    {
      $set: {
        accessRoles: [
          { roleId: role.id, projectIds: ["000000000000000000000001"] },
        ],
      },
    },
  );
  expect((await call("get", "/idea-library", token)).status).toBe(403);
});
it("retains verified source metadata when editing only the topic wording", async () => {
  const idea = await create();
  const source = {
    id: "verified",
    title: "Original announcement",
    url: "https://example.com/announcement",
    publishedAt: "2026-12-01T00:00:00.000Z",
    excerpt: "Verified source excerpt",
  };
  await ideas().updateOne({ _id: idea._id }, { $set: { sources: [source] } });
  const result = await call("patch", "/ideas/" + idea._id).send({
    revision: 1,
    title: "Refined title",
    angle: "Same evidence",
    sourceUrls: [source.url],
  });
  expect(result.status).toBe(200);
  expect(result.body.idea.sources[0]).toEqual(source);
});
it("protects selected topics and active applying jobs, preserving completed production history", async () => {
  const idea = await create();
  await ideas().updateOne({ _id: idea._id }, { $set: { state: "selected" } });
  await jobs().insertOne({
    _id: "fixture",
    projectId,
    kind: "draft",
    ideaId: idea._id,
    state: "applying",
    createdAt: new Date().toISOString(),
    provider: "anthropic",
  });
  expect(
    (
      await call("patch", "/ideas/" + idea._id).send({
        revision: 1,
        title: "Changed",
        angle: "Changed",
      })
    ).status,
  ).toBe(409);
  expect(
    (await call("delete", "/ideas/" + idea._id).send({ revision: 1 })).status,
  ).toBe(409);
  await jobs().updateOne({ _id: "fixture" }, { $set: { state: "complete" } });
  expect(
    (await call("delete", "/ideas/" + idea._id).send({ revision: 1 })).status,
  ).toBe(200);
  expect(await jobs().findOne({ _id: "fixture" })).not.toBeNull();
});
it("serializes lifecycle changes with materialization without invalidating unrelated editorial context", async () => {
  const idea = await create(),
    snapshot = await captureEditorialContext(projectId);
  let release!: () => void, entered!: () => void;
  const ready = new Promise<void>((r) => (entered = r)),
    wait = new Promise<void>((r) => (release = r));
  const apply = withEditorialContext(snapshot, async () => {
    entered();
    await wait;
  });
  await ready;
  try {
    expect(
      (
        await call("post", "/ideas/" + idea._id + "/archive").send({
          revision: 1,
        })
      ).status,
    ).toBe(409);
    expect((await ideas().findOne({ _id: idea._id }))?.archived).toBe(false);
  } finally {
    release();
    await apply;
  }
  expect(
    (
      await call("post", "/ideas/" + idea._id + "/archive").send({
        revision: 1,
      })
    ).status,
  ).toBe(200);
  expect((await captureEditorialContext(projectId)).revision).toBe(
    snapshot.revision,
  );
});

it("requires each lifecycle permission independently of topic read and edit", async () => {
  const idea = await create();
  const role = await AccessRole.create({name:"Topic editor",grants:[{resource:"ideas",action:"read",scope:"all"},{resource:"ideas",action:"update",scope:"all"}]});
  const user = await AdminUser.create({name:"Editor",email:"editor@example.test",role:"member",passwordHash:"unused",accessRoles:[{roleId:role.id,projectIds:[projectId]}]});
  const token=signAccessToken({sub:user.id,email:user.email,role:"member",ver:0});
  for(const action of ["archive","restore"]) expect((await call("post",`/ideas/${idea._id}/${action}`,token).send({revision:1})).status).toBe(403);
  expect((await call("delete",`/ideas/${idea._id}`,token).send({revision:1})).status).toBe(403);
  expect((await call("patch",`/ideas/${idea._id}`,token).send({revision:1,title:"Allowed wording",angle:"Edited by topic editor",sourceUrls:[]})).status).toBe(200);
  expect((await ideas().findOne({_id:idea._id}))?.deleted).toBe(false);
});

it("separates Discover, Saved and existing jobs before paging and preserves sources on save", async () => {
  const manual = await create();
  const suggestions = Array.from({length:32}, (_,i) => ({
    ...manual, _id:"suggestion-"+i, title:"Example "+i,
    provenance:{provider:"example",model:"test",runId:"batch"},
  }));
  await ideas().insertMany(suggestions);
  await jobs().insertOne({_id:"legacy",projectId,kind:"draft",ideaId:"suggestion-0",state:"failed",provider:"anthropic",createdAt:new Date().toISOString()});
  const list = async (view:string) => (await call("get","/idea-library?view="+view)).body;
  expect((await list("saved")).ideas.map((i:{_id:string})=>i._id)).toEqual([manual._id]);
  expect((await list("discover&page=2")).meta).toMatchObject({total:31,page:2,pages:2});
  expect((await list("production")).ideas[0]._id).toBe("suggestion-0");
  const path="/ideas/suggestion-1";
  expect((await call("patch",path).send({revision:1,save:true,title:"Overwrite"})).status).toBe(400);
  const result=await call("patch",path).send({revision:1,save:true});
  expect(result.body.idea).toMatchObject({revision:2,title:"Example 1",provenance:suggestions[1].provenance,sources:manual.sources});
  expect((await call("patch",path).send({revision:1,save:true})).status).toBe(409);
  expect((await call("patch","/ideas/suggestion-0").send({revision:1,save:true})).status).toBe(409);
  expect((await list("saved")).meta.total).toBe(2);
  expect((await list("discover")).meta).toMatchObject({total:30,pages:1});
  expect((await list("active")).meta.total).toBe(33);
  expect(await jobs().countDocuments({projectId})).toBe(1);
});

it("shows the effective daily schedule in Discover without exposing other settings", async () => {
  const read = async () => (await call("get","/idea-library?view=discover")).body;
  expect((await read()).dailyTime).toBeNull();
  await settings().insertOne({
    _id: projectId, enabled: true, revision: 1, time: "08:30", provider: "anthropic",
    count: 3, managerId: "a".repeat(24), brief: "Private project instructions", monthlyUsd: 10,
  });
  const legacy = await read();
  expect(legacy.dailyTime).toBe("08:30");
  expect(JSON.stringify(legacy)).not.toContain("Private project instructions");
  await settings().updateOne({_id:projectId},{$set:{dailySuggestions:false}});
  expect((await read()).dailyTime).toBeNull();
  expect((await call("get","/idea-library?view=saved")).body).not.toHaveProperty("dailyTime");
});

it("says why a draft stopped to whoever may try it again, and to nobody else",async()=>{
  await ideas().insertOne({_id:"stopped",projectId,title:"A safe first task",angle:"Brief",sources:[],createdAt:new Date().toISOString(),managerId:"x",state:"selected",provenance:{provider:"manual",model:"manual",runId:"m"}} as never);
  await jobs().insertOne({_id:"stopped-job",projectId,kind:"draft",ideaId:"stopped",channel:"instagram",format:"carousel",state:"failed",error:"The reason it stopped."} as never);
  expect((await call("get","/idea-library?view=production")).body.deliveries[0].error).toBe("The reason it stopped.");
  const role=await AccessRole.create({name:"Reads ideas",grants:[{resource:"ideas",action:"read",scope:"all"},{resource:"projects",action:"read",scope:"all"}]});
  const reader=await AdminUser.create({name:"Reader",email:"reader@example.test",role:"member",passwordHash:"unused",accessVersion:1,accessRoles:[{roleId:role.id,projectIds:null}]});
  await Project.updateOne({_id:projectId},{$set:{memberships:[{userId:reader.id,role:"contributor"}]}});
  const seen=await request(app).get(base+"/idea-library?view=production").auth(signAccessToken({sub:reader.id,email:reader.email,role:"member",ver:0}),{type:"bearer"});
  expect(seen.status,JSON.stringify(seen.body)).toBe(200);expect(seen.body.deliveries[0]).toMatchObject({state:"failed"});expect(seen.body.deliveries[0].error).toBeUndefined();
});
