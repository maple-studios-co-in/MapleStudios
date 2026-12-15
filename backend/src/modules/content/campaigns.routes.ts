import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { acceptIdea, estimatePlan, readPlan, startPlan } from "./campaigns.js";

export const campaignRoutes = Router();
const path = "/projects/:projectId/campaign-plans";
const limit = rateLimit({
  windowMs: 900000,
  limit: 12,
  keyGenerator: (req) => req.admin!.id,
  standardHeaders: true,
  legacyHeaders: false,
});
campaignRoutes.post(path + "/estimate", async (req, res) =>
  res.json(await estimatePlan(req, String(req.params.projectId), req.body)),
);
campaignRoutes.post(path, limit, async (req, res) =>
  res
    .status(202)
    .json(await startPlan(req, String(req.params.projectId), req.body, (job) => void job.catch(() => {}))),
);
campaignRoutes.get(path, async (req, res) =>
  res.json(
    await readPlan(
      req,
      String(req.params.projectId),
      req.query.eventId === undefined ? undefined : String(req.query.eventId),
    ),
  ),
);
campaignRoutes.post(path + "/:eventId/drafts", async (req, res) =>
  res.json(await acceptIdea(req, String(req.params.projectId), String(req.params.eventId), req.body)),
);
