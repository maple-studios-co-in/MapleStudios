import { Router, type Request } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  authenticate,
  verifyToken,
  type AccessClaims,
} from "../../middleware/auth.js";
import { AppError } from "../../lib/AppError.js";
import { AdminUser } from "../auth/admin.model.js";
import {
  memberActive,
  isManager,
  noLegacy,
  projectFor,
  projectRole,
  projectMemberships,
  validateAssignments,
} from "../business/business.access.js";
import { assets, items, withWrite } from "./storage.js";
import {
  channel,
  id,
  revision,
  shared,
  createInput,
  createItem,
  newVariant,
  editShared,
  variantInput,
  editVariant,
  actions,
  actionInput,
  review,
  type Item,
} from "./workflow.js";
import { upload, download, uploadsEnabled } from "./assets.js";

import { automationRoutes } from "./automation.routes.js";
import { syncProductionTask } from "./production.js";

export const contentRoutes = Router();
contentRoutes.use(authenticate, noLegacy);
contentRoutes.use((_req, _res, next) => {
  const enabled =
    process.env.CONTENT_WORKSPACE_ENABLED ??
    String(process.env.NODE_ENV !== "production");
  next(enabled === "true" ? undefined : AppError.notFound());
});
contentRoutes.use(automationRoutes);
const base = "/projects/:projectId/items",
  path = base + "/:id",
  variant = path + "/variants/:channel";
const oid = (s: unknown) => new mongoose.mongo.ObjectId(id.parse(s));
type RecordItem = mongoose.mongo.WithId<Item>;
const wire = ({ _id, ...rest }: RecordItem) => ({
  ...rest,
  id: _id.toHexString(),
});
const actor = (req: Request) => req.admin!.id;
async function context(req: Request) {
  const projectId = id.parse(req.params.projectId);
  const project = await projectFor(req, projectId);
  return { projectId, project, role: projectRole(req, project) };
}
async function read(req: Request) {
  const ctx = await context(req);
  const item = await items().findOne({
    _id: oid(req.params.id),
    projectId: ctx.projectId,
  });
  if (!item) throw AppError.notFound();
  return { ...ctx, item };
}
type Context = Awaited<ReturnType<typeof read>>;
function writeAccess(ctx: Context, req: Request, leadOnly = false) {
  if (
    ctx.role !== "lead" &&
    (leadOnly ||
      ctx.role !== "contributor" ||
      (ctx.item.ownerId !== actor(req) &&
        !ctx.item.contributorIds.includes(actor(req))))
  )
    throw AppError.forbidden();
  if (ctx.item.archived) throw AppError.conflict("This item is archived.");
}
async function assignments(
  project: Context["project"],
  owner?: string | null,
  contributors?: string[],
) {
  const ids = [...(owner ? [owner] : []), ...(contributors ?? [])];
  if (!ids.length) return;
  const members = new Set(
    projectMemberships(project)
      .filter((m) => m.role !== "viewer")
      .map((m) => m.userId),
  );
  if (ids.some((i) => !members.has(i)))
    throw AppError.badRequest("Choose project leads or contributors.");
  await validateAssignments(ids);
}
async function change(
  req: Request,
  expected: number,
  leadOnly: boolean,
  apply: (ctx: Context) => void | Promise<void>,
) {
  return withWrite(async () => {
    const ctx = await read(req);
    writeAccess(ctx, req, leadOnly);
    const item = ctx.item;
    if (item.revision !== expected)
      throw AppError.conflict("Reload the latest item.");
    await apply(ctx);
    item.revision++;
    if (mongoose.mongo.BSON.calculateObjectSize(item) > 15 * 1024 * 1024)
      throw new AppError(
        413,
        "ITEM_SIZE",
        "This item has reached its history limit. Start a new item.",
      );
    const updated = await items().replaceOne(
      { _id: item._id, projectId: item.projectId, revision: expected },
      item,
    );
    if (!updated.modifiedCount)
      throw AppError.conflict("Reload the latest item.");
    await syncProductionTask(item);
    return { item: wire(item) };
  });
}
function event(item: Item, req: Request, action: string, channel?: string) {
  item.history.push({
    action,
    actor: actor(req),
    at: new Date().toISOString(),
    ...(channel ? { channel } : {}),
  });
}
contentRoutes.get("/config", async (req, res) => {
  if (!isManager(req) && !(await memberActive(req))) throw AppError.forbidden();
  res.json({ uploadsEnabled: uploadsEnabled() });
});
contentRoutes.get(base, async (req, res) => {
  const { projectId } = await context(req);
  const { cursor } = z
    .object({ cursor: id.optional() })
    .strict()
    .parse(req.query);
  const rows = await items()
    .find(
      { projectId, ...(cursor ? { _id: { $gt: oid(cursor) } } : {}) },
      {
        projection: {
          projectId: 1,
          title: 1,
          campaign: 1,
          format: 1,
          deadline: 1,
          ownerId: 1,
          contributorIds: 1,
          archived: 1,
          revision: 1,
          "variants.channel": 1,
          "variants.status": 1,
          "variants.intendedAt": 1,
          "variants.revision": 1,
        },
      },
    )
    .sort({ _id: 1 })
    .limit(101)
    .toArray();
  const page = rows.slice(0, 100);
  res.json({
    items: page.map(wire),
    nextCursor: rows.length > 100 ? page.at(-1)!._id.toHexString() : null,
  });
});
contentRoutes.post(base, async (req, res) => {
  const item = await withWrite(async () => {
    const { role, projectId, project } = await context(req);
    if (role !== "lead") throw AppError.forbidden();
    const input = createInput.parse(req.body);
    await assignments(project, input.ownerId, input.contributorIds);
    const item = createItem(projectId, input, actor(req));
    const { insertedId } = await items().insertOne(item);
    return wire({ ...item, _id: insertedId });
  });
  res.status(201).json({ item });
});
contentRoutes.get(path, async (req, res) =>
  res.json({ item: wire((await read(req)).item) }),
);
contentRoutes.patch(path, async (req, res) => {
  const { revision: expected, ...patch } = shared
    .partial()
    .extend({ revision })
    .strict()
    .parse(req.body);
  res.json(
    await change(req, expected, false, async (ctx) => {
      if (patch.ownerId !== undefined || patch.contributorIds !== undefined) {
        if (ctx.role !== "lead") throw AppError.forbidden();
        await assignments(ctx.project, patch.ownerId, patch.contributorIds);
      }
      editShared(ctx.item, patch);
      event(ctx.item, req, "edit");
    }),
  );
});
contentRoutes.put(variant, async (req, res) => {
  const key = channel.parse(req.params.channel);
  const {
    revision: expected,
    variantRevision,
    assets: ids,
    ...patch
  } = variantInput.parse(req.body);
  res.json(
    await change(req, expected, false, async ({ item }) => {
      let v = item.variants.find((v) => v.channel === key);
      if (!v) {
        v = newVariant(key);
        item.variants.push(v);
      }
      if (v.revision !== variantRevision)
        throw AppError.conflict("Reload this variant.");
      const selected = ids
        ? await assets()
            .find({
              projectId: item.projectId,
              itemId: item._id.toHexString(),
              _id: { $in: ids.map(oid) },
            })
            .toArray()
        : undefined;
      const ordered = ids?.map((i) => {
        const a = selected?.find((a) => a._id.toHexString() === i);
        if (!a)
          throw AppError.badRequest("Choose assets uploaded to this item.");
        return { id: i, size: a.size, sha256: a.sha256, mime: a.mime };
      });
      editVariant(v, { ...patch, ...(ordered ? { assets: ordered } : {}) });
      event(item, req, "edit_variant", key);
    }),
  );
});
contentRoutes.post(variant + "/:action", async (req, res) => {
  const key = channel.parse(req.params.channel),
    action = actions.parse(req.params.action);
  const input = actionInput.parse(req.body);
  res.json(
    await change(req, input.revision, action !== "submit", ({ item }) => {
      const v = item.variants.find((v) => v.channel === key);
      if (!v) throw AppError.notFound();
      if (v.revision !== input.variantRevision)
        throw AppError.conflict("Reload this variant.");
      review(item, v, action, actor(req), req.admin!.role === "owner", input);
    }),
  );
});
contentRoutes.post(path + "/comments", async (req, res) => {
  const input = z
    .object({ revision, text: z.string().trim().min(1).max(2000) })
    .strict()
    .parse(req.body);
  res.json(
    await change(req, input.revision, false, ({ item }) => {
      item.comments.push({
        text: input.text,
        actor: actor(req),
        at: new Date().toISOString(),
      });
    }),
  );
});
contentRoutes.post(path + "/archive", async (req, res) => {
  const input = z.object({ revision }).strict().parse(req.body);
  res.json(
    await change(req, input.revision, true, ({ item }) => {
      item.archived = true;
      event(item, req, "archive");
    }),
  );
});
contentRoutes.post(path + "/assets", async (req, res) => {
  const asset = await withWrite(async () => {
    const ctx = await read(req);
    writeAccess(ctx, req);
    return upload(req, ctx.projectId, ctx.item._id.toHexString(), async () => {
      const claims = verifyToken<AccessClaims>(
        req.get("authorization")!.slice(7).trim(),
      );
      const account = await AdminUser.findOne({
        tokenVersion: claims.ver,
        _id: actor(req),
        active: { $ne: false },
      }).select("role email");
      if (!account) throw AppError.forbidden();
      req.admin!.role = account.role;
      req.admin!.email = account.email;
      writeAccess(await read(req), req);
    });
  });
  res.status(201).json({ asset });
});
contentRoutes.get("/projects/:projectId/assets/:assetId", async (req, res) => {
  const { projectId } = await context(req);
  await download(res, projectId, req.params.assetId!);
});
