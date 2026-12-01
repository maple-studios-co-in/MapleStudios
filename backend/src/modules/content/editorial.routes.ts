import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import { AppError } from "../../lib/AppError.js";
import { assertPermission } from "../access/policy.js";
import { Project } from "../business/business.model.js";
import { id, revision, channel } from "./workflow.js";
import { db } from "./storage.js";
import {
  assertEditorialProject,
  createReference,
  updateReference,
  listReferences,
  referenceHistory,
  importedReferenceCandidate,
} from "./references.js";
import {
  activateRule,
  listLearningExamples,
  updateCandidateRule,
  captureEditorialContext,
  createManualRule,
  excludeExample,
  feedback,
  learningMetrics,
  profile,
  proposeRules,
  recordFeedback,
  rollbackProfile,
  rules,
  suspendRule,
} from "./learning.js";

export const editorialRoutes = Router();
const base = "/projects/:projectId/editorial";
editorialRoutes.use(base, authenticate);
async function context(
  req: Request,
  resource: string,
  action: string,
  write = false,
) {
  const projectId = id.parse(req.params.projectId);
  assertEditorialProject(projectId);
  await assertPermission(req, resource, action, { projectId });
  const project = await Project.findOne({_id:projectId,deleted:{$ne:true}}).select("status");
  if (!project) throw AppError.notFound("Project not found.");
  if (write && ["archived", "completed"].includes(project.status))
    throw AppError.conflict(
      "Reopen the project before changing editorial settings.",
    );
  return projectId;
}
editorialRoutes.get(base + "/references", async (req, res) => {
  const projectId = await context(req, "references", "read");
  res.json({
    references: await listReferences(projectId),
    importedCandidate: await importedReferenceCandidate(projectId),
    importMode: "pasted_snapshot",
  });
});
editorialRoutes.post(base + "/references", async (req, res) => {
  const projectId = await context(req, "references", "create", true);
  res.status(201).json({
    reference: await createReference(projectId, req.body, req.admin!.id),
  });
});
editorialRoutes.patch(base + "/references/:referenceId", async (req, res) => {
  const projectId = await context(req, "references", "update", true);
  const body = z
    .object({ archived: z.never().optional() })
    .passthrough()
    .parse(req.body);
  res.json({
    reference: await updateReference(
      projectId,
      String(req.params.referenceId),
      body,
      req.admin!.id,
    ),
  });
});
editorialRoutes.post(
  base + "/references/:referenceId/refresh",
  async (req, res) => {
    const projectId = await context(req, "references", "update", true);
    const input = z
      .object({ revision, content: z.string().trim().min(1).max(12000) })
      .strict()
      .parse(req.body);
    res.json({
      reference: await updateReference(
        projectId,
        String(req.params.referenceId),
        input,
        req.admin!.id,
      ),
    });
  },
);
for (const action of ["archive", "restore", "delete"] as const) {
  const handler = async (req: Request, res: Response) => {
    const projectId = await context(req, "references", action, true);
    const input = z.object({ revision }).strict().parse(req.body);
    res.json({
      reference: await updateReference(
        projectId,
        String(req.params.referenceId),
        {
          ...input,
          ...(action === "delete" ? {} : { archived: action === "archive" }),
        },
        req.admin!.id,
        action === "delete",
      ),
    });
  };
  if (action === "delete")
    editorialRoutes.delete(base + "/references/:referenceId", handler);
  else
    editorialRoutes.post(base + "/references/:referenceId/" + action, handler);
}
editorialRoutes.get(
  base + "/references/:referenceId/revisions",
  async (req, res) => {
    const projectId = await context(req, "references", "read");
    res.json({
      revisions: await referenceHistory(
        projectId,
        String(req.params.referenceId),
      ),
    });
  },
);
editorialRoutes.get(base + "/context", async (req, res) => {
  const projectId = await context(req, "references", "read");
  await assertPermission(req, "learning", "read", { projectId });
  await assertPermission(req, "content", "read", { projectId });
  const input = z
    .object({
      format: z.enum(["reel", "carousel", "story", "image", "text"]).optional(),
      channel: channel.optional(),
    })
    .strict()
    .parse(req.query);
  res.json({
    context: await captureEditorialContext(
      projectId,
      input.format,
      input.channel,
    ),
  });
});
editorialRoutes.post(base + "/feedback", async (req, res) => {
  const projectId = await context(req, "content", "review", true);
  const { targetSnapshot: _targetSnapshot, ...summary } = await recordFeedback(
    projectId,
    req.body,
    req.admin!.id,
  );
  res.status(201).json({ feedback: summary });
});
editorialRoutes.get(base + "/feedback", async (req, res) => {
  const projectId = await context(req, "learning", "read");
  res.json({
    feedback: await feedback()
      .find({ projectId }, { projection: { targetSnapshot: 0 } })
      .sort({ createdAt: -1, _id: 1 })
      .limit(100)
      .toArray(),
  });
});
editorialRoutes.get(base + "/rules", async (req, res) => {
  const projectId = await context(req, "learning", "read");
  res.json({
    rules: await rules()
      .find({ projectId })
      .sort({ updatedAt: -1, _id: 1 })
      .limit(100)
      .toArray(),
  });
});
editorialRoutes.post(base + "/rules", async (req, res) => {
  const projectId = await context(req, "learning", "propose", true);
  res
    .status(201)
    .json({ rule: await createManualRule(projectId, req.body, req.admin!.id) });
});
editorialRoutes.post(base + "/propose", async (req, res) => {
  const projectId = await context(req, "learning", "propose", true);
  z.object({}).strict().parse(req.body);
  res.json(await proposeRules(projectId, req.admin!.id));
});
for (const action of ["activate", "suspend"] as const)
  editorialRoutes.post(base + "/rules/:ruleId/" + action, async (req, res) => {
    const projectId = await context(req, "learning", "activate", true);
    const input = z.object({ revision }).strict().parse(req.body);
    res.json({
      profile: await (action === "activate" ? activateRule : suspendRule)(
        projectId,
        String(req.params.ruleId),
        input.revision,
        req.admin!.id,
      ),
    });
  });
editorialRoutes.get(base + "/profile", async (req, res) => {
  const projectId = await context(req, "learning", "read");
  res.json({
    profile: await profile(projectId),
    history: await db()
      .collection("content_learning_profiles")
      .find({ projectId })
      .sort({ version: -1 })
      .limit(50)
      .toArray(),
  });
});
editorialRoutes.post(base + "/rollback", async (req, res) => {
  const projectId = await context(req, "learning", "rollback", true);
  const input = z
    .object({ targetVersion: revision, expectedVersion: revision })
    .strict()
    .parse(req.body);
  res.json({
    profile: await rollbackProfile(
      projectId,
      input.targetVersion,
      input.expectedVersion,
      req.admin!.id,
    ),
  });
});
editorialRoutes.post(
  base + "/examples/:itemId/:channel/:version",
  async (req, res) => {
    const projectId = await context(req, "learning", "activate", true);
    const input = z.object({ excluded: z.boolean() }).strict().parse(req.body);
    res.json(
      await excludeExample(
        projectId,
        id.parse(req.params.itemId),
        channel.parse(req.params.channel),
        z.coerce.number().int().nonnegative().parse(req.params.version),
        input.excluded,
        req.admin!.id,
      ),
    );
  },
);
editorialRoutes.get(base + "/metrics", async (req, res) => {
  const projectId = await context(req, "learning", "read");
  res.json({ metrics: await learningMetrics(projectId) });
});

editorialRoutes.get(base+"/examples", async(req,res)=>{
  const projectId=await context(req,"learning","read");
  await assertPermission(req,"content","read",{projectId});
  res.json({examples:await listLearningExamples(projectId)});
});
editorialRoutes.patch(base+"/rules/:ruleId",async(req,res)=>{
  const projectId=await context(req,"learning","propose",true);
  res.json({rule:await updateCandidateRule(projectId,String(req.params.ruleId),req.body,req.admin!.id)});
});
