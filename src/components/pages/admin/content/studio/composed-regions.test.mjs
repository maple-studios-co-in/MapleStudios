import assert from "node:assert/strict";
import { test } from "node:test";
import * as shared from "../../../../../../shared/carousel-layout.mjs";
import { loadModule } from "./load-module.mjs";
const { composedRegions } = loadModule("./composed-regions.ts", import.meta.url);

const text = (value, x, y, size, extra = {}) => ({ op: "text", text: value, x, y, size, weight: 700, color: "#111111", baseline: "top", align: "left", family: "slide", ...extra });
// A measure of the same shape the renderer gives the shared module, with a fixed character width.
const measure = {
  width: (value, size) => Array.from(value).length * size * 0.5,
  wrap(value, width, size) {
    const lines = [];
    for (const paragraph of value.split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        if (line && this.width(`${line} ${word}`, size) > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
      }
      lines.push(line);
    }
    return lines;
  },
};
const opWidth = (op) => measure.width(op.text, op.size);

test("each field is found where its lines were drawn, in drawing order", () => {
  const ops = [
    { op: "fill", color: "#fff" },
    text("Built to", 72, 300, 100), text("last", 72, 404, 100),
    text("One clear benefit.", 72, 560, 40, { weight: 400 }),
    text("Oak · 120 cm", 72, 700, 32, { weight: 400 }),
    { op: "pill", color: "#c00", filled: true, radius: 40, x: 72, y: 780, width: 300, height: 80 },
    text("See the range", 112, 820, 30, { baseline: "middle", color: "#ffffff" }),
  ];
  const regions = composedRegions(ops, { heading: "Built to last", body: "One clear benefit.", spec: "Oak · 120 cm", button: "See the range" }, { heading: 408, body: 408 }, opWidth);
  assert.deepEqual(regions.map((region) => region.field), ["heading", "body", "spec", "button"]);
  const [heading, body, spec, button] = regions;
  assert.deepEqual([heading.x, heading.y, heading.width, heading.height, heading.lines, heading.lineHeight], [72, 300, 408, 208, 2, 104]);
  assert.equal(body.width, 408, "a body keeps its column so typed text wraps where the layout wraps");
  assert.equal(spec.width, opWidth(ops[4]), "a single line is as wide as it was drawn");
  assert.equal(button.y, 820 - (30 * 1.2) / 2, "a middle baseline is centred on its line");
  assert.equal(button.color, "#ffffff");
});

test("a heading drawn in capitals, a word broken across lines and a centred block are still found", () => {
  const ops = [text("WANT A SECOND", 540, 400, 92, { align: "center" }), text("PAIR OF EYES?", 540, 496, 92, { align: "center" }), text("Supercalifragi", 72, 700, 40), text("listic", 72, 750, 40)];
  const [heading, body] = composedRegions(ops, { heading: "Want a second pair of eyes?", body: "Supercalifragilistic" }, { heading: 952 }, opWidth);
  assert.equal(heading.lines, 2);
  assert.equal(heading.x, 540 - 952 / 2, "a centred block is placed around its centre line");
  assert.equal(body.lines, 2);
});

test("a field that is not drawn as one run, or not drawn at all, gets no region", () => {
  const list = [text("Three steps", 72, 200, 80), text("01", 72, 400, 40), text("Guest checkout", 140, 400, 40), text("02", 72, 470, 40), text("One-tap wallets", 140, 470, 40)];
  assert.deepEqual(composedRegions(list, { heading: "Three steps", body: "1. Guest checkout\n2. One-tap wallets" }, {}, opWidth).map((region) => region.field), ["heading"]);
  assert.deepEqual(composedRegions(list, { heading: "Three steps", spec: "", button: undefined }, {}, opWidth).map((region) => region.field), ["heading"]);
  assert.deepEqual(composedRegions(null, { heading: "Anything" }), []);
  assert.deepEqual(composedRegions([{ op: "fill", color: "#fff" }], { heading: "Anything" }), []);
});

test("two fields with the same words each get their own lines", () => {
  const ops = [text("Maple Studios", 72, 300, 90), text("Maple Studios", 540, 1250, 28, { align: "center", family: "ui", weight: 400 })];
  const regions = composedRegions(ops, { heading: "Maple Studios", footer: "Maple Studios" }, {}, opWidth);
  assert.deepEqual(regions.map((region) => [region.field, region.y]), [["heading", 300], ["footer", 1250]]);
});

test("regions are found in the shared module's own draw list for every layout that draws a spec line or button", () => {
  const slots = shared.carouselLayouts.filter((entry) => entry.slots.includes("spec") || entry.slots.includes("button"));
  assert.ok(slots.length >= 1, "the shared module lists layouts with these slots");
  for (const entry of slots) {
    const slide = { heading: "Built to last", body: "One clear benefit.", background: "#F7F4EF", textColor: "#1B1B1F", accent: "#C2410C", layout: entry.id, footer: "Maple Studios",
      ...(entry.slots.includes("spec") ? { spec: "Oak · 120 cm" } : {}), ...(entry.slots.includes("button") ? { button: "See more" } : {}), ...(entry.media === "required" ? { assetId: "asset" } : {}) };
    const composed = shared.composeSlide(slide, 5, 6, !!slide.assetId, measure);
    assert.ok(composed, `${entry.id} is drawn from the shared list`);
    const fields = composedRegions(composed.ops, slide, {}, opWidth).map((region) => region.field);
    for (const slot of entry.slots) assert.ok(fields.includes(slot), `${entry.id}: ${slot} found (${fields})`);
    for (const region of composedRegions(composed.ops, slide, {}, opWidth)) assert.ok(region.y >= 0 && region.y + region.height <= 1350 && region.height > 0, `${entry.id} ${region.field} is on the slide`);
  }
});
