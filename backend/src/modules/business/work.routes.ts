import { can, assertPermission, requireAnyPermission, scopeFilter, type PolicyRequest } from "../access/policy.js";
import { Router } from "express";
import { Schema, Types, type InferSchemaType } from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import {
  projectFor,
  projectMemberships,
  validateAssignments,
} from "./business.access.js";
import { businessOptions, registered, Project } from "./business.model.js";
import { AdminUser } from "../auth/admin.model.js";
import { Employee } from "../team/team.model.js";
import { managerEmails } from "../team/reporting.js";
import { taskNotices } from "../notify/task-notices.js";
import { date, id, text, revision, reference } from "./business.schema.js";

import { requireOnboarding } from "./onboarding.js";
const taskStates = [
  "backlog",
  "ready",
  "in-progress",
  "in-review",
  "done",
  "blocked",
] as const;
const milestoneStates = ["planned", "active", "done"] as const;
const optionalDate = z.union([date, z.literal("")]);
const optionalId = z.union([id, z.literal("")]);
const plan = z
  .object({
    title: text(200).min(1),
    description: text(4000).default(""),
    dueDate: optionalDate.default(""),
  })
  .strict();
const taskDraft = plan.extend({
  assigneeId: optionalId.default(""),
  reviewerId: optionalId.default(""),
  milestoneId: optionalId.default(""),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
});
const execution = z
  .object({
    status: z.enum(taskStates).optional(),
    blockedReason: text(1000).optional(),
    reference: reference.optional(),
    comment: text(2000).min(1).optional(),
  })
  .strict();
const milestoneDraft = plan.extend({
  status: z.enum(milestoneStates).default("planned"),
});
const workSchema = new Schema(
  {
    projectId: { type: String, required: true },
    kind: { type: String, enum: ["tasks", "milestones"], required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    assigneeId: { type: String, default: "" },
    reviewerId: { type: String, default: "" },
    milestoneId: { type: String, default: "" },
    priority: { type: String, default: "normal" },
    status: { type: String, required: true },
    blockedReason: { type: String, default: "" },
    reference: { type: String, default: "" },
    deleted: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
    contentItemId: String,
    contentRevision: Number,
    history: {
      type: [
        new Schema(
          {
            actor: String,
            at: Date,
            action: String,
            comment: String,
            status: String,
            reference: String,
            changed: [String],
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  businessOptions,
);
workSchema.index({ projectId: 1, kind: 1, dueDate: 1 });
export const Work = registered<InferSchemaType<typeof workSchema>>(
  "BusinessWork",
  workSchema,
);
export const workRoutes = Router({ mergeParams: true });
type ProjectDoc = Awaited<ReturnType<typeof projectFor>>;
/**
 * Someone above the assignee in the reporting lines may review that person's tasks without a review permission, but only
 * in a project they can already open with its whole task list. The line adds the decision, never the access: a content
 * manager without the project's tasks gains nothing here, and content itself is still approved in the content item.
 */
async function reviewsAsManager(req: PolicyRequest, task: {projectId:string; assigneeId?:string|null}) {
  const ctx = {projectId:task.projectId};
  return !!task.assigneeId && !!req.admin && await can(req,"projects","read",ctx) && await can(req,"tasks","read",ctx) &&
    (await managerEmails(task.assigneeId)).includes(req.admin.email);
}
export async function canReviewTask(req: PolicyRequest, task: {projectId:string; assigneeId?:string|null; reviewerId?:string|null}) {
  if (task.assigneeId === req.admin?.id) return false;
  if (await can(req,"tasks","review",{projectId:task.projectId})) return true;
  if (await reviewsAsManager(req,task)) return true;
  if (!task.reviewerId || task.reviewerId !== req.admin?.id || !await can(req,"tasks","review",{projectId:task.projectId,ownerId:task.reviewerId})) return false;
  const project = await Project.findById(task.projectId);
  return !!project && projectMemberships(project).some(m=>m.userId===req.admin!.id && m.role!=="viewer") && !!await Employee.exists({email:req.admin!.email,status:"active"});
}
async function canReadWork(req: PolicyRequest, kind: "tasks" | "milestones", row: {projectId:string; assigneeId?:string|null; reviewerId?:string|null}) {
  return await can(req, kind, "read", {projectId:row.projectId, ownerId:row.assigneeId || undefined}) ||
    (kind === "tasks" && !!row.reviewerId && await can(req, kind, "read", {projectId:row.projectId, ownerId:row.reviewerId}));
}
type WorkRow = {_id:unknown; projectId:string; assigneeId?:string|null; reviewerId?:string|null; toJSON:()=>object};
/** What a list may say about tasks the caller was already allowed to read: what they can do with each, and how many comments it has. */
export async function taskRows(req: PolicyRequest, rows: WorkRow[]) {
  // Rights depend only on the project and the people on a task, so each combination is worked out once.
  const known = new Map<string, Promise<Record<"update"|"assign"|"review",boolean>>>();
  const rights = (t: WorkRow) => {
    const key = [t.projectId,t.assigneeId,t.reviewerId].join("/"), ctx = {projectId:t.projectId,ownerId:t.assigneeId||undefined};
    if (!known.has(key)) known.set(key,(async()=>({update:await can(req,"tasks","update",ctx),assign:await can(req,"tasks","assign",ctx),review:await canReviewTask(req,t)}))());
    return known.get(key)!;
  };
  const counts = new Map((await Work.aggregate<{_id:unknown;n:number}>([
    {$match:{_id:{$in:rows.map(t=>t._id)}}},
    {$project:{n:{$size:{$filter:{input:{$ifNull:["$history",[]]},as:"h",cond:{$gt:["$$h.comment",""]}}}}}},
  ])).map(c=>[String(c._id),c.n]));
  return Promise.all(rows.map(async t=>({...t.toJSON(),comments:counts.get(String(t._id))??0,capabilities:await rights(t)})));
}
/** The fields every task list returns. History and the description stay with the single task. */
export const taskFields = "title projectId status dueDate assigneeId reviewerId milestoneId priority blockedReason revision kind contentItemId archived updatedAt";
/** Teammates with review access, then the people above the assignee who can open this project's tasks. */
async function taskReviewers(p: ProjectDoc, assigneeId?: string|null) {
  const ids = projectMemberships(p).filter(m=>m.role!=="viewer").map(m=>m.userId);
  const users = await AdminUser.find({_id:{$in:ids},active:{$ne:false},setupPending:{$ne:true}}).select("name email role");
  const eligible = await Promise.all(users.map(async u=>{
    if (u.role !== "owner" && !await Employee.exists({email:u.email,status:"active"})) return null;
    const req = {admin:{id:u.id,email:u.email,role:u.role}};
    const ctx = {projectId:String(p._id),ownerId:u.id};
    return await can(req,"projects","read",ctx) && await can(req,"tasks","read",ctx) && await can(req,"tasks","review",ctx) ? {id:u.id,name:u.name} : null;
  }));
  const listed: {id:string;name:string;manager?:true}[] = eligible.filter(u=>u!==null);
  const projectId = String(p._id);
  for (const email of await managerEmails(assigneeId)) {
    const known = await AdminUser.findOne({email,active:{$ne:false},setupPending:{$ne:true}}).select("name email role");
    if (!known || known.id === assigneeId) continue;
    const row = listed.find(u=>u.id===known.id);
    if (row) row.manager = true;
    else if (await reviewsAsManager({admin:{id:known.id,email:known.email,role:known.role}},{projectId,assigneeId})) listed.push({id:known.id,name:known.name,manager:true});
  }
  return listed;
}
async function checkReviewer(p: ProjectDoc, task: {assigneeId?:string|null;reviewerId?:string|null}) {
  if (!task.reviewerId) return;
  if (task.reviewerId === task.assigneeId) throw AppError.badRequest("Choose a reviewer other than the assignee.");
  if (!(await taskReviewers(p,task.assigneeId)).some(u=>u.id===task.reviewerId)) throw AppError.badRequest("Choose an active project teammate with task review access, or someone the assignee reports to who can open this project.");
}
workRoutes.get("/projects/:id/task-reviewers", requireAnyPermission("tasks","read"), async(req,res)=>{
  requireOnboarding();
  const p = await projectFor(req,String(req.params.id));
  const { assigneeId } = z.object({assigneeId:optionalId.default("")}).parse(req.query);
  res.json({items:await taskReviewers(p,assigneeId)});
});
async function checkAssignment(
  p: ProjectDoc,
  input: { assigneeId?: string; milestoneId?: string },
) {
  if (input.assigneeId) {
    if (
      !projectMemberships(p).some(
        (m) => m.userId === input.assigneeId && m.role !== "viewer",
      )
    )
      throw AppError.badRequest("Choose a contributing project teammate.");
    await validateAssignments([input.assigneeId]);
  }
  if (
    input.milestoneId &&
    !(await Work.exists({
      _id: input.milestoneId,
      kind: "milestones",
      projectId: String(p._id),
    }))
  )
    throw AppError.badRequest("Choose a milestone from this project.");
}
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
for (const kind of ["tasks", "milestones"] as const) {
  const path = "/projects/:id/" + kind;
  workRoutes.get(path, requireAnyPermission(kind,"read"), async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    const { page, limit } = pageQuery.parse(req.query);
    const filter = { deleted:{$ne:true}, projectId: String(p._id), kind, ...await scopeFilter(req,kind,"read",{project:"projectId",owner:kind === "tasks" ? ["assigneeId","reviewerId"] : "assigneeId"}) };
    const [items, total, done] = await Promise.all([
      Work.find(filter)
        .select(taskFields)
        .sort({ _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Work.countDocuments(filter),
      Work.countDocuments({ ...filter, status: "done" }),
    ]);
    res.json({
      items: kind === "tasks" ? await taskRows(req,items) : items,
      done,
      meta: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  });
  workRoutes.get(path + "/:workId", async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    const item = await Work.findOne({
      _id: id.parse(req.params.workId),deleted:{$ne:true},
      projectId: String(p._id),
      kind,
    }).select("-history");
    if (!item) throw AppError.notFound();
    if (!await canReadWork(req,kind,item)) throw AppError.forbidden("Missing permission to read this task.");
    const linked =
      kind === "tasks" && item.milestoneId
        ? await Work.findOne({
            _id: item.milestoneId,
            projectId: String(p._id),
            kind: "milestones",
          }).select("title")
        : null;
    const reviewer = item.reviewerId ? await AdminUser.findById(item.reviewerId).select("name") : null;
    res.json({ item: { ...item.toJSON(), reviewerName:reviewer?.name, milestoneTitle: linked?.title,capabilities:Object.fromEntries(await Promise.all(["update","assign","review","delete","archive","restore"].map(async action=>[action,kind === "tasks" && action === "review" ? await canReviewTask(req,item) : await can(req,kind,action,{projectId:String(p._id),ownerId:item.assigneeId||undefined})]))) } });
  });
  workRoutes.get(path + "/:workId/history", async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    const { page, limit } = pageQuery.parse(req.query);
    const accessible=await Work.findOne({_id:id.parse(req.params.workId),projectId:String(p._id),kind});
    if(!accessible)throw AppError.notFound();
    if (!await canReadWork(req,kind,accessible)) throw AppError.forbidden("Missing permission to read this task.");
    const [slice] = await Work.aggregate([
      {
        $match: {
          _id: new Types.ObjectId(id.parse(req.params.workId)),
          projectId: String(p._id),
          kind,
        },
      },
      {
        $project: {
          total: { $size: "$history" },
          items: {
            $slice: [{ $reverseArray: "$history" }, (page - 1) * limit, limit],
          },
        },
      },
    ]);
    if (!slice) throw AppError.notFound();
    const names = new Map((await AdminUser.find({email:{$in:slice.items.map((h:{actor?:string})=>h.actor)}}).select("name email")).map(u=>[u.email,u]));
    res.json({
      items: slice.items.map((h:{actor?:string})=>({...h,actorId:names.get(h.actor??"")?.id??"",actorName:names.get(h.actor??"")?.name??""})),
      meta: {
        page,
        limit,
        total: slice.total,
        pages: Math.max(1, Math.ceil(slice.total / limit)),
      },
    });
  });
  workRoutes.post(path, async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    await assertPermission(req,kind,"create",{projectId:String(p._id)});
    const canAssign = await can(req,kind,"assign",{projectId:String(p._id)});
    if(req.body.assigneeId && req.body.assigneeId !== req.admin!.id && !canAssign) throw AppError.forbidden("Missing permission: tasks.assign.");
    if (["archived", "completed"].includes(p.status))
      throw AppError.conflict("Reopen the project before adding work.");
    const input =
      kind === "tasks"
        ? taskDraft.extend({status:z.enum(["backlog","ready","in-progress"]).default("backlog")}).parse(req.body)
        : milestoneDraft.parse(req.body);
    if ("assigneeId" in input) {
      if (!canAssign) input.assigneeId = req.admin!.id;
      await checkAssignment(p, input);
      await checkReviewer(p, input);
    }
    const status = "status" in input ? input.status : "backlog";
    const item = await Work.create({
        ...input,
        kind,
        status,
        projectId: String(p._id),
        history: [
          {
            actor: req.admin!.email,
            at: new Date(),
            action: "created",
            status,
          },
        ],
      });
    if (kind === "tasks") await taskNotices(req,{title:p.title,memberships:projectMemberships(p)},null,item,undefined,()=>taskReviewers(p,item.assigneeId));
    res.status(201).json({ item: kind === "tasks" ? (await taskRows(req,[item]))[0] : item });
  });
  workRoutes.patch(path + "/:workId", async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    const row = await Work.findOne({
      _id: id.parse(req.params.workId),deleted:{$ne:true},
      projectId: String(p._id),
      kind,
    });
    if (!row) throw AppError.notFound();
    if(row.archived)throw AppError.conflict("Restore this work before editing it.");
    const context={projectId:String(p._id),ownerId:row.assigneeId||undefined};
    if("assigneeId" in req.body)await assertPermission(req,kind,"assign",context);
    const canReview = kind === "tasks" && await canReviewTask(req,row);
    if (["archived", "completed"].includes(p.status))
      throw AppError.conflict("Reopen the project before changing work.");
    const schema =
      kind === "milestones"
        ? milestoneDraft
            .partial()
            .extend({ revision, comment: text(2000).min(1).optional() })
        : taskDraft.partial().merge(execution).extend({ revision });
    const {
      revision: rev,
      comment,
      ...fields
    } = schema.strict().parse(req.body);
    const reviewDecision = kind === "tasks" && row.status === "in-review" && canReview &&
      (fields.status === "done" || fields.status === "in-progress") && Object.keys(fields).every(key=>key==="status");
    if (!reviewDecision) await assertPermission(req,kind,"update",context);
    if (reviewDecision && fields.status === "in-progress" && !comment) throw AppError.badRequest("Explain the changes needed before returning this task.");
    if (!comment && !Object.keys(fields).length)
      throw AppError.badRequest("Add a change or comment.");
    if (row.revision !== rev)
      throw AppError.conflict("Work changed. Refresh before saving.");
    if (kind === "tasks") {
      if ("reviewerId" in fields || "assigneeId" in fields || fields.status === "in-review")
        await checkReviewer(p,{assigneeId: "assigneeId" in fields ? fields.assigneeId : row.assigneeId, reviewerId: "reviewerId" in fields ? fields.reviewerId : row.reviewerId});
      if (row.contentItemId && ("assigneeId" in fields || "reviewerId" in fields || "status" in fields))
        throw AppError.conflict("Change assignment, reviewer and production status through the linked content item.");
      if ("assigneeId" in fields || "milestoneId" in fields)
        await checkAssignment(
          p,
          taskDraft
            .partial()
            .pick({ assigneeId: true, milestoneId: true })
            .strip()
            .parse(fields),
        );
      if (
        fields.status === "done" &&
        (!canReview || row.status !== "in-review")
      )
        throw AppError.forbidden(
          "The assigned reviewer or a project approver must accept submitted work. You cannot approve your own task.",
        );
      if (
        fields.status === "done" &&
        Object.keys(fields).some((key) => key !== "status")
      )
        throw AppError.conflict(
          "Save edits before accepting the reviewed task.",
        );
      if (
        row.status === "done" &&
        Object.keys(fields).length &&
        (!canReview || !fields.status || fields.status === "done")
      )
        throw AppError.conflict(
          "Reopen this task before editing accepted work.",
        );
      if (
        (fields.status ?? row.status) === "blocked" &&
        !(
          ("blockedReason" in fields
            ? fields.blockedReason
            : row.blockedReason) || ""
        ).trim()
      )
        throw AppError.badRequest("Give a reason for the block.");
    }
    if (row.history.length >= 1000)
      throw AppError.conflict("This work item has reached its history limit.");
    if (reviewDecision) {
      if (!await canReviewTask(req,row)) throw AppError.forbidden("Task review access changed. Refresh this task.");
    } else await assertPermission(req,kind,"update",context);
    if("assigneeId" in req.body)await assertPermission(req,kind,"assign",context);
    const item = await Work.findOneAndUpdate(
      { _id: row._id, revision: rev },
      {
        $set: fields,
        $inc: { revision: 1 },
        $push: {
          history: {
            actor: req.admin!.email,
            at: new Date(),
            action:
              fields.status === "done"
                ? "accepted"
                : reviewDecision ? "changes-requested"
                : comment && !Object.keys(fields).length
                  ? "commented"
                  : "updated",
            status: fields.status ?? row.status,
            comment,
            reference: "reference" in fields ? fields.reference : row.reference,
            changed: Object.keys(fields),
          },
        },
      },
      { new: true, runValidators: true },
    );
    if (!item) throw AppError.conflict("Work changed. Refresh before saving.");
    if (kind === "tasks") await taskNotices(req,{title:p.title,memberships:projectMemberships(p)},row,item,comment,()=>taskReviewers(p,item.assigneeId));
    res.json({ item: kind === "tasks" ? (await taskRows(req,[item]))[0] : item });
  });
}
