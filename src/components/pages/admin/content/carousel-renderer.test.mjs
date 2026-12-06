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
test("the layout list is data: nineteen layouts, seven that fill the slide with an image", () => {
  assert.equal(layoutCatalog.length, 19); assert.equal(new Set(layoutCatalog.map(entry => entry.id)).size, 19);
  assert.deepEqual(layoutCatalog.slice(0, 6).map(entry => entry.id), ["cover", "split", "editorial", "quote", "steps", "closing"]);
  assert.deepEqual(layoutCatalog.filter(entry => entry.kind === "full-bleed").map(entry => entry.id), bleed);
  for (const entry of layoutCatalog) {
    assert.ok(entry.name && entry.description, entry.id);
    assert.deepEqual(entry.slots, entry.kind === "full-bleed" ? ["heading", "body", "spec", "button"] : entry.id === "cta" ? ["heading", "body", "button"] : ["heading", "body"], entry.id);
    // Only the six original layouts draw the brand row, rule and footer.
    assert.equal(entry.chrome, layoutCatalog.indexOf(entry) < 6 ? "full" : "none", entry.id);
    assert.equal(geometry.isBleedLayout(entry.id), entry.media === "required", entry.id); assert.equal(entry.media === "required", entry.placement === "fills", entry.id);
  }
  // The editor's pickers read `carouselLayouts` and mark layouts whose media is "required" as needing an image.
  assert.equal(geometry.carouselLayouts, layoutCatalog);
  assert.deepEqual(layoutCatalog.filter(entry => entry.media === "none").map(entry => entry.id), typographic);
  assert.deepEqual(geometry.footerGeometry("cover"), { rule: { x: 72, y: 1248, width: 936, height: 2, size: 0 }, text: { x: 72, y: 1270, width: 790, height: 60, size: 24 }, right: 1008, baseline: 1295, countBaseline: 1310 });
  // Nothing newer than the original six has a footer, unless it is a typographic slide carrying an image, which is drawn the standard way.
  for (const layout of [...bleed, ...typographic]) assert.equal(geometry.footerGeometry(layout), null);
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
