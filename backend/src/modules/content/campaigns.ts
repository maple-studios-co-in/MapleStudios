import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { assertPermission, can, scopeFilter, type PolicyRequest } from "../access/policy.js";
import { db, items, withWrite } from "./storage.js";
import { createItem, id } from "./workflow.js";
import { creativeGenerationContext } from "./creative-settings.js";
import { assertScope, settings } from "./automation.js";
import { normalizeGeneration } from "./generation-settings.js";
import { generate, preflight, ProviderResultError } from "./automation-provider.js";
import { mergeEvidence, researchReservation, researchWeb, verifyResearch } from "./research.js";
import { reservationMicros } from "./model-catalog.js";
import { claimStudioSeat, releaseStudioSeat } from "./studio-admission.js";
import { Project } from "../business/business.model.js";
import { creatorAsOwner } from "./assignments.js";
import { budgetDay, prepareStudioCall, releaseUnsentStudioCall, settleStudioCall } from "./studio-budget.js";
import {
  campaignInput,
  planDays,
  monthLimit,
  checkOutput,
  instant,
  promptFor,
  timing,
  type Agent,
  type Brief,
  type Campaign,
  type Work,
} from "./campaign-agents.js";

type Step = Agent | "web";
type RecordPlan = {
  _id: string;
  kind: "campaign_plan";
  projectId: string;
  actor: string;
  createdAt: Date;
  hash: string;
  revision: number;
  campaign: Campaign;
  state: "working" | "ready" | "failed";
  step: Step;
  activeCall?: string;
  sent?: boolean;
  result?: Work;
  error?: string;
  evidence?: Brief["evidence"];
  costMicros: number;
};
const plans = () => db().collection<RecordPlan>("content_studio_settings");
const digest = (obj: unknown) => createHash("sha256").update(JSON.stringify(obj)).digest("hex");
const key = (actor: string, eventId: string) => "studio:campaign:" + actor + ":" + eventId;
const bytes = 36000;
const input = campaignInput;
const confirm = z
  .object({ campaign: input, token: z.string().regex(/^[a-f0-9]{64}$/), eventId: z.string().uuid() })
  .strict();
async function access(req: PolicyRequest, projectId: string) {
  assertScope(id.parse(projectId));
  for (const [resource, action] of [
    ["generation", "read"],
    ["generation", "run"],
    ["content", "read"],
    ["content", "create"],
  ] as const)
    await assertPermission(req, resource, action, { projectId });
  return creativeGenerationContext(req, projectId);
}
async function visible(req: PolicyRequest, projectId: string) {
  return {
    $and: [
      await scopeFilter(req, "content", "read", { project: "projectId", owner: ["ownerId", "contributorIds"] }),
      { projectId, archived: false, deleted: { $ne: true } },
    ],
  };
}
async function context(req: PolicyRequest, projectId: string, campaign: Campaign) {
  const { revision, profile, guidance } = await access(req, projectId);
  const { planning, brand } = profile;
  if (!planning || !brand.voice.trim()) throw AppError.conflict("Complete the brand profile before planning.");
  const config = await settings().findOne({ _id: projectId });
  if (!config?.enabled)
    throw AppError.conflict("Generation is off for this project. Ask a project manager to enable it.");
  const g = normalizeGeneration(config),
    maxOutputTokens = Math.min(campaign.period ? 6000 : 3600, g.maxOutputTokens);
  if (campaign.web && g.research.mode !== "web")
    throw AppError.conflict("Web research is disabled in project settings.");
  const model = preflight(config.provider, "", { model: g.topicModel, effort: g.effort, maxOutputTokens });
  const stages: Step[] = [];
  if (campaign.web) stages.push("web");
  stages.push("research");
  if (planning.competitors.length) stages.push("competition");
  stages.push("strategy", "concepts");
  const fee = (stage: Step) =>
    stage === "web" ? researchReservation(g.research) : reservationMicros(model, bytes, maxOutputTokens);
  const maximum = stages.reduce((n, s) => n + fee(s), 0);
  if (maximum > Math.round(g.perRunUsd * 1e6))
    throw AppError.conflict(
      "The plan exceeds the per-run limit. Try saved sources only or review generation settings.",
    );
  const hash = digest({
    actor: req.admin!.id,
    projectId,
    revision,
    campaign,
    guidance,
    config: config.revision,
    model: model.id,
    maximum,
    stages,
  });
  return { hash, revision, config, g, model, maximum, fee, maxOutputTokens, stages, planning, brand, guidance, campaign };
}
type Context = Awaited<ReturnType<typeof context>>;
export async function estimatePlan(req: PolicyRequest, projectId: string, value: unknown) {
  const c = await context(req, projectId, input.parse(value));
  return {
    token: c.hash,
    stages: c.stages,
    model: c.model.id,
    ...((await can(req, "generation", "costs", { projectId })) ? { maximum: c.maximum } : {}),
  };
}
async function brief(req: PolicyRequest, projectId: string, c: Context): Promise<Brief> {
  const filter = await visible(req, projectId);
  const recent = await items()
    .find(filter, { projection: { title: 1 } })
    .sort({ _id: -1 })
    .limit(20)
    .toArray();
  const from = instant(c.campaign.start, { day: 0, time: "00:00" }),
    to = instant(c.campaign.start, { day: planDays(c.campaign), time: "00:00" });
  const scheduled = await items()
    .find(
      { ...filter, variants: { $elemMatch: { intendedAt: { $gte: from, $lt: to } } } },
      { projection: { "variants.channel": 1, "variants.intendedAt": 1 } },
    )
    .limit(101)
    .toArray();
  if (scheduled.length > 100)
    throw AppError.conflict("Too many posts in this period. Try a shorter plan.");
  const occupied = scheduled.flatMap((i) =>
    i.variants.flatMap((v) =>
      v.intendedAt && v.intendedAt >= from && v.intendedAt < to
        ? [
            v.channel +
              " " +
              new Date(Date.parse(v.intendedAt) + 19800000).toISOString().slice(0, 16).replace("T", " "),
          ]
        : [],
    ),
  );
  return {
    name: c.brand.name,
    voice: c.brand.voice,
    preferences:c.guidance.map(rule=>rule.text),
    planning: c.planning,
    campaign: c.campaign,
    occupied,
    recent: recent.map((i) => i.title.slice(0, 100)),
    evidence: [
      ...c.planning.sources.map((s) => ({ ...s, kind: "brand" as const })),
      ...c.planning.competitors.map((s) => ({ ...s, kind: "competitor" as const })),
    ],
  };
}
async function current(req: PolicyRequest, row: RecordPlan) {
  const c = await context(req, row.projectId, row.campaign);
  if (c.hash !== row.hash) throw AppError.conflict("Brand or generation settings changed. Start a new plan.");
}
async function run(req: PolicyRequest, row: RecordPlan, c: Context) {
  const { _id, actor, projectId } = row;
  let stage: Step = row.step,
    uncertain = false;
  try {
    const b = await brief(req, projectId, c);
    let work: Work = {};
    for (const step of c.stages) {
      stage = step;
      await current(req, row);
      const jobId = _id + ":" + step;
      const day = budgetDay();
      await claimStudioSeat(actor, jobId);
      let sent = false,
        settled = false;
      try {
        await plans().updateOne({ _id }, { $set: { step, activeCall: jobId, sent: false } });
        const receipt = await prepareStudioCall({
          jobId,
          day,
          month: day.slice(0, 7),
          projectId,
          amount: c.fee(step),
          model: step === "web" ? c.g.research.model : c.model.id,
          monthlyLimit: Math.round(c.config.monthlyUsd * 1e6),
          dailyLimit: Math.round(c.g.dailyUsd * 1e6),
        });
        const beforeSend = async () => {
          await current(req, row);
          const claim = await plans().updateOne(
            { _id, state: "working", activeCall: jobId, sent: false },
            { $set: { sent: true } },
          );
          if (!claim.modifiedCount) throw AppError.conflict("This step was already dispatched.");
          sent = true;
        };
        const settle = async (result: { costMicros: number; usage: unknown }) => {
          await settleStudioCall(receipt, result.costMicros, result.usage);
          settled = true;
          await plans().updateOne(
            { _id },
            { $inc: { costMicros: result.costMicros }, $unset: { activeCall: "", sent: "" } },
          );
        };
        try {
          if (step === "web") {
            await verifyResearch(c.g.research);
            await beforeSend();
            const r = await researchWeb(
              c.g.research,
              new Date(),
              JSON.stringify({
                brand: b.name,
                offer: b.planning.offer,
                goal: b.campaign.goal,
                themes: b.planning.themes,
              }),
              true,
            );
            await settle(r);
            const found = mergeEvidence(r.sources, c.g.research, new Date()).slice(0, 4);
            for (const s of found)
              if (!b.evidence.some((e) => e.url === s.url))
                b.evidence.push({
                  title: s.title.slice(0, 120),
                  url: s.url,
                  excerpt: s.excerpt.slice(0, 650),
                  kind: "web",
                });
          } else {
            const { prompt, systemInstructions } = promptFor(step, b, work);
            if (Buffer.byteLength(prompt + systemInstructions) + 1 > bytes)
              throw AppError.conflict("Shorten the brand notes or examples before retrying.");
            const r = await generate(c.config.provider, prompt, {
              systemInstructions,
              model: c.model.id,
              effort: c.g.effort,
              maxOutputTokens: c.maxOutputTokens,
              beforeSend,
            });
            await settle(r);
            work = checkOutput(step, r.output, b, work);
          }
        } catch (e) {
          if (!settled && sent && e instanceof ProviderResultError) await settle(e);
          throw e;
        }
      } finally {
        uncertain = sent && !settled;
        if (!sent) await releaseUnsentStudioCall(jobId);
        await releaseStudioSeat(actor, jobId);
      }
    }
    await current(req, row);
    await plans().updateOne(
      { _id, state: "working" },
      { $set: { state: "ready", result: work, evidence: b.evidence } },
    );
  } catch (e) {
    const error = uncertain
      ? "Provider response uncertain. The budget hold remains. Check costs before retrying."
      : e instanceof AppError
        ? e.message
        : "This step could not be completed. Check generation settings and any charges before trying again.";
    await plans().updateOne({ _id, state: "working" }, { $set: { step: stage, state: "failed", error } });
  }
}
export async function startPlan(
  req: PolicyRequest,
  projectId: string,
  value: unknown,
  dispatch: (job: Promise<void>) => void,
) {
  const { campaign, eventId, token } = confirm.parse(value);
  const c = await context(req, projectId, campaign);
  if (c.hash !== token) throw AppError.conflict("The plan changed. Review the estimate again.");
  const actor = req.admin!.id,
    _id = key(actor, eventId);
  const row: RecordPlan = {
    _id,
    kind: "campaign_plan",
    actor,
    projectId,
    createdAt: new Date(),
    step: c.stages[0]!,
    state: "working",
    hash: c.hash,
    revision: c.revision,
    campaign,
    costMicros: 0,
  };
  const inserted = await withWrite(() => plans().updateOne({ _id }, { $setOnInsert: row }, { upsert: true }));
  if (inserted.upsertedCount) {
    const job = withWrite(() => run({ admin: req.admin }, row, c)).catch(async () => {
      await plans().updateOne(
        { _id, state: "working" },
        { $set: { state: "failed", error: "Planning interrupted. Review any charges before retrying." } },
      );
    });
    dispatch(job);
  } else if (!(await plans().findOne({ _id, hash: token })))
    throw AppError.conflict("This request ID is already used.");
  return { eventId };
}
async function lookup(req: PolicyRequest, projectId: string, eventId?: string) {
  const creative = await access(req, projectId),
    actor = req.admin!.id;
  const row = await plans().findOne(
    {
      actor,
      kind: "campaign_plan",
      projectId,
      ...(eventId ? { _id: key(actor, z.string().uuid().parse(eventId)) } : {}),
    },
    { sort: { createdAt: -1 } },
  );
  if (row && creative.revision !== row.revision) return null;
  return row;
}
const itemId = (row: RecordPlan, index: number) =>
  new mongoose.mongo.ObjectId(digest([row._id, index]).slice(0, 24));
export async function readPlan(req: PolicyRequest, projectId: string, eventId?: string) {
  const row = await lookup(req, projectId, eventId);
  if (!row) return { plan: null };
  const { state, campaign, step, result, error, evidence } = row;
  const ids = result?.concepts?.ideas.map((_, i) => itemId(row, i)) ?? [];
  const existing = await items()
    .find({ ...(await visible(req, projectId)), _id: { $in: ids } }, { projection: { _id: 1 } })
    .toArray();
  return {
    plan: {
      state,
      campaign,
      step,
      result,
      error,
      evidence,
      eventId: row._id.split(":").at(-1),
      saved: ids.map((v) => (existing.some((i) => i._id.equals(v)) ? v.toHexString() : null)),
      ...((await can(req, "generation", "costs", { projectId })) ? { costMicros: row.costMicros } : {}),
    },
  };
}
const accept = timing
  .extend({
    index: z.number().int().min(0).max(monthLimit - 1),
    title: z.string().trim().min(1).max(120),
    hook: z.string().trim().min(1).max(240),
  })
  .strict();
export async function acceptIdea(req: PolicyRequest, projectId: string, eventId: string, value: unknown) {
  const selection = accept.parse(value),
    { index, title, hook } = selection;
  return withWrite(async () => {
    const row = await lookup(req, projectId, eventId);
    const idea = row?.result?.concepts?.ideas[index],
      slot = row?.result?.strategy?.slots[index];
    if (!row || row.state !== "ready" || !idea || !slot)
      throw AppError.conflict("This idea is unavailable. Check the active brand.");
    if (selection.day >= planDays(row.campaign))
      throw AppError.badRequest("Choose a day within the campaign.");
    const _id = itemId(row, index),
      scope = await visible(req, projectId);
    if (await items().findOne({ ...scope, _id })) return { id: _id.toHexString() };
    const intendedAt = instant(row.campaign.start, selection);
    if (await items().findOne({ ...scope, variants: { $elemMatch: { channel: slot.channel, intendedAt } } }))
      throw AppError.conflict("Another post uses that time. Pick a different time.");
    const { profile, revision } = await access(req, projectId);
    if (revision !== row.revision || !profile.planning) throw AppError.conflict("Check the active brand.");
    const sources = idea.findings.map((n) => row.evidence![row.result!.research!.findings[n]!.source]!);
    const item = createItem(
      projectId,
      {
        title,
        campaign: row.campaign.goal,
        audience: profile.planning.audience,
        format: slot.format,
        channels: [slot.channel],
        brief: [
          slot.theme,
          slot.purpose,
          idea.why,
          row.result!.research!.uncertainty,
          ...sources.map((s) => s.url),
        ]
          .join("\n")
          .slice(0, 6000),
      },
      req.admin!.id,
    );
    const project = await Project.findById(projectId);
    if (project) item.ownerId = await creatorAsOwner(project, req.admin!.id);
    if (row.campaign.artDirection) Object.assign(item, { artDirection: row.campaign.artDirection });
    Object.assign(item.variants[0]!, {
      intendedAt,
      script: [hook, ...idea.outline, idea.cta].join("\n\n"),
      sourceUrl: sources[0]?.url ?? "",
    });
    await assertPermission(req, "content", "read", { projectId });
    await assertPermission(req, "content", "create", { projectId });
    await items().updateOne({ _id, projectId }, { $setOnInsert: item }, { upsert: true });
    return { id: _id.toHexString() };
  });
}

// Called before the single API process starts listening. Sent calls are never replayed.
export async function recoverPlans() {
  if (
    (
      await db()
        .collection("content_control")
        .findOne({ _id: "gate" as never })
    )?.lastBackup === "in_progress"
  )
    return;
  for await (const row of plans().find({ kind: "campaign_plan", state: "working" })) {
    if (row.activeCall) {
      if (!row.sent) await releaseUnsentStudioCall(row.activeCall);
      await releaseStudioSeat(row.actor, row.activeCall);
    }
    await plans().updateOne(
      { _id: row._id, state: "working" },
      {
        $set: {
          state: "failed",
          error: "Planning was interrupted. Review the generation budget before retrying.",
        },
      },
    );
  }
}
