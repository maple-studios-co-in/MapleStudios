import { Router, type Request } from "express";
import { reelTeamPath as path, reelTeamEnabled } from "../access/reel-team-manifest.js";
export { reelTeamManifest } from "../access/reel-team-manifest.js";
import { logger } from "../../lib/logger.js";
import { params } from "./studio.js";
import { channel } from "./workflow.js";
import { applyReelTeam, approveReelBoard, cancelReelTeam, estimateReelTeam, processReelTeam, queueReelTeam, reelTeamWire, saveReelBoard } from "./reel-director.js";
import { fixReelEdit, reelReviews, reviewReelRender } from "./reel-critic.js";
import { assignReelStill, cancelReelStills } from "./reel-stills.js";
import { cancelReelClips } from "./reel-clips.js";
import { makeStandInVoice, standInVoiceEnabled } from "./reel-voice.js";
import { offerStandInVideo, standInVideoEnabled } from "./video-stand-in.js";
import { providerFacts, readOn } from "./video-capabilities.js";

export const reelTeamRoutes = Router();
const of = (req: Request) => ({ ...params(req), c: channel.parse(req.params.channel) });
reelTeamRoutes.get(path, async (req, res) => {
  const p = of(req), team = await reelTeamWire(req, p.projectId, p.itemId, p.c);
  res.set("Cache-Control", "private, no-store").json({ ...team, reviews: await reelReviews(p.projectId, p.itemId, p.c), local: { voice: standInVoiceEnabled(), video: standInVideoEnabled() }, providers: { readOn, list: providerFacts } });
});
// The question travels in the body, because an instruction can be long and must not end up in an address or a log.
reelTeamRoutes.post(path + "/estimate", async (req, res) => { const p = of(req); res.set("Cache-Control", "private, no-store").json(await estimateReelTeam(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/runs", async (req, res) => {
  const p = of(req), run = await queueReelTeam(req, p.projectId, p.itemId, p.c, req.body);
  // Started now and not waited for. If the write gate is closed, the scheduler picks it up later.
  void processReelTeam(run._id).catch((error) => logger.warn({ err: error }, "reel team: a step did not start at once"));
  res.status(202).json({ run: { id: run._id, state: run.state } });
});
reelTeamRoutes.post(path + "/cancel", async (req, res) => { const p = of(req); res.json(await cancelReelTeam(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/apply", async (req, res) => { const p = of(req); res.json(await applyReelTeam(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.put(path + "/board", async (req, res) => { const p = of(req); res.json(await saveReelBoard(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/approve", async (req, res) => { const p = of(req); res.json(await approveReelBoard(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/pictures", async (req, res) => { const p = of(req); res.status(201).json(await assignReelStill(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/voice", async (req, res) => { const p = of(req); res.status(201).json(await makeStandInVoice(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/stop-pictures", async (req, res) => { const p = of(req); res.json(await cancelReelStills(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/stop-clips", async (req, res) => { const p = of(req); res.json(await cancelReelClips(req, p.projectId, p.itemId, p.c, req.body)); });
reelTeamRoutes.post(path + "/reviews", async (req, res) => { const p = of(req), { job, renderId } = await reviewReelRender(req, p.projectId, p.itemId, p.c, req.body); void job; res.status(202).json({ renderId }); });
reelTeamRoutes.post(path + "/fixes", async (req, res) => { const p = of(req); res.json(await fixReelEdit(req, p.projectId, p.itemId, p.c, req.body)); });

/** Adds the team to the reel's own router where it is switched on. */
export function mountReelTeam(router: Router) { if (!reelTeamEnabled) return; offerStandInVideo(); router.use(reelTeamRoutes); }
