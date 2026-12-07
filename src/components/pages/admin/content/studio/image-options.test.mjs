import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { imageSizes, imageQualities, maxIllustrations, fallbackImageChoice, defaultImageChoice, illustrationChoices, clampIllustrations, withImageChoice, imageRequest, imageQuery, imageEstimateStale, imageEstimateLines, describeChoice } = loadModule("./image-options.ts", import.meta.url);
const money = (micros) => `$${(micros / 1_000_000).toFixed(2)}`;

test("the choices on offer are the ones the estimate route accepts", () => {
  assert.deepEqual(imageSizes.map((size) => size.id), ["square", "portrait"]);
  assert.deepEqual(imageQualities.map((quality) => quality.id), ["low", "medium", "high"]);
  assert.equal(maxIllustrations, 10);
});

test("the starting choice is the project's saved default, or the server's fallback", () => {
  assert.deepEqual(defaultImageChoice({ imageSize: "portrait", imageQuality: "high", slideCount: 6 }), { imageSize: "portrait", imageQuality: "high" });
  assert.deepEqual(defaultImageChoice({ slideCount: 6 }), fallbackImageChoice);
  assert.deepEqual(defaultImageChoice({ imageSize: "panorama", imageQuality: "ultra" }), fallbackImageChoice);
  assert.deepEqual(defaultImageChoice({ imageSize: "portrait" }), { imageSize: "portrait", imageQuality: "low" });
  for (const nothing of [undefined, null, "x", 3]) assert.deepEqual(defaultImageChoice(nothing), fallbackImageChoice);
});

test("illustrations run from none to one per slide, up to ten", () => {
  assert.deepEqual(illustrationChoices(2), [0, 1, 2]);
  assert.equal(illustrationChoices(10).at(-1), 10);
  assert.equal(illustrationChoices(10).length, 11);
  assert.deepEqual(illustrationChoices(0), [0]);
  assert.equal(clampIllustrations(8, 5), 5);
  assert.equal(clampIllustrations(12, 10), 10);
  assert.equal(clampIllustrations(-1, 6), 0);
  assert.equal(clampIllustrations(3, 6), 3);
});

test("a change keeps the other half of the choice and ignores values the route would refuse", () => {
  const start = { imageSize: "square", imageQuality: "low" };
  assert.deepEqual(withImageChoice(start, { imageSize: "portrait" }), { imageSize: "portrait", imageQuality: "low" });
  assert.deepEqual(withImageChoice(start, { imageQuality: "high" }), { imageSize: "square", imageQuality: "high" });
  assert.deepEqual(withImageChoice(start, { imageSize: "huge", imageQuality: "" }), start);
});

test("a single-image request carries exactly the size and quality, and an estimate for another choice is stale", () => {
  const choice = { imageSize: "portrait", imageQuality: "medium", extra: "ignored" };
  assert.deepEqual(imageRequest(choice), { imageSize: "portrait", imageQuality: "medium" });
  assert.equal(imageQuery(choice), "imageSize=portrait&imageQuality=medium");
  assert.equal(imageEstimateStale({ imageSize: "portrait", imageQuality: "medium" }, choice), false);
  assert.equal(imageEstimateStale({ imageSize: "square", imageQuality: "medium" }, choice), true);
  assert.equal(imageEstimateStale({ imageSize: "portrait", imageQuality: "low" }, choice), true);
  assert.equal(imageEstimateStale(undefined, choice), false, "nothing estimated yet is not stale");
});

test("the estimate's image block reads as what is generated, what is held and what is sent along", () => {
  const image = { size: "portrait", quality: "high", pixels: "1024x1536", count: 2, references: 1, referencesSkipped: 1, holdMicros: 820000, totalHoldMicros: 1640000 };
  assert.deepEqual(imageEstimateLines(image, money), [
    "2 illustrations: Portrait · 1024 × 1536 · high quality.",
    "Held for them: $0.82 each, $1.64 in total.",
    "1 style reference image is sent with each one.",
    "1 reference image was left out because it is not available to you in this project.",
  ]);
  assert.deepEqual(imageEstimateLines({ size: "square", quality: "low", pixels: "1024x1024", count: 1, holdMicros: 300000, totalHoldMicros: 300000 }, money), ["1 illustration: Square · 1024 × 1024 · low quality.", "Held for it: $0.30."]);
});

test("someone who may not see costs still sees the choice, and a run without images says nothing", () => {
  assert.deepEqual(imageEstimateLines({ size: "square", quality: "medium", pixels: "1024x1024", count: 3, references: 2 }, money), ["3 illustrations: Square · 1024 × 1024 · medium quality.", "2 style reference images are sent with each one."]);
  assert.deepEqual(imageEstimateLines({ size: "square", quality: "low", count: 0 }, money), []);
  assert.deepEqual(imageEstimateLines(undefined, money), []);
  assert.equal(describeChoice("wide", "ultra"), "wide · ultra quality", "an unknown value is shown as sent");
});

test("a chosen character travels with a single-image request and makes an estimate for another choice stale", () => {
  const choice = { imageSize: "square", imageQuality: "low" }, id = "0123456789abcdef01234567";
  assert.deepEqual(imageRequest(choice, id), { ...choice, characterId: id });
  assert.deepEqual(imageRequest(choice, ""), choice, "no character, no field");
  assert.equal(imageQuery(choice, id), `imageSize=square&imageQuality=low&characterId=${id}`);
  assert.equal(imageEstimateStale({ ...choice, characterId: id }, choice, id), false);
  assert.equal(imageEstimateStale({ ...choice, characterId: id }, choice, ""), true);
  assert.equal(imageEstimateStale(choice, choice, id), true);
  assert.equal(imageEstimateStale(choice, choice, undefined), false);
});

test("the estimate says how many reference images are the character's and that they are in the hold", () => {
  const lines = imageEstimateLines({ size: "portrait", quality: "medium", pixels: "1024x1536", count: 2, references: 3, characterReferences: 2, holdMicros: 815000, totalHoldMicros: 1630000 }, money);
  assert.equal(lines[2], "3 reference images are sent with each one (2 of the character and 1 of the style), and counted in the hold.");
  assert.equal(imageEstimateLines({ size: "square", quality: "low", count: 1, references: 3, characterReferences: 3 }, money).at(-1), "3 reference images are sent with each one (3 of the character).");
});

test("the estimate says when a character's references pushed out some of the style's", () => {
  const lines = imageEstimateLines({ size: "square", quality: "low", pixels: "1024x1024", count: 2, references: 3, characterReferences: 3, referencesDisplaced: 2, holdMicros: 540000, totalHoldMicros: 1080000 }, money);
  assert.equal(lines.at(-1), "2 of the style's reference images are left out to make room for the character's; the style's art direction still travels as text.");
  assert.equal(imageEstimateLines({ size: "square", quality: "low", count: 1, references: 3, characterReferences: 2, referencesDisplaced: 1 }, money).at(-1), "1 of the style's reference image is left out to make room for the character's; the style's art direction still travels as text.");
  assert.equal(imageEstimateLines({ size: "square", quality: "low", count: 1, references: 2, characterReferences: 1 }, money).some((line) => line.includes("left out")), false, "nothing is said when nothing was displaced");
});
