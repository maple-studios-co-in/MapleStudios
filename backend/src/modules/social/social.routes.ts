import { requirePermission, assertPermission } from "../access/policy.js";
import { Router } from "express";
import { validate, body, params, query } from "../../middleware/validate.js";
import { authenticate } from "../../middleware/auth.js";
import { socialAccountWire } from "./account.model.js";
import { socialPostWire } from "./post.model.js";
import {
  callbackQuery,
  createPostSchema,
  idParam,
  listPostsQuery,
  patchPostSchema,
  platformParam,
  scheduleSchema,
} from "./social.schema.js";
import * as social from "./social.service.js";

/** Public: where the OAuth provider sends the browser back. */
export const publicSocialRoutes = Router();

publicSocialRoutes.get(
  "/connect/:platform/callback",
  validate({ params: platformParam, query: callbackQuery }),
  async (req, res) => {
    const { platform } = params(req, platformParam);
    const target = await social.finishConnect(platform, query(req, callbackQuery));
    res.redirect(302, target);
  }
);

/** Admin: accounts, connect, and the post calendar. */
export const adminSocialRoutes = Router();
adminSocialRoutes.use(authenticate);

adminSocialRoutes.get("/social/accounts", requirePermission("socialAccounts", "read"), async (_req, res) => {
  const items = await social.listAccounts();
  res.json({ items: items.map((a) => socialAccountWire(a)) });
});

adminSocialRoutes.delete("/social/accounts/:id", requirePermission("socialAccounts", "disconnect"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  await social.deleteAccount(id);
  res.json({ ok: true });
});

adminSocialRoutes.get("/social/connect/:platform", requirePermission("socialAccounts", "connect"), validate({ params: platformParam }), async (req, res) => {
  const { platform } = params(req, platformParam);
  res.json(await social.startConnect(platform, req.admin!.id));
});

adminSocialRoutes.get("/social/posts", requirePermission("socialPosts", "read"), validate({ query: listPostsQuery }), async (req, res) => {
  const items = await social.listPosts(query(req, listPostsQuery));
  res.json({ items: items.map((p) => socialPostWire(p)) });
});

adminSocialRoutes.post("/social/posts", requirePermission("socialPosts", "create"), validate({ body: createPostSchema }), async (req, res) => {
  if (req.body.scheduledAt) await assertPermission(req, "socialPosts", "schedule");
  const created = await social.createPost(body(req, createPostSchema));
  res.status(201).json({ item: socialPostWire(created) });
});

adminSocialRoutes.get("/social/posts/:id", requirePermission("socialPosts", "read"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  res.json({ item: socialPostWire(await social.getPost(id)) });
});

adminSocialRoutes.patch(
  "/social/posts/:id", requirePermission("socialPosts", "update"),
  validate({ params: idParam, body: patchPostSchema }),
  async (req, res) => {
    const { id } = params(req, idParam);
    if (req.body.scheduledAt !== undefined) await assertPermission(req, "socialPosts", req.body.scheduledAt === null ? "cancel" : "schedule");
    const current = await social.getPost(id);
    if (current.status === "scheduled") await assertPermission(req, "socialPosts", "schedule");
    const updated = await social.updatePost(id, body(req, patchPostSchema));
    res.json({ item: socialPostWire(updated) });
  }
);

adminSocialRoutes.delete("/social/posts/:id", requirePermission("socialPosts", "delete"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  await social.deletePost(id);
  res.json({ ok: true });
});

adminSocialRoutes.post(
  "/social/posts/:id/schedule", requirePermission("socialPosts", "schedule"),
  validate({ params: idParam, body: scheduleSchema }),
  async (req, res) => {
    const { id } = params(req, idParam);
    const { scheduledAt } = body(req, scheduleSchema);
    res.json({ item: socialPostWire(await social.schedulePost(id, scheduledAt)) });
  }
);

adminSocialRoutes.post("/social/posts/:id/publish-now", requirePermission("socialPosts", "publish"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  res.json({ item: socialPostWire(await social.publishNow(id)) });
});

adminSocialRoutes.post("/social/posts/:id/cancel", requirePermission("socialPosts", "cancel"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  res.json({ item: socialPostWire(await social.cancelPost(id)) });
});
