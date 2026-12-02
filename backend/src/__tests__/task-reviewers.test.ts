import { beforeEach, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Employee } from "../modules/team/team.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Project } from "../modules/business/business.model.js";
import { Work } from "../modules/business/work.routes.js";
import { signAccessToken } from "../middleware/auth.js";
const app=createApp();
let projectId:string, foreignId:string, author:string, reviewer:string, other:string, owner:string;
const users:Record<string,InstanceType<typeof AdminUser>>={};
const tokens:Record<string,string>={};
const path=()=>"/api/v1/business/projects/"+projectId;
const get=(suffix:string,as="author")=>request(app).get(path()+suffix).auth(tokens[as],{type:"bearer"});
const create=(body:object,as="author")=>request(app).post(path()+"/tasks").auth(tokens[as],{type:"bearer"}).send(body);
const edit=(id:string,body:object,as="author")=>request(app).patch(path()+"/tasks/"+id).auth(tokens[as],{type:"bearer"}).send(body);
beforeEach(async()=>{
 for(const name of ["author","reviewer","other","owner"]){
  const u=await AdminUser.create({name,email:name+"@example.test",passwordHash:"unused",role:name==="owner"?"owner":"member",active:true,accessVersion:1});
  await Employee.create({name,email:u.email,status:"active"});users[name]=u;
  tokens[name]=signAccessToken({sub:u.id,email:u.email,role:u.role,ver:0});
 }
 author=users.author.id;reviewer=users.reviewer.id;other=users.other.id;owner=users.owner.id;
 const p=await Project.create({title:"Keeri fixture",kind:"internal",status:"active",memberships:[author,reviewer,other,owner].map(userId=>({userId,role:"contributor"}))});projectId=p.id;
 foreignId=(await Project.create({title:"Unrelated",kind:"internal",memberships:[{userId:author,role:"contributor"}]})).id;
 const role=await AccessRole.create({name:"Contributor",grants:[{resource:"projects",action:"read",scope:"project"},{resource:"tasks",action:"read",scope:"project"},{resource:"tasks",action:"create",scope:"project"},{resource:"tasks",action:"update",scope:"project"},{resource:"tasks",action:"review",scope:"own"}]});
 await AdminUser.updateMany({_id:{$in:[author,reviewer,other]}},{$set:{accessRoles:[{roleId:role.id,projectIds:[projectId]}]}});
});
it("creates own work with a distinct reviewer and persists task detail edits without assignment permission",async()=>{
 const r=await create({title:"New task",reviewerId:reviewer});expect(r.status,r.text).toBe(201);expect(r.body.item.assigneeId).toBe(author);
 const changed=await edit(r.body.item.id,{revision:0,title:"Updated brief",description:"Scope",priority:"high",dueDate:"2026-12-10"},"reviewer");expect(changed.status,changed.text).toBe(200);
 expect((await Work.findById(r.body.item.id))?.title).toBe("Updated brief");
 expect((await edit(r.body.item.id,{revision:1,assigneeId:other})).status).toBe(403);
 expect((await create({title:"Cannot delegate",assigneeId:other})).status).toBe(403);
});
it("rejects self review, viewers, inactive accounts and people outside the project",async()=>{
 expect((await create({title:"Self",reviewerId:author})).status).toBe(400);
 await Project.updateOne({_id:projectId},{$pull:{memberships:{userId:other}}});
 expect((await create({title:"Outside",reviewerId:other})).status).toBe(400);
 await AdminUser.updateOne({_id:reviewer},{$set:{active:false}});
 expect((await create({title:"Inactive",reviewerId:reviewer})).status).toBe(400);
 await AdminUser.updateOne({_id:reviewer},{$set:{active:true}});
 await Project.updateOne({_id:projectId,"memberships.userId":reviewer},{$set:{"memberships.$.role":"viewer"}});
 expect((await create({title:"Viewer",reviewerId:reviewer})).status).toBe(400);
});
it("only offers eligible reviewers and never broadens project or payroll access",async()=>{
 const choices=await get("/task-reviewers");expect(choices.status).toBe(200);expect(choices.body.items.map((u:{id:string})=>u.id).sort()).toEqual([author,reviewer,other,owner].sort());
 expect((await request(app).post('/api/v1/business/projects/'+foreignId+'/tasks').auth(tokens.author,{type:'bearer'}).send({title:'No'})).status).toBe(404);
 expect((await request(app).get('/api/v1/team/payroll').auth(tokens.author,{type:'bearer'})).status).toBe(403);
});
it("shows submitted tasks only in the assigned reviewer's review inbox and records changes requested",async()=>{
 const t=(await create({title:"Review me",reviewerId:reviewer})).body.item;
 await edit(t.id,{revision:0,status:"in-review"}).expect(200);
 const inbox=()=>request(app).get('/api/v1/team/self').auth(tokens.reviewer,{type:'bearer'});
 const r=await inbox();expect(r.body.reviews.map((t:{id:string})=>t.id)).toEqual([t.id]);expect(r.body.tasks).toEqual([]);expect(r.body.projects[0].tasksCreate).toBe(true);
 const wrong=await request(app).get('/api/v1/team/self').auth(tokens.other,{type:'bearer'});expect(wrong.body.reviews).toEqual([]);
 expect((await edit(t.id,{revision:1,status:"done"},"author")).status).toBe(403);
 expect((await edit(t.id,{revision:1,status:"done"},"other")).status).toBe(403);
 expect((await edit(t.id,{revision:1,status:"in-progress"},"reviewer")).status).toBe(400);
 await edit(t.id,{revision:1,status:"in-progress",comment:"Please include acceptance criteria"},"reviewer").expect(200);
 expect((await Work.findById(t.id))?.history.at(-1)?.action).toBe('changes-requested');
 expect((await inbox()).body.reviews).toEqual([]);
 await edit(t.id,{revision:2,status:"in-review"}).expect(200);
 await edit(t.id,{revision:3,status:"done"},"reviewer").expect(200);
 expect((await Work.findById(t.id))?.history.at(-1)?.action).toBe('accepted');
});
it("allows review-only roles to decide without granting ordinary edits",async()=>{
 const t=(await create({title:"Read and review",reviewerId:reviewer})).body.item;
 const role=await AccessRole.create({name:"Reviewer only",grants:[{resource:"projects",action:"read",scope:"project"},{resource:"tasks",action:"read",scope:"own"},{resource:"tasks",action:"review",scope:"own"}]});
 await AdminUser.updateOne({_id:reviewer},{$set:{accessRoles:[{roleId:role.id,projectIds:[projectId]}]}});
 await edit(t.id,{revision:0,status:"in-review"}).expect(200);
 const r=await get('/tasks/'+t.id,'reviewer');expect(r.status).toBe(200);expect(r.body.item.capabilities).toMatchObject({update:false,review:true});
 expect((await get('/tasks','reviewer')).body.items.map((t:{id:string})=>t.id)).toEqual([t.id]);
 expect((await edit(t.id,{revision:1,title:'Cannot edit'},'reviewer')).status).toBe(403);
 await edit(t.id,{revision:1,status:'done'},'reviewer').expect(200);
});
it("rejects stale decisions and reviewer revocation immediately",async()=>{
 const t=(await create({title:"Revision safe",reviewerId:reviewer})).body.item;
 await edit(t.id,{revision:0,status:"in-review"}).expect(200);
 await edit(t.id,{revision:1,description:'Latest brief'}).expect(200);
 expect((await edit(t.id,{revision:1,status:'done'},'reviewer')).status).toBe(409);
 await edit(t.id,{revision:2,reviewerId:other}).expect(200);
 expect((await edit(t.id,{revision:3,status:'done'},'reviewer')).status).toBe(403);
 const r=await request(app).get('/api/v1/team/self').auth(tokens.reviewer,{type:'bearer'});expect(r.body.reviews).toEqual([]);
 await edit(t.id,{revision:3,status:'done'},'other').expect(200);
});
it("prevents changing a reviewer during approval and keeps content task workflow protected",async()=>{
 const t=(await create({title:"Separate edits",reviewerId:reviewer})).body.item;
 await edit(t.id,{revision:0,status:"in-review"}).expect(200);
 expect((await edit(t.id,{revision:1,status:'done',reviewerId:other},'reviewer')).status).toBe(409);
 await Work.updateOne({_id:t.id},{$set:{contentItemId:'linked-content'}});
 expect((await edit(t.id,{revision:1,status:'done'},'reviewer')).status).toBe(409);
 expect((await edit(t.id,{revision:1,reviewerId:other},'author')).status).toBe(409);
});
it("honors review permission revocation and prevents assignment to the selected reviewer",async()=>{
 const t=(await create({title:"Revocable review",reviewerId:reviewer})).body.item;
 expect((await edit(t.id,{revision:0,assigneeId:reviewer},'owner')).status).toBe(400);
 await edit(t.id,{revision:0,status:'in-review'}).expect(200);
 const role=await AccessRole.create({name:'Review revoked',grants:[{resource:'projects',action:'read',scope:'project'},{resource:'tasks',action:'read',scope:'project'},{resource:'tasks',action:'update',scope:'project'}]});
 await AdminUser.updateOne({_id:reviewer},{$set:{accessRoles:[{roleId:role.id,projectIds:[projectId]}]}});
 expect((await edit(t.id,{revision:1,status:'done'},'reviewer')).status).toBe(403);
 const inbox=await request(app).get('/api/v1/team/self').auth(tokens.reviewer,{type:'bearer'});expect(inbox.body.reviews).toEqual([]);
 expect((await get('/task-reviewers')).body.items.map((u:{id:string})=>u.id)).not.toContain(reviewer);
});
it("removes review authority when a contributor becomes a viewer",async()=>{
 const t=(await create({title:'Membership revoked',reviewerId:reviewer})).body.item;
 await edit(t.id,{revision:0,status:'in-review'}).expect(200);
 await Project.updateOne({_id:projectId,'memberships.userId':reviewer},{$set:{'memberships.$.role':'viewer'}});
 expect((await edit(t.id,{revision:1,status:'done'},'reviewer')).status).toBe(403);
 const inbox=await request(app).get('/api/v1/team/self').auth(tokens.reviewer,{type:'bearer'});expect(inbox.body.reviews).toEqual([]);
});
