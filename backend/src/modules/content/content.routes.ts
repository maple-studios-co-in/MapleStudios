import { contentNotices, contentState } from "../notify/content-notices.js";
import {projectMedia,curateMedia,reuseMedia} from "./project-media.js";
import {campaignRoutes} from "./campaigns.routes.js";
import {copywritingRoutes} from './copywriting.routes.js';
import {creativeConnectorRoutes} from './creative-connectors.routes.js';
import {uploadCanvaExport,releaseCanvaExport} from './creative-connectors.js';
import {uploadFigmaFrames} from './personal-figma.js';
import {reelRoutes} from './reel.routes.js';
import {mountReelConnector} from './reel-connector.routes.js';
import {videoRoutes} from './video.routes.js';
import {productRoutes} from './product.routes.js';
import { sourceImportRoutes } from "./source-import.routes.js";
import { studioRoutes } from "./studio.routes.js";
import { publishingRoutes } from "./publishing.routes.js";
import { invalidateContentJobs } from "./publishing.js";
import { invalidateItemExamples } from "./learning.js";
import { MARKETING_PROJECT_ID, withEditorialMutation } from "./references.js";
import { can, canAny, assertPermission, scopeFilter } from "../access/policy.js";
import { Project } from "../business/business.model.js";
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
  noLegacy,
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
  submissionIssues,
  type Item,
} from "./workflow.js";
import { checkFinalVideo } from "./reel-edit.js";
import { upload, download, uploadsEnabled, audioMimes, holdForAttach } from "./assets.js";

import { automationRoutes } from "./automation.routes.js";
import {uploadSessionRoutes} from "./chunk-upload.routes.js";
import { syncProductionTask } from "./production.js";

export const contentRoutes = Router();
// Claude's connection brings its own key instead of a sign-in, so it stands before the sign-in check. It is off unless switched on.
mountReelConnector(contentRoutes);
contentRoutes.use(authenticate, noLegacy);
contentRoutes.use((_req, _res, next) => {
  const enabled =
    process.env.CONTENT_WORKSPACE_ENABLED ??
    String(process.env.NODE_ENV !== "production");
  next(enabled === "true" ? undefined : AppError.notFound());
});
contentRoutes.use(studioRoutes);
contentRoutes.use(copywritingRoutes);
contentRoutes.use(campaignRoutes);
contentRoutes.use(creativeConnectorRoutes);
contentRoutes.use(reelRoutes);
contentRoutes.use(videoRoutes);
contentRoutes.use(productRoutes);
contentRoutes.use(sourceImportRoutes);
contentRoutes.use(publishingRoutes);
contentRoutes.use(automationRoutes);
contentRoutes.use(uploadSessionRoutes);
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
async function itemWire(req:Request,item:RecordItem){
 const ctx={projectId:item.projectId,ownerId:item.contributorIds.includes(actor(req))?actor(req):item.ownerId||undefined};
 const capabilities=Object.fromEntries(await Promise.all(["update","assign","upload","download","submit","review","publish","archive","restore","delete"].map(async action=>[action,await can(req,"content",action,ctx)])));
 capabilities.handoff=capabilities.assign || (item.ownerId===actor(req) && capabilities.update);
 const reviewReadiness=Object.fromEntries(item.variants.map(v=>{const issues=submissionIssues(item,v);return [v.channel,{ready:issues.length===0,issues}];}));
 return {...wire(item),capabilities,reviewReadiness};
}

async function context(req: Request) {
  const projectId = id.parse(req.params.projectId);
  if (!await canAny(req,"content","read")) throw AppError.forbidden("Missing permission: content.read.");
  const project = await Project.findById(projectId);
  if (!project || !await can(req,"content","read",{projectId,ownerId:actor(req)})) throw AppError.notFound();
  return { projectId, project };
}
async function read(req: Request) {
  const ctx = await context(req);
  const item = await items().findOne({
    _id: oid(req.params.id),
    projectId: ctx.projectId,
  });
  if (!item || ((item as Item & {deleted?:boolean}).deleted && !req.path.endsWith("/restore"))) throw AppError.notFound();
  await assertPermission(req,"content","read",{projectId:ctx.projectId,ownerId:item.contributorIds.includes(actor(req))?actor(req):item.ownerId||undefined});
  return { ...ctx, item };
}
type Context = Awaited<ReturnType<typeof read>>;
async function writeAccess(ctx: Context, req: Request, action = "update") {
  await assertPermission(req,"content",action,{projectId:ctx.projectId,ownerId:ctx.item.contributorIds.includes(actor(req))?actor(req):ctx.item.ownerId||undefined});
  if (ctx.item.archived && !["restore","delete"].includes(action)) throw AppError.conflict("This item is archived.");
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
/** Whoever makes a post owns it, unless an owner was named or left out on purpose. Someone who cannot hold work here leaves it unassigned. */
async function creatorAsOwner(project: Context["project"], maker: string) {
  return assignments(project, maker).then(() => maker, (error) => { if (error instanceof AppError) return null; throw error; });
}
async function change(
  req: Request,
  expected: number,
  action: string,
  apply: (ctx: Context) => void | Promise<void>,
  editorialLocked = false,
): Promise<{item: Awaited<ReturnType<typeof itemWire>>}> {
  let invalidated=false;
  const result=await withWrite(async () => {
    const ctx = await read(req);
    await writeAccess(ctx, req, action);
    const item = ctx.item;
    const originalAccess = {projectId:item.projectId,ownerId:item.contributorIds.includes(actor(req))?actor(req):item.ownerId||undefined};
    if ((item as Item & {publishingLock?:string}).publishingLock) throw AppError.conflict("Instagram publishing is in progress or needs reconciliation. Resolve it before editing this item.");
    if (item.revision !== expected)
      throw AppError.conflict("Reload the latest item.");
    const was=contentState(item);
    const examples=item.variants.filter(v=>["approved","published"].includes(v.status)&&v.snapshot).map(v=>({channel:v.channel,version:v.snapshot!.version}));
    // An apply lease must finish before its source example can be changed. Re-read
    // and re-authorize under the same cross-process lock before committing.
    if(!editorialLocked && ctx.projectId===MARKETING_PROJECT_ID && (examples.length || ["archive","restore","delete"].includes(action)))
      return withEditorialMutation(ctx.projectId,()=>change(req,expected,action,apply,true));
    await apply(ctx);
    invalidated=item.archived||examples.some(example=>{const current=item.variants.find(v=>v.channel===example.channel);return !current||!["approved","published"].includes(current.status)||current.snapshot?.version!==example.version;});
    item.revision++;
    if (mongoose.mongo.BSON.calculateObjectSize(item) > 15 * 1024 * 1024)
      throw new AppError(
        413,
        "ITEM_SIZE",
        "This item has reached its history limit. Start a new item.",
      );
    await assertPermission(req,"content",action,originalAccess);
    const updated = await items().replaceOne(
      { _id: item._id, projectId: item.projectId, revision: expected, publishingLock: {$exists:false} } as mongoose.mongo.Filter<Item>,
      item,
    );
    if (!updated.modifiedCount)
      throw AppError.conflict("Reload the latest item.");
    await invalidateContentJobs(item);
    await syncProductionTask(item);
    await contentNotices(req,was,item,item._id.toHexString(),typeof req.body?.reason==="string"?req.body.reason:undefined);
    return { item: await itemWire(req,item) };
  });
  if(invalidated)await invalidateItemExamples(result.item.projectId,result.item.id,editorialLocked);
  return result;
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
  if (!await canAny(req,"content","read")) throw AppError.forbidden("Missing permission: content.read.");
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
      { $and:[await scopeFilter(req,"content","read",{project:"projectId",owner:["ownerId","contributorIds"]}),{ projectId, deleted:{$ne:true}, ...(cursor ? { _id: { $gt: oid(cursor) } } : {}) }] },
      {
        projection: {
          projectId: 1,
          title: 1,
          campaign: 1,
          artDirection: 1,
          results: 1,
          publishingLock: 1,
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
    const { projectId, project } = await context(req);
    await assertPermission(req,"content","create",{projectId});
    const input = createInput.parse(req.body);
    if(input.ownerId || input.contributorIds?.length) await assertPermission(req,"content","assign",{projectId});
    await assignments(project, input.ownerId, input.contributorIds);
    const item = createItem(projectId, { ...input, ownerId: input.ownerId === undefined ? await creatorAsOwner(project, actor(req)) : input.ownerId }, actor(req));
    const { insertedId } = await items().insertOne(item);
    await contentNotices(req,null,item,insertedId.toHexString());
    return itemWire(req,{ ...item, _id: insertedId });
  });
  res.status(201).json({ item });
});
contentRoutes.get(path, async (req, res) =>
  res.json({ item: await itemWire(req,(await read(req)).item) }),
);
contentRoutes.patch(path, async (req, res) => {
  const { revision: expected, ...patch } = shared
    .partial()
    .extend({ revision })
    .strict()
    .parse(req.body);
  res.json(
    await change(req, expected, "update", async (ctx) => {
      if (patch.ownerId !== undefined || patch.contributorIds !== undefined) {
        await writeAccess(ctx, req, "assign");
        await assignments(ctx.project, patch.ownerId, patch.contributorIds);
      }
      editShared(ctx.item, patch);
      event(ctx.item, req, "edit");
    }),
  );
});
// Results describe a specific live post. They never modify its approved snapshot or the current draft.
contentRoutes.put(path + "/results/:channel", async (req, res) => {
  const key = channel.parse(req.params.channel);
  const input = z.object({
    revision, publishedAt: z.string().datetime(),
    views: z.number().int().positive().max(1e12),
    interactions: z.number().int().min(0).max(1e12),
  }).strict().parse(req.body);
  res.json(await change(req, input.revision, "publish", ({item}) => {
    const live = item.variants.find(v => v.channel === key)?.publications.find(p => p.publishedAt === input.publishedAt);
    if (!live) throw AppError.conflict("Select an existing publication for this platform.");
    const others = (item.results ?? []).filter(row => row.channel !== key || row.publishedAt !== live.publishedAt);
    item.results = [...others, {channel: key, publishedAt: live.publishedAt, format: live.snapshot.format,
      views: input.views, interactions: input.interactions, recordedAt: new Date().toISOString()}];
    event(item, req, "results", key);
  }));
});
contentRoutes.post(path + "/handoff", async (req, res) => {
  const input = z.object({revision,ownerId:id}).strict().parse(req.body);
  res.json(await change(req,input.revision,"update",async ctx=>{
    const access={projectId:ctx.projectId,ownerId:ctx.item.ownerId||undefined};
    if(ctx.item.ownerId!==actor(req)) await assertPermission(req,"content","assign",access);
    await assignments(ctx.project,input.ownerId);
    const target=await AdminUser.findById(input.ownerId);
    if(!target || target.setupPending || target.active===false) throw AppError.badRequest("Choose an active project maker who has completed account setup.");
    const targetRequest={admin:{id:target.id,email:target.email,role:target.role,tokenVersion:target.tokenVersion}};
    const targetContext={projectId:ctx.projectId,ownerId:target.id};
    if(!await can(targetRequest,"content","read",targetContext)||!await can(targetRequest,"content","update",targetContext))
      throw AppError.badRequest("This teammate needs content editing access for this project.");
    const previous=ctx.item.ownerId;
    ctx.item.ownerId=input.ownerId;
    ctx.item.contributorIds=ctx.item.contributorIds.filter(id=>id!==previous&&id!==input.ownerId);
    ctx.item.history.push({action:"handoff",actor:actor(req),at:new Date().toISOString(),reason:`Reassigned from ${previous??"unassigned"} to ${input.ownerId}`});
  }));
});
contentRoutes.post(path + "/delivery", async (req, res) => {
  const input=z.object({revision,fromChannel:channel,channel,format:z.enum(["reel","carousel","story","image","text"])}).strict().parse(req.body);
  if((input.channel==="x"&&!['image','text'].includes(input.format)) || (input.channel==="linkedin"&&['reel','story'].includes(input.format)) || (input.channel==="instagram"&&input.format==="text"))
    throw AppError.badRequest("Choose a supported format for this platform.");
  res.json(await change(req,input.revision,"update",({item})=>{
    const v=item.variants.find(v=>v.channel===input.fromChannel);
    if(!v)throw AppError.notFound("Channel draft not found.");
    if(v.status==="published"||v.publications.length)throw AppError.conflict("Keep published history on its original platform. Create a new content item for this delivery.");
    if(input.channel!==input.fromChannel&&item.variants.some(v=>v.channel===input.channel))throw AppError.conflict("This platform already has a draft. Open that draft instead.");
    if(item.variants.length>1&&item.format!==input.format)throw AppError.conflict("This item has multiple platform drafts. Change its shared format in Brief, or create a separate content item.");
    editShared(item,{format:input.format});
    editVariant(v,{});
    v.channel=input.channel;
    item.history.push({action:"delivery",actor:actor(req),at:new Date().toISOString(),channel:input.channel,reason:`Delivery changed from ${input.fromChannel} to ${input.channel} / ${input.format}`});
  }));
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
    await change(req, expected, "update", async ({ item }) => {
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
              archivedRender: { $exists: false },
            })
            .toArray()
        : undefined;
      const ordered = ids?.map((i) => {
        const a = selected?.find((a) => a._id.toHexString() === i);
        if (!a)
          throw AppError.badRequest("Choose assets uploaded to this item.");
        // A sound track belongs to a reel's edit. It is never a review attachment of a draft.
        if (audioMimes.includes(a.mime))
          throw AppError.badRequest("A sound track is used in a reel's edit and cannot be attached to a draft.");
        return { id: i, size: a.size, sha256: a.sha256, mime: a.mime };
      });
      // A video among them may be an older render. It is held before the save, so it is not archived in between; one
      // that is archived already is kept for recovery only, is not found above and cannot be attached.
      const videos = (ordered ?? []).filter((a) => a.mime === "video/mp4").map((a) => a.id);
      for (const id of videos) await checkFinalVideo(item.projectId, item._id.toHexString(), id);
      if (videos.length && !(await holdForAttach(item.projectId, item._id.toHexString(), videos)))
        throw AppError.badRequest("Choose assets uploaded to this item.");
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
    await change(req, input.revision, action === "submit" ? "submit" : action==="publish"?"publish":"review", async ({ item }) => {
      const v = item.variants.find((v) => v.channel === key);
      if (!v) throw AppError.notFound();
      if (v.revision !== input.variantRevision)
        throw AppError.conflict("Reload this variant.");
      // Also protect earlier saves while still allowing a reviewer to request changes.
      if (action !== "changes") {
        for (const asset of v.assets) {
          if (asset.mime === "video/mp4") await checkFinalVideo(item.projectId, item._id.toHexString(), asset.id);
        }
      }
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
    await change(req, input.revision, "update", ({ item }) => {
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
    await change(req, input.revision, "archive", ({ item }) => {
      item.archived = true;
      event(item, req, "archive");
    }),
  );
});
contentRoutes.get("/projects/:projectId/media", async (req,res)=>{
  const {projectId}=await context(req);
  res.set("Cache-Control","private, no-store").json(await projectMedia(req,projectId));
});
contentRoutes.patch(path+"/media/:assetId",async(req,res)=>{
  const result=await withWrite(async()=>{
    const ctx=await read(req);
    await writeAccess(ctx,req,"update");
    await writeAccess(ctx,req,"download");
    return curateMedia(req,ctx.projectId,String(ctx.item._id),String(req.params.assetId));
  });
  res.json(result);
});
contentRoutes.post(path+"/media/copy",async(req,res)=>{
  const asset=await withWrite(async()=>{
    const ctx=await read(req);
    for(const action of ["upload","update","download"])await writeAccess(ctx,req,action);
    if(ctx.item.publishingLock || ["completed","archived"].includes(ctx.project.status))throw AppError.conflict("Choose an editable item.");
    return reuseMedia(req,ctx.projectId,String(ctx.item._id),async()=>{
      await uploadRecheck(req,["upload","update","download"])();
      const current=await read(req);
      if(current.item.publishingLock||["completed","archived"].includes(current.project.status))throw AppError.conflict("Choose an editable item.");
    });
  });
  res.json({asset});
});
contentRoutes.post(path + "/assets", async (req, res) => {
  const asset = await withWrite(async () => {
    const ctx = await read(req);
    await writeAccess(ctx, req, "upload");
    return upload(req, ctx.projectId, ctx.item._id.toHexString(), uploadRecheck(req, ["upload"]));
  });
  res.status(201).json({ asset });
});
/** Re-reads the account and item after bytes are staged, before an upload is recorded. */
function uploadRecheck(req: Request, actions: string[]) {
  return async () => {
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
    const current = await read(req);
    for (const action of actions) await writeAccess(current, req, action);
  };
}
// One explicit request brings a finished Canva export into a draft: the files go through the
// private upload path, then join the draft's review assets like a saved manual upload.
contentRoutes.post(path + "/canva-export-attachments", async (req, res) => {
  const input = z
    .object({ revision, channel, jobId: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/) })
    .strict()
    .parse(req.body);
  const uploaded = await withWrite(async () => {
    const ctx = await read(req);
    await writeAccess(ctx, req, "upload");
    await writeAccess(ctx, req, "update");
    if (ctx.item.revision !== input.revision) throw AppError.conflict("Reload the latest item.");
    const held = ctx.item.variants.find((v) => v.channel === input.channel)?.assets.length ?? 0;
    return uploadCanvaExport(req, ctx.projectId, ctx.item._id.toHexString(), input.jobId, 10 - held, uploadRecheck(req, ["upload", "update"]));
  });
  try {
    const saved = await change(req, input.revision, "update", ({ item }) => {
      let v = item.variants.find((v) => v.channel === input.channel);
      if (!v) {
        v = newVariant(input.channel);
        item.variants.push(v);
      }
      if (v.assets.length + uploaded.length > 10) throw AppError.conflict("A draft holds up to 10 review assets. Remove attachments first.");
      editVariant(v, { assets: [...v.assets, ...uploaded.map(({ id, size, sha256, mime }) => ({ id, size, sha256, mime }))] });
      event(item, req, "edit_variant", input.channel);
    });
    res.status(201).json({ ...saved, attached: uploaded.length });
  } catch (error) {
    await releaseCanvaExport(req, input.jobId);
    throw error;
  }
});
// The same for finished Figma frames. Off unless FIGMA_FRAME_RENDER_ENABLED is set: rendering
// needs the file_content:read scope, which is wider than the published metadata-only connection.
contentRoutes.post(path + "/figma-frame-attachments", async (req, res) => {
  const input = z
    .object({ revision, channel, format: z.enum(["jpg", "png"]).default("jpg") })
    .strict()
    .parse(req.body);
  const rendered = await withWrite(async () => {
    const ctx = await read(req);
    await writeAccess(ctx, req, "upload");
    await writeAccess(ctx, req, "update");
    if (ctx.item.revision !== input.revision) throw AppError.conflict("Reload the latest item.");
    const held = ctx.item.variants.find((v) => v.channel === input.channel)?.assets.length ?? 0;
    return uploadFigmaFrames(req, ctx.projectId, ctx.item._id.toHexString(), input.format, input.revision, 10 - held, uploadRecheck(req, ["upload", "update"]));
  });
  const saved = await change(req, input.revision, "update", ({ item }) => {
    let v = item.variants.find((v) => v.channel === input.channel);
    if (!v) {
      v = newVariant(input.channel);
      item.variants.push(v);
    }
    if (v.assets.length + rendered.uploaded.length > 10) throw AppError.conflict("A draft holds up to 10 review assets. Remove attachments first.");
    editVariant(v, { assets: [...v.assets, ...rendered.uploaded.map(({ id, size, sha256, mime }) => ({ id, size, sha256, mime }))] });
    event(item, req, "edit_variant", input.channel);
  });
  res.status(201).json({ ...saved, attached: rendered.uploaded.length, skippedVideo: rendered.skippedVideo });
});
contentRoutes.get("/projects/:projectId/assets/:assetId", async (req, res) => {
  let projectId:string;
  try{projectId=(await context(req)).projectId;}catch(e){if(e instanceof AppError && e.statusCode===403)throw AppError.notFound();throw e;}
  const asset=await assets().findOne({_id:oid(req.params.assetId),projectId});
  if(!asset)throw AppError.notFound();
  const item=await items().findOne({_id:oid(asset.itemId),projectId});
  if(!item || (item as Item & {deleted?:boolean}).deleted)throw AppError.notFound();
  const permissionContext={projectId,ownerId:item.contributorIds.includes(actor(req))?actor(req):item.ownerId||undefined};
  await assertPermission(req,"content","read",permissionContext);
  await assertPermission(req,"content","download",permissionContext);
  await download(res, projectId, req.params.assetId!,async()=>{
    await context(req);
    const current=await items().findOne({_id:oid(asset.itemId),projectId});
    if(!current||(current as Item & {deleted?:boolean}).deleted)throw AppError.notFound();
    const latest={projectId,ownerId:current.contributorIds.includes(actor(req))?actor(req):current.ownerId||undefined};
    await assertPermission(req,"content","read",latest);await assertPermission(req,"content","download",latest);
  });
});

contentRoutes.post(path+"/restore",async(req,res)=>{const input=z.object({revision}).strict().parse(req.body);res.json(await change(req,input.revision,"restore",({item})=>{item.archived=false;Object.assign(item,{deleted:false});event(item,req,"restore");}));});
contentRoutes.delete(path,async(req,res)=>{const input=z.object({revision}).strict().parse(req.body);res.json(await change(req,input.revision,"delete",({item})=>{if(item.variants.some(v=>v.publications.length||["approved","published","in_review"].includes(v.status)))throw AppError.conflict("Reviewed or published evidence cannot be deleted. Archive it instead.");item.archived=true;Object.assign(item,{deleted:true});event(item,req,"delete");}));});
