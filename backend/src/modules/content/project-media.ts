import type { Request } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { assertPermission, scopeFilter } from "../access/policy.js";
import { assets, items } from "./storage.js";
import { copyAsset, maxBytes } from "./assets.js";
import { readStudio, accessContext } from "./studio.js";

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const image = ["image/jpeg", "image/png", "image/webp"];
const formats = [...image, "video/mp4", "audio/mpeg", "audio/mp4", "application/pdf"];
const group = z.enum(["general", "product", "logo", "reference", "campaign"]);
export const mediaDetails = z
  .object({
    title: z.string().trim().max(96),
    category: group,
    favorite: z.boolean(),
    retain: z.boolean().default(true),
    revision: z.number().int().nonnegative(),
  })
  .strict();
const querySchema = z
  .object({
    before: objectId.optional(),
    q: z.string().trim().max(80).optional(),
    category: group.optional(),
    favorite: z.literal("true").optional(),
    kind: z.enum(["image", "video", "audio", "document"]).optional(),
  })
  .strict();
export const copyInput = z.object({ sourceId: objectId, assetId: objectId }).strict();
const oid = (s: string) => new mongoose.mongo.ObjectId(s);
const available = { archivedRender: { $exists: false } };
const scoped = { project: "projectId", owner: ["ownerId", "contributorIds"] };

// Only list files from current items readable AND downloadable by this caller.
// A product, character or deleted item's private storage must never become a gallery.
export async function projectMedia(req: Request, projectId: string) {
  const query = querySchema.parse(req.query);
  const [read, download] = await Promise.all(
    ["read", "download"].map((action) => scopeFilter(req, "content", action, scoped)),
  );
  const search = query.q?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = await assets()
    .aggregate<{
      _id: mongoose.Types.ObjectId;
      itemId: string;
      mime: string;
      size: number;
      createdAt: Date;
      library?: z.infer<typeof mediaDetails>;
      source: { title: string; campaign: string };
    }>([
      {
        $match: {
          projectId,
          ...available,
          mime: {
            $in: formats.filter(
              (type) => !query.kind || type.startsWith(query.kind === "document" ? "application/" : query.kind + "/"),
            ),
          },
          ...(query.before ? { _id: { $lt: oid(query.before) } } : {}),
          ...(query.favorite ? { "library.favorite": true } : {}),
          ...(query.category ? { "library.category": query.category } : {}),
        },
      },
      { $sort: { _id: -1 } },
      { $set: { sourceId: { $convert: { input: "$itemId", to: "objectId", onError: null, onNull: null } } } },
      {
        $lookup: {
          from: items().collectionName,
          localField: "sourceId",
          foreignField: "_id",
          pipeline: [
            { $match: { $and: [read, download, { projectId, deleted: { $ne: true }, archived: { $ne: true } }] } },
            { $project: { title: 1, campaign: 1 } },
          ],
          as: "source",
        },
      },
      { $unwind: "$source" },
      ...(search
        ? [
            {
              $match: {
                $or: ["source.title", "source.campaign", "library.title"].map((field) => ({
                  [field]: { $regex: search, $options: "i" },
                })),
              },
            },
          ]
        : []),
      { $limit: 25 },
      { $project: { source: 1, itemId: 1, mime: 1, size: 1, createdAt: 1, library: 1 } },
    ])
    .toArray();
  const entries = matches.slice(0, 24).map((a) => ({
    id: String(a._id),
    itemId: a.itemId,
    source: a.source.title,
    campaign: a.source.campaign || "",
    mime: a.mime,
    size: a.size,
    createdAt: a.createdAt,
    title: a.library?.title || "",
    category: a.library?.category ?? "general",
    favorite: a.library?.favorite ?? false,
    retain: a.library?.retain ?? false,
    revision: a.library?.revision ?? 0,
  }));
  return { entries, next: matches.length > 24 ? entries.at(-1)?.id : null };
}

export async function curateMedia(req: Request, projectId: string, itemId: string, assetId: string) {
  const input = mediaDetails.parse(req.body);
  const result = await assets().updateOne(
    {
      _id: oid(objectId.parse(assetId)),
      itemId,
      projectId,
      ...available,
      ...(input.revision ? { "library.revision": input.revision } : { library: { $exists: false } }),
    },
    { $set: { library: { ...input, retain: input.favorite || input.retain, revision: input.revision + 1 } } },
  );
  if (!result.matchedCount) throw AppError.conflict("This file changed or is unavailable. Refresh your library.");
  return { revision: input.revision + 1 };
}

export async function reuseMedia(req: Request, projectId: string, target: string, checkTarget: () => Promise<void>) {
  const { sourceId, assetId } = copyInput.parse(req.body);
  const checkSource = async () => {
    const source = await readStudio(req, projectId, sourceId);
    if (source.archived) throw AppError.notFound();
    await assertPermission(req, "content", "download", accessContext(source, req.admin!.id));
  };
  await checkSource();
  const original = await assets().findOne({
    _id: oid(assetId),
    projectId,
    itemId: sourceId,
    ...available,
    mime: { $in: image },
  });
  if (!original) throw AppError.notFound();
  // Reusing an existing copy should not consume storage again.
  const found = await assets().findOne({
    projectId,
    itemId: target,
    ...available,
    mime: original.mime,
    sha256: original.sha256,
    size: original.size,
  });
  const check = async () => {
    await checkTarget();
    await checkSource();
  };
  if (found) {
    await check();
    return { id: String(found._id), mime: found.mime, size: found.size };
  }
  const copy = await copyAsset(projectId, sourceId, assetId, target, image, maxBytes, check);
  if (!copy) throw AppError.notFound();
  return { id: copy.id, mime: copy.mime, size: copy.size };
}
