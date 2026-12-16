import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { registerTick } from "../../lib/scheduler.js";
import { AdminUser } from "../auth/admin.model.js";
import { assertPermission, can, type PolicyRequest } from "../access/policy.js";
import { assertScope, settings } from "./automation.js";
import { ProviderResultError } from "./automation-provider.js";
import { creativeGenerationContext } from "./creative-settings.js";
import { normalizeGeneration } from "./generation-settings.js";
import { companyBrain, localAiEnabled, localBrain, withShape, type Brain } from "./reel-brain.js";
import {
  blankDetail, clipPlanOf, continuitySchema, directionIds, directions, directionSaveSchema, emptyContinuity, factsFrom, neededMs, sameScene,
  shareTime, speechMs, withContinuity, withPictures, wordCount, wordsPerSecond,
  type Continuity, type DirectionId, type ReelDirection, type SceneDetail, type Treatment,
} from "./reel-direction.js";
import { changeReel, readReel, reelWire, saveReel, scriptHash, type Reel, type ReelItem } from "./reel.js";
import type { ReelBeat, ReelScene } from "./reel-schema.js";
import { changeable, direct, designContinuity, questionBytes, revise, storyboard, tries, write, type Changeable, type Revision, type Role, type Send, type TeamInput } from "./reel-team.js";
import { db, withWrite } from "./storage.js";
import { prepareStudioCall, releaseUnsentStudioCall, settleStudioCall } from "./studio-budget.js";
import { readCreativeSettings } from "./creative-settings.js";
import { resolveStudioStyle } from "./studio-styles.js";
import { id, type channel as channelSchema } from "./workflow.js";

/**
 * Running the reel team: what a step would cost, the confirmation, the questions one by one, and what becomes of the
 * answers.
 *
 * A step never changes the reel. It ends with a proposal a person reads and applies, and applying is an ordinary guarded
 * save of the storyboard. The money path is the one the rest of the workspace uses: an estimate sends nothing; a run needs
 * the estimate's token and an explicit yes; each question takes its own hold in the budget just before it is sent and is
 * settled at what the provider reports; nothing that may have been charged is ever sent again.
 *
 * Every answer is kept with the run. If a run fails or is cancelled, the next one of the same reel uses the answers that
 * were already paid for, as long as the question is exactly the same.
 */
type Channel = z.infer<typeof channelSchema>;
export const teamEnabled = () => process.env.CONTENT_REEL_DIRECTOR_ENABLED === "true";
const sceneKey = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const secondsInput = z.number().int().min(6).max(90);
/** What a step is asked to do. */
export const stepInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("directions"), seconds: secondsInput }).strict(),
  z.object({ kind: z.literal("draft"), treatmentsRunId: z.string().min(1).max(200), direction: z.enum(directionIds), hook: z.string().trim().min(1).max(140).optional() }).strict(),
  z.object({ kind: z.literal("revise"), sceneIds: z.array(sceneKey).min(1).max(8), instruction: z.string().trim().min(3).max(600), may: z.array(z.enum(changeable)).min(1).max(3) }).strict(),
  z.object({ kind: z.literal("shorten"), seconds: secondsInput }).strict(),
]);
export type Step = z.infer<typeof stepInput>;
export type Draft = { treatment: Treatment; hooks: string[]; scenes: ReelScene[]; beats: ReelBeat[]; details: Record<string, SceneDetail>; continuity: Continuity };
type Result = { treatments?: Treatment[]; draft?: Draft; revisions?: Revision[]; durations?: Record<string, number>; notes?: string[] };
type Asked = { key: string; role: Role; model: string; state: "sent" | "answered" | "reused" | "failed" | "uncertain"; jobId: string; output?: unknown; costMicros: number; ms?: number; at: string };
type Run = {
  _id: string; projectId: string; itemId: string; channel: Channel; actor: string; tokenVersion: number; step: Step; hash: string; token: string;
  state: "queued" | "running" | "ready" | "failed" | "cancelled" | "uncertain"; doing: string; asked: Asked[]; result?: Result; error?: string;
  brain: { id: Brain["id"]; label: string; model: string }; questions: number; reservationMicros: number; costMicros: number; storyboardRevision: number | null;
  createdAt: string; heartbeatAt?: string; finishedAt?: string; appliedAt?: string;
};
const runs = () => db().collection<Run>("content_reel_team_runs");
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const now = () => new Date().toISOString();
const restoreBlocked = async () => (await db().collection<{ _id: string; lastBackup?: string }>("content_control").findOne({ _id: "gate" }))?.lastBackup === "in_progress";
const open = ["queued", "running"] as const;

async function ensureIndexes() {
  await runs().createIndex({ projectId: 1, itemId: 1, channel: 1, createdAt: -1 }, { name: "reel_team_runs_by_reel" });
  await runs().createIndex({ state: 1, heartbeatAt: 1 }, { name: "reel_team_runs_by_state" });
  await runs().createIndex({ itemId: 1, channel: 1 }, { name: "reel_active_team_run", unique: true, partialFilterExpression: { state: { $in: [...open] } } });
}
/** The questions a step can ask at most. The last role in each pair is asked as often as the one before it passes. */
const plan = (step: Step, most: number): [Role, number][] =>
  step.kind === "directions" ? [["Reel director", 3 * most]]
  : step.kind === "draft" ? [["Scriptwriter", most], ["Evidence review", most], ["Art director", most], ["Storyboard artist", most]]
  : [["Scene editor", most]];

/**
 * Everything a step depends on, worked out the same way at the estimate, when it is queued and before every question.
 * It refuses before anything is reserved: the person, the project, the script, the settings, the cap.
 */
async function context(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  if (!teamEnabled()) throw AppError.conflict("The reel team is not switched on for this workspace yet.");
  if (await restoreBlocked()) throw AppError.conflict("Generation is paused by a backup or restore. Complete recovery before continuing.");
  assertScope(id.parse(projectId));
  await assertPermission(req, "generation", "run", { projectId });
  const item = await readReel(req, projectId, itemId, channel, "update"), step = stepInput.parse(value);
  const variant = item.variants.find((v) => v.channel === channel)!, reel = item.reels?.[channel];
  if (!variant.script.trim()) throw AppError.conflict("Save the script for this channel first. The team works from your approved words.");
  const config = await settings().findOne({ _id: projectId });
  if (!config?.enabled) throw AppError.conflict("Enable content generation in Settings first.");
  const creative = await creativeGenerationContext(req, projectId), g = normalizeGeneration(config);
  const tokens = Math.min(4000, g.maxOutputTokens);
  const brain = localAiEnabled() ? localBrain() : companyBrain({ provider: config.provider, model: g.scriptModel, effort: g.effort, maxOutputTokens: tokens });
  const planning = creative.profile.planning;
  // Only a page this post itself links to is evidence for it. What competitors say is never evidence.
  const linked = (planning?.sources ?? []).filter((s) => s.url === variant.sourceUrl || item.brief.includes(s.url));
  const seconds = step.kind === "directions" || step.kind === "shorten" ? step.seconds : reel?.direction?.seconds ?? 20;
  const input: TeamInput = {
    brand: { name: creative.profile.brand.name, voice: creative.profile.brand.voice, avoid: planning?.avoid ?? "", sells: [planning?.offer, ...(planning?.themes ?? [])].filter(Boolean).join(" ") }, title: item.title, goal: item.campaign || item.title, audience: item.audience || planning?.audience || "",
    channel, script: variant.script, facts: factsFrom(linked), seconds, preferences: [...(item.artDirection ? ["Campaign visual direction: " + item.artDirection] : []), ...creative.guidance.map((x) => x.text)], treatment: creative.profile.defaults.imageTreatment, tries: brain.paid ? tries : tries + 1,
  };
  let treatments: Treatment[] | undefined;
  if (step.kind === "draft") {
    const from = await runs().findOne({ _id: step.treatmentsRunId, projectId, itemId, channel, state: "ready" });
    treatments = from?.result?.treatments;
    const chosen = treatments?.find((t) => t.id === step.direction);
    if (!treatments || !chosen) throw AppError.conflict("Choose one of the directions proposed for this reel.");
    input.seconds = chosen.seconds;
    if (reel?.direction?.locked.length) throw AppError.conflict("This reel has locked scenes. Unlock them before drafting the whole storyboard again, or change scenes one at a time.");
  } else if (step.kind !== "directions") {
    if (!reel?.direction) throw AppError.conflict("Choose a direction and apply its storyboard first.");
    if (step.kind === "revise") for (const sceneId of step.sceneIds) {
      const n = reel.scenes.findIndex((s) => s.id === sceneId) + 1;
      if (!n) throw AppError.badRequest("Choose scenes from the saved storyboard.");
      if (reel.direction.locked.includes(sceneId)) throw AppError.conflict(`Scene ${n} is locked. Unlock it to change it.`);
    }
    if (step.kind === "shorten" && reel.scenes.every((s) => reel.direction!.locked.includes(s.id))) throw AppError.conflict("Every scene is locked, so the length cannot change.");
  }
  const roles = plan(step, input.tries!), questions = roles.reduce((n, [, times]) => n + times, 0);
  // Two kilobytes more than the question itself, for the answer shape a provider is told in words.
  const ceiling = roles.reduce((n, [role, times]) => n + times * brain.ceiling(questionBytes[role] + 2048, tokens), 0);
  if (ceiling > Math.round(g.perRunUsd * 1e6)) throw AppError.conflict("This step could cost more than the saved per-run limit allows. Raise the limit in Settings or choose a cheaper model.");
  const hash = digest({ actor: req.admin!.id, projectId, itemId, channel, step, storyboard: reel?.revision ?? null, locked: reel?.direction?.locked ?? [], script: scriptHash(variant.script), variant: variant.revision, brief: item.briefRevision, creative: creative.revision, config: config.revision, model: brain.model, facts: input.facts, ceiling });
  const newest = await runs().findOne({ projectId, itemId, channel }, { sort: { createdAt: -1 }, projection: { _id: 1 } });
  return { item, reel, variant, step, config, g, brain, tokens, input, treatments, questions, ceiling, hash, token: digest({ hash, newest: newest?._id ?? null }) };
}
type Context = Awaited<ReturnType<typeof context>>;

export async function estimateReelTeam(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const c = await context(req, projectId, itemId, channel, value), costs = await can(req, "generation", "costs", { projectId });
  const locked = c.reel?.direction?.locked ?? [], all = c.reel?.scenes ?? [];
  const changes = c.step.kind === "revise" ? c.step.sceneIds : c.step.kind === "shorten" ? all.filter((s) => !locked.includes(s.id)).map((s) => s.id) : [];
  return {
    token: c.token, brain: { id: c.brain.id, label: c.brain.label, model: c.brain.model, paid: c.brain.paid }, roles: plan(c.step, c.input.tries!).map(([role]) => role), questions: c.questions,
    ...(costs ? { maximumMicros: c.ceiling } : {}), facts: c.input.facts.length,
    changes: changes.map((x) => all.findIndex((s) => s.id === x) + 1), keeps: all.map((s, i) => (changes.includes(s.id) ? 0 : i + 1)).filter(Boolean),
  };
}
const queueInput = z.object({ step: z.unknown(), token: z.string().regex(/^[a-f0-9]{64}$/), eventId: z.string().uuid(), confirmed: z.literal(true) }).strict();
/** Queues a step. The same request twice is one run, and one step runs per reel at a time. */
export async function queueReelTeam(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const input = queueInput.parse(value);
  return withWrite(async () => {
    const _id = `studio:reel-team:${req.admin!.id}:${input.eventId}`, old = await runs().findOne({ _id });
    if (old) {
      if (old.token !== input.token || old.itemId !== itemId || old.channel !== channel) throw AppError.conflict("This request ID was already used.");
      return old;
    }
    const c = await context(req, projectId, itemId, channel, input.step);
    if (c.token !== input.token) throw AppError.conflict("The script, the storyboard or the settings changed. Check the cost again.");
    await ensureIndexes();
    const row: Run = {
      _id, projectId, itemId, channel, actor: req.admin!.id, tokenVersion: req.admin!.tokenVersion ?? 0, step: c.step, hash: c.hash, token: c.token, state: "queued", doing: "Waiting to start", asked: [],
      brain: { id: c.brain.id, label: c.brain.label, model: c.brain.model }, questions: c.questions, reservationMicros: c.ceiling, costMicros: 0, storyboardRevision: c.reel?.revision ?? null, createdAt: now(), heartbeatAt: now(),
    };
    try { await runs().insertOne(row); return row; }
    catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
      throw AppError.conflict("The team is already working on this reel. Wait for it, or cancel that step first.");
    }
  });
}
async function actorRequest(run: Run): Promise<PolicyRequest> {
  const a = await AdminUser.findById(run.actor);
  if (!a) throw AppError.forbidden();
  return { admin: { id: run.actor, email: a.email, role: a.role, tokenVersion: run.tokenVersion } };
}
class Stopped extends Error {}
/** Works through a queued step. It runs inside the content write gate, so a backup waits for it. */
export const processReelTeam = (key: string, brainOf?: (c: Context) => Brain) => withWrite(() => work(key, brainOf));
async function work(key: string, brainOf: (c: Context) => Brain = (c) => c.brain) {
  if (await restoreBlocked()) return;
  const run = await runs().findOneAndUpdate({ _id: key, state: "queued" }, { $set: { state: "running", heartbeatAt: now() } }, { returnDocument: "after" });
  if (!run) return;
  const beat = setInterval(() => void runs().updateOne({ _id: key, state: "running" }, { $set: { heartbeatAt: now() } }).catch(() => {}), 20000);
  beat.unref();
  let uncertain = false, count = 0;
  try {
    const req = await actorRequest(run);
    const check = async () => {
      if (!(await runs().findOne({ _id: key, state: "running" }, { projection: { _id: 1 } }))) throw new Stopped();
      const c = await context(req, run.projectId, run.itemId, run.channel, run.step);
      if (c.hash !== run.hash) throw AppError.conflict("The script, the storyboard or the settings changed while the team was working. Check the cost and start again.");
      return c;
    };
    const c = await check(), brain = brainOf(c);
    // Answers already given to exactly the same question by a step that did not finish. They were paid for once.
    const spent = new Map<string, Asked>();
    for (const old of await runs().find({ projectId: run.projectId, itemId: run.itemId, channel: run.channel, state: { $in: ["failed", "cancelled", "uncertain"] } }).sort({ createdAt: -1 }).limit(10).toArray())
      for (const a of old.asked) if (a.output !== undefined && !spent.has(a.key)) spent.set(a.key, a);
    const doing: Record<Role, string> = { "Reel director": "Finding three directions", Scriptwriter: "Writing the script", "Evidence review": "Checking the facts", "Art director": "Fixing what stays the same", "Storyboard artist": "Drawing the storyboard", "Scene editor": "Changing the scenes you chose" };
    const record = (n: number, a: Asked) => runs().updateOne({ _id: key }, { $set: { [`asked.${n}`]: a } });
    const send: Send = async (role, q) => {
      const n = count++;
      if (n >= run.questions) throw AppError.conflict("The team used all the questions this step was confirmed for.");
      // No question may be larger than the one its ceiling was worked out for, whichever role asks it.
      if (Buffer.byteLength(q.system + q.prompt) > questionBytes[role]) throw AppError.badRequest(`There is too much to read for the ${role.toLowerCase()}. Shorten the saved script or the brand's evidence.`);
      await check();
      await runs().updateOne({ _id: key, state: "running" }, { $set: { doing: doing[role], heartbeatAt: now() } });
      const question = { role, ...q, maxOutputTokens: c.tokens }, jobId = `${key}:${n}`, ident = digest([brain.model, role, q.system, q.prompt]), had = spent.get(ident);
      const row: Asked = { key: ident, role, model: brain.model, state: "sent", jobId, costMicros: 0, at: now() };
      if (had) { await record(n, { ...row, state: "reused", output: had.output }); return had.output; }
      const day = new Date().toISOString().slice(0, 10);
      const receipt = brain.paid ? await prepareStudioCall({ jobId, projectId: run.projectId, model: brain.model, day, month: day.slice(0, 7), amount: brain.ceiling(Buffer.byteLength(q.system + withShape(question)), c.tokens), monthlyLimit: Math.round(c.config.monthlyUsd * 1e6), dailyLimit: Math.round(c.g.dailyUsd * 1e6) }) : undefined;
      let sent = false;
      const settle = async (cost: number, usage: unknown) => { if (receipt) await settleStudioCall(receipt, cost, usage); await runs().updateOne({ _id: key }, { $inc: { costMicros: cost } }); };
      try {
        const a = await brain.ask(question, async () => { await check(); await record(n, row); sent = true; });
        await settle(a.costMicros, a.usage);
        await record(n, { ...row, state: "answered", output: a.output, costMicros: a.costMicros, ms: a.ms, model: a.model });
        return a.output;
      } catch (error) {
        const unsent = !sent || (error instanceof ProviderResultError && !!error.usage && typeof error.usage === "object" && "notSent" in error.usage);
        if (unsent) { if (receipt) await releaseUnsentStudioCall(jobId); }
        else if (error instanceof ProviderResultError) { await settle(error.costMicros, error.usage); await record(n, { ...row, state: "failed", costMicros: error.costMicros }); }
        else if (receipt) { uncertain = true; await record(n, { ...row, state: "uncertain" }); }
        throw error;
      }
    };
    const result = await perform(c, run, send);
    await check();
    await runs().updateOne({ _id: key, state: "running" }, { $set: { state: "ready", doing: "Ready for you", result, finishedAt: now() } });
  } catch (error) {
    if (error instanceof Stopped) return;
    const message = uncertain ? "The provider did not say how the last question ended. Its hold in the budget is kept. Check the provider's usage page before trying again."
      : error instanceof AppError || error instanceof ProviderResultError ? error.message : "This step could not be finished. What was already answered is kept and is not paid for again.";
    await runs().updateOne({ _id: key, state: "running" }, { $set: { state: uncertain ? "uncertain" : "failed", doing: "Stopped", error: message, finishedAt: now() } });
  } finally { clearInterval(beat); }
}
/** What each kind of step does with the team. */
async function perform(c: Context, run: Run, send: Send): Promise<Result> {
  const { step, input, reel } = c;
  if (step.kind === "directions") {
    const treatments: Treatment[] = [], notes: string[] = [];
    for (const one of directionIds) {
      // One direction that does not work out should not lose the two that did.
      try { treatments.push(await direct(input, one, treatments, send)); }
      catch (error) { if (error instanceof AppError && /did not (?:pass|return)/.test(error.message)) notes.push(`${directions[one].name}: ${error.message}`.slice(0, 400)); else throw error; }
    }
    if (!treatments.length) throw AppError.conflict("None of the three directions passed its checks. " + notes.join(" "));
    return { treatments, ...(notes.length ? { notes } : {}) };
  }
  if (step.kind === "draft") {
    const t = c.treatments!.find((x) => x.id === step.direction)!, script = await write(input, t, send, step.hook);
    const continuity = await designContinuity(input, t, script, send), shots = await storyboard(input, t, script, continuity, send);
    const tag = "s" + digest(run._id).slice(0, 8), lengths = shareTime(script.scenes.map((s) => ({ narration: s.narration, onScreenText: s.screen })), input.seconds * 1000);
    const beats = script.scenes.map((s, i) => ({ id: `${tag}-b${i + 1}`, name: s.name.slice(0, 80) })), details: Record<string, SceneDetail> = {};
    const scenes = script.scenes.map((s, i): ReelScene => {
      const sceneId = `${tag}-${i + 1}`, detail = shots[i]!;
      details[sceneId] = detail;
      // A claim is never marked as checked by the team. It names the page a person has to read.
      const claim = s.facts.length ? [{ id: "c1", text: s.narration.slice(0, 300), status: "unverified" as const, ...(detail.proof[0]?.url.startsWith("https:") ? { sourceUrl: detail.proof[0].url } : {}) }] : [];
      return { id: sceneId, durationMs: lengths[i]!, narration: s.narration, onScreenText: s.screen, visualDirection: "", beatId: beats[i]!.id, ...(claim.length ? { claims: claim } : {}) };
    });
    return { draft: { treatment: t, hooks: script.hooks, scenes: withPictures(scenes, details), beats, details, continuity } };
  }
  const direction = reel!.direction!, view = (s: ReelScene) => ({ id: s.id, n: reel!.scenes.indexOf(s) + 1, narration: s.narration, screen: s.onScreenText, detail: direction.scenes[s.id] ?? blankDetail({ subject: s.visualDirection.slice(0, 240) }) });
  if (step.kind === "revise") {
    const chosen = reel!.scenes.filter((s) => step.sceneIds.includes(s.id)), rest = reel!.scenes.filter((s) => !step.sceneIds.includes(s.id));
    const revisions = await revise(input, chosen.map(view), { instruction: step.instruction, may: step.may }, direction.continuity, rest.map((s) => ({ n: reel!.scenes.indexOf(s) + 1, narration: s.narration })), send);
    const durations: Record<string, number> = {};
    for (const r of revisions) {
      const s = reel!.scenes.find((x) => x.id === r.id)!, need = Math.ceil(neededMs({ narration: r.narration ?? s.narration, onScreenText: r.screen ?? s.onScreenText }) / 100) * 100;
      if (need > s.durationMs) durations[s.id] = need;
    }
    return { revisions, ...(Object.keys(durations).length ? { durations } : {}) };
  }
  // A new length. Locked scenes keep their time; the words of the others are rewritten only where they no longer fit.
  const locked = new Set(direction.locked), free = reel!.scenes.filter((s) => !locked.has(s.id)), fixed = reel!.scenes.filter((s) => locked.has(s.id)).reduce((n, s) => n + s.durationMs, 0);
  const left = step.seconds * 1000 - fixed, notes: string[] = [];
  if (left < free.length * 1500) throw AppError.conflict(`The locked scenes already take ${(fixed / 1000).toFixed(1)} seconds, so ${step.seconds} seconds leaves too little for the other ${free.length}. Unlock or remove a scene first.`);
  const spoken = free.reduce((n, s) => n + Math.max(1, speechMs(s.narration)), 0), wordsEach: Record<string, number> = {};
  for (const s of free) { const share = Math.max(1500, (left * Math.max(1, speechMs(s.narration))) / spoken); if (neededMs(s) > share) wordsEach[s.id] = Math.max(3, Math.floor(((share - 350) / 1000) * wordsPerSecond)); }
  const long = free.filter((s) => wordsEach[s.id]);
  const revisions = long.length ? await revise(input, long.map(view), { instruction: `Say the same thing in fewer words so the whole video lasts ${step.seconds} seconds. Keep the meaning and every careful word.`, may: ["narration"], wordsEach }, direction.continuity, [], send) : [];
  const after = free.map((s) => ({ ...s, narration: revisions.find((r) => r.id === s.id)?.narration ?? s.narration })), lengths = shareTime(after, left);
  const total = fixed + lengths.reduce((a, b) => a + b, 0);
  if (total > step.seconds * 1000 + 500) notes.push(`The words still need ${(total / 1000).toFixed(1)} seconds. Cut a scene to go shorter.`);
  return { revisions, durations: Object.fromEntries(free.map((s, i) => [s.id, lengths[i]!])), ...(notes.length ? { notes } : {}) };
}
/** Stops a step. A question that is already out is still paid for and its answer is kept; no other one is sent. */
export async function cancelReelTeam(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const input = z.object({ runId: z.string().min(1).max(200) }).strict().parse(value);
  return withWrite(async () => {
    await readReel(req, projectId, itemId, channel, "update");
    const done = await runs().updateOne({ _id: input.runId, projectId, itemId, channel, state: { $in: [...open] } }, { $set: { state: "cancelled", doing: "Cancelled", error: "You cancelled this step. What was already answered is kept and is not paid for again.", finishedAt: now() } });
    if (!done.modifiedCount) throw AppError.conflict("This step has already ended.");
    return { cancelled: true };
  });
}
/** Closes steps whose worker stopped. Nothing is sent again; a paid question with no answer keeps its hold. */
export async function recoverReelTeam(at = new Date()) {
  const stale = await runs().find({ state: { $in: [...open] }, heartbeatAt: { $lt: new Date(at.getTime() - 10 * 60000).toISOString() } }).limit(20).toArray();
  for (const run of stale) {
    const out = run.asked.some((a) => a?.state === "sent") && run.brain.id === "company";
    await runs().updateOne({ _id: run._id, state: run.state }, { $set: { state: out ? "uncertain" : "failed", doing: "Stopped", finishedAt: at.toISOString(), error: out ? "The server stopped while a question was out. Its hold in the budget is kept; check the provider's usage page before trying again." : "The server stopped before this step finished. Start it again; what was already answered is not paid for again." } });
  }
  return stale.length;
}

const applyInput = z.object({ revision: z.number().int().min(0), runId: z.string().min(1).max(200), replace: z.boolean().optional(), sceneIds: z.array(sceneKey).max(20).optional() }).strict();
const prune = (details: Record<string, SceneDetail>, scenes: ReelScene[], old?: Reel) => {
  const alive = new Set([...scenes, ...(old?.versions ?? []).flatMap((v) => v.scenes), ...(old?.scenes ?? [])].map((s) => s.id));
  return Object.fromEntries(Object.entries(details).filter(([k]) => alive.has(k)));
};
/** Puts a finished proposal on the reel: the whole draft, or only the changed scenes the person kept. */
export async function applyReelTeam(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const input = applyInput.parse(value), item = await readReel(req, projectId, itemId, channel, "update"), reel = item.reels?.[channel];
  const run = await runs().findOne({ _id: input.runId, projectId, itemId, channel, state: "ready" });
  if (!run?.result || run.step.kind === "directions") throw AppError.conflict("There is no finished proposal to apply.");
  if (run.appliedAt) throw AppError.conflict("This proposal was already applied.");
  if ((reel?.revision ?? null) !== run.storyboardRevision) throw AppError.conflict("The storyboard changed after this proposal was made. Ask for it again.");
  const at = now(), draft = run.result.draft;
  let wire: Awaited<ReturnType<typeof reelWire>>;
  if (draft) {
    if (reel && !input.replace) throw new AppError(409, "REPLACE_STORYBOARD", "This replaces the saved storyboard. Its earlier versions stay available.");
    wire = await saveReel(req, projectId, itemId, channel, input.revision, {
      scenes: draft.scenes, beats: draft.beats,
      directed: {
        event: "reel_team_draft", reason: `Storyboard drafted by the reel team in the direction “${directions[draft.treatment.id].name}”`,
        next: (old) => ({
          direction: { treatments: [draft.treatment], chosen: { id: draft.treatment.id, by: req.admin!.id, at }, seconds: draft.treatment.seconds, hooks: draft.hooks, continuity: draft.continuity, scenes: prune({ ...old?.direction?.scenes, ...draft.details }, draft.scenes, old), locked: [], updatedAt: at },
          clipPlan: clipPlanOf(draft.scenes, draft.details, draft.continuity), styleNotes: withContinuity(old?.styleNotes ?? "", draft.continuity),
        }),
      },
    });
  } else {
    const take = new Set(input.sceneIds ?? reel!.scenes.map((s) => s.id)), details = { ...reel!.direction!.scenes };
    const scenes = reel!.scenes.map((s): ReelScene => {
      const r = run.result!.revisions?.find((x) => x.id === s.id), ms = run.result!.durations?.[s.id];
      if (!take.has(s.id) || (!r && ms === undefined)) return s;
      if (r?.detail) details[s.id] = { ...(details[s.id] ?? blankDetail()), ...r.detail, notes: [], by: "team" };
      // New words are a new claim: a check a person made of the old words does not carry over.
      const changed = r?.narration !== undefined && r.narration !== s.narration;
      return { ...s, ...(r?.narration !== undefined ? { narration: r.narration } : {}), ...(r?.screen !== undefined ? { onScreenText: r.screen } : {}), ...(ms !== undefined ? { durationMs: ms } : {}),
        ...(changed && s.claims?.length ? { claims: s.claims.map((c) => (c.status === "cut" ? c : { id: c.id, text: r!.narration!.slice(0, 300) || c.text, status: "unverified" as const, ...(c.sourceUrl ? { sourceUrl: c.sourceUrl } : {}) })) } : {}) };
    });
    const next = withPictures(scenes, details);
    if (next.every((s, i) => sameScene(s, reel!.scenes[i]!))) throw AppError.badRequest("Keep at least one change to apply.");
    wire = await saveReel(req, projectId, itemId, channel, input.revision, {
      scenes: next,
      directed: { event: "reel_team_change", reason: run.step.kind === "revise" ? `Scenes changed on request: ${run.step.instruction}`.slice(0, 300) : `Reel shortened to ${run.step.kind === "shorten" ? run.step.seconds : 0} seconds`,
        next: (old) => ({ direction: { ...old!.direction!, scenes: details, ...(run.step.kind === "shorten" ? { seconds: run.step.seconds } : {}), updatedAt: at }, clipPlan: clipPlanOf(next, details, old!.direction!.continuity, old!.clipPlan) }) },
    });
  }
  await withWrite(() => runs().updateOne({ _id: run._id }, { $set: { appliedAt: at } }));
  return wire;
}
const saveInput = directionSaveSchema.extend({ revision: z.number().int().min(0) }).strict();
/**
 * Saves a person's own changes to the storyboard: words, shots, order, locks and the continuity sheet. When only locks,
 * notes or the sheet changed, the storyboard keeps its revision, so an approval and the reviewed pictures stand.
 */
export async function saveReelBoard(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const { revision, ...input } = saveInput.parse(value);
  const item = await readReel(req, projectId, itemId, channel, "update"), reel = item.reels?.[channel];
  const locked = [...new Set(input.locked)].filter((k) => input.scenes.some((s) => s.id === k));
  const details = Object.fromEntries(Object.entries(input.details).filter(([k]) => input.scenes.some((s) => s.id === k)));
  const scenes = withPictures(input.scenes, details), at = now(), continuity = continuitySchema.parse(input.continuity);
  const next = (old: Reel | undefined): ReelDirection => ({ ...(old?.direction ?? { treatments: [], seconds: Math.max(6, Math.round(scenes.reduce((n, s) => n + s.durationMs, 0) / 1000)), hooks: [] }), continuity, scenes: prune({ ...old?.direction?.scenes, ...details }, scenes, old), locked, updatedAt: at });
  const beats = input.beats ?? reel?.beats ?? [];
  const same = reel?.direction && reel.scenes.length === scenes.length && scenes.every((s, i) => sameScene(s, reel.scenes[i]!)) && JSON.stringify(beats) === JSON.stringify(reel.beats ?? []);
  if (same) return changeReel(req, projectId, itemId, channel, revision, "update", ({ reel }) => { reel.direction = next(reel); reel.styleNotes = withContinuity(reel.styleNotes ?? "", continuity); reel.clipPlan = clipPlanOf(reel.scenes, reel.direction.scenes, continuity, reel.clipPlan); return { event: "reel_board_settings" }; });
  return saveReel(req, projectId, itemId, channel, revision, {
    scenes, beats,
    directed: { event: "reel_edit", locked: (old) => (old?.direction?.locked ?? []).filter((k) => locked.includes(k)), next: (old) => { const direction = next(old); return { direction, clipPlan: clipPlanOf(scenes, details, continuity, old?.clipPlan), styleNotes: withContinuity(old?.styleNotes ?? "", continuity) }; } },
  });
}
const openPoints = (reel: Reel) => reel.scenes.reduce((n, s) => n + (s.claims ?? []).filter((c) => c.status === "unverified").length + (reel.direction?.scenes[s.id]?.notes.length ?? 0), 0);
/** Records a person's go-ahead for the storyboard as it is saved now, or takes it back. */
export async function approveReelBoard(req: PolicyRequest, projectId: string, itemId: string, channel: Channel, value: unknown) {
  const input = z.object({ revision: z.number().int().min(0), approve: z.boolean() }).strict().parse(value);
  return changeReel(req, projectId, itemId, channel, input.revision, "update", ({ reel, now: at }) => {
    if (!reel.direction) throw AppError.conflict("Choose a direction first.");
    const count = openPoints(reel), { approved: _old, ...rest } = reel.direction;
    reel.direction = input.approve ? { ...rest, approved: { storyboardRevision: reel.revision, by: req.admin!.id, at, open: count } } : rest;
    return { event: input.approve ? "reel_board_approve" : "reel_board_reopen", ...(input.approve && count ? { reason: `Approved with ${count} open point${count === 1 ? "" : "s"}` } : {}) };
  });
}
const runWire = (r: Run, costs: boolean, full: boolean) => ({
  id: r._id, step: r.step, state: r.state, doing: r.doing, brain: r.brain, createdAt: r.createdAt, ...(r.finishedAt ? { finishedAt: r.finishedAt } : {}), ...(r.appliedAt ? { appliedAt: r.appliedAt } : {}), ...(r.error ? { error: r.error } : {}),
  storyboardRevision: r.storyboardRevision, questions: r.questions, asked: r.asked.filter(Boolean).map((a) => ({ role: a.role, state: a.state, ...(a.ms !== undefined ? { ms: a.ms } : {}) })),
  ...(costs ? { maximumMicros: r.reservationMicros, costMicros: r.costMicros } : {}), ...(full && r.result ? { result: r.result } : {}),
});
/** The colours and name the words on screen are drawn with: the project's own style. Someone who may not read the settings gets plain colours. */
async function lookOf(req: PolicyRequest, projectId: string) {
  const plainLook = { background: "#ffffff", foreground: "#14171f", accent: "#14171f", brand: "" };
  try {
    const { profile } = await readCreativeSettings(req, projectId), style = await resolveStudioStyle(req, projectId, profile.defaults.styleId, "read"), t = style.tokens as Partial<Record<"background" | "foreground" | "accent", string>>;
    const hex = (v: string | undefined, or: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : or);
    return { background: hex(t.background, plainLook.background), foreground: hex(t.foreground, plainLook.foreground), accent: hex(t.accent, plainLook.accent), brand: profile.brand.name };
  } catch { return plainLook; }
}
/** The team's side of a reel as the workspace shows it. Reading follows the reel. */
export async function reelTeamWire(req: PolicyRequest, projectId: string, itemId: string, channel: Channel) {
  const item: ReelItem = await readReel(req, projectId, itemId, channel), reel = item.reels?.[channel], variant = item.variants.find((v) => v.channel === channel)!, costs = await can(req, "generation", "costs", { projectId });
  const recent = await runs().find({ projectId, itemId, channel }).sort({ createdAt: -1 }).limit(8).toArray();
  const directed = recent.find((r) => r.step.kind === "directions" && r.state === "ready") ?? (await runs().findOne({ projectId, itemId, channel, "step.kind": "directions", state: "ready" }, { sort: { createdAt: -1 } }));
  let may = false, reason: string | undefined;
  try { assertScope(projectId); may = teamEnabled() && (await can(req, "generation", "run", { projectId })); if (!may) reason = "The reel team needs the right to run generation in this project."; }
  catch { reason = "The reel team works in the Maple Studios Marketing project only, for now."; }
  const total = reel?.scenes.reduce((n, s) => n + s.durationMs, 0) ?? 0;
  return {
    brain: localAiEnabled() ? (({ id, label, model, paid }) => ({ id, label, model, paid }))(localBrain()) : { id: "company" as const, label: "Your workspace's AI provider", paid: true },
    directions: directionIds.map((x) => ({ id: x, name: directions[x].name, line: directions[x].line, pacing: directions[x].pacing })),
    hasScript: !!variant.script.trim(), scriptChanged: !!reel && reel.sourceScriptHash !== scriptHash(variant.script),
    direction: reel?.direction ?? null, treatments: directed ? { runId: directed._id, list: directed.result?.treatments ?? [], notes: directed.result?.notes ?? [] } : null,
    runs: recent.map((r, i) => runWire(r, costs, i === 0 || (!r.appliedAt && r.state === "ready" && r.step.kind !== "directions" && r.storyboardRevision === (reel?.revision ?? null)))),
    approved: !!reel?.direction?.approved && reel.direction.approved.storyboardRevision === reel.revision, openPoints: reel?.direction ? openPoints(reel) : 0,
    totalMs: total, spokenMs: reel?.scenes.reduce((n, s) => n + speechMs(s.narration), 0) ?? 0, words: reel?.scenes.reduce((n, s) => n + wordCount(s.narration), 0) ?? 0,
    look: await lookOf(req, projectId),
    capabilities: { run: may, ...(reason ? { reason } : {}) }, emptyContinuity,
  };
}
registerTick("content-reel-team", async () => {
  if (process.env.CONTENT_WORKSPACE_ENABLED !== "true" || !teamEnabled() || (await restoreBlocked())) return;
  await recoverReelTeam();
  // A step is started when it is queued. One that was left waiting, because the gate was closed then, is picked up here.
  const waiting = await runs().findOne({ state: "queued" }, { sort: { createdAt: 1 }, projection: { _id: 1 } });
  if (waiting) void processReelTeam(waiting._id).catch(() => {});
});
export type { Changeable, DirectionId };
