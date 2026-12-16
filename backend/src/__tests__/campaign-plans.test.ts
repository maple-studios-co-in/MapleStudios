import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type * as Provider from "../modules/content/automation-provider.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Project } from "../modules/business/business.model.js";
import { db, items } from "../modules/content/storage.js";
import { marketingProject as pid, settings } from "../modules/content/automation.js";
import { generate } from "../modules/content/automation-provider.js";
import { readCreativeSettings, saveCreativeSettings } from "../modules/content/creative-settings.js";
import { estimatePlan, startPlan, acceptIdea, readPlan, recoverPlans } from "../modules/content/campaigns.js";
import { calls } from "../modules/content/generation-budget.js";

vi.mock("../modules/content/automation-provider.js", async (original) => ({
  ...(await original<typeof Provider>()),
  generate: vi.fn(),
}));
const owner = "100000000000000000000001",
  other = "100000000000000000000002";
const req = { admin: { id: owner, email: "owner@example.com", role: "owner" as const, tokenVersion: 0 } };
const eventId = "73f4313e-b310-4eae-a054-19477612df53";
const campaign = {
  goal: "Help first-time brewers make their first cup",
  start: "2027-01-04",
  platforms: ["instagram", "linkedin"],
  count: 2,
  web: false,
};
const brand = {
  offer: "Coffee for home brewing",
  audience: "New home brewers",
  goal: campaign.goal,
  themes: ["First brew", "Troubleshooting"],
  example: "Start with the cup.",
  avoid: "Unverified health claims",
  sources: [
    { title: "Brew guide", url: "https://example.org/guide", excerpt: "Slowly lower the plunger for one minute." },
  ],
  competitors: [
    { title: "Recipe", url: "https://example.com/recipe", excerpt: "A numbered list of steps for beginners." },
  ],
};
const answers = [
  {
    question: "Why slow down?",
    findings: [{ point: "Allow one minute.", source: 0, quote: "one minute" }],
    uncertainty: "Timing is recipe specific.",
  },
  {
    observations: [{ source: 1, quote: "numbered list", pattern: "Linear recipe." }],
    opportunity: "Zoom in on a single step.",
  },
  {
    direction: "Show the last minute.",
    slots: [
      {
        channel: "instagram",
        day: 1,
        time: "09:30",
        format: "carousel",
        theme: "First brew",
        purpose: "Demonstrate the plunge.",
      },
      {
        channel: "linkedin",
        day: 3,
        time: "13:30",
        format: "text",
        theme: "Troubleshooting",
        purpose: "Start a discussion.",
      },
    ],
  },
  {
    ideas: ["What happens in the last minute?", "How do you teach a new brewer?"].map((title) => ({
      title,
      hook: title,
      why: "First-time brewers can see the technique.",
      outline: ["Set a timer", "Show the press"],
      cta: "Try the recipe",
      findings: [0],
    })),
  },
];
let outputs: unknown[], job: Promise<void>;
const dispatch = (p: Promise<void>) => {
  job = p;
};
async function run() {
  const { token } = await estimatePlan(req, pid, campaign);
  await startPlan(req, pid, { campaign, token, eventId }, dispatch);
  await job;
  return (await readPlan(req, pid)).plan!;
}
beforeEach(async () => {
  for (const c of await db().collections()) await c.deleteMany({});
  vi.clearAllMocks();
  vi.stubEnv("ANTHROPIC_API_KEY", "mock-key");
  await AdminUser.create({
    _id: owner,
    name: "Test Owner",
    email: req.admin.email,
    role: "owner",
    passwordHash: "unused",
  });
  await Project.create({ _id: pid, title: "Test project", status: "draft" });
  await settings().insertOne({
    _id: pid,
    revision: 1,
    enabled: true,
    provider: "anthropic",
    time: "09:00",
    count: 1,
    monthlyUsd: 20,
    managerId: owner,
    brief: "Test brief for a campaign",
  });
  const { profile } = await readCreativeSettings(req, pid);
  await saveCreativeSettings(req, pid, {
    revision: 0,
    profile: { ...profile, brand: { ...profile.brand, voice: "Patient and precise" }, planning: brand },
  });
  outputs = structuredClone(answers);
  vi.mocked(generate).mockImplementation(async (_p, _prompt, options) => {
    await options!.beforeSend!();
    return {
      output: outputs.shift(),
      model: "test",
      usage: { input_tokens: 20, output_tokens: 10 },
      costMicros: 100,
    };
  });
});
afterEach(() => vi.unstubAllEnvs());
it("passes evidence, comparison, voice and strategy forward, creates only selected drafts and deduplicates", async () => {
  const result = await run();
  expect(result).toMatchObject({ state: "ready", costMicros: 400, saved: [null, null] });
  expect(await items().countDocuments()).toBe(0);
  const prompts = vi.mocked(generate).mock.calls.map((call) => JSON.parse(call[1]));
  expect(prompts[0].evidence).toHaveLength(1);
  expect(prompts[1].evidence[0].kind).toBe("competitor");
  expect(prompts[3]).toMatchObject({
    voice: "Patient and precise",
    work: { strategy: answers[2], research: answers[0], competition: answers[1] },
  });
  const selection = { index: 0, title: "My amended title", hook: "What is your rush?", day: 2, time: "10:30" };
  const saved = await acceptIdea(req, pid, eventId, selection);
  expect(await acceptIdea(req, pid, eventId, selection)).toEqual(saved);
  // Someone who does not work on the project leaves the post unassigned, as when a post is made by hand.
  expect((await items().findOne({}))!.ownerId).toBeNull();
  expect((await readPlan(req, pid)).plan?.saved).toEqual([saved.id, null]);
  expect(await items().findOne({})).toMatchObject({
    title: selection.title,
    variants: [
      { status: "idea", intendedAt: "2027-01-06T05:00:00.000Z", script: expect.stringContaining(selection.hook) },
    ],
  });
  expect(await items().countDocuments()).toBe(1);
  expect(await calls().countDocuments({ state: "settled" })).toBe(4);
});
it("rejects invalid ownership and unapproved projects before calling a provider", async () => {
  await expect(estimatePlan(req, other, campaign)).rejects.toThrow();
  await expect(estimatePlan({ admin: { ...req.admin, id: other } }, pid, campaign)).rejects.toThrow();
  expect(generate).not.toHaveBeenCalled();
});
it("invalidates estimates and protects an existing brand when saving older settings", async () => {
  const { token } = await estimatePlan(req, pid, campaign);
  const { profile, revision } = await readCreativeSettings(req, pid);
  const saved = await saveCreativeSettings(req, pid, { revision, profile: { ...profile, planning: undefined } });
  expect(saved.profile.planning).toEqual(brand);
  await expect(startPlan(req, pid, { campaign, eventId, token }, dispatch)).rejects.toThrow(/estimate/);
  expect(generate).not.toHaveBeenCalled();
});
it("suppresses the competition call without examples and prevents repeat charges", async () => {
  const { profile, revision } = await readCreativeSettings(req, pid);
  await saveCreativeSettings(req, pid, {
    revision,
    profile: { ...profile, planning: { ...brand, competitors: [] } },
  });
  outputs.splice(1, 1);
  expect((await run()).state).toBe("ready");
  const { token } = await estimatePlan(req, pid, campaign);
  const repeat = vi.fn();
  await startPlan(req, pid, { campaign, token, eventId }, repeat);
  expect(repeat).not.toHaveBeenCalled();
  expect(generate).toHaveBeenCalledTimes(3);
});
it.each([0, 1, 2, 3])("stops the pipeline on an invalid stage %i", async (stage) => {
  if (stage === 0)
    outputs[stage] = { ...answers[0], findings: [{ point: "Invented", source: 0, quote: "does not exist" }] };
  if (stage === 1)
    outputs[stage] = {
      ...answers[1],
      observations: [{ source: 0, quote: "one minute", pattern: "Misattributed" }],
    };
  if (stage === 2)
    outputs[stage] = { ...answers[2], slots: answers[2]!.slots!.map((slot) => ({ ...slot, theme: "unrelated" })) };
  if (stage === 3) outputs[stage] = { ideas: answers[3]!.ideas!.map((idea) => ({ ...idea, findings: [9] })) };
  expect((await run()).state).toBe("failed");
  expect(generate).toHaveBeenCalledTimes(stage + 1);
  expect(await items().countDocuments()).toBe(0);
});
it("never retries an uncertain charge", async () => {
  vi.mocked(generate).mockImplementationOnce(async (_p, _q, o) => {
    await o!.beforeSend!();
    throw Error("lost");
  });
  expect((await run()).error).toMatch(/uncertain/);
  await recoverPlans();
  expect(await calls().countDocuments({ state: "reserved" })).toBe(1);
  expect(generate).toHaveBeenCalledTimes(1);
});
it("rejects a collision before writing, then accepts a moved slot without scheduling", async () => {
  await run();
  const { createItem } = await import("../modules/content/workflow.js");
  const occupied = createItem(pid, { title: "Already planned", channels: ["instagram"] }, owner);
  occupied.variants[0]!.intendedAt = "2027-01-06T05:00:00.000Z";
  await items().insertOne(occupied);
  const selection = { index: 0, title: "Press slowly", hook: "Get a timer", day: 2, time: "10:30" };
  await expect(acceptIdea(req, pid, eventId, selection)).rejects.toThrow(/time/);
  await acceptIdea(req, pid, eventId, { ...selection, time: "12:30" });
  expect(await items().countDocuments()).toBe(2);
  expect(await items().findOne({ title: selection.title })).toMatchObject({
    variants: [{ status: "idea", publications: [], snapshot: null }],
  });
});
it("does not expose proposals to a second authorized user or a changed brand", async () => {
  await run();
  await AdminUser.create({
    _id: other,
    name: "Second owner",
    email: "second@example.com",
    role: "owner",
    passwordHash: "unused",
  });
  const viewer = { admin: { ...req.admin, id: other, email: "second@example.com" } };
  expect((await readPlan(viewer, pid, eventId)).plan).toBeNull();
  const { revision, profile } = await readCreativeSettings(req, pid);
  await saveCreativeSettings(req, pid, {
    revision,
    profile: { ...profile, brand: { ...profile.brand, name: "Changed" } },
  });
  expect((await readPlan(req, pid)).plan).toBeNull();
  await expect(
    acceptIdea(req, pid, eventId, { index: 0, title: "A", hook: "B", day: 1, time: "10:30" }),
  ).rejects.toThrow(/unavailable/);
});
it("rejects duplicate sources, dangerous links and invalid formats before saving", async () => {
  const { revision, profile } = await readCreativeSettings(req, pid);
  for (const competitors of [brand.sources, [{ ...brand.sources[0], url: "http://example.org/source" }]]) {
    await expect(
      saveCreativeSettings(req, pid, { revision, profile: { ...profile, planning: { ...brand, competitors } } }),
    ).rejects.toThrow();
  }
  await expect(estimatePlan(req, pid, { ...campaign, count: 1 })).rejects.toThrow();
  await expect(estimatePlan(req, pid, { ...campaign, start: "2027-02-29" })).rejects.toThrow();
  expect(generate).not.toHaveBeenCalled();
});

it("spans a calendar month and keeps approval of the last slot idempotent", async () => {
  const month = {...campaign,period:"month",start:"2027-01-01",count:12,artDirection:"Warm editorial light"};
  const slots = Array.from({length:12},(_,i)=>({...answers[2]!.slots![i%2],day:Math.round(i*30/11)}));
  outputs[2]={...answers[2],slots};
  outputs[3]={ideas:slots.map((_,i)=>({...answers[3]!.ideas![0],title:"Brew lesson "+i}))};
  const {token}=await estimatePlan(req,pid,month);
  await startPlan(req,pid,{campaign:month,token,eventId},dispatch);
  await job;
  expect((await readPlan(req,pid)).plan?.saved).toEqual(Array(12).fill(null));
  expect(await items().countDocuments()).toBe(0);
  const choice={index:11,title:"Final lesson",hook:"How was the brew?",day:30,time:"23:55"};
  const draft=await acceptIdea(req,pid,eventId,choice);
  expect(await acceptIdea(req,pid,eventId,choice)).toEqual(draft);
  expect(await items().findOne({})).toMatchObject({artDirection:"Warm editorial light"});
  expect((await items().findOne({}))?.variants[0]?.intendedAt).toBe("2027-01-31T18:25:00.000Z");
  await expect(acceptIdea(req,pid,eventId,{...choice,index:9})).rejects.toThrow(/another post/i);
  expect(await items().countDocuments()).toBe(1);
});

it("keeps weekly bounds and prevents moving February drafts into March", async () => {
  await expect(estimatePlan(req,pid,{...campaign,count:6})).rejects.toThrow();
  await expect(estimatePlan(req,pid,{...campaign,period:"month"})).rejects.toThrow();
  const month={...campaign,period:"month",start:"2027-02-01"};
  await expect(estimatePlan(req,pid,{...month,count:13})).rejects.toThrow();
  const {token}=await estimatePlan(req,pid,month);
  await startPlan(req,pid,{campaign:month,token,eventId},dispatch);
  await job;
  const choice={index:0,title:"Last cup",hook:"Try this",day:28,time:"08:00"};
  await expect(acceptIdea(req,pid,eventId,choice)).rejects.toThrow(/within the campaign/);
  await expect(acceptIdea(req,pid,eventId,{...choice,day:27})).resolves.toHaveProperty("id");
});
