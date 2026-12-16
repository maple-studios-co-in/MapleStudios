import mongoose from "mongoose";
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";
import { AdminUser } from "../auth/admin.model.js";
import { Project } from "../business/business.model.js";
import { can, canAny, scopeFilter, type PolicyRequest } from "../access/policy.js";
import { accessContext } from "./studio.js";
import { db, items, withWrite } from "./storage.js";
import { upload } from "./assets.js";
import type { channel as channelSchema } from "./workflow.js";
import { attachFinalMp4, importReelCues, readReel, requestStills, saveReel, saveReelRecord, stillsStatus } from "./reel.js";
import { checkFinalVideo } from "./reel-edit.js";
import { claimStatuses, reelFlags, type ReelAsset, type ReelBeat, type ReelScene } from "./reel-schema.js";
import { readCreativeSettings } from "./creative-settings.js";

/**
 * Claude's connection to Maple, for reels that are made outside Maple.
 *
 * A person connects the Claude on their own computer by typing a short code on the My connections page. What that computer
 * then holds is not a Maple sign-in: it is a key that opens the actions in reel-connector.routes.ts and nothing else. Every
 * action runs as that person, with the permissions they have at that moment. None of them approves, submits, schedules,
 * publishes or deletes, and work a reviewer has accepted or is looking at cannot be changed through the connection.
 */
type Channel = z.infer<typeof channelSchema>;
type ReelItem = Awaited<ReturnType<typeof readReel>>;
type Pair = { _id: string; codeHash: string; secretHash: string; device: string; createdAt: Date; expiresAt: Date; approvedBy?: string; seal?: string };
type Connection = { _id: string; keyHash: string; userId: string; device: string; seal: string; createdAt: Date; expiresAt: Date; lastUsedAt?: Date; recent: { at: string; what: string; title: string }[] };
const pairs = () => db().collection<Pair>("content_connector_pairs"), connections = () => db().collection<Connection>("content_connector_connections");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
export const pairMinutes = 10, connectionDays = 90, maxConnections = 5, keyPrefix = "mapleconnect_";
/** No letters or figures that are easily mistaken for one another. */
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const deviceName = z.string().trim().min(1).max(60).regex(/^[\p{L}\p{N} ._'’()-]+$/u, "Use letters, numbers and simple punctuation for the computer's name.");
export const pairCode = z.string().transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "")).refine((v) => v.length === 8, "Enter the 8 characters that Claude shows.");

// ---- Connecting ----
export async function startPairing(input: { device: string }) {
  return withWrite(async () => {
    const now = new Date();
    await pairs().deleteMany({ expiresAt: { $lt: now } });
    if ((await pairs().countDocuments({})) >= 200) throw AppError.unavailable("Too many computers are waiting to connect. Try again in a few minutes.");
    const code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join(""), secret = randomBytes(32).toString("base64url"), id = randomUUID();
    await pairs().insertOne({ _id: id, codeHash: digest(code), secretHash: digest(secret), device: input.device, createdAt: now, expiresAt: new Date(+now + pairMinutes * 60000) });
    return { pairId: id, secret, code: `${code.slice(0, 4)}-${code.slice(4)}`, minutes: pairMinutes, page: `${env.PUBLIC_BASE_URL.replace(/\/$/, "")}/admin/connections` };
  });
}
async function waiting(code: string) {
  const row = await pairs().findOne({ codeHash: digest(code), expiresAt: { $gt: new Date() }, approvedBy: { $exists: false } });
  if (!row) throw AppError.notFound("That code was not found. It may have expired. Ask Claude for a new one.");
  return row;
}
/** What a person is about to allow, shown to them before they do. */
export async function lookUpPairing(code: string) { const row = await waiting(code); return { device: row.device, askedAt: row.createdAt.toISOString() }; }
/**
 * Changes with the password, and with nothing else about the account. Signing out of the website leaves a connection in
 * place, while a changed or reset password ends it. Permissions are not sealed here: they are read again for every action.
 */
const sealOf = (passwordHash: string) => digest("maple-connector:" + passwordHash);
async function accountOf(userId: string) {
  const account = await AdminUser.findById(userId).select("+passwordHash");
  return account && account.active !== false && !account.setupPending ? account : null;
}
export async function approvePairing(req: PolicyRequest, code: string) {
  const account = await accountOf(req.admin!.id);
  if (!account) throw AppError.forbidden();
  if (!(await canAny(req, "content", "update"))) throw AppError.forbidden("You need permission to edit content before connecting Claude.");
  return withWrite(async () => {
    const row = await waiting(code);
    if ((await connections().countDocuments({ userId: account.id, expiresAt: { $gt: new Date() } })) >= maxConnections) throw AppError.conflict(`You already have ${maxConnections} computers connected. Disconnect one first.`);
    const done = await pairs().updateOne({ _id: row._id, approvedBy: { $exists: false } }, { $set: { approvedBy: account.id, seal: sealOf(account.passwordHash) } });
    if (!done.modifiedCount) throw AppError.conflict("That code was already used.");
    return { device: row.device };
  });
}
/** The computer asks whether its code was accepted. The key is handed over once, and only its digest is kept. */
export async function claimPairing(input: { pairId: string; secret: string }) {
  return withWrite(async () => {
    const row = await pairs().findOne({ _id: input.pairId });
    if (!row || +row.expiresAt < Date.now() || !same(row.secretHash, digest(input.secret))) throw AppError.notFound("This request to connect has expired. Start again.");
    if (!row.approvedBy || !row.seal) return { state: "waiting" as const };
    if (!(await pairs().findOneAndDelete({ _id: row._id, approvedBy: row.approvedBy }))) throw AppError.conflict("This request to connect was already used. Start again.");
    const account = await accountOf(row.approvedBy);
    if (!account || !same(sealOf(account.passwordHash), row.seal)) throw AppError.forbidden("The account changed while connecting. Start again.");
    const key = keyPrefix + randomBytes(32).toString("base64url"), now = new Date(), expiresAt = new Date(+now + connectionDays * 86400000);
    await connections().insertOne({ _id: randomUUID(), keyHash: digest(key), userId: row.approvedBy, device: row.device, seal: row.seal, createdAt: now, expiresAt, recent: [] });
    return { state: "connected" as const, key, name: account.name, expiresAt: expiresAt.toISOString() };
  });
}
export async function listConnections(userId: string) {
  const rows = await connections().find({ userId, expiresAt: { $gt: new Date() } }, { projection: { keyHash: 0, seal: 0 } }).sort({ createdAt: -1 }).toArray();
  return { connections: rows.map((r) => ({ id: r._id, device: r.device, connectedAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), lastUsedAt: r.lastUsedAt?.toISOString() ?? null, recent: r.recent.slice(-5).reverse() })) };
}
export async function removeConnection(userId: string, id: string) {
  const gone = await withWrite(() => connections().deleteOne({ _id: id, userId }));
  if (!gone.deletedCount) throw AppError.notFound("That connection was already removed.");
}
export type ConnectedRequest = Request & { maker?: { id: string; device: string; name: string } };
/** Turns a connection key into the person it belongs to. A key is not a session: no other part of Maple accepts it. */
export async function connect(req: ConnectedRequest) {
  const header = req.get("authorization") ?? "", key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const refused = () => AppError.unauthorized("This computer is not connected to Maple, or the connection ended. Connect again.");
  if (!key.startsWith(keyPrefix) || key.length > 200) throw refused();
  const row = await connections().findOne({ keyHash: digest(key) });
  if (!row || +row.expiresAt < Date.now()) throw refused();
  const account = await accountOf(row.userId);
  if (!account || !same(sealOf(account.passwordHash), row.seal)) throw refused();
  req.admin = { id: account.id, email: account.email, role: account.role, tokenVersion: account.tokenVersion };
  req.maker = { id: row._id, device: row.device, name: account.name };
}
/** The person's own list of what was done through the connection. The change itself is already saved and in the item's history. */
async function record(req: ConnectedRequest, what: string, title: string) {
  const now = new Date();
  await withWrite(() => connections().updateOne({ _id: req.maker!.id }, { $set: { lastUsedAt: now }, $push: { recent: { $each: [{ at: now.toISOString(), what, title: title.slice(0, 160) }], $slice: -30 } } })).catch((error) => logger.warn({ err: error }, "reel connector: the activity list was not updated"));
}

// ---- Reading ----
const page = (projectId: string, itemId: string) => `${env.PUBLIC_BASE_URL.replace(/\/$/, "")}/admin/content?project=${projectId}&item=${itemId}`;
const held: Record<string, string> = {
  in_review: "This reel is with a reviewer. Ask them to return it before changing anything.",
  approved: "This reel is approved. Ask a reviewer to reopen it in Maple before changing anything.",
  published: "This reel is published. Start a new reel instead.",
};
export async function connectorReels(req: ConnectedRequest, mine: boolean) {
  const me = req.admin!.id, scope = await scopeFilter(req, "content", "update", { project: "projectId", owner: ["ownerId", "contributorIds"] });
  const rows = (await items().find({ $and: [scope, { format: "reel", archived: { $ne: true }, deleted: { $ne: true }, ...(mine ? { $or: [{ ownerId: me }, { contributorIds: me }] } : {}) }] } as never, { projection: { projectId: 1, title: 1, deadline: 1, ownerId: 1, contributorIds: 1, variants: 1, reels: 1 } }).sort({ _id: -1 }).limit(200).toArray()) as unknown as ReelItem[];
  const projects = new Map((await Project.find({ _id: { $in: [...new Set(rows.map((r) => r.projectId))] }, deleted: { $ne: true }, status: { $nin: ["archived", "completed"] } }).select("title")).map((p) => [String(p._id), p.title]));
  const reels = rows.filter((r) => projects.has(r.projectId)).flatMap((r) => r.variants.filter((v) => v.status !== "published").map((v) => ({
    reel: `${r.projectId}/${r._id.toHexString()}/${v.channel}`, title: r.title, project: projects.get(r.projectId)!, channel: v.channel, status: v.status,
    mine: r.ownerId === me || r.contributorIds.includes(me), due: v.intendedAt ?? r.deadline ?? null,
    storyboard: !!r.reels?.[v.channel], stills: stillsStatus(r.reels?.[v.channel]), finalVideo: v.assets.some((a) => a.mime === "video/mp4"),
  })));
  // Work that can be done now comes first, then the nearest date.
  const rank = (r: (typeof reels)[number]) => (held[r.status] ? 1 : 0);
  return { reels: reels.sort((a, b) => rank(a) - rank(b) || (a.due ?? "9").localeCompare(b.due ?? "9")).slice(0, 60) };
}
export async function connectorReel(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel) {
  const item = await readReel(req, projectId, itemId, channel), variant = item.variants.find((v) => v.channel === channel)!, reel = item.reels?.[channel], ctx = accessContext(item, req.admin!.id);
  const project = await Project.findById(projectId).select("title"), comments = item.comments.slice(-30), rounds = reel?.stills ?? [];
  const returned = item.history.filter((e) => e.action === "changes" && e.channel === channel && e.reason).slice(-3);
  const people = new Map((await AdminUser.find({ _id: { $in: [...new Set([...comments, ...returned].map((c) => c.actor))].filter((a) => /^[a-f0-9]{24}$/i.test(a)) } }).select("name")).map((a) => [String(a._id), a.name]));
  const who = (id: string) => people.get(id) ?? "A former teammate";
  // The brand profile has its own permission. Without it the reel is still readable, and the reply says the profile is missing.
  const profile = await readCreativeSettings(req, projectId).then((s) => s.profile).catch(() => null);
  const update = await can(req, "content", "update", ctx), add = await can(req, "content", "upload", ctx);
  return {
    reel: `${projectId}/${itemId}/${channel}`, revision: item.revision, title: item.title, project: project?.title ?? "", channel, openInMaple: page(projectId, itemId),
    status: variant.status, canChange: update && !held[variant.status], canSendFiles: update && add && !held[variant.status], ...(held[variant.status] ? { whyNot: held[variant.status] } : update ? {} : { whyNot: "You can read this reel but not change it." }),
    brief: item.brief, campaign: item.campaign, audience: item.audience, script: variant.script, caption: variant.caption, sourceUrl: variant.sourceUrl, due: variant.intendedAt ?? item.deadline ?? null,
    brand: profile ? { name: profile.brand.name, voice: profile.brand.voice, website: profile.brand.website, ...(profile.planning ? { planning: profile.planning } : {}) } : null,
    // Written the way connectorBoard takes it, so a scene can be read, changed and sent back.
    storyboard: reel ? { scenes: reel.scenes.map((s, n) => ({
      n: n + 1, id: s.id, seconds: s.durationMs / 1000, narration: s.narration, onScreenText: s.onScreenText, visualDirection: s.visualDirection, ...(s.beatId ? { beat: reel.beats?.find((b) => b.id === s.beatId)?.name } : {}), ...(s.startsOn ? { startsOn: s.startsOn } : {}),
      ...(s.shots?.length ? { shots: s.shots.map((x) => ({ at: x.startMs / 1000, description: x.description, ...(x.startsOn ? { startsOn: x.startsOn } : {}) })) } : {}), ...(s.claims?.length ? { claims: s.claims.map(({ id: _id, ...claim }) => claim) } : {}), ...(reel.direction?.locked.includes(s.id) ? { locked: true } : {}),
    })), scriptChangedSince: reel.sourceScriptHash !== digest(variant.script) } : null,
    credits: (reel?.assets ?? []).map(({ id: _id, sceneIds, ...a }) => ({ ...a, scenes: sceneIds.map((sid) => reel!.scenes.findIndex((s) => s.id === sid) + 1).filter((n) => n > 0) })), soundCues: reel?.cues?.length ?? 0, styleNotes: reel?.styleNotes ?? "",
    stills: { status: stillsStatus(reel), rounds: rounds.slice(-3).map((r) => ({ round: r.round, status: r.status, sentAt: r.requestedAt, ...(r.notes ? { notes: r.notes } : {}) })) },
    finalVideo: variant.assets.some((a) => a.mime === "video/mp4"),
    openPoints: reel ? reelFlags({ scenes: reel.scenes, assets: reel.assets ?? [], cues: reel.cues ?? [] }).map((f) => f.message) : [],
    changesAsked: returned.map((e) => ({ by: who(e.actor), at: e.at, text: e.reason! })), comments: comments.map((c) => ({ by: who(c.actor), at: c.at, text: c.text })),
  };
}

// ---- Changing ----
/** Every change starts here: the reel can be edited by this person, and no reviewer has it or has accepted it. */
async function forWork(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel) {
  const item = await readReel(req, projectId, itemId, channel, "update"), status = item.variants.find((v) => v.channel === channel)!.status;
  if (held[status]) throw AppError.conflict(held[status]);
  return item;
}
const revision = z.number().int().min(0), text = (max: number) => z.string().trim().max(max);
export const boardInput = z.object({
  revision,
  scenes: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(), seconds: z.number().min(0.5).max(30), narration: text(2000), onScreenText: text(240), visualDirection: text(2000), beat: text(80).optional(), startsOn: text(120).optional(),
    shots: z.array(z.object({ at: z.number().min(0).max(30), description: text(500), startsOn: text(120).optional() }).strict()).max(12).optional(),
    claims: z.array(z.object({ text: text(300).min(1), status: z.enum(claimStatuses), sourceUrl: z.string().optional(), readOn: z.string().optional(), attributedTo: z.string().optional() }).strict()).max(10).optional(),
    // Read back with a scene. The order counts, and a lock is a person's: neither can be set from here.
    n: z.number().optional(), locked: z.boolean().optional(),
  }).strict()).min(1).max(20),
}).strict();
export async function connectorBoard(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const input = boardInput.parse(value), item = await forWork(req, projectId, itemId, channel), old = item.reels?.[channel];
  // A saved storyboard is what a stills approval counts for, so saving over an approved one would quietly undo a person's decision.
  if (stillsStatus(old) === "approved") throw AppError.conflict("The stills for this storyboard are approved. A person has to change the storyboard in Maple, which starts a new stills round.");
  const names = [...new Set(input.scenes.flatMap((s) => (s.beat ? [s.beat] : [])))], beats: ReelBeat[] = names.map((name) => old?.beats?.find((b) => b.name === name) ?? { id: randomUUID(), name });
  const known = new Set(old?.scenes.map((s) => s.id)), used = new Set(input.scenes.flatMap((s) => (s.id ? [s.id] : [])));
  const scenes: ReelScene[] = input.scenes.map((s, n) => {
    if (s.id && !known.has(s.id)) throw AppError.badRequest(`Scene ${n + 1} has an ID that is not in the saved storyboard. Leave the ID out for a new scene.`);
    // A scene sent without its ID takes the place of the saved scene in the same position, so credits linked to it stay linked.
    const place = old?.scenes[n]?.id, id = s.id ?? (place && !used.has(place) ? place : randomUUID());
    return {
      id, durationMs: Math.round(s.seconds * 1000), narration: s.narration, onScreenText: s.onScreenText, visualDirection: s.visualDirection, ...(s.beat ? { beatId: beats.find((b) => b.name === s.beat)!.id } : {}), ...(s.startsOn ? { startsOn: s.startsOn } : {}),
      ...(s.shots?.length ? { shots: s.shots.map((x) => ({ id: randomUUID(), startMs: Math.round(x.at * 1000), description: x.description, ...(x.startsOn ? { startsOn: x.startsOn } : {}) })) } : {}),
      ...(s.claims?.length ? { claims: s.claims.map((c) => ({ id: randomUUID(), ...c })) as ReelScene["claims"] } : {}),
    };
  });
  const saved = await saveReel(req, projectId, itemId, channel, input.revision, { scenes, beats });
  await record(req, "Saved the storyboard", item.title);
  return { revision: saved.reel.revision, scenes: saved.reel.scenes.map((s, n) => ({ n: n + 1, id: s.id })), openPoints: saved.reel.flags.map((f) => f.message) };
}
export const creditsInput = z.object({ revision, credits: z.array(z.object({ description: text(200).min(1), sourceUrl: z.string().default(""), licence: text(300).default(""), licenceCode: text(40).default(""), credit: text(300).default(""), scenes: z.array(z.number().int().min(1).max(20)).max(20).default([]) }).strict()).max(60) }).strict();
export async function connectorCredits(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const input = creditsInput.parse(value), item = await forWork(req, projectId, itemId, channel), scenes = item.reels?.[channel]?.scenes ?? [];
  const assets: ReelAsset[] = input.credits.map(({ scenes: numbers, ...c }) => ({ id: randomUUID(), ...c, sceneIds: [...new Set(numbers)].map((n) => { const scene = scenes[n - 1]; if (!scene) throw AppError.badRequest(`“${c.description}” is linked to scene ${n}, which is not in the saved storyboard.`); return scene.id; }) }));
  const saved = await saveReelRecord(req, projectId, itemId, channel, input.revision, { assets });
  await record(req, "Saved the credits", item.title);
  return { revision: saved.reel.revision, saved: assets.length, openPoints: saved.reel.flags.map((f) => f.message) };
}
export async function connectorSound(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel, input: { revision: number; csv: string }) {
  const item = await forWork(req, projectId, itemId, channel), saved = await importReelCues(req, projectId, itemId, channel, input.revision, input.csv);
  await record(req, "Sent the sound sheet", item.title);
  return { revision: saved.reel.revision, cues: saved.reel.cues.length, openPoints: saved.reel.flags.map((f) => f.message) };
}
/** One picture holding every story frame. It is stored and sent to the reviewer in one step; only a person can approve it. */
export async function connectorStills(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel, expected: number) {
  const item = await forWork(req, projectId, itemId, channel), status = stillsStatus(item.reels?.[channel]);
  // Checked before the picture is taken in, so a refusal leaves no unused file behind.
  if (item.revision !== expected) throw AppError.conflict("This creative changed. Reload before saving.");
  if (!item.reels?.[channel]) throw AppError.conflict("Save the storyboard first.");
  if (status === "requested") throw AppError.conflict("A board is already waiting for review.");
  if (status === "approved") throw AppError.conflict("The stills for this storyboard are already approved.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(req.get("content-type") ?? "")) throw AppError.badRequest("The board is one JPEG, PNG or WebP picture.");
  const again = async () => { await connect(req); await forWork(req, projectId, itemId, channel); await readReel(req, projectId, itemId, channel, "upload"); };
  await again();
  const asset = await withWrite(() => upload(req, projectId, itemId, again)), saved = await requestStills(req, projectId, itemId, channel, expected, asset.id);
  await record(req, "Sent story frames for review", item.title);
  return { revision: saved.reel.revision, round: saved.reel.stills.rounds.at(-1)!.round, status: saved.reel.stills.status };
}
/** Looked at before a long upload starts, so nobody sends 200 MB to be told that the frames still wait for approval. */
export async function readyForVideo(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel) {
  const item = await forWork(req, projectId, itemId, channel), status = stillsStatus(item.reels?.[channel]);
  if (status !== "approved") throw new AppError(409, "STILLS_NOT_APPROVED", `A reviewer has to approve the story frames in Maple before the final video is sent (now: ${{ none: "no frames sent", requested: "waiting for review", returned: "returned with notes", outdated: "the storyboard changed after the last round" }[status]}).`);
  return item;
}
export async function connectorVideo(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel, input: { revision: number; assetId: string }) {
  const item = await readyForVideo(req, projectId, itemId, channel);
  // The same rule as every other way of attaching a video: a render with stand-ins in it is a draft, on any channel.
  await checkFinalVideo(projectId, itemId, input.assetId);
  const saved = await attachFinalMp4(req, projectId, itemId, channel, input.revision, { assetId: input.assetId });
  await record(req, "Attached the final video", item.title);
  return { revision: saved.reel.revision, attached: true };
}
export async function connectorNote(req: ConnectedRequest, projectId: string, itemId: string, channel: Channel, note: string) {
  const item = await forWork(req, projectId, itemId, channel);
  const done = await withWrite(() => items().updateOne({ _id: new mongoose.mongo.ObjectId(itemId), projectId, revision: item.revision, publishingLock: { $exists: false } } as never, { $push: { comments: { text: `From Claude: ${note}`, actor: req.admin!.id, at: new Date().toISOString() } }, $inc: { revision: 1 } } as never));
  if (!done.modifiedCount) throw AppError.conflict("This creative changed. Reload before saving.");
  await record(req, "Left a note", item.title);
  return { revision: item.revision + 1 };
}
