import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createHash } from "node:crypto";
import type { Express } from "express";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { Project } from "../modules/business/business.model.js";
import { signAccessToken } from "../middleware/auth.js";
import { db, items } from "../modules/content/storage.js";
import { createItem } from "../modules/content/workflow.js";
import { marketingProject } from "../modules/content/automation.js";
import { decideStills, readReel } from "../modules/content/reel.js";
import { encodePng } from "../modules/content/png-lite.js";
import { parseCueCsv } from "../modules/content/reel-schema.js";
/** Claude's connection: how a computer is let in, what its key opens, and everything it must not open. */
const owner = "100000000000000000000001", maker = "100000000000000000000002", reader = "100000000000000000000003", client = "200000000000000000000009", base = "/api/v1/content/connector";
const role = { [owner]: "owner", [maker]: "member", [reader]: "member" } as const, mail = (id: string) => id.slice(-2) + "@test.com";
const session = (id: string, ver = 0) => "Bearer " + signAccessToken({ sub: id, email: mail(id), role: role[id as keyof typeof role] as "owner", ver });
let app: Express, itemId: string, clientItem: string;
const channel = "instagram" as const, at = () => `${base}/reels/${marketingProject}/${itemId}/${channel}`;
const keyOf = (key: string) => ({ authorization: "Bearer " + key });
async function ask(device = "Studio PC") { return (await request(app).post(base + "/pair").send({ device })).body as { pairId: string; secret: string; code: string }; }
async function pair(as = maker, device?: string) {
  const p = await ask(device);
  expect((await request(app).post(base + "/approve").set("authorization", session(as)).send({ code: p.code })).status).toBe(200);
  return (await request(app).post(base + "/pair/claim").send({ pairId: p.pairId, secret: p.secret })).body.key as string;
}
const revision = async () => (await items().findOne({ _id: new mongoose.mongo.ObjectId(itemId) }))!.revision;
const scene = (n: number) => ({ seconds: 4, narration: `Line ${n}`, onScreenText: `Text ${n}`, visualDirection: "A desk", beat: n < 2 ? "Hook" : "Payoff" });
const board = async (key: string, scenes: object[] = [scene(1), scene(2)]) => request(app).put(at() + "/storyboard").set(keyOf(key)).send({ revision: await revision(), scenes });
const picture = () => encodePng({ width: 64, height: 64, channels: 3, data: new Uint8Array(64 * 64 * 3).fill(120) } as never);
const stills = async (key: string) => request(app).post(`${at()}/stills/${await revision()}`).set(keyOf(key)).set("content-type", "image/png").send(picture());
const approve = async () => decideStills({ admin: { id: owner, email: mail(owner), role: "owner", tokenVersion: 0 } }, marketingProject, itemId, channel, await revision(), { round: 1, decision: "approve" });
const mp4 = () => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(500, 7)]);
async function sendVideo(key: string) {
  const bytes = mp4(), sha256 = createHash("sha256").update(bytes).digest("hex"), headers = keyOf(key);
  const start = await request(app).post(at() + "/video").set(headers).send({ eventId: "3f0f8f3e-5a5d-4a59-9a5e-0c8c6a0f7a11", mime: "video/mp4", size: bytes.length, sha256 });
  if (start.status >= 400) return start;
  const id = start.body.upload.id as string;
  expect((await request(app).put(`${at()}/video/${id}/parts/0/${sha256}`).set(headers).set("content-type", "application/octet-stream").send(bytes)).status).toBe(200);
  await request(app).post(`${at()}/video/${id}/complete`).set(headers).send({});
  let done = await request(app).get(`${at()}/video/${id}`).set(headers);
  for (let n = 0; n < 50 && done.body.upload?.status === "completing"; n++) { await new Promise((r) => setTimeout(r, 40)); done = await request(app).get(`${at()}/video/${id}`).set(headers); }
  expect(done.body.upload, JSON.stringify(done.body)).toMatchObject({ status: "complete" });
  return request(app).post(at() + "/final").set(headers).send({ revision: await revision(), assetId: done.body.upload.asset.id });
}
beforeEach(async () => {
  for (const c of await mongoose.connection.db!.collections()) await c.deleteMany({});
  vi.stubEnv("CONTENT_REEL_CONNECTOR_ENABLED", "true");
  vi.resetModules();
  app = (await import("../app.js")).createApp();
  await AdminUser.create([owner, maker, reader].map((id) => ({ _id: id, name: { [owner]: "Olive Owner", [maker]: "Mira Maker", [reader]: "Ravi Reader" }[id], email: mail(id), role: role[id as keyof typeof role], passwordHash: "hash-" + id })));
  const grants = (actions: string[]) => actions.map((action) => ({ resource: "content", action, scope: "all" }));
  const [edits, reads] = await AccessRole.create([{ name: "Maker", status: "active", grants: grants(["read", "update", "upload"]) }, { name: "Reader", status: "active", grants: grants(["read"]) }] as never[]) as unknown as { _id: unknown }[];
  await AdminUser.updateOne({ _id: maker }, { $set: { accessRoles: [{ roleId: String(edits!._id), projectIds: [marketingProject] }] } });
  await AdminUser.updateOne({ _id: reader }, { $set: { accessRoles: [{ roleId: String(reads!._id), projectIds: null }] } });
  await Project.create([{ _id: marketingProject, title: "Marketing", kind: "internal", status: "active" }, { _id: client, title: "Client work", status: "active" }]);
  const make = async (projectId: string, title: string) => { const item = createItem(projectId, { title, brief: "Explain the finding.", format: "reel", channels: [channel] } as never, owner); item.variants[0]!.script = "One.\n\nTwo."; return (await items().insertOne(item)).insertedId.toHexString(); };
  itemId = await make(marketingProject, "AI refusals"); clientItem = await make(client, "Client reel");
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("connecting a computer", () => {
  it("gives a key only after a signed-in person types the code, and only once", async () => {
    const p = await ask();
    expect(p.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const claim = () => request(app).post(base + "/pair/claim").send({ pairId: p.pairId, secret: p.secret });
    expect((await claim()).body).toEqual({ state: "waiting" });
    expect((await request(app).post(base + "/approve").send({ code: p.code })).status).toBe(401);
    const seen = await request(app).post(base + "/lookup").set("authorization", session(maker)).send({ code: p.code.toLowerCase().replace("-", " ") });
    expect(seen.body.device).toBe("Studio PC");
    expect((await request(app).post(base + "/approve").set("authorization", session(maker)).send({ code: p.code })).status).toBe(200);
    expect((await request(app).post(base + "/pair/claim").send({ pairId: p.pairId, secret: "x".repeat(43) })).status).toBe(404);
    const got = await claim();
    expect(got.body).toMatchObject({ state: "connected", name: "Mira Maker" });
    expect((await claim()).status).toBe(404);
    // Neither the code, the secret nor the key is kept as it was.
    const kept = JSON.stringify([await db().collection("content_connector_pairs").find().toArray(), await db().collection("content_connector_connections").find().toArray()]);
    for (const value of [p.code.replace("-", ""), p.secret, got.body.key]) expect(kept).not.toContain(value);
    expect((await request(app).get(base + "/me").set(keyOf(got.body.key))).body).toEqual({ name: "Mira Maker", device: "Studio PC" });
  });
  it("refuses an expired code, a person who cannot edit, and a sixth computer", async () => {
    const p = await ask();
    expect((await request(app).post(base + "/approve").set("authorization", session(reader)).send({ code: p.code })).status).toBe(403);
    await db().collection("content_connector_pairs").updateMany({}, { $set: { expiresAt: new Date(0) } });
    expect((await request(app).post(base + "/approve").set("authorization", session(maker)).send({ code: p.code })).status).toBe(404);
    for (let n = 0; n < 5; n++) await pair(maker, `PC ${n}`);
    const last = await ask();
    expect((await request(app).post(base + "/approve").set("authorization", session(maker)).send({ code: last.code })).status).toBe(409);
  });
  it("ends with a disconnect, a changed password, a switched-off account or its date, but not with a sign-out", async () => {
    const works = async (key: string) => (await request(app).get(base + "/me").set(keyOf(key))).status;
    const key = await pair(), mine = (await request(app).get(base + "/connections").set("authorization", session(maker))).body.connections;
    expect(mine).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toMatch(/keyHash|seal|mapleconnect/);
    await AdminUser.updateOne({ _id: maker }, { $inc: { tokenVersion: 1 } });
    expect(await works(key)).toBe(200);
    expect((await request(app).delete(`${base}/connections/${mine[0].id}`).set("authorization", session(owner))).status).toBe(404);
    expect((await request(app).delete(`${base}/connections/${mine[0].id}`).set("authorization", session(maker, 1))).status).toBe(200);
    expect(await works(key)).toBe(401);
    await AdminUser.updateOne({ _id: maker }, { $set: { tokenVersion: 0 } });
    const second = await pair();
    await AdminUser.updateOne({ _id: maker }, { $set: { active: false } });
    expect(await works(second)).toBe(401);
    await AdminUser.updateOne({ _id: maker }, { $set: { active: true, passwordHash: "another" } });
    expect(await works(second)).toBe(401);
    const third = await pair();
    await db().collection("content_connector_connections").updateMany({}, { $set: { expiresAt: new Date(0) } });
    expect(await works(third)).toBe(401);
  });
});

describe("what the key opens", () => {
  it("opens nothing else in Maple, and a sign-in does not open the key's actions", async () => {
    const key = await pair(owner);
    for (const path of ["/api/v1/auth/me", "/api/v1/auth/admins", `/api/v1/content/projects/${marketingProject}/items`, `/api/v1/content/projects/${marketingProject}/items/${itemId}`, "/api/v1/access/roles", base + "/connections"])
      expect([401, 403], path).toContain((await request(app).get(path).set(keyOf(key))).status);
    for (const action of ["submit", "approve", "publish"]) expect([401, 403]).toContain((await request(app).post(`/api/v1/content/projects/${marketingProject}/items/${itemId}/variants/${channel}/${action}`).set(keyOf(key)).send({})).status);
    expect((await request(app).get(base + "/reels").set("authorization", session(owner))).status).toBe(401);
    expect((await request(app).get(base + "/reels")).status).toBe(401);
    expect((await request(app).get(base + "/reels").set(keyOf(key + "x"))).status).toBe(401);
    // Cancelling an upload is an ordinary step in Maple, and is not offered here.
    expect((await request(app).delete(at() + "/video/" + "a".repeat(24)).set(keyOf(key))).status).toBe(403);
  });
  it("shows a person only their own projects, as their permissions stand now", async () => {
    const key = await pair(), list = await request(app).get(base + "/reels").set(keyOf(key));
    expect(list.body.reels.map((r: { title: string }) => r.title)).toEqual(["AI refusals"]);
    expect((await request(app).get(`${base}/reels/${client}/${clientItem}/${channel}`).set(keyOf(key))).status).toBe(403);
    const one = await request(app).get(at()).set(keyOf(key));
    expect(one.body).toMatchObject({ title: "AI refusals", brief: "Explain the finding.", script: "One.\n\nTwo.", canChange: true, storyboard: null, stills: { status: "none" } });
    await AdminUser.updateOne({ _id: maker }, { $set: { accessRoles: [] } });
    expect((await request(app).get(at()).set(keyOf(key))).status).toBe(403);
    expect((await request(app).get(base + "/reels").set(keyOf(key))).body.reels).toEqual([]);
  });
});

describe("a reel from brief to final video", () => {
  it("saves the plan, waits for a person's approval, and then attaches the video", async () => {
    const key = await pair(), first = await board(key, [{ ...scene(1), claims: [{ text: "53 to 96%", status: "verified", sourceUrl: "https://example.com/post", readOn: "2026-12-16" }], shots: [{ at: 1.5, description: "Lock" }] }, scene(2)]);
    expect(first.body).toMatchObject({ scenes: [{ n: 1 }, { n: 2 }] });
    const credits = await request(app).put(at() + "/credits").set(keyOf(key)).send({ revision: await revision(), credits: [{ description: "Wood texture", sourceUrl: "https://polyhaven.com", licence: "CC0", licenceCode: "CC0", credit: "Poly Haven", scenes: [1] }] });
    expect(credits.body.saved).toBe(1);
    // Changing a line keeps the scene, so the credit linked to it stays linked.
    expect((await board(key, [{ ...scene(1), narration: "A better line", claims: [{ text: "53 to 96%", status: "verified", sourceUrl: "https://example.com/post", readOn: "2026-12-16" }], shots: [{ at: 1.5, description: "Lock" }] }, scene(2)])).body.scenes).toEqual(first.body.scenes);
    // What is read can be sent straight back, and nothing is lost on the way.
    const read = (await request(app).get(at()).set(keyOf(key))).body;
    expect(read.storyboard.scenes[0]).toMatchObject({ n: 1, beat: "Hook", shots: [{ at: 1.5, description: "Lock" }], claims: [{ status: "verified", readOn: "2026-12-16" }] });
    expect(read.credits).toMatchObject([{ description: "Wood texture", scenes: [1] }]);
    expect((await board(key, read.storyboard.scenes)).status).toBe(200);
    expect((await request(app).put(at() + "/credits").set(keyOf(key)).send({ revision: await revision(), credits: read.credits })).status).toBe(200);
    const again = (await request(app).get(at()).set(keyOf(key))).body;
    expect([again.storyboard.scenes, again.credits]).toEqual([read.storyboard.scenes, read.credits]);
    const sound = await request(app).post(at() + "/sound").set(keyOf(key)).send({ revision: await revision(), csv: 'time_s,scene,event,file,gain,pan,align,semitones,highpass_hz\n-0.04,"1 hook","Pop, soft","Pop.wav",0.1,0,"start",0,110\n3.5,"2 turn","Whoosh","w.wav",0.1,0,"crest",0,110\n' });
    expect(sound.body.cues).toBe(2);
    const early = await sendVideo(key);
    expect(early.status).toBe(409); expect(early.body.code).toBe("STILLS_NOT_APPROVED");
    expect(await db().collection("content_upload_sessions").countDocuments({})).toBe(0);
    expect((await stills(key)).body).toMatchObject({ round: 1, status: "requested" });
    expect((await stills(key)).status).toBe(409);
    // The maker cannot pass their own frames, with or without the connection.
    await expect(decideStills({ admin: { id: maker, email: mail(maker), role: "member", tokenVersion: 0 } }, marketingProject, itemId, channel, await revision(), { round: 1, decision: "approve" })).rejects.toThrow(/permission/i);
    await approve();
    const undo = await board(key);
    expect(undo.status).toBe(409); expect(undo.body.error).toMatch(/approved/);
    const final = await sendVideo(key);
    expect(final.status, JSON.stringify(final.body)).toBe(200);
    const item = await readReel({ admin: { id: owner, email: mail(owner), role: "owner", tokenVersion: 0 } }, marketingProject, itemId, channel), variant = item.variants[0]!;
    expect(variant.assets.map((a) => a.mime)).toEqual(["video/mp4"]);
    // It is attached to the draft and no further: a person submits it.
    expect(["idea", "ready", "in_production"]).toContain(variant.status);
    expect(item.reels![channel]!.overrides ?? []).toEqual([]);
    const recent = (await request(app).get(base + "/connections").set("authorization", session(maker))).body.connections[0].recent.map((r: { what: string }) => r.what);
    expect(recent[0]).toBe("Attached the final video");
  });
  it("cannot override the approval, and leaves a reel alone once a reviewer has it", async () => {
    const key = await pair(owner);
    await board(key);
    expect((await request(app).post(at() + "/final").set(keyOf(key)).send({ revision: await revision(), assetId: "a".repeat(24), acknowledgeUnapprovedStills: true })).status).toBe(400);
    for (const status of ["in_review", "approved", "published"]) {
      await items().updateOne({ _id: new mongoose.mongo.ObjectId(itemId) }, { $set: { "variants.0.status": status } });
      for (const result of [await board(key), await stills(key), await sendVideo(key), await request(app).post(at() + "/notes").set(keyOf(key)).send({ text: "Hi" })]) expect(result.status, status).toBe(409);
      expect((await request(app).get(at()).set(keyOf(key))).body).toMatchObject({ canChange: false, canSendFiles: false });
    }
  });
  it("refuses a stale revision, a wrong file and an unknown scene, and leaves no stray file", async () => {
    const key = await pair();
    await board(key);
    expect((await request(app).put(at() + "/storyboard").set(keyOf(key)).send({ revision: 0, scenes: [scene(1)] })).status).toBe(409);
    expect((await board(key, [{ ...scene(1), id: "made-up" }])).status).toBe(400);
    expect((await request(app).post(`${at()}/stills/0`).set(keyOf(key)).set("content-type", "image/png").send(picture())).status).toBe(409);
    expect((await request(app).post(`${at()}/stills/${await revision()}`).set(keyOf(key)).set("content-type", "image/png").send(Buffer.from("this is not a picture at all"))).status).toBe(400);
    expect((await request(app).post(`${at()}/stills/${await revision()}`).set(keyOf(key)).set("content-type", "application/pdf").send(Buffer.from("%PDF-1.7 something"))).status).toBe(400);
    expect(await db().collection("content_assets").countDocuments({})).toBe(0);
    const note = await request(app).post(at() + "/notes").set(keyOf(key)).send({ text: "Nobody has listened to the mix yet." });
    expect(note.status).toBe(201);
    expect((await request(app).get(at()).set(keyOf(key))).body.comments).toMatchObject([{ by: "Mira Maker", text: "From Claude: Nobody has listened to the mix yet." }]);
  });
});

it("refuses a draft video and leaves a locked scene alone", async () => {
  const key = await pair(), saved = await board(key), first = saved.body.scenes[0].id as string, where = { _id: new mongoose.mongo.ObjectId(itemId) };
  await items().updateOne(where, { $set: { "reels.instagram.direction": { locked: [first] } } } as never);
  const scenes = (await request(app).get(at()).set(keyOf(key))).body.storyboard.scenes;
  expect(scenes.map((s: { locked?: boolean }) => s.locked)).toEqual([true, undefined]);
  expect((await board(key, scenes.map((s: object) => ({ ...s, locked: undefined, narration: "Changed" })))).status).toBe(409);
  expect((await board(key, [scenes[0], { ...scenes[1], narration: "Changed" }])).status).toBe(200);
  await stills(key); await items().updateOne(where, { $unset: { "reels.instagram.direction": "" } }); await approve();
  // A render made in Maple with a computer's voice, offered as the final video by somebody holding the key.
  const draft = "d".repeat(24);
  await db().collection("content_reel_tracks").insertOne({ _id: "voice" as never, projectId: marketingProject, itemId, standIn: true, name: "computer voice" });
  await db().collection("content_reel_renders").insertOne({ _id: "render" as never, projectId: marketingProject, itemId, channel, assetId: draft, plan: { sound: { assetId: "voice" }, cuts: [] } });
  const refused = await request(app).post(at() + "/final").set(keyOf(key)).send({ revision: await revision(), assetId: draft });
  expect([refused.status, refused.body.error]).toEqual([409, expect.stringMatching(/draft.*computer voice/)]);
  expect((await sendVideo(key)).status).toBe(200);
});
it("lists exactly the endpoints it mounts, and only 14 of them let a key in", async () => {
  const { platformRoutes } = await import("../scripts/access-inventory.js"), { routeManifest } = await import("../modules/access/route-manifest.js");
  const named = (r: { method: string; path: string }) => `${r.method} ${r.path}`;
  expect(routeManifest.map(named).sort()).toEqual((await platformRoutes()).map(named).sort());
  const ours = routeManifest.filter((r) => r.path.startsWith(base));
  expect([ours.length, ours.filter((r) => r.public && /connection key/.test(r.note!)).length, ours.filter((r) => !r.public).every((r) => r.permissions[0] === "content.update")]).toEqual([20, 14, true]);
  for (const r of ours) expect(r.path).not.toMatch(/submit|publish|approve\/|schedule|archive/);
});
it("is closed unless it is switched on", async () => {
  vi.stubEnv("CONTENT_REEL_CONNECTOR_ENABLED", "false"); vi.resetModules();
  const closed = (await import("../app.js")).createApp();
  expect((await request(closed).post(base + "/pair").send({ device: "PC" })).status).toBe(404);
});
it("reads the studio's sound sheet as it is", () => {
  const cues = parseCueCsv('time_s,scene,event,file,gain,pan,align,semitones,highpass_hz\r\n4,"2","Stamp","stamp.wav",1,0,"start",0,110\r\n-0.05,"1 hook","Balloon: ""Hi""","Pop.wav",1,0,"start",0,110\r\n');
  expect(cues).toEqual([{ timeMs: 0, name: 'Balloon: "Hi"', bus: "sfx", note: "1 hook · Pop.wav" }, { timeMs: 4000, name: "Stamp", bus: "sfx", note: "2 · stamp.wav" }]);
  expect(() => parseCueCsv("time_s,scene,event,file\n-3,1,a,b\n200,1,a,b")).toThrow(/Line 2.*Line 3/);
});
