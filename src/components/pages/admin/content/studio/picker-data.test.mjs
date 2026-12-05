import assert from "node:assert/strict";
import { test } from "node:test";
import * as shared from "../../../../../../shared/carousel-layout.mjs";
import { loadModule } from "./load-module.mjs";
const { layoutOptions, layoutSource, layoutLabel, knownLayouts, withLayout, styleViews, styleTokens, applyStyle } = loadModule("./picker-data.ts", import.meta.url);
const ids = (options) => options.map((option) => option.id);

test("with today's shared module the picker offers Classic and the layouts the renderer draws", () => {
  assert.deepEqual(ids(layoutOptions(shared)), ["", ...knownLayouts]);
  assert.equal(layoutOptions(shared)[0].name, "Classic");
  // Every offered layout is one the shared geometry can lay out.
  for (const id of ids(layoutOptions(shared))) assert.ok(shared.layoutGeometry(id || undefined, false).heading.width > 0, id);
});

test("a layout list exported by the shared module replaces the fallback without an editor change", () => {
  const withList = { ...shared, carouselLayouts: [{ id: "cover", name: "Cover" }, { id: "full-bleed", description: "Image edge to edge", media: "required" }, { id: "comparison", label: "Compare" }, { id: "secret", hidden: true }, { id: "bad id!" }, 42] };
  assert.equal(layoutSource(withList), "module");
  assert.equal(layoutSource(shared), "fallback");
  const options = layoutOptions(withList);
  assert.deepEqual(ids(options), ["", "cover", "full-bleed", "comparison"]);
  assert.deepEqual(options[2], { id: "full-bleed", name: "Full bleed", description: "Image edge to edge", media: "required" });
  assert.equal(options[3].name, "Compare");
});

test("a list may also be plain ids or an object keyed by id, under any accepted name", () => {
  assert.deepEqual(ids(layoutOptions({ layouts: ["numberList", "quote"] })), ["", "numberList", "quote"]);
  assert.equal(layoutOptions({ layouts: ["numberList"] })[1].name, "Number list");
  assert.deepEqual(ids(layoutOptions({ LAYOUTS: { cover: { name: "Cover" }, panel: true } })), ["", "cover", "panel"]);
  assert.deepEqual(ids(layoutOptions({ carouselLayouts: [], layoutCatalog: ["grid"] })), ["", "grid"], "an empty list falls through to the next name");
});

test("layouts already used in a deck, result or style example are offered even if unlisted", () => {
  assert.deepEqual(ids(layoutOptions(shared, ["quote", "full-bleed", undefined, null, "full-bleed", ""])), ["", ...knownLayouts, "full-bleed"]);
  assert.equal(layoutLabel("full_bleed-image"), "Full bleed image");
});

test("a layout thumbnail changes only the layout", () => {
  const slide = { id: "s1", heading: "H", layout: "cover", accent: "#000000" };
  assert.deepEqual(withLayout(slide, "quote"), { ...slide, layout: "quote" });
  assert.deepEqual(withLayout(slide, ""), { id: "s1", heading: "H", accent: "#000000" });
  assert.equal(slide.layout, "cover");
});

const full = { id: "maple-editorial", name: "Maple Editorial", revision: 3, active: true, markdown: "private guidance", tokens: { background: "#F5E8EC", foreground: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios" }, examples: [{ heading: "A calm cover", body: "One idea.", visualPrompt: "", layout: "cover" }, { heading: "Then a quote", body: "", layout: "quote" }] };

test("a style with tokens becomes a renderable sample, and its private guidance never leaves the list", () => {
  const [view] = styleViews([full]);
  assert.deepEqual(view, { id: "maple-editorial", name: "Maple Editorial", revision: 3, layouts: ["cover", "quote"], sample: { background: "#F5E8EC", textColor: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios", heading: "A calm cover", body: "One idea.", layout: "cover" } });
  assert.equal(JSON.stringify(view).includes("private guidance"), false);
});

test("a style listed without tokens still appears, without a sample", () => {
  assert.deepEqual(styleViews([{ id: "retro", name: "Retro", revision: 1, active: true }]), [{ id: "retro", name: "Retro", revision: 1, layouts: [] }]);
});

test("inactive and malformed styles are dropped; new optional fields are read", () => {
  const views = styleViews([{ ...full, active: false }, null, "x", { name: "No id" }, { id: "bare" }, { id: "bad", tokens: { background: "red", foreground: "#000000" } }, { id: "pack", name: "Pack", description: "Bold panels", tokens: { background: "#101010", foreground: "#FFFFFF" }, examples: [] }]);
  assert.deepEqual(views.map((view) => view.id), ["bare", "bad", "pack"]);
  assert.equal(views[1].sample, undefined, "invalid colors give no sample");
  assert.deepEqual(views[2].sample, { background: "#101010", textColor: "#FFFFFF", accent: "#FFFFFF", font: "sans", footer: "", heading: "Pack", body: "" });
  assert.equal(views[2].description, "Bold panels");
  assert.deepEqual(styleViews(undefined), []);
});

test("applying a style changes the look only, and skips protected slides unless one is named", () => {
  const { sample } = styleViews([full])[0];
  assert.deepEqual(styleTokens(sample), { background: "#F5E8EC", textColor: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios" });
  const slides = [{ id: "a", heading: "A", layout: "quote", background: "#FFFFFF", locked: false }, { id: "b", heading: "B", background: "#FFFFFF", locked: true }];
  const all = applyStyle(slides, sample);
  assert.equal(all[0].background, "#F5E8EC");
  assert.equal(all[0].heading, "A");
  assert.equal(all[0].layout, "quote");
  assert.equal(all[1], slides[1], "protected slide untouched");
  assert.equal(applyStyle(slides, sample, "b")[1].background, "#F5E8EC", "a named slide is changed even when protected");
  assert.equal(applyStyle(slides, sample, "b")[0], slides[0]);
});
