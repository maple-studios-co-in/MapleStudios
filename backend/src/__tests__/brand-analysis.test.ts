import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type * as Provider from "../modules/content/automation-provider.js";
import { generate } from "../modules/content/automation-provider.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Project } from "../modules/business/business.model.js";
import { db } from "../modules/content/storage.js";
import { marketingProject as pid, settings } from "../modules/content/automation.js";
import { readCreativeSettings, saveCreativeSettings } from "../modules/content/creative-settings.js";
import { analyseBrand } from "../modules/content/brand-analysis.js";
import { encodePng } from "../modules/content/png-lite.js";
import { visualId, approvedVisual } from "../modules/content/brand-visual.js";
import { calls } from "../modules/content/generation-budget.js";
import { resolveStudioStyle, listStudioStyles } from "../modules/content/studio-styles.js";
import { clearCrowdedDrawing } from "../modules/content/carousel-critic.js";
import { startComposition } from "../../../shared/carousel-layers.mjs";
import type { Slide } from "../modules/content/studio.js";
import { promptFor } from "../modules/content/campaign-agents.js";
vi.mock("../modules/content/automation-provider.js", async (original) => ({
  ...(await original<typeof Provider>()),
  generate: vi.fn(),
}));
const owner = "100000000000000000000001",
  other = "100000000000000000000002";
const req = { admin: { id: owner, email: "owner@example.invalid", role: "owner" as const, tokenVersion: 0 } };
const eventId = "73f4313e-b310-4eae-a054-19477612df53";
const raster = encodePng({ width: 2, height: 2, data: new Uint8Array(12) });
const details = {
  name: "Studio",
  voice: "quiet",
  offer: "tea",
  audience: "packers",
  goal: "Start brewing",
  example: "",
  avoid: "",
};
const input = {
  revision: 0,
  details,
  sheet: Buffer.concat([raster, Buffer.from("private metadata")]).toString("base64"),
};
const visual = {
  observation: "Pale paper",
  photography: "Side light",
  typography: "Short lines",
  font: "serif",
  background: "#fafafa",
  foreground: "#131313",
  accent: "#ac1010",
  routes: { "field-guide": "Pour from above", "photo-essay": "Close on the leaf", "bold-type": "Lead with a verb" },
  preferred: "bold-type",
} as const;
const planning = { ...details, themes: ["Brewing"], sources: [], competitors: [], visual };
const { name, voice, ...plan } = planning;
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
  await Project.create({ _id: pid, title: "Studio", status: "draft" });
  await settings().insertOne({
    _id: pid,
    revision: 1,
    enabled: true,
    provider: "anthropic",
    time: "09:00",
    count: 1,
    monthlyUsd: 5,
    managerId: owner,
    brief: "A tea campaign",
  });
  vi.mocked(generate).mockImplementation(async (_p, _prompt, o) => {
    await o!.beforeSend!();
    return {
      output: { visual, voice },
      usage: { input_tokens: 12, output_tokens: 15 },
      costMicros: 100,
      model: "test",
    };
  });
});
afterEach(() => vi.unstubAllEnvs());
async function confirm() {
  const price = await analyseBrand(req, pid, input);
  expect(price.maximum).toBeGreaterThan(0);
  return { ...input, confirm: { token: price.token, eventId } };
}
it("quotes without dispatch and sends only a canonical re-encoded sheet after approval", async () => {
  const payload = await confirm();
  expect(generate).not.toHaveBeenCalled();
  expect(await analyseBrand(req, pid, payload)).toMatchObject({ visual, voice, costMicros: 100 });
  const [, prompt, opts] = vi.mocked(generate).mock.calls[0]!;
  expect(opts?.reviewImage).toEqual(raster);
  expect(prompt).not.toContain(input.sheet);
  expect(await calls().countDocuments({ state: "settled" })).toBe(1);
  expect((await readCreativeSettings(req, pid)).profile.planning).toBeUndefined();
  await expect(analyseBrand(req, pid, payload)).rejects.toThrow(/already/);
  expect(generate).toHaveBeenCalledTimes(1);
});
it("binds confirmation to the actor, project, sheet, brief and settings revision", async () => {
  const payload = await confirm();
  await expect(analyseBrand(req, other, payload)).rejects.toThrow();
  await expect(analyseBrand({ admin: { ...req.admin, id: other } }, pid, payload)).rejects.toThrow();
  await expect(analyseBrand(req, pid, { ...payload, details: { ...details, goal: "Another goal" } })).rejects.toThrow(
    /changed/,
  );
  await expect(
    analyseBrand(req, pid, {
      ...payload,
      sheet: encodePng({ width: 1, height: 1, data: new Uint8Array(3) }).toString("base64"),
    }),
  ).rejects.toThrow(/changed/);
  await settings().updateOne({ _id: pid }, { $inc: { revision: 1 } });
  await expect(analyseBrand(req, pid, payload)).rejects.toThrow(/changed/);
  expect(generate).not.toHaveBeenCalled();
});
it("rejects malformed, oversized and remote input and refuses generation on closed projects", async () => {
  const bad = Buffer.from(raster);
  bad.writeUInt32BE(4096, 16);
  for (const sheet of [
    "data:image/png;base64,abc",
    "https://example.org/i.png",
    "ABCD",
    bad.toString("base64"),
    "a".repeat(76001),
  ])
    await expect(analyseBrand(req, pid, { ...input, sheet })).rejects.toThrow();
  await Project.updateOne({ _id: pid }, { $set: { status: "archived" } });
  await expect(analyseBrand(req, pid, input)).rejects.toThrow(/Reopen/);
  expect(generate).not.toHaveBeenCalled();
});
it("charges a completed but unusable answer without saving it", async () => {
  const payload = await confirm();
  vi.mocked(generate).mockImplementationOnce(async (_p, _q, o) => {
    await o!.beforeSend!();
    return { output: { visual: { ...visual, unexpected: "extra" }, voice }, usage: {}, costMicros: 100, model: "test" };
  });
  await expect(analyseBrand(req, pid, payload)).rejects.toThrow(/incomplete/);
  expect(await calls().countDocuments({ state: "settled" })).toBe(1);
  expect((await readCreativeSettings(req, pid)).revision).toBe(0);
});
it("offers a private project style with a different execution per selected direction and supports removal", async () => {
  const { profile } = await readCreativeSettings(req, pid);
  const saved = await saveCreativeSettings(req, pid, {
    revision: 0,
    profile: { ...profile, brand: { ...profile.brand, name }, planning: plan },
  });
  const id = visualId(pid);
  expect((await listStudioStyles(req, pid)).some((s) => s.id === id)).toBe(true);
  expect((await listStudioStyles(req)).some((s) => s.id === id)).toBe(false);
  const own = await resolveStudioStyle(req, pid, id);
  expect(own.markdown).toContain(visual.routes["bold-type"]);
  expect(own.tokens).toMatchObject({ font: "serif", accent: visual.accent, foreground: visual.foreground });
  const essay = await resolveStudioStyle(req, pid, id, "run", "photo-essay");
  expect(essay.markdown).toContain(visual.routes["photo-essay"]);
  expect(essay.revision).not.toBe(own.revision);
  expect(await resolveStudioStyle(req, pid, id, "run", essay.revision)).toEqual(essay);
  await expect(resolveStudioStyle(req, pid, id, "run", essay.revision+1)).rejects.toThrow(/changed/);
  await expect(resolveStudioStyle(req, other, id)).rejects.toThrow();
  await saveCreativeSettings(req, pid, {
    revision: saved.revision,
    profile: { ...saved.profile, planning: { ...plan, visual: undefined } },
  });
  await expect(resolveStudioStyle(req, pid, id)).rejects.toThrow(/missing/);
});
it("keeps visual examples out of factual research and rejects unreadable, repeated or unknown style fields", () => {
  const brief = {
    name,
    voice,
    planning: plan,
    campaign: { goal: details.goal, start: "2027-01-11", count: 1, platforms: ["instagram" as const], web: false },
    recent: [],
    occupied: [],
    evidence: [],
  };
  const withPreferences = { ...brief, preferences: ["Use an editorial opener."] };
  for (const stage of ["research", "competition"] as const) {
    expect(promptFor(stage, withPreferences, {}).prompt).not.toContain("Use an editorial opener.");
  }
  for (const stage of ["strategy", "concepts"] as const) {
    expect(promptFor(stage, withPreferences, {}).prompt).toContain("Use an editorial opener.");
  }
  expect(promptFor("research", brief, {}).prompt).not.toContain("Lead with a verb");
  expect(promptFor("strategy", brief, {}).prompt).toContain("Lead with a verb");
  expect(promptFor("concepts", brief, {}).prompt).not.toContain("Close on the leaf");
  for (const extra of [
    { font: "custom" },
    { image: input.sheet },
    { foreground: visual.background },
    { routes: { ...visual.routes, "bold-type": "Pour from above" } },
  ])
    expect(approvedVisual.safeParse({ ...visual, ...extra }).success).toBe(false);
});
it("removes a drawing in the text margin but leaves free space and locked layers alone", () => {
  const slide: Slide = {
    id: "a",
    type: "image",
    heading: "Open",
    body: "",
    visualPrompt: "",
    background: "#eeeeee",
    textColor: "#111111",
    sourceIds: [],
  };
  const layered: Slide = {
    ...slide,
    layers: {
      ...startComposition(slide),
      strokes: [
        [
          [30, 40],
          [60, 40],
        ],
      ],
    },
  };
  const frame = {
    role: "heading" as const,
    part: 0,
    lines: ["Open"],
    source: "Open",
    x: 300,
    y: 400,
    width: 250,
    height: 126,
  };
  expect(clearCrowdedDrawing(layered, [frame]).layers?.strokes).toEqual([]);
  expect(clearCrowdedDrawing(layered, [{ ...frame, y: 100 }])).toBe(layered);
  expect(clearCrowdedDrawing({ ...layered, locked: true }, [frame]).layers).toBe(layered.layers);
});
