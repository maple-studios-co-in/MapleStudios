import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type * as Provider from "../modules/content/automation-provider.js";
import { generate } from "../modules/content/automation-provider.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Project } from "../modules/business/business.model.js";
import { db } from "../modules/content/storage.js";
import { marketingProject as pid, settings } from "../modules/content/automation.js";
import { readCreativeSettings, saveCreativeSettings } from "../modules/content/creative-settings.js";
import { startComposition } from "../../../shared/carousel-layers.mjs";
import type { Slide } from "../modules/content/studio.js";
vi.mock("../modules/content/automation-provider.js", async (original) => ({
  ...(await original<typeof Provider>()),
  generate: vi.fn(),
}));
const owner = "100000000000000000000001",
  other = "100000000000000000000002";
const req = { admin: { id: owner, email: "owner@example.invalid", role: "owner" as const, tokenVersion: 0 } };
const eventId = "73f4313e-b310-4eae-a054-19477612df53";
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
      output: concepts,
      usage: { input_tokens: 12, output_tokens: 15 },
      costMicros: 100,
      model: "test",
    };
  });
  await studioItems().insertOne({
    _id: new mongoose.mongo.ObjectId(item),
    projectId: pid,
    format: "carousel",
    variants: [{ revision: 1, channel: "instagram", script: "Pour boiling water over tea." }],
    contributorIds: [],
    ownerId: owner,
    archived: false,
    revision: 1,
  } as unknown as Parameters<ReturnType<typeof studioItems>["insertOne"]>[0]);
});
afterEach(() => vi.unstubAllEnvs());
import mongoose from "mongoose";
import { PNG } from "pngjs";
import { studioItems } from "../modules/content/studio.js";
import { pitchCarousel, selectedPitch, pitchResponse } from "../modules/content/carousel-pitches.js";
import { proposeCreativeGuidance, decideCreativeGuidance } from "../modules/content/creative-settings.js";
import { stageProduct, placeProduct, productCutout } from "../modules/content/carousel-product.js";
const item = "200000000000000000000001";
const concepts = {
  recommended: "photo-essay",
  concepts: [
    { direction: "field-guide", hook: "Make tea", story: "Start with the kettle", art: "Number each stage" },
    { direction: "photo-essay", hook: "Watch the leaves", story: "See the water change", art: "A close crop" },
    { direction: "bold-type", hook: "Water first?", story: "Build to the pour", art: "Fill the frame" },
  ],
};
const quote = () => pitchCarousel(req, pid, item, { channel: "instagram" });
const pick = (actor = req) => selectedPitch(actor, pid, item, "instagram", "photo-essay", eventId);
it("rejects repeated hooks, stories and art even with different punctuation", () => {
  expect(pitchResponse.safeParse(concepts).success).toBe(true);
  for (const k of ["hook", "story", "art"] as const) {
    const copy = structuredClone(concepts);
    copy.concepts[1]![k] = copy.concepts[0]![k].toUpperCase() + "!";
    expect(pitchResponse.safeParse(copy).success).toBe(false);
  }
});
it("requires consent once, binds the concept to the actor and invalidates it on script change", async () => {
  const { token } = await quote();
  expect(generate).not.toHaveBeenCalled();
  const run = () => pitchCarousel(req, pid, item, { channel: "instagram", confirm: { eventId, token } });
  expect(await run()).toMatchObject({ pitchId: eventId, costMicros: 100 });
  expect(await pick()).toEqual(concepts.concepts[1]);
  await expect(run()).rejects.toThrow();
  expect(generate).toHaveBeenCalledTimes(1);
  await expect(pick({ admin: { ...req.admin, id: other } })).rejects.toThrow();
  await studioItems().updateOne(
    { _id: new mongoose.mongo.ObjectId(item) },
    { $set: { "variants.0.script": "A different topic." } },
  );
  await expect(pick()).rejects.toThrow(/changed/);
});
it("uses only approved preferences in concept prompts and requotes when learning changes", async () => {
  const { profile } = await readCreativeSettings(req, pid);
  await saveCreativeSettings(req, pid, { revision: 0, profile: { ...profile, learningEnabled: true } });
  const text = "Start with one striking verb.";
  const p = await proposeCreativeGuidance(req, pid, { revision: 1, text, reason: "Review of the latest draft" });
  const { token } = await quote();
  const send = (token: string, eventId: string) =>
    pitchCarousel(req, pid, item, { channel: "instagram", confirm: { token, eventId } });
  await send(token, eventId);
  expect(vi.mocked(generate).mock.calls[0]![1]).not.toContain(text);
  await decideCreativeGuidance(req, pid, p.guidance[0]!.id, { revision: 2, status: "active" });
  const next = eventId.slice(0, -1) + "4";
  await expect(send(token, next)).rejects.toThrow();
  await send((await quote()).token, next);
  expect(vi.mocked(generate).mock.calls[1]![1]).toContain(text);
});
it("rejects opaque cutouts and places source colours opposite the type", () => {
  const png = new PNG({ width: 200, height: 250 });
  png.data.fill(255);
  const read = () => productCutout({ mime: "image/png", bytes: PNG.sync.write(png) });
  expect(read).toThrow(/transparent/);
  const background = PNG.sync.write(png);
  png.data.fill(0);
  for (let y = 40; y < 210; y++) for (let x = 45; x < 155; x++) png.data.set([143, 71, 7, 255], 4 * (200 * y + x));
  const cutout = read();
  for (const index of [0, 1]) {
    const slide = { assetId: "image", heading: "One" } as Slide;
    slide.layers = stageProduct(startComposition(slide), index);
    const result = PNG.sync.read(placeProduct(background, cutout, slide));
    const sample = (x: number) => [...result.data.subarray((125 * 200 + x) * 4, (125 * 200 + x) * 4 + 4)];
    expect(sample(index ? 50 : 150)).toEqual([143, 71, 7, 255]);
    expect(sample(index ? 150 : 50)).toEqual([255, 255, 255, 255]);
  }
});

it("distinguishes a product reference from an empty set for local placement", async () => {
  const { carouselImagePrompt } = await import("../modules/content/studio-carousel.js");
  const slide = {
    id: "test",
    type: "image",
    heading: "",
    body: "",
    sourceIds: [],
    background: "#111111",
    textColor: "#ffffff",
    visualPrompt: "Quiet tabletop.",
  } as Slide;
  const match = carouselImagePrompt(slide, undefined, undefined, { productMode: "match", references: 1 });
  expect(match).toContain("attached photograph is the exact product");
  for (const [index, side] of ["right", "left"].entries()) {
    slide.layers = stageProduct(startComposition(slide), index);
    const place = carouselImagePrompt(slide, undefined, undefined, { productMode: "place" });
    expect(place).toContain("EMPTY set");
    expect(place).toContain("on the " + side + " half");
    expect(place).not.toContain("attached photograph");
  }
});
