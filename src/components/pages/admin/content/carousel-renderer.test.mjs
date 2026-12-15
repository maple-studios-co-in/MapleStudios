import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import ts from "typescript";
import * as geometry from "../../../../../shared/carousel-layout.mjs";
const source = readFileSync(new URL("./carousel-renderer.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(() => geometry, loadedModule, loadedModule.exports);
const { fitText, wrapText, renderSlide, contrastRatio, layoutCatalog } = loadedModule.exports;
function context() {
  return {
    font: "400 24px Arial", textAlign: "left", calls: [],
    measureText(value) { return { width: Array.from(value).length * Number(/(\d+)px/.exec(this.font)[1]) * 0.62 }; },
    fillRect(...args) { this.calls.push(["rect", ...args]); },
    drawImage(...args) { this.calls.push(["image", ...args]); },
    fillText(text, x, y) { this.calls.push(["text", text, x, y, this.font]); },
  };
}
const slide = (overrides = {}) => ({ id: "s1", type: "image", heading: "Ideas with room to grow", body: "An intentional space starts with a clear idea. Make room for what matters.", visualPrompt: "", sourceIds: [], locked: false, background: "#FBF0F3", textColor: "#48232E", layout: "cover", ...overrides });
test("six layout families have safe, disjoint copy bounds and readable maximum generated copy", () => {
  for (const layout of ["cover", "split", "editorial", "quote", "steps", "closing"]) {
    for (const assetId of [undefined, "asset"]) {
      const value = slide({ layout, assetId, heading: "界".repeat(100), body: "界".repeat(280) });
      const checked = geometry.checkCarouselFit(value);
      assert.equal(checked.valid, true, `${layout} ${assetId} ${checked.issues}`);
      const plan = geometry.layoutGeometry(checked.layout, !!assetId);
      assert.ok(plan.heading.y + plan.heading.height <= plan.body.y);
      assert.ok(plan.body.y + plan.body.height <= 1200);
      for (const [role, min] of [["heading", 36], ["body", 24]]) {
        const fitted = fitText(context(), value[role], plan[role], min, 400, "Arial");
        assert.ok(fitted.size >= min);
        assert.ok(fitted.lines.length * fitted.size * 1.25 <= plan[role].height);
      }
    }
  }
});
test("conservative fit respects hard line breaks and falls back before refusing overflow", () => {
  assert.equal(geometry.checkCarouselFit(slide({ layout: "split", assetId: "a", heading: "界".repeat(100) })).layout, "editorial");
  assert.equal(geometry.checkCarouselFit(slide({ body: "Line\n".repeat(80) })).valid, false);
  assert.throws(() => fitText(context(), "text\n".repeat(80), { width: 936, height: 300, size: 38 }, 24, 400, "Arial"), /Shorten/);
});
test("Unicode wrapping preserves combined emoji and content", () => {
  const value = "👨‍👩‍👧‍👦".repeat(4);
  const lines = wrapText(context(), value, 150);
  assert.equal(lines.join(""), value);
  assert.ok(lines.every(line => !line.startsWith("\u200d") && !line.endsWith("\u200d")));
});
test("canvas rendering is deterministic for preview/export and legacy slides keep geometry", async () => {
  globalThis.document = { createElement() { const ctx = context(); return { width: 0, height: 0, getContext: () => ctx }; } };
  globalThis.Image = class { naturalWidth = 100; naturalHeight = 100; set src(value) { this.url = value; queueMicrotask(() => this.onload()); } };
  const loader = async () => ({ naturalWidth: 400, naturalHeight: 300 });
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) {
    const value = slide({ layout, assetId: layout === "split" ? "asset" : undefined });
    const first = await renderSlide(value, 0, 6, {}, loader);
    const second = await renderSlide(value, 0, 6, {}, loader);
    assert.equal(first.width, 1080); assert.equal(first.height, 1350);
    assert.deepEqual(first.getContext().calls, second.getContext().calls);
    const texts = first.getContext().calls.filter(c => c[0] === "text");
    assert.ok(texts.every(c => c[3] <= 1310));
    if (!layout) assert.equal(texts[0][3], 200);
    else assert.ok(texts.some(c => c[1] === "MAPLE STUDIOS"));
  }
  assert.ok(contrastRatio("#FBF0F3", "#48232E") > 4.5);
  await assert.rejects(renderSlide(slide({ textColor: "#FBF0F3" }), 0, 2, undefined, loader), /contrast/);
  await assert.rejects(renderSlide(slide({ assetId: "missing" }), 0, 2, undefined, loader), /unavailable/);
});

test("ornaments never overlap copy or media, including media closing and fallback layouts", async () => {
  globalThis.document = { createElement() { const ctx = context(); return { width: 0, height: 0, getContext: () => ctx }; } };
  const loader = async () => ({ naturalWidth: 400, naturalHeight: 300 });
  for (const layout of ["cover", "split", "editorial", "quote", "steps", "closing"]) {
    for (const assetId of [undefined, "asset"]) {
      const value = slide({ layout, assetId, heading: "界".repeat(100) });
      const result = await renderSlide(value, 0, 6, {}, loader);
      const effective = geometry.checkCarouselFit(value).layout;
      const plan = geometry.layoutGeometry(effective, !!assetId);
      const regions = [plan.heading, plan.body, ...(plan.media ? [plan.media] : [])];
      // Exclude only the page background; every decorative rectangle must be outside content.
      for (const [, x, y, width, height] of result.getContext().calls.filter(c => c[0] === "rect").slice(1)) {
        for (const region of regions) assert.ok(
          x + width <= region.x || x >= region.x + region.width || y + height <= region.y || y >= region.y + region.height,
          `${layout} ${assetId ?? "typographic"}: ornament at ${x},${y} overlaps content`,
        );
      }
    }
  }
});

// ---- Original layouts are frozen: what they draw was recorded from the renderer before the new layouts were added.
const recorded = {"legacy/type/0":"a43a7131e6f31edc","legacy/type/1":"3264219902e27032","legacy/type/2":"5b4fc7eb37e61d05","legacy/media/0":"dcf02191f90db39c","legacy/media/1":"e21b50b80e290a45","legacy/media/2":"3ca6341c1a0203d6","cover/type/0":"184e721f66263c3b","cover/type/1":"3fea73178a05cd9a","cover/type/2":"291b23d3fc331b44","cover/media/0":"b4d7c9e135a3499d","cover/media/1":"ea2fd868a592a9fd","cover/media/2":"de122de81104ca0a","split/type/0":"24b39af86d0e9bcc","split/type/1":"0140e2ab5293526e","split/type/2":"e55f9b5fa6c718d8","split/media/0":"dcdb749445981363","split/media/1":"ea2fd868a592a9fd","split/media/2":"de122de81104ca0a","editorial/type/0":"24b39af86d0e9bcc","editorial/type/1":"0140e2ab5293526e","editorial/type/2":"e55f9b5fa6c718d8","editorial/media/0":"b4d7c9e135a3499d","editorial/media/1":"ea2fd868a592a9fd","editorial/media/2":"de122de81104ca0a","quote/type/0":"2298530054b246a0","quote/type/1":"1c836297d7eed158","quote/type/2":"c50146f3ce2c9cb1","quote/media/0":"b4d7c9e135a3499d","quote/media/1":"ea2fd868a592a9fd","quote/media/2":"de122de81104ca0a","steps/type/0":"0fd3429ac19e3e74","steps/type/1":"9245b8ac81a895b6","steps/type/2":"9b481c8e71bad9f1","steps/media/0":"b4d7c9e135a3499d","steps/media/1":"ea2fd868a592a9fd","steps/media/2":"de122de81104ca0a","closing/type/0":"1c360be9df95689b","closing/type/1":"32c4c1dc27dd808b","closing/type/2":"6afb3bec16fee1ef","closing/media/0":"b4d7c9e135a3499d","closing/media/1":"ea2fd868a592a9fd","closing/media/2":"de122de81104ca0a"};
// Records every drawing call with the colour, alignment and baseline in force, and supports paths and gradients.
function studio() {
  return {
    font: "400 24px Arial", textAlign: "left", textBaseline: "alphabetic", fillStyle: "", strokeStyle: "", lineWidth: 1, calls: [], path: [],
    measureText(value) { return { width: Array.from(value).length * Number(/(\d+)px/.exec(this.font)[1]) * 0.62 }; },
    fillRect(...args) { this.calls.push(["rect", this.fillStyle, ...args]); },
    drawImage(...args) { this.calls.push(["image", ...args.slice(1)]); },
    fillText(text, x, y) { this.calls.push(["text", text, x, y, this.font, this.fillStyle, this.textAlign, this.textBaseline]); },
    createLinearGradient(...args) { const stops = []; return { gradient: args, stops, addColorStop(at, color) { stops.push([at, color]); } }; },
    beginPath() { this.path = []; }, moveTo(...a) { this.path.push(["M", ...a]); }, lineTo(...a) { this.path.push(["L", ...a]); },
    quadraticCurveTo(...a) { this.path.push(["Q", ...a]); }, bezierCurveTo(...a) { this.path.push(["C", ...a]); }, arc(...a) { this.path.push(["A", ...a]); }, closePath() { this.path.push(["Z"]); },
    fill() { this.calls.push(["path", this.fillStyle, this.path]); }, stroke() { this.calls.push(["stroke", this.strokeStyle, this.lineWidth, this.path]); },
    save() { this.calls.push(["save"]); }, restore() { this.calls.push(["restore"]); }, clip() { this.calls.push(["clip", this.path]); },
  };
}
function stage() {
  globalThis.document = { createElement() { const ctx = studio(); return { width: 0, height: 0, getContext: () => ctx }; } };
  globalThis.Image = class { naturalWidth = 100; naturalHeight = 100; set src(value) { this.url = value; queueMicrotask(() => this.onload()); } };
}
const calls = async (value, media = { naturalWidth: 1024, naturalHeight: 1536 }, index = 2, total = 7) => (await renderSlide(value, index, total, value.assetId ? {} : undefined, async () => media)).getContext().calls;
const size = call => Number(/(\d+)px/.exec(call[4])[1]);
test("the original layouts draw exactly what they drew before the new layouts existed", async () => {
  stage();
  const base = { id: "s1", type: "image", visualPrompt: "", sourceIds: [], locked: false, background: "#FBF0F3", textColor: "#48232E" };
  const copies = [["Ideas with room to grow", "An intentional space starts with a clear idea. Make room for what matters."], ["A much longer heading that has to wrap across several lines to fit the slide", "First line of body.\nSecond line of body that is long enough to wrap onto another line of the slide.\n\nThird paragraph."], ["界".repeat(100), "界".repeat(280)]];
  let checked = 0;
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) for (const assetId of [undefined, "asset"]) for (const [n, [heading, body]] of copies.entries()) {
    const value = { ...base, layout, assetId, heading, body, ...(n === 1 ? { accent: "#741A14", font: "serif", footer: "maplestudios.ai" } : {}) };
    const drawn = (await renderSlide(value, 2, 7, {}, async () => ({ naturalWidth: 400, naturalHeight: 300 }))).getContext().calls;
    const name = `${layout ?? "legacy"}/${assetId ? "media" : "type"}/${n}`;
    assert.equal(createHash("sha256").update(JSON.stringify(drawn)).digest("hex").slice(0, 16), recorded[name], name); checked++;
  }
  assert.equal(checked, Object.keys(recorded).length);
});

test("a style's capital headings are drawn on the original layouts as the fit check measures them", async () => {
  stage();
  const base = { id: "s1", type: "image", visualPrompt: "", sourceIds: [], locked: false, background: "#FBF0F3", textColor: "#48232E", heading: "Ideas with room to grow", body: "Make room for what matters." };
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) for (const assetId of [undefined, "asset"]) {
    const text = async extra => (await renderSlide({ ...base, layout, assetId, ...extra }, 0, 6, {}, async () => ({ naturalWidth: 400, naturalHeight: 300 }))).getContext().calls.filter(call => call[0] === "text").map(call => call[1]).join(" ");
    const upper = await text({ headingCase: "upper" }), typed = await text({});
    assert.ok(upper.includes("IDEAS WITH ROOM") && !upper.includes("Ideas with room"), `${layout}: ${upper}`); assert.ok(upper.includes("Make room for what matters."), "the body keeps its case");
    assert.ok(typed.includes("Ideas with room") && !typed.includes("IDEAS"), layout);
  }
  // The check and the drawing agree: both measure the capitals.
  const wide = { ...base, layout: "cover", heading: "ß".repeat(60), headingCase: "upper" };
  assert.equal(geometry.headingText(wide), "SS".repeat(60));
});

// ---- Full-bleed and newer typographic layouts.
const tokens = { id: "s1", type: "image", visualPrompt: "", sourceIds: [], locked: false, background: "#F5E8EC", textColor: "#321F2B", accent: "#8D425F", font: "sans", footer: "Maple Studios" };
const product = { heading: "Aurora desk lamp", body: "Warm light that follows your day.", spec: "2700–5000 K · USB-C · 3-year warranty", button: "See the range" };
const bleed = ["panel-left", "panel-right", "panel-corner", "panel-bottom", "band-top", "overlay-left", "overlay-right"], typographic = ["headline", "list", "stat", "compare", "testimonial", "cta"];
const sample = { headline: { heading: "Automation that keeps people in charge", body: "Five places a small team wins back its week." }, cta: { heading: "Start with one hand-off", body: "Write its steps down today.", button: "Send this to your team" }, list: { heading: "Four checks before you automate", body: "1. Write the steps down\n2) Remove what nobody needs\n- Give the process one owner\nMeasure it for two weeks" }, stat: { heading: "3 in 4", body: "small teams repeat the same hand-off every week." },
  compare: { heading: "Before and after one owner", body: "Before\nThree people chase the same update\n\nAfter\nOne person owns the hand-off" }, testimonial: { heading: "We stopped guessing who had the file.", body: "Operations lead, 12-person studio" } };
test("the layout list is data: twenty-one layouts, eight that fill the slide with an image, and the original six last in pickers", () => {
  assert.equal(layoutCatalog.length, 21); assert.equal(new Set(layoutCatalog.map(entry => entry.id)).size, 21);
  assert.deepEqual(layoutCatalog.slice(0, 6).map(entry => entry.id), ["cover", "split", "editorial", "quote", "steps", "closing"]);
  // The two newest come last, so the layouts that existed before keep their places in every list built from this one.
  assert.deepEqual(layoutCatalog.slice(19).map(entry => entry.id), ["collage", "keyword"]);
  assert.deepEqual(layoutCatalog.filter(entry => entry.kind === "full-bleed").map(entry => entry.id), [...bleed, "keyword"]);
  for (const entry of layoutCatalog) {
    assert.ok(entry.name && entry.description, entry.id);
    assert.deepEqual(entry.slots, bleed.includes(entry.id) ? ["heading", "body", "spec", "button"] : entry.id === "cta" ? ["heading", "body", "button"] : ["heading", "body"], entry.id);
    // Only the six original layouts draw the brand row, rule and footer.
    assert.equal(entry.chrome, layoutCatalog.indexOf(entry) < 6 ? "full" : "none", entry.id);
    // An image fills the slide on the seven panel layouts and on the closing keyword; the keyword has no spec line or button, so it is not one of the panel layouts.
    assert.equal(geometry.fillsSlide(entry.id), entry.media === "required", entry.id); assert.equal(entry.media === "required", entry.placement === "fills", entry.id);
    assert.equal(geometry.isBleedLayout(entry.id), bleed.includes(entry.id), entry.id);
  }
  // The collage cover takes its pictures from the deck: its own image is optional and is not what fills it.
  assert.deepEqual([layoutCatalog[19].media, layoutCatalog[19].placement, layoutCatalog[19].kind], ["optional", "collage", "typographic"]);
  // The editor's pickers read `carouselLayouts`, group by `kind` and mark layouts whose media is "required" as needing an image.
  // It lists the current layouts first, in the order a deck uses them, and the original six last under a kind of their own.
  assert.deepEqual(geometry.carouselLayouts.map(entry => entry.id), ["headline", "collage", "list", "stat", "compare", "testimonial", "cta", ...bleed, "keyword", "cover", "split", "editorial", "quote", "steps", "closing"]);
  assert.deepEqual(geometry.carouselLayouts.map(entry => entry.kind), [...Array(7).fill("typographic"), ...Array(8).fill("full-bleed"), ...Array(6).fill("original")]);
  for (const entry of geometry.carouselLayouts) { const { kind, ...rest } = entry, { kind: listed, ...same } = layoutCatalog.find(other => other.id === entry.id); assert.deepEqual(rest, same, entry.id); assert.equal(kind, layoutCatalog.indexOf(layoutCatalog.find(other => other.id === entry.id)) < 6 ? "original" : listed, entry.id); }
  assert.ok(layoutCatalog.every(entry => entry.kind !== "original"), "the catalog itself keeps the original layouts' kind");
  assert.deepEqual(layoutCatalog.filter(entry => entry.media === "none").map(entry => entry.id), typographic);
  assert.deepEqual(geometry.footerGeometry("cover"), { rule: { x: 72, y: 1248, width: 936, height: 2, size: 0 }, text: { x: 72, y: 1270, width: 790, height: 60, size: 24 }, right: 1008, baseline: 1295, countBaseline: 1310 });
  // Nothing newer than the original six has a footer, unless it is a typographic slide carrying an image, which is drawn the standard way.
  for (const layout of [...bleed, ...typographic, "collage", "keyword"]) { assert.equal(geometry.footerGeometry(layout), null); if (!typographic.includes(layout)) assert.equal(geometry.footerGeometry(layout, true), null, layout); }
  for (const layout of typographic) assert.deepEqual(geometry.footerGeometry(layout, true), geometry.footerGeometry("editorial"));
  for (const layout of bleed) assert.equal(geometry.footerGeometry(layout, true), null);
  // A typographic layout that carries an image draws as the standard boxed-image composition.
  for (const layout of typographic) assert.deepEqual(geometry.layoutGeometry(layout, true), geometry.layoutGeometry("editorial", true));
});
test("full-bleed geometry sets copy large, in order, inside the slide and on its panel", () => {
  for (const layout of bleed) {
    const plan = geometry.layoutGeometry(layout, true), parts = [plan.heading, plan.body, plan.spec, plan.button];
    assert.deepEqual(plan.media, { x: 0, y: 0, width: 1080, height: 1350, size: 0 }); assert.equal(plan.bleed, true);
    assert.deepEqual(geometry.layoutGeometry(layout, false), plan, "the same geometry with or without an image");
    // Display type: the name starts at 92px or more and never drops below 48px; the benefit starts at 50px or more.
    assert.ok(plan.heading.size >= 92 && plan.heading.min === 48 && plan.heading.leading < 1.1, layout); assert.ok(plan.body.size >= 50 && plan.body.min === 30, layout);
    assert.equal(parts[0].y, plan.flow.align === "bottom" ? parts[0].y : parts[0].y, layout);
    parts.forEach((part, i) => { if (i) assert.ok(parts[i - 1].y + parts[i - 1].height < part.y, `${layout}: part ${i} follows the one before`); });
    assert.ok(parts[0].y >= plan.flow.top && plan.button.y + plan.button.height <= plan.flow.bottom, `${layout}: tallest copy stays inside the flow area`);
    assert.ok(plan.flow.top >= 64 && plan.flow.bottom <= 1286, layout);
    for (const part of parts) assert.ok(part.x >= 64 && part.x + part.width <= 1016, layout);
    // Where the panel is a shape, every corner of every copy box at its tallest is on the panel, for every shape.
    for (const panelShape of [...geometry.panelShapes, undefined]) {
      const outline = geometry.panelPath({ layout, panelShape });
      assert.equal(!!outline, plan.panel === "side" || plan.panel === "corner", layout);
      if (!outline) continue;
      for (const part of parts) for (const [x, y] of [[part.x, part.y], [part.x + part.width, part.y], [part.x, part.y + part.height], [part.x + part.width, part.y + part.height]])
        assert.ok(geometry.pathContains(outline, x + (x > 540 ? -1 : 1) * 0 + (x === part.x ? 1 : -1), y + (y === part.y ? 1 : -1)), `${layout} ${panelShape}: ${x},${y} is on the panel`);
    }
  }
  // The arch leaves a window for the image with one large rounded corner; the sweep leaves the lower right.
  assert.equal(geometry.pathContains(geometry.sidePanelPath("left", "arch"), 800, 20), true); assert.equal(geometry.pathContains(geometry.sidePanelPath("left", "arch"), 800, 700), false);
  assert.equal(geometry.pathContains(geometry.sidePanelPath("left", "arch"), 580, 50), true, "inside the rounded corner");
  assert.equal(geometry.pathContains(geometry.cornerPanelPath(), 900, 900), false); assert.equal(geometry.pathContains(geometry.cornerPanelPath(), 200, 200), true);
});
test("readable copy keeps its new layout; overlong copy falls back, but never by dropping a spec line or button", () => {
  for (const layout of bleed) {
    assert.deepEqual(geometry.checkCarouselFit({ ...tokens, layout, assetId: "a", ...product }), { layout, valid: true, issues: [] });
    const long = { ...tokens, layout, assetId: "a", heading: "界".repeat(100), body: "界".repeat(280) };
    assert.equal(geometry.checkCarouselFit(long).layout, "editorial"); assert.equal(geometry.checkCarouselFit(long).valid, true);
    const kept = geometry.checkCarouselFit({ ...long, button: "Order" });
    assert.equal(kept.layout, layout); assert.equal(kept.valid, false); assert.match(kept.issues.join(" "), /Heading exceeds/);
    // A label of ordinary length fits every layout; the widest allowed label fits across the slide but not in a narrow column.
    assert.equal(geometry.checkCarouselFit({ ...tokens, layout, ...product, button: "Check availability" }).valid, true, layout);
    const wide = geometry.checkCarouselFit({ ...tokens, layout, ...product, button: "界".repeat(32) });
    if (geometry.layoutGeometry(layout, true).button.width < 900) assert.match(wide.issues.join(" "), /Button label is too long/); else assert.equal(wide.valid, true, layout);
    assert.match(geometry.checkCarouselFit({ ...tokens, layout, ...product, spec: "界".repeat(80), button: undefined }).issues.join(" "), /Spec line exceeds/);
    // A long footer no longer matters: full-bleed slides do not draw one.
    assert.equal(geometry.checkCarouselFit({ ...tokens, layout, ...product, footer: "界".repeat(60) }).valid, true, layout);
  }
  for (const layout of typographic) {
    assert.deepEqual(geometry.checkCarouselFit({ ...tokens, layout, ...sample[layout] }), { layout, valid: true, issues: [] });
    const long = geometry.checkCarouselFit({ ...tokens, layout, heading: "界".repeat(100), body: "界".repeat(280) });
    assert.equal(long.valid, true, layout);
    assert.equal(geometry.checkCarouselFit({ ...tokens, layout, heading: "Heading", body: "Line\n".repeat(80) }).valid, false);
  }
  assert.deepEqual(geometry.listItems("1. One\n2) Two\n- Three\n\n• Four\n5 things"), ["One", "Two", "Three", "Four", "5 things"]);
  assert.deepEqual(geometry.compareColumns("Before\nA\nB\n\nAfter\nC"), [{ label: "Before", text: "A\nB" }, { label: "After", text: "C" }]);
  assert.deepEqual(geometry.compareColumns("A\nB\nC"), [{ label: "A", text: "B" }, { label: "C", text: "" }]);
});
const isButton = call => call[0] === "path" && call[2].filter(step => step[0] === "A").length === 4;
test("a full-bleed slide is the image edge to edge, its panel or wash, and nothing but large copy and a button", async () => {
  stage();
  for (const layout of bleed) {
    const value = { ...tokens, layout, assetId: "asset", ...product }, drawn = await calls(value), plan = geometry.layoutGeometry(layout, true);
    assert.equal(JSON.stringify(drawn), JSON.stringify(await calls(value)), `${layout}: deterministic`);
    // The portrait image is scaled to cover 1080x1350 and cropped equally top and bottom.
    const image = drawn.find(call => call[0] === "image" && call.length === 9);
    assert.deepEqual(image.slice(5), [0, 0, 1080, 1350], layout); assert.equal(image[1], 0); assert.equal(image[3], 1024);
    assert.ok(Math.abs(image[4] - 1280) < 0.001 && Math.abs(image[2] - 128) < 0.001, `${layout}: 4:5 crop`);
    // No brand row, no rule, no footer, no page count: the logo is not even loaded.
    const text = drawn.filter(call => call[0] === "text");
    assert.equal(drawn.filter(call => call[0] === "image").length, 1, `${layout}: no logo`);
    assert.ok(!text.some(call => call[1] === "MAPLE STUDIOS" || call[1] === "Maple Studios" || /^\d+ \/ \d+$/.test(call[1]) || /^0\d$/.test(call[1])), layout);
    assert.ok(!drawn.some(call => call[0] === "rect" && (call[5] === 8 || call[5] === 2)), `${layout}: no rules`);
    // The name is display type in the heaviest cut; the benefit is bold in the accent colour; the spec line is regular.
    const heading = text.filter(call => call[4].startsWith("800")), body = text.filter(call => call[5] === "#8D425F"), spec = text.filter(call => call[4].startsWith("400"));
    assert.equal(heading.map(call => call[1]).join(" "), product.heading, layout); assert.ok(heading.every(call => call[5] === "#321F2B" && call[4].includes("Geist Sans") && size(call) >= 72), `${layout}: name at ${size(heading[0])}px`);
    assert.equal(body.map(call => call[1]).join(" "), product.body, layout); assert.ok(body.every(call => call[4].startsWith("700") && size(call) >= 40), layout);
    assert.equal(spec.map(call => call[1]).join(" "), product.spec, layout); assert.ok(spec.every(call => size(call) >= 26 && call[5] === "#321F2B"), layout);
    // No word of the name or the benefit is broken across lines.
    for (const call of [...heading, ...body]) for (const word of call[1].split(" ")) assert.ok(`${product.heading} ${product.body}`.split(" ").includes(word), `${layout}: “${word}” is a whole word`);
    // The button is a rounded block in the accent colour with its label and an arrow.
    const block = drawn.find(isButton), label = text.find(call => call[1] === product.button), arrow = drawn.find(call => call[0] === "stroke" && call[3].length === 5);
    assert.equal(block[1], "#8D425F"); assert.equal(label[5], "#F5E8EC"); assert.equal(label[7], "middle"); assert.equal(arrow[1], "#F5E8EC"); assert.equal(arrow[2], 3);
    assert.ok(arrow[3][0][1] > label[2] && arrow[3][1][1] <= block[2][1][1] + 12, `${layout}: the arrow follows the label inside the button`);
    const order = [heading[0][3], body[0][3], spec[0][3], block[2][0][2]];
    assert.deepEqual([...order].sort((a, b) => a - b), order, `${layout}: name, benefit, spec, button`);
    assert.ok(order[0] >= plan.flow.top && block[2][0][2] + 68 <= plan.flow.bottom + 1, layout);
    for (const call of text) assert.ok(call[2] >= plan.heading.x && call[2] <= plan.heading.x + plan.heading.width, `${layout}: ${call[1]}`);
    // The image is drawn first, then the panel or wash, then the copy.
    const first = drawn.indexOf(heading[0]), panel = drawn.findIndex(call => call[0] === "path" && !isButton(call));
    assert.ok(drawn.indexOf(image) < first, layout);
    if (plan.panel === "side" || plan.panel === "corner") {
      assert.equal(drawn[panel][1], "#F5E8EC"); assert.deepEqual(drawn[panel][2], geometry.panelPath({ layout }));
      assert.ok(drawn.indexOf(image) < panel && panel < first);
    } else if (plan.panel === "bottom") {
      const fade = drawn.find(call => call[0] === "rect" && typeof call[1] === "object"), solid = drawn.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[2] === 0 && call[3] > 0 && call[4] === 1080);
      assert.deepEqual(fade[1].stops, [[0, "#F5E8ECff"], [0.35, "#F5E8ECd1"], [1, "#F5E8EC00"]]); assert.deepEqual(fade[1].gradient, [0, fade[3] + fade[5], 0, fade[3]], "opaque at the bottom edge");
      assert.equal(fade[3] + fade[5], solid[3]); assert.equal(solid[3] + solid[5], 1350); assert.ok(solid[3] <= heading[0][3] - 50, "copy sits on the solid part");
    } else if (plan.panel === "band") {
      const band = drawn.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[3] === 0 && call[4] === 1080 && call[5] < 1350);
      assert.ok(band[5] >= block[2][0][2] + 68 + 60 && band[5] < 720, "the band is as tall as the copy needs");
    } else {
      // The wash: solid under most of the copy, then fading out before the middle of the slide. No panel outline is drawn.
      assert.equal(panel, -1, layout);
      const solid = drawn.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[4] === 440 && call[5] === 1350), fade = drawn.find(call => call[0] === "rect" && typeof call[1] === "object");
      assert.equal(solid[2], layout === "overlay-left" ? 0 : 640); assert.equal(fade[4], 360); assert.equal(fade[2], layout === "overlay-left" ? 440 : 280);
      assert.deepEqual(fade[1].gradient, layout === "overlay-left" ? [440, 0, 800, 0] : [640, 0, 280, 0], "opaque at the copy's side");
      assert.deepEqual(fade[1].stops.map(stop => stop[0]), [0, 0.3, 1]);
    }
  }
});
test("style choices on the slide change the panel outline, the accent treatment and the heading case", async () => {
  stage();
  const base = { ...tokens, layout: "panel-left", assetId: "asset", ...product };
  for (const shape of ["straight", "slant", "arch"]) assert.deepEqual((await calls({ ...base, panelShape: shape })).find(call => call[0] === "path" && !isButton(call))[2], geometry.sidePanelPath("left", shape));
  assert.deepEqual((await calls({ ...base, layout: "panel-right", panelShape: "arch" })).find(call => call[0] === "path" && !isButton(call))[2][3], ["L", 356, 44]);
  // "benefit": the line carries the accent and the button is outlined. "button": the reverse.
  const benefit = await calls({ ...base, accentStyle: "benefit" }), button = await calls({ ...base, accentStyle: "button" });
  assert.ok(benefit.some(call => call[0] === "stroke" && call[1] === "#8D425F" && call[2] === 3 && call[3].filter(step => step[0] === "A").length === 4)); assert.equal(benefit.find(call => call[1] === product.button)[5], "#321F2B");
  assert.ok(!benefit.some(isButton), "an outlined button is not filled");
  assert.equal(button.find(call => call[0] === "text" && call[1].startsWith("Warm light"))[5], "#321F2B"); assert.ok(button.some(call => isButton(call) && call[1] === "#8D425F"));
  // An accent too pale to read on the panel never carries text; the label on a filled button always reaches 4.5:1.
  const pale = await calls({ ...base, accent: "#F0D9E0" });
  assert.equal(pale.find(call => call[0] === "text" && call[1].startsWith("Warm light"))[5], "#321F2B"); assert.equal(pale.find(call => call[1] === product.button)[5], "#321F2B");
  for (const accent of ["#777777", "#00AA00", "#FFE08A", "#102030"]) assert.ok(contrastRatio(geometry.slideColors({ ...tokens, accent }).buttonText, accent) >= 4.5, accent);
  const upper = (await calls({ ...base, headingCase: "upper" })).filter(call => call[0] === "text").map(call => call[1]).join(" ");
  assert.ok(upper.includes("AURORA") && upper.includes("LAMP") && !upper.includes("Aurora"));
  // A serif style sets the name in Georgia bold, its heaviest cut.
  assert.ok((await calls({ ...base, font: "serif" })).filter(call => call[0] === "text").every(call => call[4].includes("Georgia") && !call[4].startsWith("800")));
  // A long word steps the name down until it fits on one line; it is never broken mid-word above the smallest size.
  const longWord = (await calls({ ...base, heading: "Extraordinary lamp" })).filter(call => call[0] === "text" && call[4].startsWith("800"));
  assert.deepEqual(longWord.map(call => call[1]), ["Extraordinary", "lamp"]); assert.ok(size(longWord[0]) < 104 && size(longWord[0]) >= 48);
  // Without an image the picture area is a field of the accent colour; without spec or button nothing is drawn for them.
  const bare = await calls({ ...tokens, layout: "panel-right", heading: product.heading, body: product.body });
  assert.deepEqual(bare[1], ["rect", "#8D425F", 0, 0, 1080, 1350]); assert.equal(bare.filter(call => call[0] === "image").length, 0);
  assert.ok(!bare.some(call => call[0] === "stroke" || isButton(call)));
  await assert.rejects(renderSlide({ ...base, assetId: "missing" }, 0, 2, undefined, async () => ({})), /unavailable/);
  await assert.rejects(renderSlide({ ...base, textColor: "#F5E8EC" }, 0, 2, {}, async () => ({ naturalWidth: 10, naturalHeight: 10 })), /contrast/);
  await assert.rejects(renderSlide({ ...base, button: "A label far too long for any button" }, 0, 2, {}, async () => ({ naturalWidth: 10, naturalHeight: 10 })), /Button label is too long/);
});
test("headline, list, big number, comparison, testimonial and closing call draw only large copy, centred as a block", async () => {
  stage();
  for (const layout of typographic) {
    const value = { ...tokens, layout, ...sample[layout] }, drawn = await calls(value), text = drawn.filter(call => call[0] === "text");
    assert.deepEqual(drawn, await calls(value), `${layout}: deterministic`);
    // No brand row, page count, footer rule or logo: these slides follow the full-bleed standard.
    assert.ok(!text.some(call => call[1] === "MAPLE STUDIOS" || /^\d+ \/ \d+$/.test(call[1])), layout); assert.equal(drawn.filter(call => call[0] === "image").length, 0, layout);
    assert.ok(!drawn.some(call => call[0] === "rect" && call[5] === 2), `${layout}: no footer rule`);
    assert.ok(text.every(call => call[2] >= 56 && call[2] <= 1016 && call[3] >= 96 && call[3] <= 1270), layout);
    for (const call of text.filter(call => call[7] === "top")) assert.ok(call[3] + size(call) <= 1254, `${layout}: ${call[1]}`);
    assert.ok(text.every(call => call[4].includes("Geist Sans")), layout);
    // The block is centred a little above the middle rather than hung from the top.
    assert.ok(Math.min(...text.filter(call => call[7] === "top").map(call => call[3])) > 150, layout);
  }
  const list = (await calls({ ...tokens, layout: "list", ...sample.list })).filter(call => call[0] === "text");
  const numerals = list.filter(call => /^0\d$/.test(call[1]) && call[2] === 64 && call[7] === "top");
  assert.deepEqual(numerals.map(call => call[1]), ["01", "02", "03", "04"]); assert.ok(numerals.every(call => call[5] === "#8D425F" && call[4].startsWith("800")));
  // Typed markers are removed, and each item starts on its numeral's line.
  for (const [n, first] of ["Write the steps down", "Remove what nobody needs", "Give the process one owner", "Measure it for two weeks"].entries()) assert.deepEqual(list.find(call => call[1] === first).slice(2, 4), [192, numerals[n][3]]);
  assert.ok(list.filter(call => call[4].startsWith("800") && !/^0\d$/.test(call[1])).every(call => size(call) >= 72), "the list heading is display type");
  const stat = (await calls({ ...tokens, layout: "stat", ...sample.stat })).filter(call => call[0] === "text");
  const figure = stat.find(call => call[1] === "3 in 4");
  // The figure is as large as fits on one line (the stand-in metrics here are wider than the real face).
  assert.ok(size(figure) >= 240 && size(figure) <= 280); assert.equal(figure[5], "#8D425F"); assert.ok(figure[4].startsWith("800")); assert.ok(stat.find(call => call[1].startsWith("small teams"))[3] > figure[3] + 300);
  const compare = await calls({ ...tokens, layout: "compare", ...sample.compare }), labels = compare.filter(call => call[0] === "text" && (call[1] === "Before" || call[1] === "After"));
  assert.deepEqual(labels.map(call => [call[2], call[5], call[4].slice(0, 3)]), [[64, "#8D425F", "700"], [576, "#8D425F", "700"]]); assert.equal(labels[0][3], labels[1][3]);
  const divider = compare.find(call => call[0] === "rect" && call[2] === 536 && call[4] === 8);
  assert.equal(divider[3], labels[0][3]); assert.ok(divider[5] > 100 && divider[5] < 640, "the divider is as tall as the taller column");
  const quote = (await calls({ ...tokens, layout: "testimonial", ...sample.testimonial })).filter(call => call[0] === "text");
  assert.equal(quote.find(call => call[1] === "\u201C")[5], "#8D425F"); assert.ok(quote.find(call => call[1] === sample.testimonial.body)[3] > quote.find(call => call[1].startsWith("We stopped"))[3]);
  assert.ok(quote.find(call => call[1].startsWith("We stopped"))[3] >= quote.find(call => call[1] === "\u201C")[3] + 150, "the quotation starts below the mark");
  // Copy too long for the layout at readable size uses the editorial layout, as the original layouts do.
  const long = await calls({ ...tokens, layout: "list", heading: "Fifteen short lines", body: Array.from({ length: 15 }, (_, i) => `Line ${i + 1}`).join("\n") });
  assert.ok(long.some(call => call[0] === "rect" && call[2] === 72 && call[3] === 170 && call[4] === 72) && !long.some(call => call[1] === "01") && long.some(call => call[1] === "MAPLE STUDIOS"));
});
test("the headline names the brand only when it opens the deck, and the closing call is centred with its button", async () => {
  stage();
  const headline = { ...tokens, layout: "headline", ...sample.headline, footer: "maplestudios.ai" };
  const opening = await calls(headline, undefined, 0, 7), inside = await calls(headline, undefined, 3, 7);
  const name = opening.filter(call => call[0] === "text" && call[4].startsWith("800"));
  assert.equal(name.map(call => call[1]).join(" "), sample.headline.heading); assert.ok(name.every(call => size(call) >= 100 && call[2] === 64 && call[5] === "#321F2B"), `headline at ${size(name[0])}px`);
  // A short accent bar sits above the headline and moves with it.
  const bar = opening.find(call => call[0] === "rect" && call[4] === 96 && call[5] === 10);
  assert.equal(bar[1], "#8D425F"); assert.equal(bar[3] + 10 + 36, name[0][3]);
  const brand = opening.find(call => call[1] === "maplestudios.ai");
  assert.deepEqual([brand[2], brand[3], brand[6], brand[7]], [64, 1270, "left", "alphabetic"]); assert.ok(brand[4].startsWith("700 30px"));
  assert.ok(!inside.some(call => call[1] === "maplestudios.ai"), "no brand line on a headline inside the deck");
  assert.equal(JSON.stringify(inside), JSON.stringify(opening.filter(call => call !== brand)));
  // A headline with no supporting line is a statement slide.
  assert.equal((await calls({ ...headline, body: "" }, undefined, 3, 7)).filter(call => call[0] === "text").length, name.length);
  const cta = { ...tokens, layout: "cta", ...sample.cta, footer: "maplestudios.ai" }, closing = await calls(cta, undefined, 6, 7), words = closing.filter(call => call[0] === "text");
  const label = words.find(call => call[1] === sample.cta.button), block = closing.find(isButton), arrow = closing.find(call => call[0] === "stroke" && call[3].length === 5);
  // Takeaway, line and brand are centred on the slide; the button block is centred with its label and arrow inside it.
  for (const call of words.filter(call => call !== label)) assert.deepEqual([call[2], call[6]], [540, "center"], call[1]);
  const left = block[2][0][1] - 12, right = Math.max(...block[2].filter(step => step[0] === "L").map(step => step[1]));
  assert.ok(Math.abs((left + right) / 2 - 540) <= 1, "the button is centred"); assert.equal(block[1], "#8D425F"); assert.ok(label[2] > left && arrow[3][1][1] < right);
  assert.ok(words.find(call => call[1] === "maplestudios.ai")[3] === 1270 && label[3] < 1180);
  const order = [words.find(call => call[4].startsWith("800"))[3], words.find(call => call[1].startsWith("Write its"))[3], block[2][0][2]];
  assert.deepEqual([...order].sort((a, b) => a - b), order, "takeaway, line, button");
  // Without a button the closing call is just its two lines; an overlong one is refused rather than dropped.
  assert.ok(!(await calls({ ...cta, button: undefined }, undefined, 6, 7)).some(isButton));
  assert.deepEqual(geometry.checkCarouselFit({ ...cta, heading: "界".repeat(100) }).layout, "cta"); assert.equal(geometry.checkCarouselFit({ ...cta, heading: "界".repeat(100) }).valid, false);
  assert.equal(geometry.checkCarouselFit({ ...cta, button: undefined, heading: "界".repeat(100) }).layout, "editorial");
  // A brand line too long for the slide sends the slide to the editorial layout, which has a footer that wraps.
  assert.equal(geometry.checkCarouselFit({ ...headline, footer: "界".repeat(60) }).layout, "editorial");
});

// ---- The collage cover and the closing keyword.
const cover = { ...tokens, id: "cover", layout: "collage", heading: "Small rooms that feel bigger", body: "Five changes that cost less than a weekend.", footer: "maplestudios.ai" };
const picture = (id, extra = {}) => ({ ...tokens, id, layout: "panel-left", heading: id, body: "", assetId: "asset-" + id, ...extra });
// Each asset loads as a frame of its own size, so a drawing call says which picture it drew.
const frames = { "asset-a": { naturalWidth: 1000, naturalHeight: 1000 }, "asset-b": { naturalWidth: 1200, naturalHeight: 800 }, "asset-c": { naturalWidth: 800, naturalHeight: 1200 }, "asset-d": { naturalWidth: 640, naturalHeight: 640 }, "asset-e": { naturalWidth: 900, naturalHeight: 900 }, "asset-own": { naturalWidth: 500, naturalHeight: 700 } };
const drawDeck = async (slides, index = 0, missing = []) => (await renderSlide(slides[index], index, slides.length, slides[index].assetId ? { id: slides[index].assetId } : undefined, async asset => frames[asset.id],
  { slides, asset: slide => slide.assetId && !missing.includes(slide.assetId) ? { id: slide.assetId } : undefined })).getContext().calls;
// Which assets a render loaded, in order.
const loadedFor = async (slides, index = 0) => { const loaded = []; await renderSlide(slides[index], index, slides.length, slides[index].assetId ? { id: slides[index].assetId } : undefined, async asset => { loaded.push(asset.id); return frames[asset.id]; }, { slides, asset: slide => slide.assetId ? { id: slide.assetId } : undefined }); return loaded; };
const tilesOf = result => result.filter(call => call[0] === "clip").map(call => call[1]);

test("a collage cover is made from the other slides' pictures, in deck order, and stores nothing", async () => {
  stage();
  const deck = [cover, picture("a"), picture("b"), { ...tokens, id: "text", layout: "list", heading: "No picture", body: "One\nTwo" }, picture("c"), picture("d"), picture("e")];
  assert.deepEqual(geometry.collageSources(deck, 0), [{ slide: 1, assetId: "asset-a" }, { slide: 2, assetId: "asset-b" }, { slide: 4, assetId: "asset-c" }, { slide: 5, assetId: "asset-d" }]);
  const result = await drawDeck(deck), images = result.filter(call => call[0] === "image");
  // Four tiles, four pictures, each clipped to its tile and scaled to cover it.
  assert.equal(images.length, 4); assert.equal(tilesOf(result).length, 4);
  const expected = geometry.collageTiles(4, images[0][8] + images[2][8] + 16, undefined);
  assert.deepEqual(images.map(call => call.slice(5)), expected.map(tile => [tile.x, tile.y, tile.width, tile.height]));
  // Two staggered columns: no two tiles in a row share a height, and the gaps are the same everywhere.
  assert.deepEqual(expected.map(tile => tile.width), [484, 484, 484, 484]); assert.notEqual(expected[0].height, expected[1].height); assert.equal(expected[1].height, 250); assert.equal(expected[2].height, 250);
  assert.equal(expected[1].x - expected[0].x - expected[0].width, 16); assert.equal(expected[2].y - expected[0].y - expected[0].height, 16); assert.equal(expected[3].y - expected[1].y - expected[1].height, 16);
  assert.ok(expected.every(tile => tile.x >= 48 && tile.x + tile.width <= 1032 && tile.y >= 48));
  // Each picture is cropped from its centre to its tile's shape, never stretched.
  for (const call of images) assert.ok(Math.abs(call[3] / call[4] - call[7] / call[8]) < 1e-9);
  assert.deepEqual(images.map(call => Math.round(Math.max(call[3], call[4]))), [1000, 800, 800, 640].map((side, n) => Math.round(Math.max(expected[n].width, expected[n].height) / Math.max(expected[n].width / [1000, 1200, 800, 640][n], expected[n].height / [1000, 800, 1200, 640][n]))));
  // Under every picture the tile is the accent colour, and the picture is drawn inside save / clip / restore.
  const at = result.indexOf(images[0]);
  assert.deepEqual([result[at - 3][0], result[at - 3][1], result[at - 2][0], result[at - 1][0], result[at + 1][0]], ["path", "#8D425F", "save", "clip", "restore"]);
  // The copy sits under the pictures: headline in display weight, one line in regular, and the brand line because it opens the deck.
  const words = result.filter(call => call[0] === "text"), name = words.filter(call => call[4].startsWith("800"));
  assert.equal(name.map(call => call[1]).join(" "), cover.heading); assert.ok(name.every(call => call[2] === 64 && call[5] === "#321F2B" && size(call) <= 92 && size(call) >= 48));
  assert.ok(name[0][3] >= expected[2].y + expected[2].height + 48, "copy starts 48px below the pictures");
  assert.deepEqual(words.at(-1).slice(1, 4), ["maplestudios.ai", 64, 1270]);
  assert.ok(words.filter(call => call[4].startsWith("400")).every(call => call[3] + size(call) * 1.25 <= 1181));
  // Nothing about the collage is on the slide itself.
  assert.deepEqual(Object.keys(cover).sort(), Object.keys({ ...tokens, layout: 1, heading: 1, body: 1 }).sort());
});
test("the collage follows the deck: reorder, replace or remove a picture and the cover changes with it", async () => {
  stage();
  const deck = [cover, picture("a"), picture("b"), picture("c")], sizes = async slides => (await drawDeck(slides)).filter(call => call[0] === "image").map(call => [call[3], call[4], call[7], call[8]].join());
  const first = await sizes(deck);
  assert.equal(first.length, 3);
  assert.notDeepEqual(await sizes([cover, picture("c"), picture("b"), picture("a")]), first, "reordered");
  assert.notDeepEqual(await sizes([cover, picture("a"), picture("b", { assetId: "asset-e" }), picture("c")]), first, "replaced");
  assert.equal((await sizes([cover, picture("a"), picture("b")])).length, 2, "removed");
  // An image used on two slides appears once, and a video is never a tile.
  assert.equal((await sizes([cover, picture("a"), picture("b"), picture("x", { assetId: "asset-a" }), picture("v", { type: "video", assetId: "asset-c" })])).length, 2);
  // The arrangement by count: one lead picture beside one, or beside two stacked.
  const two = geometry.collageTiles(2, 700), three = geometry.collageTiles(3, 700);
  assert.deepEqual(two.map(tile => [tile.x, tile.width, tile.height]), [[48, 572, 700], [636, 396, 700]]);
  assert.deepEqual(three.map(tile => [tile.x, tile.y, tile.width, tile.height]), [[48, 48, 572, 700], [636, 48, 396, 342], [636, 406, 396, 342]]);
  // The style's panel shape carries through: 12px corners for straight and slanted panels, 36px for curved ones, and one large corner for the arch.
  assert.deepEqual(geometry.collageTiles(3, 700, "straight").map(tile => tile.radii), Array(3).fill([12, 12, 12, 12])); assert.deepEqual(geometry.collageTiles(2, 700, "slant")[0].radii, [12, 12, 12, 12]);
  assert.deepEqual(geometry.collageTiles(2, 700, "curve")[1].radii, [36, 36, 36, 36]); assert.deepEqual(geometry.collageTiles(4, 700, "arch").map(tile => tile.radii[0]), [152, 36, 36, 36]);
  const arch = tilesOf(await drawDeck([{ ...cover, panelShape: "arch" }, picture("a"), picture("b")]))[0];
  assert.deepEqual(arch[0], ["M", 48 + 152, 48]); assert.deepEqual(arch.at(-2).slice(5), [200, 48]);
});
test("with fewer than two other pictures the cover shows its own image, or is a plain opening headline, and says so", async () => {
  stage();
  const text = { ...tokens, id: "t", layout: "list", heading: "Steps", body: "One\nTwo" };
  // No pictures at all: exactly the headline layout.
  const plain = await drawDeck([cover, text, text]), headline = await drawDeck([{ ...cover, layout: "headline" }, text, text]);
  assert.deepEqual(plain, headline); assert.ok(!plain.some(call => call[0] === "image" || call[0] === "clip"));
  // One other picture is not a collage either.
  assert.deepEqual(await drawDeck([cover, picture("a"), text]), headline);
  // Its own image fills the picture area as one tile; the copy stays where a collage would put it.
  const own = await drawDeck([{ ...cover, assetId: "asset-own" }, picture("a"), text]), collage = await drawDeck([cover, picture("a"), picture("b")]);
  assert.equal(own.filter(call => call[0] === "image").length, 1); assert.deepEqual(await loadedFor([{ ...cover, assetId: "asset-own" }, picture("a"), text]), ["asset-own"]);
  assert.deepEqual(own.filter(call => call[0] === "text"), collage.filter(call => call[0] === "text"));
  assert.equal(own.find(call => call[0] === "image")[7], 984);
  // With two other pictures the cover's own image is not drawn.
  assert.deepEqual(await loadedFor([{ ...cover, assetId: "asset-own" }, picture("a"), picture("b")]), ["asset-a", "asset-b"]);
  // Without the deck a renderer has nothing to draw from, so the cover is the headline; the editor has to pass it.
  assert.deepEqual((await renderSlide(cover, 0, 3, undefined, async () => frames["asset-a"])).getContext().calls, headline);
  // The note an editor can show, in each state.
  assert.match(geometry.collageState([cover, picture("a"), picture("b")], 0).note, /^This cover is made from the pictures on slides 2 and 3\. It follows the deck/);
  assert.match(geometry.collageState([{ ...cover, assetId: "asset-own" }, picture("a"), picture("b"), picture("c"), picture("d"), picture("e"), picture("v", { type: "video" })], 0).note, /slides 2, 3, 4 and 5\..*Only the first 4 pictures are used\. Videos are left out\. This slide's own image is not shown/);
  assert.deepEqual(geometry.collageState([cover, picture("a"), text], 0), { mode: "plain", sources: [{ slide: 1, assetId: "asset-a" }], note: "A collage cover is made from the pictures on the deck's other slides and needs at least two. Until then it is drawn as a plain opening headline." });
  assert.deepEqual([geometry.collageState([{ ...cover, assetId: "asset-own" }, text], 0).mode, geometry.collageState([{ ...cover, assetId: "asset-own" }, text], 0).note.slice(-43)], ["single", "Until then it shows this slide's own image."]);
  // A picture that cannot be loaded stops the export with the slide named, as a missing image of the slide's own does.
  await assert.rejects(drawDeck([cover, picture("a"), picture("b")], 0, ["asset-b"]), /The picture on slide 3 is unavailable for the cover collage/);
  await assert.rejects(renderSlide({ ...cover, assetId: "asset-own" }, 0, 2, undefined, async () => frames["asset-own"], { slides: [{ ...cover, assetId: "asset-own" }, text], asset: () => undefined }), /The slide's media is unavailable/);
});
test("the collage cover keeps its text as real text with the field each row came from, and fits like any other layout", () => {
  const measure = { wrap: (value, width, fontSize) => { const room = Math.max(1, Math.floor(width / (fontSize * 0.56))), out = []; for (const paragraph of value.split("\n")) { let line = ""; for (const word of paragraph.split(/\s+/).filter(Boolean)) { if (line && (line + " " + word).length > room) { out.push(line); line = word; } else line = line ? line + " " + word : word; } out.push(line); } return out; }, width: (value, fontSize) => value.length * fontSize * 0.56 };
  const deck = [cover, picture("a"), picture("b")], composed = geometry.composeSlide(cover, 0, 3, false, measure, deck);
  assert.equal(composed.layout, "collage");
  assert.deepEqual(composed.ops.filter(op => op.op === "text").map(op => [op.role, op.part]), [["heading", 0], ["heading", 0], ["body", 0], ["body", 0], ["footer", 0]]);
  assert.deepEqual(composed.ops.filter(op => op.op === "tile").map(op => [op.slide, op.color, op.commands.length]), [[1, "#8D425F", 10], [2, "#8D425F", 10]]);
  // Inside a deck (not first) it has no brand line; as a plain headline its rows still say which field they are.
  assert.ok(!geometry.composeSlide(cover, 2, 3, false, measure, [picture("a"), picture("b"), cover]).ops.some(op => op.role === "footer"));
  assert.deepEqual(geometry.composeSlide(cover, 0, 3, false, measure, [cover]).ops.filter(op => op.op === "text").map(op => op.role).filter((role, n, all) => all.indexOf(role) === n), ["heading", "body", "footer"]);
  // Fit: the copy boxes are the same whatever the deck holds; overlong copy falls back to the editorial layout for free.
  assert.deepEqual(geometry.layoutGeometry("collage", true), geometry.layoutGeometry("collage", false));
  assert.deepEqual(geometry.checkCarouselFit(cover), { layout: "collage", valid: true, issues: [] });
  assert.equal(geometry.checkCarouselFit({ ...cover, heading: "界".repeat(100), body: "界".repeat(280) }).layout, "editorial");
  const plan = geometry.layoutGeometry("collage", false);
  assert.deepEqual([plan.heading.x, plan.heading.width, plan.heading.size, plan.heading.min, plan.body.width, plan.body.size, plan.body.min, plan.flow.bottom, plan.poster.brand], [64, 952, 92, 48, 900, 44, 28, 1180, "first"]);
  assert.equal(plan.body.y + plan.body.height, 1180); assert.equal(plan.heading.y + plan.heading.height + plan.flow.gaps.body, plan.body.y);
  // Even with the tallest copy (three lines of headline and three of supporting text) the pictures keep more than 580px.
  assert.ok(plan.flow.top - 48 - 48 >= 580);
  // A supporting line of ordinary length stays on the cover instead of sending it to the editorial layout.
  assert.equal(geometry.checkCarouselFit({ ...cover, heading: "Seven small changes that make a rented flat feel like yours", body: "None of them needs a drill, a landlord's permission or more than one free afternoon." }).layout, "collage");
});
test("the closing keyword sets one word in a very large pill over the image, with one line and the brand beneath", async () => {
  stage();
  const closing = { ...tokens, layout: "keyword", heading: "GUIDE", body: "Comment the word and we will send the checklist.", footer: "maplestudios.ai", assetId: "asset" };
  const result = await calls(closing, undefined, 5, 6), words = result.filter(call => call[0] === "text");
  // The image covers the slide; nothing but the pill, the line and the brand is drawn on it.
  assert.deepEqual(result.find(call => call[0] === "image").slice(5), [0, 0, 1080, 1350]);
  const pill = result.find(call => call[0] === "path" && call[2].some(step => step[0] === "A")), keyword = words.find(call => call[1] === "GUIDE");
  assert.equal(pill[1], "#8D425F"); assert.ok(keyword[4].startsWith("800 164px")); assert.deepEqual([keyword[2], keyword[6], keyword[7]], [540, "center", "middle"]);
  // The pill is 240px tall, fully rounded, centred, and 84px wider than the word on each side.
  const xs = pill[2].filter(step => step[0] === "L").map(step => step[1]), ys = pill[2].filter(step => step[0] === "L").map(step => step[2]);
  assert.equal(Math.max(...ys) - Math.min(...ys), 240); assert.equal(pill[2].find(step => step[0] === "A")[3], 120); assert.equal(keyword[3], Math.min(...ys) + 120);
  const width = Math.ceil(5 * 164 * 0.62); assert.equal(Math.max(...xs) - Math.min(...xs), width + 168); assert.ok(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 - 540) <= 1);
  // The label keeps 4.5:1 on the accent.
  assert.ok(contrastRatio(keyword[5], "#8D425F") >= 4.5);
  // Beneath it: one bold line, centred, on the background colour, which is solid from just above it and fades up behind the pill.
  const line = words.filter(call => call[4].startsWith("700 48px")), solid = result.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[5] > 100 && call[3] > 0);
  assert.equal(line.map(call => call[1]).join(" "), closing.body); assert.ok(line.every(call => call[2] === 540 && call[6] === "center" && call[5] === "#321F2B"));
  assert.equal(solid[3], line[0][3] - 36); assert.equal(solid[3] + solid[5], 1350); assert.ok(Math.min(...ys) < solid[3] && Math.min(...ys) > solid[3] - 300, "the pill sits in the fade");
  assert.ok(line.at(-1)[3] + 48 * 1.12 <= 1181); assert.deepEqual(words.at(-1).slice(1, 4), ["maplestudios.ai", 540, 1270]);
  // A longer keyword steps down to stay on one line.
  const long = (await calls({ ...closing, heading: "CHECKLIST" }, undefined, 5, 6)).filter(call => call[0] === "text")[0];
  assert.ok(size(long) < 164 && size(long) >= 72 && long[1] === "CHECKLIST");
  // The fit check treats the pill as one line, so a keyword that would need two never reaches the drawing code as a keyword:
  // it is moved to the editorial layout when it is checked, and every renderer draws the same thing.
  for (const [heading, headingCase] of [["CHECKLIST TEMPLATES", "upper"], ["Checklist templates", "upper"], ["NEWSLETTER"], ["界".repeat(11)], ["界".repeat(18)], ["界".repeat(40)], ["TWO\nLINES"]]) {
    const value = { ...closing, heading, ...(headingCase ? { headingCase } : {}) };
    assert.deepEqual(geometry.checkCarouselFit(value), { layout: "editorial", valid: true, issues: [] }, heading);
    assert.equal(JSON.stringify(await calls(value, undefined, 5, 6)), JSON.stringify(await calls({ ...value, layout: "editorial" }, undefined, 5, 6)), heading);
  }
  // Everything the check passes, the drawing code can set on one line, even in glyphs a full em wide.
  const wide = { wrap: () => { throw new Error("a keyword is never wrapped"); }, width: (value, fontSize) => Array.from(value).length * fontSize };
  for (const heading of ["GUIDE", "CHECKLIST", "SEND IT", "WWWWWWWWW", "界".repeat(9)]) {
    assert.equal(geometry.checkCarouselFit({ ...closing, heading }).layout, "keyword", heading);
    const word = geometry.composeSlide({ ...closing, heading, body: "" }, 5, 6, true, wide).ops.find(op => op.role === "heading");
    assert.ok(word.text === heading && word.size >= 72, heading);
  }
  // Called directly with a keyword the check would not pass, the drawing code still refuses it rather than break it.
  assert.throws(() => geometry.composeSlide({ ...closing, heading: "W".repeat(12), body: "" }, 5, 6, true, wide), /The keyword is too long for its pill/);
  // Without an image, or where the accent is kept for text, the pill is the background colour inside an accent ring.
  for (const value of [{ ...closing, assetId: undefined }, { ...closing, accentStyle: "benefit" }]) {
    const quiet = await calls(value, undefined, 5, 6), body = quiet.find(call => call[0] === "path" && call[2].some(step => step[0] === "A")), ring = quiet.find(call => call[0] === "stroke" && call[3].some(step => step[0] === "A"));
    assert.equal(body[1], "#F5E8EC"); assert.equal(ring[1], "#8D425F"); assert.equal(quiet.find(call => call[1] === "GUIDE")[5], "#321F2B");
  }
  // Capacity and geometry for the generator: one line, about six characters at full size.
  const plan = geometry.layoutGeometry("keyword", true);
  assert.deepEqual([plan.heading.width, plan.heading.height, plan.heading.size, plan.heading.min, plan.poster.brand, plan.centre], [784, 164, 164, 72, "always", true]); assert.deepEqual(geometry.layoutGeometry("keyword", false), plan);
});

// ---- Soft panels.
test("a soft panel adds one gradient over each panel and changes nothing else; flat slides draw what they drew", async () => {
  stage();
  const isShade = tone => call => (call[0] === "rect" || call[0] === "path") && typeof call[1] === "object" && call[1].stops.every(stop => stop[1].startsWith(tone));
  const cases = [["headline", sample.headline, undefined], ["list", sample.list, undefined], ["cta", sample.cta, undefined], ["panel-left", product, "asset"], ["panel-corner", product, "asset"], ["panel-bottom", product, "asset"], ["band-top", product, "asset"], ["keyword", { heading: "SAVE", body: "Keep this." }, "asset"]];
  for (const [layout, copy, assetId] of cases) {
    const flat = { ...tokens, layout, ...copy, assetId }, soft = { ...flat, surface: "soft" }, tone = geometry.panelShade(soft);
    assert.equal(tone, "#E6D1D8", layout); assert.equal(geometry.panelShade(flat), null);
    const before = await calls(flat), after = await calls(soft), added = after.filter(isShade(tone));
    assert.equal(added.length, 1, `${layout}: one gradient`);
    assert.equal(JSON.stringify(after.filter(call => !added.includes(call))), JSON.stringify(before), `${layout}: nothing else changes`);
    // The tone is opaque at the bottom of the panel and gone at its top.
    const [shade] = added, gradient = shade[1];
    assert.deepEqual(gradient.stops, [[0, tone + "ff"], [1, tone + "00"]], layout);
    assert.ok(gradient.gradient[1] > gradient.gradient[3], `${layout}: runs upward`); assert.equal(gradient.gradient[0], gradient.gradient[2]);
    // It is drawn straight after the panel it softens, before any copy.
    assert.ok(after.indexOf(shade) < after.findIndex(call => call[0] === "text"), layout);
    if (shade[0] === "path") { const panel = after[after.indexOf(shade) - 1]; assert.deepEqual([panel[0], panel[1]], ["path", "#F5E8EC"]); assert.deepEqual(shade[2], panel[2], `${layout}: the gradient follows the panel's outline`); assert.deepEqual(gradient.gradient, [0, 1350, 0, 0]); }
    else { const panel = after[after.indexOf(shade) - 1]; assert.equal(panel[1], "#F5E8EC", layout); if (panel.length === 6) assert.deepEqual(shade.slice(2), panel.slice(2), `${layout}: the gradient covers the panel`); assert.deepEqual(gradient.gradient, [0, shade[3] + shade[5], 0, shade[3]]); }
  }
  // A wash over a picture is not a panel, and a collage cover is softened across its whole background.
  for (const layout of ["overlay-left", "overlay-right"]) assert.equal(JSON.stringify(await calls({ ...tokens, layout, ...product, assetId: "asset", surface: "soft" })), JSON.stringify(await calls({ ...tokens, layout, ...product, assetId: "asset" })));
  const deck = [{ ...cover, surface: "soft" }, picture("a"), picture("b")], soft = await drawDeck(deck), tone = geometry.panelShade(deck[0]);
  assert.deepEqual(soft.filter(isShade(tone)).map(call => call.slice(2)), [[0, 0, 1080, 1350]]); assert.ok(soft.findIndex(isShade(tone)) < soft.findIndex(call => call[0] === "clip"));
  // The original layouts have no such choice: the field is carried and ignored.
  assert.equal(JSON.stringify(await calls({ ...tokens, layout: "cover", heading: "A", body: "B", surface: "soft" })), JSON.stringify(await calls({ ...tokens, layout: "cover", heading: "A", body: "B" })));
});
test("the soft tone never makes a slide's text harder to read than the rules allow", () => {
  const tone = (background, textColor, accent, accentStyle) => geometry.panelShade({ background, textColor, accent, accentStyle, surface: "soft" });
  // A little of the accent where that keeps every colour readable.
  assert.equal(tone("#F5E8EC", "#321F2B", "#8D425F", "both"), "#E6D1D8"); assert.equal(tone("#0D0B1E", "#F2F0FF", "#3DF2C4", "both"), "#142B35"); assert.equal(tone("#FFFFFF", "#14213D", "#1F5FBF", "button"), "#E0E9F6");
  // Where the accent carries text and is only just readable on the panel, tinting toward it would cost that; the panel moves away from the text colour instead.
  assert.equal(tone("#F7F4EF", "#1B1B1F", "#C2410C", "both"), "#FBF9F6"); assert.ok(contrastRatio("#C2410C", "#FBF9F6") >= 4.5 && contrastRatio("#C2410C", "#E0C9BD") < 4.5);
  // That holds whichever accent treatment the style chose, because a comparison's column labels are set in the accent either way.
  assert.equal(tone("#F7F4EF", "#1B1B1F", "#C2410C", "button"), "#FBF9F6");
  // Every tone keeps copy at 4.5:1 and accent-coloured copy and display type at their thresholds; all thirteen built-in palettes get one.
  const palettes = [["#F5E8EC", "#321F2B", "#8D425F", "both"], ["#FFF3D3", "#321F2B", "#741A14", "button"], ["#200906", "#FFF3D3", "#D6847E", "both"], ["#FAF8F5", "#231F20", "#741A14", "benefit"], ["#1B2CC1", "#FFFFFF", "#FFD84D", "both"], ["#FDF1EC", "#3B2F3A", "#A84864", "benefit"], ["#0D0B1E", "#F2F0FF", "#3DF2C4", "both"],
    ["#F4EBDD", "#2E2A25", "#A63D25", "button"], ["#FFFFFF", "#14213D", "#1F5FBF", "button"], ["#EEF1E6", "#23301F", "#3F6B3A", "benefit"], ["#0B2545", "#EAF2FB", "#7FD1FF", "benefit"], ["#14110F", "#F3EDE2", "#C9A45C", "benefit"], ["#F7F4EF", "#1B1B1F", "#C2410C", "both"]];
  for (const [background, textColor, accent, accentStyle] of palettes) {
    const slide = { background, textColor, accent, accentStyle, surface: "soft" }, deep = geometry.panelShade(slide), colors = geometry.slideColors(slide);
    assert.ok(deep && deep !== background, background); assert.ok(contrastRatio(textColor, deep) >= 4.5, background);
    if (colors.benefit === accent || colors.label === accent) assert.ok(contrastRatio(accent, deep) >= 4.5, `${background}: accent copy`);
    if (colors.display === accent) assert.ok(contrastRatio(accent, deep) >= 3, `${background}: display type`);
  }
  // Text that is only just readable on a white panel leaves no room either way: the panel stays flat rather than lose contrast.
  assert.equal(tone("#FFFFFF", "#767676", "#767676", "both"), null);
  assert.equal(geometry.panelShade({ background: "#FFFFFF", textColor: "#111111", accent: "#1F5FBF" }), null);
});

// ---- The rich finish.
const ruler = { wrap: (text, width, size) => { const out = []; let line = ""; for (const word of text.split(/\s+/)) { const next = line ? `${line} ${word}` : word; if (next.length * size * 0.56 > width && line) { out.push(line); line = word; } else line = next; } return [...out, line]; }, width: (text, size) => text.length * size * 0.56 };
const compose = (slide, index = 1, total = 4, deck) => geometry.composeSlide(slide, index, total, !!slide.assetId, ruler, deck).ops;
const palettes = [["#F5E8EC", "#321F2B", "#8D425F"], ["#FFF3D3", "#321F2B", "#741A14"], ["#200906", "#FFF3D3", "#D6847E"], ["#1B2CC1", "#FFFFFF", "#FFD84D"], ["#FDF1EC", "#3B2F3A", "#A84864"], ["#0D0B1E", "#F2F0FF", "#3DF2C4"], ["#F4EBDD", "#2E2A25", "#A63D25"], ["#EEF1E6", "#23301F", "#3F6B3A"], ["#0B2545", "#EAF2FB", "#7FD1FF"], ["#14110F", "#F3EDE2", "#C9A45C"], ["#F7F4EF", "#1B1B1F", "#C2410C"]];
test("on a rich picture slide the picture melts into the colour, with no hard panel, and the copy clears the progress bars", () => {
  const rich = { ...tokens, ...product, assetId: "asset", surface: "rich" };
  for (const layout of ["panel-left", "panel-right", "panel-corner", "panel-bottom", "band-top", "overlay-left", "overlay-right"]) {
    const ops = compose({ ...rich, layout }), fade = ops.find(op => (op.op === "fade" || op.op === "glow") && op.color === rich.background);
    assert.ok(!ops.some(op => op.op === "path"), `${layout}: no outline`); assert.ok(fade, `${layout}: fades`); assert.equal(fade.stops.at(-1)[1], 0, layout); assert.equal(fade.stops[0][1], 1, layout);
    const bars = ops.filter(op => op.op === "shape"); assert.equal(bars.length, 4, `${layout}: one bar a slide`); assert.deepEqual(bars.map(op => op.opacity === 1), [false, true, false, false]);
    const top = Math.min(...ops.filter(op => op.op === "text").map(op => op.y)); assert.ok(top > 70, `${layout}: copy starts at ${top}`);
    assert.ok(Math.max(...ops.filter(op => op.op === "text").map(op => op.y + op.size)) < 1290, layout);
    const words = list => list.filter(op => op.op === "text").map(op => op.text).join(" "); assert.equal(words(ops), words(compose({ ...rich, surface: undefined, layout })), `${layout}: the same words`);
  }
});
test("text stays readable on every layer of a rich slide, in each built-in palette and its deep version", () => {
  const mix = (a, b, share) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - share) + parseInt(b.slice(i, i + 2), 16) * share).toString(16).padStart(2, "0")).join("");
  for (const [background, textColor, accent] of [...palettes, ["#A84864", "#FFFFFF", "#321F2B"]]) for (const look of [{ background, textColor, accent }, geometry.deepTone({ background, textColor, accent })]) {
    const slide = { ...look, surface: "rich", layout: "stat", heading: "3 in 4", body: "What it measures." }, deck = [{ type: "image", assetId: "a" }, slide];
    for (const others of [deck, [{}, slide]]) {
      const behind = geometry.richBackdrop(slide, others, 1), level = geometry.richLevel(slide, !!behind), R = geometry.RICH;
      const cover = 1 - (1 - R.shade * level) * (1 - R.glow * level) * (1 - R.disc * level);
      for (const base of behind ? ["#FFFFFF", "#000000"].map(tone => mix(look.background, tone, R.backdrop)) : [look.background]) for (const tone of [base, mix(base, look.accent, cover)]) {
        assert.ok(geometry.contrastRatio(look.textColor, tone) >= 4.45, `${look.background} text`);
        for (const op of compose(slide, 1, 2, others)) if (op.op === "text") assert.ok(geometry.contrastRatio(op.color, tone) >= (op.role === "heading" ? 2.95 : 4.45), `${look.background} ${op.role}`);
      }
    }
  }
});
test("the deep version of a light palette is dark with the light colour as text; a dark palette is left alone", () => {
  const deep = geometry.deepTone({ background: "#FFF3D3", textColor: "#321F2B", accent: "#741A14" });
  assert.equal(deep.textColor, "#FFF3D3"); assert.ok(geometry.contrastRatio(deep.background, deep.textColor) >= 12); assert.ok(geometry.contrastRatio(deep.accent, deep.background) >= 5.5);
  const dark = { background: "#200906", textColor: "#FFF3D3", accent: "#D6847E" }; assert.deepEqual(geometry.deepTone(dark), dark); assert.deepEqual(geometry.deepTone(deep), deep);
});
test("a rich slide of text borrows each of the deck's still pictures once, and is drawn without one it cannot read", async () => {
  const words = { ...tokens, layout: "headline", heading: "A", body: "B", surface: "rich", type: "image" };
  const shot = { ...words, layout: "panel-bottom" }, deck = [{ ...shot, assetId: "p1" }, words, { ...shot, assetId: "p2" }, words, words, { ...shot, assetId: "v", type: "video" }];
  assert.deepEqual(deck.map((slide, i) => geometry.richBackdrop(slide, deck, i)?.assetId ?? null), [null, "p1", null, "p2", null, null]);
  assert.equal(geometry.richBackdrop({ ...words, surface: "soft" }, deck, 1), null);
  const ops = compose(words, 1, 6, deck); assert.equal(ops.filter(op => op.op === "tile").length, 1); assert.ok(ops.findIndex(op => op.op === "tile") < ops.findIndex(op => op.op === "text"));
  // Flat and soft slides have none of the new pieces.
  for (const surface of [undefined, "soft"]) assert.ok(!compose({ ...words, surface }, 1, 6, deck).some(op => ["glow", "shape", "tile"].includes(op.op)));
});

test("an original layout on a rich slide keeps the look of its deck and holds everything its own box held", () => {
  const body = "A paragraph that runs on for this layout. ".repeat(7).trim(), heading = "A heading close to the hundred characters a generated slide is allowed to carry from edge to edge";
  for (const layout of ["cover", "editorial", "quote", "steps", "closing", "split"]) {
    const slide = { ...tokens, layout, heading, body, surface: "rich" }, fit = geometry.checkCarouselFit(slide); assert.ok(fit.valid, layout);
    const ops = compose({ ...slide, layout: fit.layout }), text = ops.filter(op => op.op === "text"), copy = text.filter(op => op.role !== "footer");
    assert.equal(copy.map(op => op.text).join(" "), `${heading} ${body}`, layout); assert.ok(Math.min(...copy.map(op => op.y)) >= 96 && Math.max(...copy.map(op => op.y + op.size * 1.25)) <= 1225, layout);
    assert.deepEqual(text.filter(op => op.role === "footer").map(op => op.text), ["Maple Studios"], layout);
    // With a picture of its own the slide shows it faintly behind the copy, not in a box.
    const own = geometry.composeSlide({ ...slide, layout: geometry.checkCarouselFit({ ...slide, body: "Short.", heading: "Short", assetId: "a" }).layout, heading: "Short", body: "Short.", assetId: "a", type: "image" }, 1, 4, true, ruler).ops.filter(op => op.op === "tile");
    assert.deepEqual(own.map(op => [op.slide, op.behind]), [[1, true]], layout);
    // Flat and soft, the layout keeps its own drawing, picture or not.
    for (const other of [{ surface: undefined }, { surface: "soft" }, { surface: undefined, assetId: "a" }]) assert.equal(geometry.composeSlide({ ...slide, ...other }, 1, 4, !!other.assetId, ruler), null, layout);
  }
});

test("copy at the far edge of a rich fade reads over any picture, in the built-in palettes and in ones that only just pass on flat colour", () => {
  const opacityAt = (op, x, y) => { const at = op.op === "glow" ? Math.hypot(x - op.x, y - op.y) / op.r : op.solid === "left" ? (x - op.x) / op.width : (op.x + op.width - x) / op.width; if (at <= op.stops[0][0]) return 1; for (let n = 1; n < op.stops.length; n++) if (at <= op.stops[n][0]) { const [a, from] = op.stops[n - 1], [b, to] = op.stops[n]; return b === a ? to : from + (to - from) * (at - a) / (b - a); } return 0; };
  for (const [background, textColor, accent] of [...palettes, ["#A84864", "#FFFFFF", "#321F2B"], ["#8D425F", "#FFFFFF", "#FFD84D"]]) for (const layout of ["panel-left", "panel-right", "panel-corner", "overlay-left", "overlay-right"])
    for (const copy of [product, { heading: "Short", body: "Line." }, { ...product, heading: "A name that takes several lines here" }]) {
      const ops = compose({ ...tokens, background, textColor, accent, ...copy, accentStyle: "benefit", layout, assetId: "a", surface: "rich" }), fade = ops.find(op => ["fade", "glow"].includes(op.op) && op.color === background);
      for (const op of ops) if (op.op === "text" && op.role !== "button") { const x = layout.endsWith("right") ? op.x : op.x + ruler.width(op.text, op.size), seen = opacityAt(fade, x, op.y + op.size); for (const picture of ["#FFFFFF", "#000000"]) { const mixed = "#" + [1, 3, 5].map(i => Math.round(parseInt(background.slice(i, i + 2), 16) * seen + parseInt(picture.slice(i, i + 2), 16) * (1 - seen)).toString(16).padStart(2, "0")).join(""); assert.ok(geometry.contrastRatio(op.color, mixed) >= 4.4, `${background} ${layout} ${op.role} ${geometry.contrastRatio(op.color, mixed).toFixed(2)}`); } }
    }
});
test("only slides that would show a borrowed picture take one, and the benefit line keeps its accent where it reads", () => {
  const words = { ...tokens, layout: "headline", heading: "A", body: "B", surface: "rich", type: "image" }, flat = { ...words, surface: undefined }, shot = id => ({ ...words, layout: "panel-bottom", assetId: id });
  const borrowed = deck => deck.map((slide, i) => geometry.richBackdrop(slide, deck, i)?.assetId ?? null);
  assert.deepEqual(borrowed([{ ...words, layout: "collage" }, words, words, shot("p1"), shot("p2")]), [null, "p1", "p2", null, null]);
  assert.deepEqual(borrowed([flat, flat, words, shot("p1"), shot("p2"), words]), [null, null, "p1", null, null, "p2"]);
  const line = compose({ ...tokens, background: "#0B2545", textColor: "#EAF2FB", accent: "#7FD1FF", accentStyle: "benefit", ...product, layout: "panel-left", assetId: "a", surface: "rich" }).find(op => op.op === "text" && op.role === "body");
  assert.equal(line.color, "#7FD1FF");
});

test("a rich slide sets short copy large, ends no heading on a lonely word, and still holds the longest copy the check allows", () => {
  const rows = (ops, role) => ops.filter(op => op.op === "text" && op.role === role), rich = { ...tokens, surface: "rich", assetId: "a", type: "image" };
  for (const layout of ["panel-bottom", "band-top"]) { const name = rows(compose({ ...rich, layout, heading: "The empty table", body: "Held for no one." }), "heading"); assert.ok(name[0].size >= 130, `${layout} ${name[0].size}`); }
  const heading = rows(compose({ ...rich, assetId: undefined, layout: "headline", heading: "Where a small restaurant quietly loses table bookings", body: "" }), "heading");
  assert.ok(heading.at(-1).text.split(" ").length > 1 || heading.length < 3, heading.map(op => op.text).join(" / ")); assert.ok(heading[0].size >= 100);
  // Three lines before four: a side panel does not stack one word a line when a slightly smaller size avoids it.
  assert.ok(rows(compose({ ...rich, layout: "panel-left", heading: "Replied the next morning", body: "Too late." }), "heading").length <= 3);
  // Whatever the fit check passes is drawn, inside the slide, in every layout and at every length.
  const word = "reservation ", layouts = geometry.layoutIds.filter(id => id !== "keyword");
  for (const layout of layouts) for (const h of [1, 3, 6, 8]) for (const b of [1, 6, 12, 22]) for (const lines of [" ", "\n", "\n\n"]) {
    const assetId = geometry.isBleedLayout(layout) ? "a" : undefined, slide = { ...tokens, surface: "rich", type: "image", assetId, heading: word.repeat(h).trim(), body: Array.from({ length: b }, () => "table").join(lines) , layout }, fit = geometry.checkCarouselFit(slide);
    if (!fit.valid) continue;
    const ops = compose({ ...slide, layout: fit.layout }, 0, 4), text = ops.filter(op => op.op === "text"); assert.ok(text.length, layout);
    for (const op of text) assert.ok(op.y >= 64 && op.y + (op.baseline === "top" ? op.size : 0) <= 1300, `${layout} ${h}/${b} ${op.role} at ${op.y}`);
    for (const op of ops) if (op.op === "shape") for (const command of op.commands) assert.ok(command.slice(1).every(Number.isFinite), layout);
  }
});

test("a rich slide the check accepts is never refused for carrying its own picture", () => {
  // The check measures the boxed picture's roomier body; what only that holds is left to the boxed drawing, by answering null.
  const hours = ["Mon 6pm", "Tue 6pm", "Wed 6pm", "Thu 6pm", "Fri 5pm", "Sat noon", "Sun noon"].join("\n");
  for (const extra of [{ layout: "cta", button: "Reserve now" }, { layout: "headline", spec: "left over" }, { layout: "testimonial", spec: "left over" }]) {
    const slide = { ...tokens, surface: "rich", type: "image", assetId: "a", heading: "Book a table", body: hours, ...extra }; assert.ok(geometry.checkCarouselFit(slide).valid, extra.layout);
    assert.doesNotThrow(() => geometry.composeSlide(slide, 1, 4, true, ruler), extra.layout);
  }
});
test("fitting long copy does not balance sizes that are too tall anyway", () => {
  let measured = 0; const counting = { wrap: (...args) => { measured++; return ruler.wrap(...args); }, width: (...args) => { measured++; return ruler.width(...args); } };
  geometry.composeSlide({ ...tokens, surface: "rich", layout: "stat", heading: "reservation table booking ".repeat(5).trim(), body: "Short." }, 1, 4, false, counting); assert.ok(measured < 4000, String(measured));
});
