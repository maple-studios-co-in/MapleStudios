import {readClientHandoffs} from './client-sales-handoff.js';
import { lifecycleRoutes } from "./lifecycle.routes.js";
import { can, assertPermission, requirePermission, requireAnyPermission, scopeFilter } from "../access/policy.js";
import { Router } from "express";
import { z } from "zod";
import type { Request } from "express";
import { authenticate } from "../../middleware/auth.js";
import { AppError } from "../../lib/AppError.js";
import {
  Client,
  Project,
  Deliverable,
  ScopeArchive,
} from "./business.model.js";
import {
  clientInput,
  projectInput,
  deliverableInput,
  managerDeliverablePatch,
  decisionInput,
  id,
  revision,
  listQuery,
  literalSearch,
} from "./business.schema.js";
import {
  eligiblePeople,
  noLegacy,
  projectFor,
  projectCapabilities,
  projectMemberships,
  validateAssignments,
} from "./business.access.js";

import { Work, workRoutes } from "./work.routes.js";
import { onboardingEnabled, requireOnboarding } from "./onboarding.js";
export const projectRoutes = Router();
projectRoutes.use(authenticate, noLegacy);
projectRoutes.use(lifecycleRoutes);
const scopePageSize = 10;
function guardOnboardingFields(req: Request, creatingProject = false) {
  const body = req.body;
  if (!body || onboardingEnabled()) return;
  if (
    [
      "memberships",
      "repositories",
      "environments",
      "contacts",
      "checklist",
      "kind",
    ].some((key) => Object.prototype.hasOwnProperty.call(body, key)) ||
    body.status === "draft" ||
    body.startDate === "" ||
    body.dueDate === "" ||
    (creatingProject && (!body.startDate || !body.dueDate))
  )
    requireOnboarding();
}
async function clientWire(req:Request,item:InstanceType<typeof Client>){const value=item.toJSON();if(!await can(req,"clients","read"))return {id:String(item._id),revision:item.revision};if(await can(req,"commercial","read"))return value;const {billingAddress:_billing,gstin:_gst,notes:_notes,...rest}=value;return rest;}
const actor = (req: Request) => req.admin!.email;
async function clientAvailable(clientId: string) {
  if (!(await Client.exists({ _id: clientId, status: "active" })))
    throw AppError.badRequest("Choose an active client.");
}
type ProjectDoc = Awaited<ReturnType<typeof projectFor>>;
async function wireProject(req: Request, p: ProjectDoc) {
  const client = p.clientId
    ? await Client.findById(p.clientId).select("name")
    : null;
  const memberships = projectMemberships(p);
  const capabilities = await projectCapabilities(req, p);
  return {
    ...p.toJSON(),
    scopeHistory: p.scopeHistory?.slice(-scopePageSize),
    memberships,
    assigneeIds: memberships.map((m) => m.userId),
    capabilities,
    clientName:
      p.kind === "internal"
        ? "Internal product"
        : client?.name || "Archived client",
    ...(!capabilities.viewInfrastructure
      ? {
          repositories: [],
          environments: [], contacts: [],
        }
      : {}),
  };
}
async function projectPeople(p: ProjectDoc) {
  const roles = new Map(projectMemberships(p).map((m) => [m.userId, m.role]));
  return (await eligiblePeople())
    .filter((u) => roles.has(String(u._id)))
    .map((u) => ({
      id: String(u._id),
      name: u.name,
      role: roles.get(String(u._id)),
    }));
}
function validatePlan(
  p: {
    startDate: string;
    dueDate: string;
    status: string;
    scope: string;
    memberships: readonly { role: string; userId: string }[];
    environments: readonly { accountableId?: string | null }[];
  },
  requireActivePlan = true,
) {
  if (p.startDate && p.dueDate && p.startDate > p.dueDate)
    throw AppError.badRequest("Due date must follow the start date.");
  if (
    requireActivePlan &&
    p.status === "active" &&
    (!p.startDate ||
      !p.dueDate ||
      !p.scope ||
      !p.memberships.some((m) => m.role === "lead"))
  )
    throw AppError.badRequest(
      "Active projects require scope, dates and a project lead.",
    );
  if (
    p.environments.some(
      (e) =>
        e.accountableId &&
        !p.memberships.some((m) => m.userId === e.accountableId),
    )
  )
    throw AppError.badRequest("Choose a project teammate for the environment.");
}
projectRoutes.get("/people", requirePermission("directory","read"), async (_req, res) =>
  res.json({
    items: (await eligiblePeople()).map((p) => ({
      id: String(p._id),
      name: p.name,
      email: p.email,
      role: p.role,
    })),
  }),
);
projectRoutes.get("/clients", requirePermission("clients","read"), async (req, res) => {
  const { q, page, limit, status } = listQuery.parse(req.query);
  const filter = {
    deleted:{$ne:true},
    ...(q ? { name: literalSearch(q) } : {}),
    ...(status ? { status } : {}),
  };
  const [items, total] = await Promise.all([
    Client.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Client.countDocuments(filter),
  ]);
  res.json({
    items: await Promise.all(items.map(async item=>await clientWire(req,item))),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
});
projectRoutes.post("/clients", requirePermission("clients","create"), async (req, res) => {
  guardOnboardingFields(req);
  if(["billingAddress","gstin","notes"].some(k=>req.body[k]))await assertPermission(req,"commercial","update");
  res.status(201).json({
    item: await clientWire(req,await Client.create({
      ...clientInput.parse(req.body),
      updatedBy: actor(req),
    })),
  });
});
projectRoutes.get('/clients/:id/sales-handoffs',requirePermission('clients','read'),async(req,res)=>{const clientId=id.parse(req.params.id),page=z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);res.set('Cache-Control','private, no-store').json(await readClientHandoffs(req,clientId,page));});
projectRoutes.get("/clients/:id", requirePermission("clients","read"), async (req, res) => {
  const item = await Client.findOne({_id:id.parse(req.params.id),deleted:{$ne:true}});
  if (!item) throw AppError.notFound();
  res.json({ item:await clientWire(req,item) });
});
projectRoutes.patch(
  "/clients/:id", requirePermission("clients","update"),
  async (req, res) => {
    guardOnboardingFields(req);
    const previous=await Client.findOne({_id:id.parse(req.params.id),deleted:{$ne:true}});
    if(!previous)throw AppError.notFound();
    if(previous.status==="archived"&&req.body.status&&req.body.status!=="archived")await assertPermission(req,"clients","restore");
    if(["billingAddress","gstin","notes"].some(k=>k in req.body))await assertPermission(req,"commercial","update");
    if(req.body.status==="archived")await assertPermission(req,"clients","archive");
    const { revision: rev, ...input } = clientInput
      .partial()
      .extend({ revision })
      .strict()
      .parse(req.body);
    await assertPermission(req,"clients","update");
    if(["billingAddress","gstin","notes"].some(k=>k in req.body))await assertPermission(req,"commercial","update");
    const item = await Client.findOneAndUpdate(
      { _id: id.parse(req.params.id), revision: rev },
      { $set: { ...input, updatedBy: actor(req) }, $inc: { revision: 1 } },
      { new: true, runValidators: true },
    );
    if (!item)
      throw AppError.conflict("Client changed. Refresh before saving.");
    res.json({ item:await clientWire(req,item) });
  },
);
projectRoutes.get("/projects", requireAnyPermission("projects","read"), async (req, res) => {
  const { q, page, limit, status } = listQuery.parse(req.query);
  const filter = {
    deleted:{$ne:true},
    ...await scopeFilter(req,"projects","read",{project:"_id"}),
    ...(req.query.clientId ? { clientId: id.parse(req.query.clientId) } : {}),
    ...(q ? { title: literalSearch(q) } : {}),
    ...(status ? { status } : {}),
  };
  const [rows, total] = await Promise.all([
    Project.find(filter)
      .select("-scopeHistory")
      .sort({ dueDate: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Project.countDocuments(filter),
  ]);
  const counts = onboardingEnabled()
    ? await Work.aggregate<{
        _id: string;
        tasks: number;
        accepted: number;
        milestones: number;
      }>([
        { $match: { deleted:{$ne:true}, $and:[{ projectId: { $in: rows.map((p) => String(p._id)) } },{$or:[{kind:"tasks",...await scopeFilter(req,"tasks","read",{project:"projectId",owner:"assigneeId"})},{kind:"milestones",...await scopeFilter(req,"milestones","read",{project:"projectId"})}]}] } },
        {
          $group: {
            _id: "$projectId",
            tasks: { $sum: { $cond: [{ $eq: ["$kind", "tasks"] }, 1, 0] } },
            accepted: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$kind", "tasks"] },
                      { $eq: ["$status", "done"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            milestones: {
              $sum: { $cond: [{ $eq: ["$kind", "milestones"] }, 1, 0] },
            },
          },
        },
      ])
    : [];
  const summaries = new Map(counts.map(({ _id, ...counts }) => [_id, counts]));
  res.json({
    items: await Promise.all(
      rows.map(async (p) => ({
        ...(await wireProject(req, p)),
        summary: summaries.get(String(p._id)) ?? {
          tasks: 0,
          accepted: 0,
          milestones: 0,
        },
      })),
    ),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
});
projectRoutes.post("/projects", requirePermission("projects","create"), async (req, res) => {
  guardOnboardingFields(req, true);
  const input = projectInput.parse(req.body);
  if(input.memberships?.length || input.assigneeIds.length)await assertPermission(req,"projects","members");
  if(input.scope)await assertPermission(req,"projects","scope");
  if(input.repositories.length||input.environments.length)await assertPermission(req,"infrastructure","update");
  if (input.kind === "client") {
    if (!input.clientId) throw AppError.badRequest("Choose a client.");
    await clientAvailable(input.clientId);
  } else if (input.clientId)
    throw AppError.badRequest("Internal projects cannot have a client.");
  const memberships =
    input.memberships ??
    input.assigneeIds.map((userId) => ({ userId, role: "contributor" }));
  const assigneeIds = memberships.map((m) => m.userId);
  validatePlan({ ...input, memberships }, onboardingEnabled());
  await validateAssignments(assigneeIds);
  await assertPermission(req,"projects","create");
  if(assigneeIds.length)await assertPermission(req,"projects","members");
  const p = await Project.create({
    ...input,
    clientId: input.clientId || undefined,
    memberships,
    assigneeIds,
    updatedBy: actor(req),
  });
  res.status(201).json({ item: await wireProject(req, p) });
});
projectRoutes.get("/projects/:id/people", async (req, res) => {
  const p = await projectFor(req, String(req.params.id));
  res.json({ items: await projectPeople(p) });
});
projectRoutes.get("/projects/:id", async (req, res) => {
  const p = await projectFor(req, String(req.params.id));
  res.json({ item: await wireProject(req, p), people: await projectPeople(p) });
});
projectRoutes.get("/projects/:id/scope-history", async (req, res) => {
  const project = await projectFor(req, String(req.params.id));
  const before = z.coerce.number().int().positive().parse(req.query.before);
  const recent = project.scopeHistory
    .filter((event) => (event.revision ?? 0) < before)
    .reverse();
  // During an archive copy the two stores may overlap. Read the archive only
  // below the oldest embedded event in this snapshot.
  const boundary = Math.min(
    before,
    project.scopeHistory[0]?.revision ?? before,
  );
  const archived =
    recent.length >= scopePageSize
      ? []
      : await ScopeArchive.find({
          projectId: String(project._id),
          revision: { $lt: boundary },
        })
          .select("revision actor at previous current -_id")
          .sort({ revision: -1 })
          .limit(scopePageSize - recent.length)
          .lean();
  res.json({ items: [...recent.slice(0, scopePageSize), ...archived] });
});
projectRoutes.patch(
  "/projects/:id",
  async (req, res) => {
    const p = await projectFor(req, String(req.params.id));
    await assertPermission(req,"projects","update",{projectId:String(p._id)});
    if(req.body.status==="archived")await assertPermission(req,"projects","archive",{projectId:String(p._id)});
    if(p.status==="archived"&&req.body.status&&req.body.status!=="archived")await assertPermission(req,"projects","restore",{projectId:String(p._id)});
    if("memberships" in req.body || "assigneeIds" in req.body)await assertPermission(req,"projects","members",{projectId:String(p._id)});
    if("scope" in req.body)await assertPermission(req,"projects","scope",{projectId:String(p._id)});
    if(["repositories","environments","contacts"].some(k=>k in req.body))await assertPermission(req,"infrastructure","update",{projectId:String(p._id)});
    guardOnboardingFields(req);
    const { revision: rev, ...input } = projectInput
      .omit({ clientId: true, kind: true })
      .partial()
      .extend({ revision })
      .strict()
      .parse(req.body);
    const current = projectMemberships(p);
    const memberships =
      input.memberships ??
      (input.assigneeIds
        ? input.assigneeIds.map((userId) => ({
            userId,
            role:
              current.find((m) => m.userId === userId)?.role ?? "contributor",
          }))
        : current);
    const assigneeIds = memberships.map((m) => m.userId);
    if (input.memberships || input.assigneeIds)
      await validateAssignments(assigneeIds);
    validatePlan(
      { ...p.toObject(), ...input, memberships },
      onboardingEnabled() &&
        (p.status !== "active" || current.some((m) => m.role === "lead")),
    );
    if (
      onboardingEnabled() &&
      p.status !== "active" &&
      input.status === "active"
    ) {
      const eligible = new Set(
        (await eligiblePeople()).map((person) => String(person._id)),
      );
      if (!memberships.some((m) => m.role === "lead" && eligible.has(m.userId)))
        throw AppError.badRequest(
          "Choose an active project lead before starting work.",
        );
    }
    const scopeChanged = input.scope !== undefined && input.scope !== p.scope;
    if (p.revision !== rev)
      throw AppError.conflict("Project changed. Refresh before saving.");
    if (scopeChanged && p.scopeHistory.length >= scopePageSize) {
      // Copy only already committed events before trimming. Retrying after interruption
      // can safely copy the same revision again, including on standalone MongoDB.
      const overflow = p.scopeHistory.slice(
        0,
        p.scopeHistory.length - scopePageSize + 1,
      );
      await ScopeArchive.bulkWrite(
        overflow.map((event) => ({
          updateOne: {
            filter: { _id: String(p._id) + "/" + event.revision },
            update: {
              $setOnInsert: {
                projectId: String(p._id),
                revision: event.revision,
                actor: event.actor,
                at: event.at,
                previous: event.previous,
                current: event.current,
              },
            },
            upsert: true,
          },
        })),
      );
    }
    await assertPermission(req,"projects","update",{projectId:String(p._id)});
    if(input.memberships||input.assigneeIds)await assertPermission(req,"projects","members",{projectId:String(p._id)});
    if(input.scope!==undefined)await assertPermission(req,"projects","scope",{projectId:String(p._id)});
    if(input.repositories||input.environments)await assertPermission(req,"infrastructure","update",{projectId:String(p._id)});
    const changed = await Project.findOneAndUpdate(
      { _id: p._id, revision: rev },
      {
        $set: { ...input, memberships, assigneeIds, updatedBy: actor(req) },
        ...(scopeChanged
          ? {
              $push: {
                scopeHistory: {
                  $slice: -scopePageSize,
                  $each: [
                    {
                      revision: rev + 1,
                      actor: actor(req),
                      at: new Date(),
                      previous: p.scope,
                      current: input.scope,
                    },
                  ],
                },
              },
            }
          : {}),
        $inc: { revision: 1 },
      },
      { new: true, runValidators: true },
    );
    if (!changed)
      throw AppError.conflict("Project changed. Refresh before saving.");
    res.json({ item: await wireProject(req, changed) });
  },
);
projectRoutes.get("/projects/:id/deliverables", async (req, res) => {
  const p = await projectFor(req, String(req.params.id));
  res.json({
    items: await Promise.all((await Deliverable.find({ $and:[{ projectId: String(p._id),deleted:{$ne:true} },await scopeFilter(req,"deliverables","read",{project:"projectId",owner:"assigneeId"})] }).sort({
      dueDate: 1,
      _id: 1,
    })).map(async d=>({...d.toJSON(),capabilities:Object.fromEntries(await Promise.all(["update","assign","review","delete","archive","restore"].map(async action=>[action,await can(req,"deliverables",action,{projectId:d.projectId,ownerId:d.assigneeId||undefined})])))}))),
  });
});
projectRoutes.post(
  "/projects/:id/deliverables",
  async (req, res) => {
    const p = await projectFor(req, String(req.params.id));
    if (["completed", "archived"].includes(p.status))
      throw AppError.conflict("Reopen the project before adding work.");
    await assertPermission(req,"deliverables","create",{projectId:String(p._id)});
    const input = deliverableInput.parse(req.body);
    if(input.assigneeId)await assertPermission(req,"deliverables","assign",{projectId:String(p._id)});
    if (
      input.assigneeId &&
      !projectMemberships(p).some(
        (m) => m.userId === input.assigneeId && m.role !== "viewer",
      )
    )
      throw AppError.badRequest(
        "Assign this deliverable to a project teammate.",
      );
    if (input.assigneeId) await validateAssignments([input.assigneeId]);
    res.status(201).json({
      item: await Deliverable.create({
        ...input,
        projectId: String(p._id),
        updatedBy: actor(req),
        history: [{ action: "created", actor: actor(req), at: new Date() }],
      }),
    });
  },
);
projectRoutes.patch("/deliverables/:id", async (req, res) => {
  const d = await Deliverable.findOne({_id:id.parse(req.params.id),deleted:{$ne:true}});
  if (!d) throw AppError.notFound();
  if(d.archived)throw AppError.conflict("Restore this deliverable before editing.");
  const p = await projectFor(req, d.projectId);
  const context={projectId:d.projectId,ownerId:d.assigneeId||undefined};
  await assertPermission(req,"deliverables","update",context);
  if("assigneeId" in req.body)await assertPermission(req,"deliverables","assign",context);
  const parsed: z.infer<typeof managerDeliverablePatch> = managerDeliverablePatch.parse(req.body);
  const { revision: rev, ...input } = parsed;
  if (Object.keys(input).length === 0)
    throw AppError.badRequest("Nothing to update.");
  if ("assigneeId" in input && input.assigneeId) {
    if (
      !projectMemberships(p).some(
        (m) => m.userId === input.assigneeId && m.role !== "viewer",
      )
    )
      throw AppError.badRequest("Choose a project teammate.");
    await validateAssignments([input.assigneeId]);
  }
  const merged = { ...d.toObject(), ...input };
  const contentChanged = [
    "title",
    "description",
    "submissionReference",
    "note",
  ].some((k) => k in input && input[k as keyof typeof input] !== d.get(k));
  const invalidated =
    contentChanged && ["approved", "in-review"].includes(d.status);
  let status = input.status ?? (invalidated ? "in-progress" : d.status);
  const submitting = input.status === "in-review";
  if (submitting && !merged.submissionReference.trim())
    throw AppError.badRequest(
      "Add the submission link or reference before requesting review.",
    );
  if (["completed", "archived"].includes(p.status))
    throw AppError.conflict("Ask a manager to reopen this project.");
  if (submitting) status = "in-review";
  const version = d.submissionVersion + (submitting ? 1 : 0);
  const event = {
    action: submitting
      ? "submitted"
      : invalidated
        ? "approval-invalidated"
        : "updated",
    actor: actor(req),
    at: new Date(),
    submissionVersion: version,
    title: merged.title,
    description: merged.description,
    submissionReference: merged.submissionReference,
    note: merged.note,
  };
  if (d.history.length >= 500)
    throw AppError.conflict(
      "This deliverable has reached its history limit. Create a new deliverable for further work.",
    );
  await assertPermission(req,"deliverables","update",context);
  if("assigneeId" in req.body)await assertPermission(req,"deliverables","assign",context);
  const item = await Deliverable.findOneAndUpdate(
    { _id: d._id, revision: rev },
    {
      $set: {
        ...input,
        status,
        submissionVersion: version,
        ...(submitting || invalidated || input.status
          ? { currentApproval: null }
          : {}),
        updatedBy: actor(req),
      },
      $inc: { revision: 1 },
      $push: { history: event },
    },
    { new: true, runValidators: true },
  );
  if (!item)
    throw AppError.conflict("Deliverable changed. Refresh before saving.");
  res.json({ item });
});
projectRoutes.post(
  "/deliverables/:id/decision",
  async (req, res) => {
    const input = decisionInput.parse(req.body);
    const d = await Deliverable.findOne({_id:id.parse(req.params.id),deleted:{$ne:true}});
    if (!d) throw AppError.notFound();
  if(d.archived)throw AppError.conflict("Restore this deliverable before editing.");
    await projectFor(req, d.projectId);
    await assertPermission(req,"deliverables","review",{projectId:d.projectId,ownerId:d.assigneeId||undefined});
    if (
      input.decisionDate >
      new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    )
      throw AppError.badRequest("An approval cannot be dated in the future.");
    const event = {
      action: input.decision,
      actor: actor(req),
      at: new Date(),
      submissionVersion: input.submissionVersion,
      approverName: input.approverName,
      decisionDate: input.decisionDate,
      evidenceReference: input.evidenceReference,
    };
    await assertPermission(req,"deliverables","review",{projectId:d.projectId,ownerId:d.assigneeId||undefined});
    const item = await Deliverable.findOneAndUpdate(
      {
        _id: d._id,
        revision: input.revision,
        status: "in-review",
        submissionVersion: input.submissionVersion,
      },
      {
        $set: {
          status: input.decision,
          currentApproval: input.decision === "approved" ? event : null,
          updatedBy: actor(req),
        },
        $inc: { revision: 1 },
        $push: { history: event },
      },
      { new: true, runValidators: true },
    );
    if (!item)
      throw AppError.conflict(
        "The submitted version changed. Refresh and review it again.",
      );
    res.json({ item });
  },
);

projectRoutes.use(workRoutes);
