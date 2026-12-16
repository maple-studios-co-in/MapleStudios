import { Router, type Request, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { env } from "../../config/env.js";
import { authenticate } from "../../middleware/auth.js";
import { canAny } from "../access/policy.js";
import { reelConnectorEnabled } from "../access/reel-connector-manifest.js";
import { noLegacy } from "../business/business.access.js";
import { uploadSessionRoutes } from "./chunk-upload.routes.js";
import { cueCsvSchema } from "./reel-schema.js";
import { channel, id } from "./workflow.js";
import { approvePairing, claimPairing, connect, connectorBoard, connectorCredits, connectorNote, connectorReel, connectorReels, connectorSound, connectorStills, connectorVideo, deviceName, listConnections, lookUpPairing, pairCode, readyForVideo, removeConnection, startPairing, type ConnectedRequest } from "./reel-connector.js";

/**
 * The connection's endpoints, in three groups: asking to connect (nobody is known yet), the person's own page (an ordinary
 * sign-in), and the actions a connected computer may take (its key). They are mounted, and listed in the access manifest, only
 * where CONTENT_REEL_CONNECTOR_ENABLED is "true" (see access/reel-connector-manifest.ts).
 */
const root = "/connector", reel = root + "/reels/:projectId/:itemId/:channel";
const routes = Router();
const workspace: RequestHandler = (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next((process.env.CONTENT_WORKSPACE_ENABLED ?? String(process.env.NODE_ENV !== "production")) === "true" ? undefined : AppError.notFound()); };
const limited = (limit: number, minutes: number) => rateLimit({ standardHeaders: "draft-7", legacyHeaders: false, skip: () => env.isTest, windowMs: minutes * 60000, limit, message: { error: "Too many attempts. Try again in a few minutes.", code: "RATE_LIMITED" } });
routes.use(root, workspace);

routes.post(root + "/pair", limited(10, 15), async (req, res) => { res.status(201).json(await startPairing(z.object({ device: deviceName }).strict().parse(req.body))); });
routes.post(root + "/pair/claim", limited(60, 10), async (req, res) => { res.json(await claimPairing(z.object({ pairId: z.string().uuid(), secret: z.string().min(20).max(100) }).strict().parse(req.body))); });

const person: RequestHandler[] = [authenticate, noLegacy, async (req, _res, next) => { next((await canAny(req, "content", "update")) ? undefined : AppError.forbidden("You need permission to edit content to connect Claude.")); }];
const typed = z.object({ code: pairCode }).strict();
routes.get(root + "/connections", ...person, async (req, res) => { res.json(await listConnections(req.admin!.id)); });
routes.delete(root + "/connections/:connectionId", ...person, async (req, res) => { await removeConnection(req.admin!.id, z.string().uuid().parse(req.params.connectionId)); res.json({ ok: true }); });
routes.post(root + "/lookup", limited(20, 10), ...person, async (req, res) => { res.json(await lookUpPairing(typed.parse(req.body).code)); });
routes.post(root + "/approve", limited(20, 10), ...person, async (req, res) => { res.json(await approvePairing(req, typed.parse(req.body).code)); });

const connected: RequestHandler = async (req, _res, next) => { await connect(req); next(); };
const of = (req: Request) => ({ req: req as ConnectedRequest, projectId: id.parse(req.params.projectId), itemId: id.parse(req.params.itemId), channel: channel.parse(req.params.channel) });
const revision = z.number().int().min(0);
routes.get(root + "/me", connected, (req: ConnectedRequest, res) => { res.json({ name: req.maker!.name, device: req.maker!.device }); });
routes.delete(root + "/me", connected, async (req: ConnectedRequest, res) => { await removeConnection(req.admin!.id, req.maker!.id); res.json({ ok: true }); });
routes.get(root + "/reels", connected, async (req: ConnectedRequest, res) => { const q = z.object({ mine: z.enum(["true", "false"]).default("false") }).strict().parse(req.query); res.json(await connectorReels(req, q.mine === "true")); });
routes.get(reel, connected, async (req, res) => { const p = of(req); res.json(await connectorReel(p.req, p.projectId, p.itemId, p.channel)); });
routes.put(reel + "/storyboard", connected, async (req, res) => { const p = of(req); res.json(await connectorBoard(p.req, p.projectId, p.itemId, p.channel, req.body)); });
routes.put(reel + "/credits", connected, async (req, res) => { const p = of(req); res.json(await connectorCredits(p.req, p.projectId, p.itemId, p.channel, req.body)); });
routes.post(reel + "/sound", connected, async (req, res) => { const p = of(req); res.json(await connectorSound(p.req, p.projectId, p.itemId, p.channel, z.object({ revision, csv: cueCsvSchema }).strict().parse(req.body))); });
routes.post(reel + "/stills/:revision", connected, async (req, res) => { const p = of(req); res.status(201).json(await connectorStills(p.req, p.projectId, p.itemId, p.channel, z.coerce.number().int().min(0).parse(req.params.revision))); });
routes.post(reel + "/notes", connected, async (req, res) => { const p = of(req); res.status(201).json(await connectorNote(p.req, p.projectId, p.itemId, p.channel, z.object({ text: z.string().trim().min(1).max(1900) }).strict().parse(req.body).text)); });
routes.post(reel + "/final", connected, async (req, res) => { const p = of(req); res.json(await connectorVideo(p.req, p.projectId, p.itemId, p.channel, z.object({ revision, assetId: id }).strict().parse(req.body))); });
/**
 * A video arrives through Maple's ordinary resumable upload, which checks the person, the item, the quota and every part of
 * the file itself. Only these four of its steps are offered. The digest of a part is in the address, because the website
 * passes no custom headers on.
 */
const video = (tail: (req: Request) => string, start = false): RequestHandler => async (req, res, next) => {
  const p = of(req);
  if (start) await readyForVideo(p.req, p.projectId, p.itemId, p.channel);
  if (req.params.sha256) req.headers["x-chunk-sha256"] = String(req.params.sha256);
  req.url = `/projects/${p.projectId}/items/${p.itemId}/uploads${tail(req)}`;
  uploadSessionRoutes(req, res, next);
};
const one = (req: Request) => "/" + id.parse(req.params.uploadId);
routes.post(reel + "/video", connected, video(() => "", true));
routes.get(reel + "/video/:uploadId", connected, video(one));
routes.put(reel + "/video/:uploadId/parts/:index/:sha256", connected, video((req) => `${one(req)}/chunks/${z.coerce.number().int().min(0).max(100).parse(req.params.index)}`));
routes.post(reel + "/video/:uploadId/complete", connected, video((req) => one(req) + "/complete"));

export function mountReelConnector(router: Router) { if (reelConnectorEnabled) router.use(routes); }
