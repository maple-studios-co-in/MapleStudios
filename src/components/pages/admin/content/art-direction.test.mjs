import { test } from "node:test";
import assert from "node:assert/strict";
import { activeLooks, replacesLook, describeLook } from "../../../../../shared/carousel-memory.mjs";
import { inkStats, coverage } from "../../../../../shared/carousel-pixels.mjs";
import { composeLayers, startComposition } from "../../../../../shared/carousel-layers.mjs";
const look = {
  brand: "Roaster",
  mode: "prefer",
  route: "photo-essay",
  font: "serif",
  paper: "#fffdf5",
  ink: "#0c2933",
  accent: "#135971",
};
test("counts only pixels under letters and aggregates by samples", () => {
  const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
  const mask = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0]);
  const stats = inkStats(pixels, mask, 3, "#ffffff");
  assert.equal(stats.samples, 2);
  assert.equal(stats.weak, 1);
  assert.equal(coverage([stats, { samples: 8, weak: 0 }]), 90);
  assert.equal(coverage([]), null);
  mask.fill(0);
  assert.equal(inkStats(pixels, mask, 3, "#ffffff"), null);
});
test("detects texture underneath identical type in the dark and light cases", () => {
  const mask = new Uint8ClampedArray(16).fill(255),
    flat = mask.slice();
  assert.equal(inkStats(flat, mask, 2, "#000000").texture, 0);
  flat.fill(0, 12, 15);
  const reading = inkStats(flat, mask, 2, "#000000");
  assert.ok(reading.texture > 0);
  assert.equal(reading.weak, 1);
});
test("uses only approved current-brand memory and revokes conflicting preferences", () => {
  const profile = { brand: { name: "Roaster" }, learningEnabled: true };
  const rules = [
    { status: "proposed", look },
    { status: "active", look },
    { status: "active", look: { ...look, brand: "Other" } },
    { status: "suspended", look },
  ];
  assert.deepEqual(activeLooks(profile, rules), [look]);
  assert.deepEqual(activeLooks({ ...profile, learningEnabled: false }, rules), []);
  assert.ok(replacesLook(look, { ...look, route: "field-guide" }));
  assert.ok(replacesLook(look, { ...look, mode: "avoid" }));
  assert.equal(replacesLook(look, { ...look, mode: "avoid", route: "bold-type" }), false);
  assert.match(describeLook(look), /serif.*#0c2933/);
});
test("editorial header and separate caption band are opt-in and leave the original picture and text editable", () => {
  const card = {
    type: "image",
    brand: "Sample",
    assetId: "photo",
    heading: "A headline",
    body: "A detail",
    background: "#fffdf5",
    textColor: "#0c2933",
  };
  const layers = startComposition(card),
    measure = { width: (s, size) => s.length * size * 0.5, wrap: (s) => [s] };
  const ops = (settings) => composeLayers({ ...card, layers: settings }, 1, 3, true, measure).ops;
  assert.ok(ops(layers).some((op) => op.op === "pill"));
  const next = ops({ ...layers, masthead: true, captionBand: true, heading: { ...layers.heading, y: 72 } });
  assert.equal(
    next.some((op) => op.op === "pill"),
    false,
  );
  assert.ok(next.some((op) => op.op === "image" && op.height === 1026));
  assert.ok(next.some((op) => op.op === "rect" && op.y === 918));
  assert.deepEqual(
    next.filter((op) => op.op === "text" && op.role !== "chrome").map((op) => op.text),
    [card.heading, card.body],
  );
});
test("source colour comparisons ignore transparency and flag shifts in either direction", async () => {
  const { photoTone, averageTone, toneDifference } = await import("../../../../../shared/carousel-pixels.mjs");
  const sample = photoTone(new Uint8ClampedArray([255, 192, 102, 255, 0, 0, 255, 0]));
  assert.equal(sample.warmth, 60);
  assert.ok(sample.brightness > 70);
  const reference = { brightness: 50, warmth: 0 };
  assert.equal(toneDifference(sample, reference), "brighter and warmer");
  assert.equal(toneDifference(reference, sample), "darker and cooler");
  assert.equal(toneDifference(reference, reference), "");
  assert.equal(averageTone([reference, sample]).warmth, 30);
  assert.equal(photoTone(new Uint8ClampedArray([10, 10, 10, 0])), undefined);
});
