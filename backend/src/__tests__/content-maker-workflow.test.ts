import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Employee } from "../modules/team/team.model.js";
import { Project } from "../modules/business/business.model.js";
import { Work } from "../modules/business/work.routes.js";
import { AccessRole } from "../modules/access/model.js";
import { signAccessToken } from "../middleware/auth.js";
import { db, items } from "../modules/content/storage.js";
import { createItem } from "../modules/content/workflow.js";

const app = createApp();
let maker: string, next: string, outsider: string, base: string, taskId: string;
const token = (id: string) => signAccessToken({sub:id,email:id+"@example.test",role:"member",ver:0});
const call = (method: "get"|"post"|"patch", suffix = "", actor = maker) => request(app)[method](base+suffix).auth(token(actor),{type:"bearer"});
beforeEach(async()=>{
  for(const name of ["content_items","content_control","content_ai_jobs"]) await db().collection(name).deleteMany({});
  const role=await AccessRole.create({name:"Assigned maker",grants:[
    {resource:"content",action:"read",scope:"project"},
    ...["update","upload","download","submit"].map(action=>({resource:"content",action,scope:"own"})),
  ]});
  const users=[];
  for(let i=0;i<3;i++){
    const id=new mongoose.Types.ObjectId().toString();
    await AdminUser.create({_id:id,name:`Maker ${i}`,email:id+"@example.test",role:"member",passwordHash:"unused",accessRoles:[{roleId:role.id,projectIds:null}]});
    await Employee.create({name:`Maker ${i}`,email:id+"@example.test",status:"active",contractStart:"2026-12-01"});
    users.push(id);
  }
  [maker,next,outsider]=users as [string,string,string];
  const project=await Project.create({kind:"internal",title:"Marketing",status:"draft",memberships:[{userId:maker,role:"contributor"},{userId:next,role:"contributor"}]});
  const item=createItem(project.id,{title:"Studio story",format:"carousel",channels:["instagram"],ownerId:maker},maker);
  item.variants[0]!.script="Saved narration";
  item.variants[0]!.assets=[{id:new mongoose.Types.ObjectId().toString(),mime:"video/mp4",sha256:"hash",size:11052417}];
  taskId=new mongoose.Types.ObjectId().toString();
  const inserted=await items().insertOne({...item,productionTaskId:taskId});
  await Work.create({_id:taskId,projectId:project.id,kind:"tasks",title:"instagram carousel: Studio story",assigneeId:maker,status:"ready",contentItemId:inserted.insertedId.toString()});
  base=`/api/v1/content/projects/${project.id}/items/${inserted.insertedId}`;
});

it("explains an MP4/carousel mismatch and submits the same saved file after the maker chooses reel",async()=>{
  const detail=await call("get");
  expect(detail.status).toBe(200);
  expect(detail.body.item.reviewReadiness.instagram.ready).toBe(false);
  expect(detail.body.item.reviewReadiness.instagram.issues.join(" ")).toMatch(/carousel.*images/i);
  const denied=await call("post","/variants/instagram/submit").send({revision:0,variantRevision:0});
  expect(denied.status).toBe(400);
  const changed=await call("post","/delivery").send({revision:0,fromChannel:"instagram",channel:"instagram",format:"reel"});
  expect(changed.status,JSON.stringify(changed.body)).toBe(200);
  expect(changed.body.item.reviewReadiness.instagram.ready).toBe(true);
  expect(changed.body.item.variants[0].assets).toEqual(detail.body.item.variants[0].assets);
  const submitted=await call("post","/variants/instagram/submit").send({revision:changed.body.item.revision,variantRevision:changed.body.item.variants[0].revision});
  expect(submitted.status,JSON.stringify(submitted.body)).toBe(200);
  expect(submitted.body.item.variants[0].snapshot.format).toBe("reel");
  expect(submitted.body.item.variants[0].snapshot.assets).toHaveLength(1);
  expect((await Work.findById(taskId))?.title).toBe("instagram reel: Studio story");
});

it("hands off assigned work only to an eligible project maker and removes former own-only editing",async()=>{
  expect((await call("post","/handoff").send({revision:0,ownerId:outsider})).status).toBe(400);
  expect((await call("post","/handoff",next).send({revision:0,ownerId:next})).status).toBe(403);
  const result=await call("post","/handoff").send({revision:0,ownerId:next});
  expect(result.status,JSON.stringify(result.body)).toBe(200);
  expect(result.body.item.ownerId).toBe(next);
  expect(result.body.item.capabilities.update).toBe(false);
  expect((await Work.findById(taskId))?.assigneeId).toBe(next);
  expect((await call("patch").send({revision:1,title:"Former maker edit"})).status).toBe(403);
  expect((await call("post","/handoff",next).send({revision:0,ownerId:maker})).status).toBe(409);
  const nextDetail=await call("get","",next);
  expect(nextDetail.body.item.capabilities.submit).toBe(true);
  expect(nextDetail.body.item.capabilities.review).toBe(false);
});

it("rejects unsupported delivery combinations and preserves review history when changing platform",async()=>{
  expect((await call("post","/delivery").send({revision:0,fromChannel:"instagram",channel:"x",format:"reel"})).status).toBe(400);
  const first=await call("post","/delivery").send({revision:0,fromChannel:"instagram",channel:"instagram",format:"reel"});
  const sent=await call("post","/variants/instagram/submit").send({revision:first.body.item.revision,variantRevision:first.body.item.variants[0].revision});
  const changed=await call("post","/delivery").send({revision:sent.body.item.revision,fromChannel:"instagram",channel:"facebook",format:"reel"});
  expect(changed.status,JSON.stringify(changed.body)).toBe(200);
  expect(changed.body.item.variants[0].channel).toBe("facebook");
  expect(changed.body.item.variants[0].status).toBe("in_production");
  expect(changed.body.item.variants[0].snapshot).toBeNull();
  expect(changed.body.item.history.find((h:{action:string})=>h.action==="submit").snapshot.channel).toBe("instagram");
  expect((await call("post","/delivery").send({revision:0,fromChannel:"facebook",channel:"instagram",format:"reel"})).status).toBe(409);
});

it("makes the creator the owner of a new post, so a maker can edit what they start",async()=>{
  const collection=base.slice(0,base.lastIndexOf("/"));
  const role=await AccessRole.create({name:"Starts posts",grants:[{resource:"content",action:"create",scope:"project"}]});
  await AdminUser.updateMany({},{$push:{accessRoles:{roleId:role.id,projectIds:null}}});
  const start=(who:string,body:object)=>request(app).post(collection).auth(token(who),{type:"bearer"}).send({title:"New story",format:"carousel",channels:["instagram"],...body});
  const mine=await start(maker,{});
  expect(mine.status,JSON.stringify(mine.body)).toBe(201);
  expect(mine.body.item.ownerId).toBe(maker);
  // Their permission to edit covers only their own posts.
  const edited=await request(app).patch(`${collection}/${mine.body.item.id}`).auth(token(maker),{type:"bearer"}).send({revision:0,brief:"What it is about"});
  expect(edited.status,JSON.stringify(edited.body)).toBe(200);
  expect((await request(app).patch(`${collection}/${mine.body.item.id}`).auth(token(next),{type:"bearer"}).send({revision:1,brief:"Not theirs"})).status).toBe(403);
  // Left out on purpose, or made by someone who does not work on the project.
  expect((await start(maker,{ownerId:null})).body.item.ownerId).toBeNull();
  await AdminUser.create({_id:new mongoose.Types.ObjectId(),name:"Olive",email:"olive@example.test",role:"owner",passwordHash:"unused"});
  const olive=String((await AdminUser.findOne({email:"olive@example.test"}))!._id);
  const unheld=await request(app).post(collection).auth(signAccessToken({sub:olive,email:"olive@example.test",role:"owner",ver:0}),{type:"bearer"}).send({title:"From outside the project",format:"carousel"});
  expect(unheld.status,JSON.stringify(unheld.body)).toBe(201);expect(unheld.body.item.ownerId).toBeNull();
  expect((await start(outsider,{})).status).not.toBe(201);
  // Naming someone else still takes the permission to assign.
  expect((await start(maker,{ownerId:next})).status).toBe(403);
});

it("says in the history when a save kept the files, so a later caption does not make old images look new",async()=>{
  const save=(revision:number,body:object)=>call("put","/variants/instagram").send({revision,variantRevision:revision,...body});
  const caption=await save(0,{caption:"A new caption"});
  expect(caption.status,JSON.stringify(caption.body)).toBe(200);
  expect(caption.body.item.history.at(-1)).toMatchObject({action:"edit_variant",channel:"instagram",reason:"Same files"});
  const files=await save(1,{assets:[]});
  expect(files.status,JSON.stringify(files.body)).toBe(200);
  expect(files.body.item.history.at(-1).reason).toBeUndefined();
});
