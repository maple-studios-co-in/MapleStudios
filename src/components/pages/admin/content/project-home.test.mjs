import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./studio/load-module.mjs";
const {contentView,contentPath,projectHome,nextPlannedPost} = loadModule("./project-home.ts",import.meta.url);
const {applyPlanTimes,weeklyRows,planWeek,calendarDate} = loadModule("./post-plan.ts",import.meta.url);
const {dayKey,toInstant} = loadModule("./api.ts",import.meta.url);
const variant = (channel,status="idea",intendedAt=null)=>({channel,status,intendedAt,revision:0});
const draft = (...variants)=>({variants,title:"Test",revision:1,contributorIds:[],capabilities:{update:true}});

test("old links respect content, channel and idea permissions",()=>{
  assert.equal(contentView("channels",true,true,false),"home");
  assert.equal(contentView("production",true,false,false),"production");
  assert.equal(contentView("topics",true,false,true),"home");
  assert.equal(contentView("topics",true,true,false),"topics");
  assert.equal(contentView("review",false,true,true),"channels");
  assert.equal(contentView("home",false,true,false),null);
  assert.equal(contentPath("project=demo&connected=true&item=123&error=foo","review"),"/admin/content?project=demo&view=review");
});

test("one resume action per creative, changes first, separate review per channel",()=>{
  const shared = draft(variant("instagram"),variant("linkedin","changes_requested"),variant("facebook","in_review"),variant("x","in_review"));
  const mine = {...draft(),ownerId:"me"};
  const {drafts,reviews}=projectHome([draft(),mine,shared,draft(variant("x","approved"),variant("instagram","published")),{...shared,archived:true}],"me");
  assert.equal(drafts.length,3);
  assert.equal(drafts[0].variant.channel,"linkedin");
  assert.equal(drafts[1].item,mine);
  assert.deepEqual(reviews.map(r=>r.variant.channel),["facebook","x"]);
});

test("Monday to Sunday in India across year end, including a local midnight",()=>{
  const week=planWeek("2027-01-03");
  assert.equal(week[0],"2026-12-28");
  assert.equal(week[6],"2027-01-03");
  assert.deepEqual(planWeek("2026-12-28"),week);
  const midnight=toInstant("2027-01-01T00:00");
  assert.equal(midnight,"2026-12-31T18:30:00.000Z");
  const item=draft(variant("facebook","idea",toInstant("2027-01-01T09:30")),variant("instagram","approved",midnight),variant("x"),variant("linkedin","idea",toInstant("2027-01-04T00:00")));
  const plan=weeklyRows([item,{...item,archived:true}],week,"all",dayKey);
  assert.deepEqual([...plan.values()].flat().map(r=>r.variant.channel),["instagram","facebook"]);
  assert.equal(plan.get("2027-01-01").length,2);
  assert.equal(weeklyRows([item],week,"facebook",dayKey).get("2027-01-01").length,1);
});

const times=["instagram","linkedin"].map((channel,i)=>({channel,intendedAt:toInstant("2027-01-01T1"+i+":30")}));
const both=draft(...times.map(t=>variant(t.channel)));
test("plan saves only dates with the latest item revision and per-platform revision",async()=>{
  const saved=[], writes=[];
  await applyPlanTimes(both,times,async(channel,patch)=>{
    writes.push({channel,...patch});
    return {...both,revision:patch.revision+1};
  },item=>saved.push(item.revision));
  assert.deepEqual(writes,times.map((t,i)=>({...t,revision:i+1,variantRevision:0})));
  assert.deepEqual(saved,[2,3]);
});
test("a partial failure preserves progress and never replays the first write",async()=>{
  const saved=[], writes=[];
  await assert.rejects(applyPlanTimes(both,times,async channel=>{
    writes.push(channel);
    if(channel==="linkedin")throw Error("Conflict");
    return {...both,revision:2};
  },item=>saved.push(item.revision)),/Conflict/);
  assert.deepEqual(writes,["instagram","linkedin"]);
  assert.deepEqual(saved,[2]);
});
test("lost permission, locks, archives, prior dates and non-drafts stop planning",async()=>{
  for (const override of [{capabilities:{}},{publishingLock:"busy"},{archived:true},{variants:[]},
    {variants:[variant("instagram","approved")]},{variants:[variant("instagram","idea",times[0].intendedAt)]}]) {
    await assert.rejects(applyPlanTimes({...both,...override},times,assert.fail,assert.fail),/saved draft/);
  }
});

test("calendar follows the chosen week and rejects invalid dates from links",()=>{
  assert.equal(calendarDate("2028-02-29","today"),"2028-02-29");
  for(const bad of [null,"","2026-02-29","2026-06-32","today!"])assert.equal(calendarDate(bad,"today"),"today");
  assert.equal(contentPath("project=demo&day=2028-02-29&platform=x","home"),"/admin/content?project=demo&view=home");
});
test("project views preserve scope and count channel stages separately from publishing dates",()=>{
 const {productionBreakdown}=loadModule("./project-home.ts",import.meta.url);
 assert.equal(contentView("media",true,false,false),"media");
 assert.equal(contentView("analytics",false,false,false),null);
 assert.equal(contentPath("item=old&project=chosen&day=2026-12-16","media"),"/admin/content?project=chosen&view=media");
 const map=productionBreakdown([draft(variant("instagram","ready","2026-01-01"),variant("x","published")),draft(variant("instagram","approved")), {...draft(variant("x","idea")),archived:true}]);
 assert.deepEqual(map.get("instagram"),{draft:1,review:0,approved:1,published:0});
 assert.deepEqual(map.get("x"),{draft:0,review:0,approved:0,published:1});
});

test("default and explicit project resolve consistently for the planner", () => {
  const {resolveProject,marketingProject}=loadModule("./project-home.ts",import.meta.url);
  const projects=[{id:"other"},{id:marketingProject}];
  assert.equal(resolveProject(projects,null),marketingProject);
  assert.equal(resolveProject(projects,"other"),"other");
  assert.equal(resolveProject(projects.slice(0,1),"unavailable"),"other");
  assert.equal(resolveProject([],null),"");
  assert.equal(contentView("saved",true,true,false),"saved");
  assert.equal(contentView("saved",true,false,false),"home");
});

test("closing a linked draft clears it, keeping the origin or a local Tasks return path",()=>{
  const {closeDraftPath}=loadModule("./project-home.ts",import.meta.url);
  const base="project=abc&view=review&item=123";
  assert.equal(closeDraftPath(base),"/admin/content?project=abc&view=review");
  const target="/admin/tasks?task=42&filter=mine&view=list";
  assert.equal(closeDraftPath(base+"&returnTo="+encodeURIComponent(target)),target);
  for(const path of ["//example.test","https://example.test","/admin/tasks/../leads","/admin/tasks#test","javascript:alert(1)"]){
    assert.equal(closeDraftPath(base+"&returnTo="+encodeURIComponent(path)),"/admin/content?project=abc&view=review");
  }
  assert.equal(contentPath(base+"&returnTo="+encodeURIComponent(target),"saved"),"/admin/content?project=abc&view=saved");
});

test("Home resumes the next active channel, ignoring earlier publications, archived and untimed work",()=>{
  const now=Date.parse("2027-01-01");
  const next=variant("linkedin","approved","2027-01-05");
  const items=[
    draft(variant("instagram","published","2027-01-02"),variant("instagram","idea","2026-12-31")),
    {...draft(variant("instagram","in_review","2027-01-03")),archived:true},
    draft(variant("instagram")),
  ];
  assert.equal(nextPlannedPost(items,now),undefined);
  items.push(draft(variant("instagram","in_review","2027-01-07"),next));
  assert.equal(nextPlannedPost(items,now).variant,next);
});
