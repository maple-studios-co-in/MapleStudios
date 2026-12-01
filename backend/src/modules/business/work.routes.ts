import { can, assertPermission, requireAnyPermission, scopeFilter } from "../access/policy.js";
import { Router } from "express";
import { Schema, Types, type InferSchemaType } from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import {
  projectCapabilities,
  projectFor,
  projectMemberships,
  validateAssignments,
} from "./business.access.js";
import { businessOptions, registered } from "./business.model.js";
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
    const filter = { deleted:{$ne:true}, projectId: String(p._id), kind, ...await scopeFilter(req,kind,"read",{project:"projectId",owner:"assigneeId"}) };
    const [items, total, done] = await Promise.all([
      Work.find(filter)
        .select(
          "title status dueDate assigneeId milestoneId priority blockedReason revision kind contentItemId archived",
        )
        .sort({ _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Work.countDocuments(filter),
      Work.countDocuments({ ...filter, status: "done" }),
    ]);
    res.json({
      items,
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
    await assertPermission(req,kind,"read",{projectId:String(p._id),ownerId:item.assigneeId||undefined});
    const linked =
      kind === "tasks" && item.milestoneId
        ? await Work.findOne({
            _id: item.milestoneId,
            projectId: String(p._id),
            kind: "milestones",
          }).select("title")
        : null;
    res.json({ item: { ...item.toJSON(), milestoneTitle: linked?.title,capabilities:Object.fromEntries(await Promise.all(["update","assign","review","delete","archive","restore"].map(async action=>[action,await can(req,kind,action,{projectId:String(p._id),ownerId:item.assigneeId||undefined})]))) } });
  });
  workRoutes.get(path + "/:workId/history", async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    const { page, limit } = pageQuery.parse(req.query);
    const accessible=await Work.findOne({_id:id.parse(req.params.workId),projectId:String(p._id),kind});
    if(!accessible)throw AppError.notFound();
    await assertPermission(req,kind,"read",{projectId:String(p._id),ownerId:accessible.assigneeId||undefined});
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
    res.json({
      items: slice.items,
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
    if(req.body.assigneeId)await assertPermission(req,kind,"assign",{projectId:String(p._id)});
    if (["archived", "completed"].includes(p.status))
      throw AppError.conflict("Reopen the project before adding work.");
    const input =
      kind === "tasks"
        ? taskDraft.parse(req.body)
        : milestoneDraft.parse(req.body);
    if ("assigneeId" in input) await checkAssignment(p, input);
    const status = "status" in input ? input.status : "backlog";
    res.status(201).json({
      item: await Work.create({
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
      }),
    });
  });
  workRoutes.patch(path + "/:workId", async (req, res) => {
    requireOnboarding();
    const p = await projectFor(req, String(req.params.id));
    const capabilities = await projectCapabilities(req, p);
    const row = await Work.findOne({
      _id: id.parse(req.params.workId),deleted:{$ne:true},
      projectId: String(p._id),
      kind,
    });
    if (!row) throw AppError.notFound();
    if(row.archived)throw AppError.conflict("Restore this work before editing it.");
    const context={projectId:String(p._id),ownerId:row.assigneeId||undefined};
    await assertPermission(req,kind,"update",context);
    if("assigneeId" in req.body)await assertPermission(req,kind,"assign",context);
    capabilities.managePlan=await can(req,kind,kind==="tasks"?"review":"update",context);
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
    if (!comment && !Object.keys(fields).length)
      throw AppError.badRequest("Add a change or comment.");
    if (row.revision !== rev)
      throw AppError.conflict("Work changed. Refresh before saving.");
    if (kind === "tasks") {
      if (row.contentItemId && ("assigneeId" in fields || "status" in fields))
        throw AppError.conflict("Change assignment and production status through the linked content item.");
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
        (!capabilities.managePlan || row.status !== "in-review")
      )
        throw AppError.forbidden(
          "A project lead must accept a task submitted for review.",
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
        (!capabilities.managePlan || !fields.status || fields.status === "done")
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
    await assertPermission(req,kind,"update",context);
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
    res.json({ item });
  });
}
