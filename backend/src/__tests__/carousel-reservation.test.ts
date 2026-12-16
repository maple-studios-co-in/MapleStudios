import { afterEach, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Project } from "../modules/business/business.model.js";
import type { PolicyRequest } from "../modules/access/policy.js";
import { ProviderResultError } from "../modules/content/automation-provider.js";
import { marketingProject, settings } from "../modules/content/automation.js";
import { answerLimit, roles, teamSystem } from "../modules/content/carousel-team.js";
import { db, items } from "../modules/content/storage.js";
import { processStudioJob, queueStudio, studioEstimate, studioJobs } from "../modules/content/studio-jobs.js";
import { createItem } from "../modules/content/workflow.js";

const actor = "100000000000000000000001", req: PolicyRequest = { admin: { id: actor, email: "owner@test.com", role: "owner", tokenVersion: 0 } };
const options = { styleId: "maple-editorial", slideCount: 6, imageCount: 0, direction: "photo-essay" as const, agentChannel: "instagram" as const };
let itemId = "";
beforeEach(async () => {
  // The shared set-up clears only collections that have a model; these tests also use plain ones of the in-memory store.
  for (const c of await mongoose.connection.db!.collections()) await c.deleteMany({});
  vi.stubEnv("ANTHROPIC_API_KEY", "unit-test"); vi.stubEnv("OPENAI_API_KEY", "unit-test");
  await AdminUser.create({ _id: actor, name: "Owner", email: "owner@test.com", role: "owner", passwordHash: "unused" });
  await Project.create({ _id: marketingProject, title: "Marketing", kind: "internal", status: "draft" });
  await settings().insertOne({ _id: marketingProject, revision: 1, enabled: true, provider: "anthropic", time: "09:00", count: 1, monthlyUsd: 50, managerId: actor, brief: "Brief", generation: { perRunUsd: 5, dailyUsd: 50, scriptModel: "claude-opus-5-5", maxOutputTokens: 10000 } } as never);
  await db().collection("content_studio_settings").insertOne({ _id: "company" as never, revision: 1, imageEnabled: true, imageModel: "gpt-image-2.5-flare" });
  await post();
});
/** A post of its own for each run: an unchanged post shows its finished result again instead of paying twice. */
async function post() {
  const item = createItem(marketingProject, { title: "A late enquiry", format: "carousel", channels: ["instagram"] }, actor);
  item.variants[0]!.script = "A customer writes late. Nobody sees it. Set up one place for every enquiry.";
  itemId = (await items().insertOne(item)).insertedId.toHexString();
}
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

type Options = { maxOutputTokens: number; reviewImage?: Buffer };
/** The part of each role's input allowance that does not depend on the post (see `limits` in carousel-team.ts). */
const room: Record<string, number> = { "Fact checker": 2500, "Editorial director": 4000, Copywriter: 8500, "Evidence review": 18000, "Art director": 22000, Designer: 26000, "Design critic": 12000 };
/** The most a request could be charged: an input as long as its role may send, the review picture, and an answer of the full length allowed. */
const dearest = (prompt: string, o: Options) =>
  (Math.max(room[prompt.split(".")[0]!]!, Buffer.byteLength(teamSystem + "\n" + prompt)) + (o.reviewImage ? 8192 : 0) + 4096) * 4 + o.maxOutputTokens * 20;
const headings = ["Someone writes late", "The message sits unread", "By morning they moved on", "Nobody was careless", "Give enquiries one home", "Start with tonight's inbox"];
/** A team whose answers pass. `redo` names the roles whose first answer is sent back, `charge` says what a request costs. */
function team(redo: string[] = [], charge: (prompt: string, o: Options) => number = () => 100) {
  const seen = new Map<string, number>(), limits: [string, number][] = [];
  let ids: string[] = [];
  const generate = vi.fn(async (_provider: unknown, prompt: string, o: Options) => {
    const role = prompt.split(".")[0]!, data = JSON.parse(prompt.split("INPUT_DATA\n")[1]!), count = (seen.get(role) ?? 0) + 1, bad = redo.includes(role) && count === 1;
    seen.set(role, count); limits.push([role, o.maxOutputTokens]);
    let output: unknown;
    if (role === "Fact checker") output = { approved: bad ? ["not-a-fact"] : [], decision: "No figures." };
    else if (role === "Editorial director") output = { concepts: bad ? ["Same hook", "Same hook", "Same hook"] : ["Who answers late", "The unread one", "Ten past ten"], selected: 1, angle: "One late message", closing: "Set up one inbox.", decision: "Stay with one message." };
    else if (role === "Copywriter") {
      ids = data.sequence.map((s: { id: string }) => s.id);
      output = { takeaway: "Catch late enquiries", decision: "Told in order.", slides: ids.map((id, i) => ({ id, heading: headings[i], body: i === ids.length - 1 ? "Write down where yours land." : "", facts: [] })) };
    } else if (role === "Evidence review") output = { onBrief: !bad, direction: "Follows the script.", checks: ids.map((id) => ({ id, status: "no-claim", reason: "No claim." })) };
    else if (role === "Art director") output = { scene: "A counter after closing.", decision: "One lamp.", pictures: bad ? [{ id: "x", visualPrompt: "A lamp on a counter at night." }] : [] };
    else if (role === "Designer") output = { decision: "Large type.", slides: ids.map((id, i) => ({ id, layout: bad ? "collage" : i === ids.length - 1 ? "closing" : "headline", tone: i % 2 ? "reverse" : "base", design: { heading: { x: 6, y: 18, width: 86, size: 106 }, body: { x: 6, y: 60, width: 85, size: 45 }, align: "left", shade: "none", strokes: [] } })) };
    else output = { summary: "One change.", changes: bad ? [{ position: 1, layout: data.choices[0].layout, tone: "base", reason: "Move the heading down.", adjust: { heading: { x: 8, y: 22, width: 84, size: 100 } } }] : [] };
    return { output, model: "test", usage: { input_tokens: 1, output_tokens: 1 }, costMicros: charge(prompt, o) };
  });
  return { generate, seen, limits };
}
async function run(t: ReturnType<typeof team>, o: object = options) {
  const e = await studioEstimate(req, marketingProject, itemId, "carousel", undefined, o as never);
  const job = await queueStudio(req, marketingProject, itemId, { revision: e.revision, eventId: crypto.randomUUID(), kind: "carousel", options: o as never, contextToken: e.contextToken });
  await processStudioJob(job._id, { generate: t.generate as never, generateImage: vi.fn() as never });
  return { reserved: e.reservationMicros!, job: (await studioJobs().findOne({ _id: job._id }))! };
}
const held = async () => (await db().collection("content_ai_budget").find({}).toArray()).map((row) => row.reservedMicros);

it("fits the full team and three high quality pictures inside a five dollar run", async () => {
  const quote = (more: object) => studioEstimate(req, marketingProject, itemId, "carousel", undefined, { ...options, ...more } as never);
  expect((await quote({})).reservationMicros).toBeLessThan(2000000);
  expect((await quote({ imageCount: 3, imageSize: "portrait", imageQuality: "high" })).reservationMicros).toBeLessThan(5000000);
  expect((await quote({ slideCount: 10, imageCount: 3, imageSize: "portrait", imageQuality: "high" })).reservationMicros).toBeLessThan(5000000);
});
it("gives a longer deck and more thorough work longer answers, and never more than the project allows", () => {
  for (const role of roles) {
    expect(answerLimit(role, 10, 10000)).toBeGreaterThanOrEqual(answerLimit(role, 6, 10000));
    expect(answerLimit(role, 10, 12000, "high")).toBeGreaterThan(answerLimit(role, 10, 12000, "medium"));
    expect(answerLimit(role, 10, 1500)).toBe(1500);
  }
  expect(answerLimit("Designer", 10, 10000)).toBeGreaterThan(3851 * 2);
});
it("never passes the amount set aside, however dear each answer is and whoever asks for another pass", async () => {
  for (const redo of [[], ...roles.map((role) => [role]), [...roles], ["Editorial director", "Designer"], ["Evidence review", "Design critic"]]) {
    await post();
    const t = team(redo, dearest), { reserved, job } = await run(t);
    expect(job.costMicros, redo.join()).toBeLessThanOrEqual(reserved);
    expect(["generated", "failed"], redo.join()).toContain(job.state);
    if (redo.length < 2) expect(job.state, redo.join() + " " + job.error).toBe("generated");
    // Nothing stays held once the run is over: only what was really spent counts against the day and the month.
    const spent = (await studioJobs().find({}).toArray()).reduce((sum, row) => sum + (row.costMicros ?? 0), 0);
    for (const amount of await held()) expect(amount).toBe(spent);
  }
});
it("stops with a plain reason before a repeat it cannot pay for", async () => {
  const t = team(["Editorial director", "Evidence review", "Art director", "Designer"], dearest), { job } = await run(t);
  expect(job.state).toBe("failed");
  expect(job.error).toMatch(/money set aside for this run does not cover it/);
  expect(job.callInFlight).toBe(false);
});
it("lets every role repeat when the answers cost what they usually do", async () => {
  const t = team([...roles.filter((role) => role !== "Fact checker")], (prompt, o) => Math.round(dearest(prompt, o) / 8)), { job } = await run(t);
  expect(job.state, job.error).toBe("generated");
  expect(t.seen.get("Design critic")).toBe(2);
  expect(t.seen.get("Designer")).toBe(2);
});
it("keeps the deck and says so when a second look by the critic cannot be paid", async () => {
  const t = team(["Editorial director", "Evidence review", "Art director", "Design critic"], dearest), { job } = await run(t);
  expect(t.seen.get("Design critic")).toBe(1);
  expect(job.state, job.error).toBe("generated");
  expect(job.quality?.warnings?.join(" ")).toMatch(/not looked at again/);
});
it("asks once more at full length when an answer runs out of room", async () => {
  const t = team(), real = t.generate.getMockImplementation()!;
  let cut = 0;
  t.generate.mockImplementation(async (p, prompt, o) => {
    if (prompt.startsWith("Designer") && o.maxOutputTokens < 10000) { cut++; throw new ProviderResultError("Generation did not finish. Review the job before retrying.", 5000, { input_tokens: 10, output_tokens: o.maxOutputTokens }); }
    return real(p, prompt, o);
  });
  const { job, reserved } = await run(t);
  expect(job.state, job.error).toBe("generated");
  expect(cut).toBe(1);
  expect(t.limits.filter(([role]) => role === "Designer")).toEqual([["Designer", 10000]]);
  expect(job.costMicros).toBeLessThanOrEqual(reserved);
});
it("does not try again when the provider fails for another reason", async () => {
  const t = team(), real = t.generate.getMockImplementation()!;
  t.generate.mockImplementation(async (p, prompt, o) => { if (prompt.startsWith("Designer")) throw new ProviderResultError("The model response was not valid JSON. Review before retrying.", 700, { input_tokens: 10, output_tokens: 40 }); return real(p, prompt, o); });
  const { job } = await run(t);
  expect(job.state).toBe("failed");
  expect(t.generate.mock.calls.filter(([, prompt]) => prompt.startsWith("Designer"))).toHaveLength(1);
  expect(mongoose.connection.readyState).toBe(1);
});
