import { Router, type Request, type Response } from "express";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { assertPermission, can } from "../access/policy.js";
import { Project } from "../business/business.model.js";
import { AppError } from "../../lib/AppError.js";
import { db, withWrite } from "./storage.js";
import { jobs, settings, assertScope, type Idea } from "./automation.js";
import { id, revision } from "./workflow.js";
import { safeEvidenceUrl } from "./research.js";
import { editorialState, withEditorialContextLock } from "./references.js";
export const ideaCrudRoutes = Router();
const base = "/projects/:projectId";
const input = z
  .object({
    title: z.string().trim().min(1).max(240),
    angle: z.string().trim().min(1).max(2000),
    sourceUrls: z
      .array(
        z
          .string()
          .max(2000)
          .refine(
            (v) => !!safeEvidenceUrl(v),
            "Use a public HTTPS source link.",
          ),
      )
      .max(5)
      .default([]),
  })
  .strict();
type MutableIdea = Idea & {
  revision?: number;
  archived?: boolean;
  deleted?: boolean;
  updatedAt?: string;
  updatedBy?: string;
  savedAt?: string;
  stateBeforeDismiss?: "new" | "selected";
};
const rows = () => db().collection<MutableIdea>("content_ideas");
async function scope(req: Request, action: string, write = false) {
  const projectId = id.parse(req.params.projectId);
  assertScope(projectId);
  await assertPermission(req, "ideas", action, { projectId });
  const project = await Project.findOne({
    _id: projectId,
    deleted: { $ne: true },
  });
  if (!project) throw AppError.notFound();
  if (write && ["archived", "completed"].includes(project.status))
    throw AppError.conflict("Reopen the project first.");
  return projectId;
}
const key = (req: Request) =>
  z.string().min(1).max(250).parse(req.params.ideaId);
const expected = (value: number) =>
  value === 0
    ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] }
    : { revision: value };
const sourceSnapshots = (
  urls: string[],
  now: string,
  previous: Idea["sources"] = [],
) =>
  [...new Set(urls.map((raw) => safeEvidenceUrl(raw)!))].map(
    (url) =>
      previous.find((source) => safeEvidenceUrl(source.url) === url) ?? {
        id: createHash("sha256").update(url).digest("hex"),
        title: new URL(url).hostname,
        url,
        publishedAt: "",
        retrievedAt: now,
        excerpt:
          "Manager-provided reference link; factual claims require independent verification.",
        provenance: "manual" as const,
      },
  );
async function record(row: MutableIdea, actor: string, action: string) {
  await db()
    .collection("content_idea_history")
    .insertOne({
      ideaId: row._id,
      projectId: row.projectId,
      revision: row.revision ?? 0,
      snapshot: row,
      actor,
      action,
      at: new Date(),
    });
}
const pageInput = z.coerce.number().int().min(1).max(100000).default(1),
  pageSize = 30;
ideaCrudRoutes.get(base + "/idea-library", async (req, res) => {
  const projectId = await scope(req, "read");
  const { page, view, q } = z
    .object({
      page: pageInput,
      view: z.enum(["active", "discover", "saved", "production", "dismissed", "archived", "deleted", "all"]).default("active"),
      q: z.string().trim().max(200).default(""),
    })
    .strict()
    .parse(req.query);
  const filter: mongoose.mongo.Filter<MutableIdea> = {
    projectId,
    ...(q ? { title: { $regex:q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),$options:"i" } } : {}),
    ...(["active", "discover", "saved", "production"].includes(view)
      ? { archived: { $ne: true }, deleted: { $ne: true }, state: { $ne: "dismissed" } }
      : view === "dismissed"
        ? {state:"dismissed",archived:{$ne:true},deleted:{$ne:true}}
      : view === "archived"
        ? { archived: true, deleted: { $ne: true } }
        : view === "deleted"
          ? { deleted: true }
          : {}),
  };
  // Some older jobs predate the selected state. Exclude their ideas before
  // counting and paginating so a page of suggestions never includes a draft.
  if (view === "discover" || view === "saved" || view === "production") {
    const linked = (await jobs().distinct("ideaId", { projectId, ideaId: { $type: "string" } }))
      .filter((id): id is string => typeof id === "string");
    if (view === "production") {
      filter.$or = [{ state: "selected" }, { _id: { $in: linked } }];
    } else {
      filter.state = "new";
      filter._id = { $nin: linked };
      if (view === "saved") {
        filter.$or = [{ "provenance.provider": "manual" }, { savedAt: { $exists: true } }];
      } else {
        filter["provenance.provider"] = { $ne: "manual" };
        filter.savedAt = { $exists: false };
      }
    }
  }
  const [ideas, total, capabilities] = await Promise.all([
    rows()
      .find(filter)
      .sort({ createdAt: -1, _id: 1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    rows().countDocuments(filter),
    Promise.all(
      ["create", "update", "delete", "archive", "restore"].map(
        async (action) =>
          [action, await can(req, "ideas", action, { projectId })] as const,
      ),
    ).then(Object.fromEntries),
  ]);
  const showSchedule = view === "discover" && await can(req, "generation", "read", { projectId });
  const config = showSchedule ? await settings().findOne({ _id: projectId }, {
    projection: { enabled: 1, dailySuggestions: 1, time: 1 },
  }) : null;
  const histories = await jobs()
    .find(
      { projectId, ideaId: { $in: ideas.map((idea) => idea._id) } },
      { projection: { ideaId: 1, state: 1, channel:1,format:1,itemId:1,error:1 } },
    )
    .toArray();
  // Why a draft stopped goes to the people who may try it again or read generation, as on the settings page.
  const reasons = (await can(req, "generation", "run", { projectId })) || (await can(req, "generation", "read", { projectId }));
  res.json({
    ideas: ideas.map((idea) => ({
      ...idea,
      hasProductionHistory: histories.some((job) => job.ideaId === idea._id),
      activeProduction: histories.some(
        (job) =>
          job.ideaId === idea._id &&
          ["queued", "running", "generated", "applying"].includes(job.state),
      ),
    })),
    deliveries: histories.map(({ error, ...job }) => (reasons && error && ["failed", "generated"].includes(job.state) ? { ...job, error } : job)),
    ...(showSchedule ? { dailyTime: config?.enabled && config.dailySuggestions !== false ? config.time : null } : {}),
    capabilities: {...capabilities,dismiss:capabilities.update,select:await can(req,"ideas","select",{projectId})&&await can(req,"generation","run",{projectId}),retry:await can(req,"generation","run",{projectId}),feedback:await can(req,"content","review",{projectId})},
    meta: { page, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});
ideaCrudRoutes.get(base + "/ideas/:ideaId/history", async (req, res) => {
  const projectId = await scope(req, "read"),
    ideaId = key(req),
    { page } = z.object({ page: pageInput }).strict().parse(req.query);
  if (!(await rows().findOne({ _id: ideaId, projectId })))
    throw AppError.notFound("Topic not found.");
  const collection = db().collection("content_idea_history");
  const filter = { ideaId, projectId };
  const [history, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ at: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    collection.countDocuments(filter),
  ]);
  res.json({
    history,
    meta: { page, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
  });
});
ideaCrudRoutes.post(base + "/ideas", async (req, res) =>
  withWrite(async () => {
    const projectId = await scope(req, "create", true),
      value = input.parse(req.body),
      now = new Date().toISOString(),
      ideaId = new mongoose.mongo.ObjectId().toHexString();
    const row: MutableIdea = {
      _id: ideaId,
      projectId,
      title: value.title,
      angle: value.angle,
      sources: sourceSnapshots(value.sourceUrls, now),
      createdAt: now,
      managerId: req.admin!.id,
      state: "new",
      provenance: {
        provider: "manual",
        model: "editorial-brief",
        runId: "manual:" + ideaId,
      },
      revision: 1,
      archived: false,
      deleted: false,
      updatedAt: now,
      updatedBy: req.admin!.id,
    };
    await assertPermission(req, "ideas", "create", { projectId });
    await rows().insertOne(row);
    await record(row, req.admin!.id, "created");
    res.status(201).json({ idea: row });
  }),
);
ideaCrudRoutes.patch(base + "/ideas/:ideaId", async (req, res) =>
  withWrite(async () => {
    const projectId = await scope(req, "update", true),
      ideaId = key(req);
    const { revision: rev, ...value } = z.union([
      input.extend({ revision }),
      z.object({ revision, save: z.literal(true) }).strict(),
    ]).parse(req.body);
    const old = await rows().findOne({
      _id: ideaId,
      projectId,
      deleted: { $ne: true },
      archived: { $ne: true },
      state: "new",
      ...expected(rev),
    });
    if (!old)
      throw AppError.conflict(
        "Refresh the topic. Selected or archived topics cannot be edited.",
      );
    if (await jobs().findOne({ projectId, ideaId }))
      throw AppError.conflict(
        "This topic already has production history. Create a new topic instead.",
      );
    const now = new Date().toISOString();
    await assertPermission(req, "ideas", "update", { projectId });
    const updated = await rows().findOneAndUpdate(
      {
        _id: ideaId,
        projectId,
        state: "new",
        archived: { $ne: true },
        deleted: { $ne: true },
        ...expected(rev),
      },
      {
        $set: {
          ...("save" in value ? { savedAt: now } : {
            title: value.title,
            angle: value.angle,
            sources: sourceSnapshots(value.sourceUrls, now, old.sources),
          }),
          revision: rev + 1,
          updatedAt: now,
          updatedBy: req.admin!.id,
        },
      },
      { returnDocument: "after" },
    );
    if (!updated) throw AppError.conflict("The topic changed. Refresh first.");
    if (!("save" in value)) await record(old, req.admin!.id, "before_edit");
    await record(updated, req.admin!.id, "save" in value ? "saved" : "edited");
    res.json({ idea: updated });
  }),
);
for (const action of ["archive", "restore", "delete", "dismiss"] as const) {
  const handler = async (req: Request, res: Response) =>
    withWrite(async () => {
      const permission = action === "dismiss" ? "update" : action;
      const projectId = await scope(req, permission, true),
        ideaId = key(req),
        { revision: rev } = z.object({ revision }).strict().parse(req.body);
      const state = await editorialState(projectId);
      // Same short lease as materialization: never archive between the applying
      // claim's active-job check and its production writes. Unrelated jobs retain
      // their editorial revision because this changes an idea, not the references.
      const result = await withEditorialContextLock(projectId, state.revision, async () => {
        const old = await rows().findOne({
          _id: ideaId,
          projectId,
          ...expected(rev),
        });
        if (!old) throw AppError.conflict("The topic changed. Refresh first.");
        if(action==="dismiss"&&(old.state==="dismissed"||old.archived||old.deleted))throw AppError.conflict("This topic is already dismissed or archived. Refresh the list.");
        if (
          action !== "restore" &&
          (await jobs().findOne({
            projectId,
            ideaId,
            state: { $in: ["queued", "running", "generated", "applying"] },
          }))
        )
          throw AppError.conflict(
            "Finish or resolve the active generation job before dismissing or archiving this topic.",
          );
        if (old.deleted && action !== "restore")
          throw AppError.conflict(
            "This topic is already removed. Restore it first.",
          );
        await assertPermission(req, "ideas", permission, { projectId });
        const restoredState=old.state==="dismissed" ? old.stateBeforeDismiss ?? ((await jobs().findOne({projectId,ideaId}))?"selected":"new") : old.state;
        const updated = await rows().findOneAndUpdate(
          { _id: ideaId, projectId, state: old.state, ...expected(rev) },
          {
            $set: {
              archived: action === "dismiss" ? false : action !== "restore",
              ...(action==="dismiss"?{state:"dismissed" as const,stateBeforeDismiss:old.state as "new"|"selected"}:action==="restore"?{state:restoredState}:{}),
              deleted:
                action === "delete"
                  ? true
                  : action === "restore"
                    ? false
                    : (old.deleted ?? false),
              revision: rev + 1,
              updatedAt: new Date().toISOString(),
              updatedBy: req.admin!.id,
            },
          },
          { returnDocument: "after" },
        );
        if (!updated)
          throw AppError.conflict("The topic changed. Refresh first.");
        await record(updated, req.admin!.id, action);
        return { idea: updated };
      });
      res.json(result);
    });
  if (action === "delete")
    ideaCrudRoutes.delete(base + "/ideas/:ideaId", handler);
  else ideaCrudRoutes.post(base + "/ideas/:ideaId/" + action, handler);
}
