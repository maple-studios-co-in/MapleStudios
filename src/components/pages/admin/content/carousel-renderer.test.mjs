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
    quadraticCurveTo(...a) { this.path.push(["Q", ...a]); }, arc(...a) { this.path.push(["A", ...a]); }, closePath() { this.path.push(["Z"]); },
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

// ---- Full-bleed and newer typographic layouts.
const tokens = { id: "s1", type: "image", visualPrompt: "", sourceIds: [], locked: false, background: "#F5E8EC", textColor: "#321F2B", accent: "#8D425F", font: "sans", footer: "Maple Studios" };
const product = { heading: "Aurora desk lamp", body: "Warm light that follows your day.", spec: "2700–5000 K · USB-C · 3-year warranty", button: "See the range" };
const bleed = ["panel-left", "panel-right", "panel-bottom", "band-top"], typographic = ["list", "stat", "compare", "testimonial"];
const sample = { list: { heading: "Four checks before you automate", body: "1. Write the steps down\n2) Remove what nobody needs\n- Give the process one owner\nMeasure it for two weeks" }, stat: { heading: "3 in 4", body: "small teams repeat the same hand-off every week." },
  compare: { heading: "Before and after one owner", body: "Before\nThree people chase the same update\n\nAfter\nOne person owns the hand-off" }, testimonial: { heading: "We stopped guessing who had the file.", body: "Operations lead, 12-person studio" } };
test("the layout list is data: fourteen layouts, four that fill the slide with an image", () => {
  assert.equal(layoutCatalog.length, 14); assert.equal(new Set(layoutCatalog.map(entry => entry.id)).size, 14);
  assert.deepEqual(layoutCatalog.filter(entry => entry.kind === "full-bleed").map(entry => entry.id), bleed);
  for (const entry of layoutCatalog) {
    assert.ok(entry.name && entry.description, entry.id);
    assert.deepEqual(entry.slots, entry.kind === "full-bleed" ? ["heading", "body", "spec", "button"] : ["heading", "body"], entry.id);
    assert.equal(geometry.isBleedLayout(entry.id), entry.media === "required", entry.id); assert.equal(entry.media === "required", entry.placement === "fills", entry.id);
  }
  // The editor's pickers read `carouselLayouts` and mark layouts whose media is "required" as needing an image.
  assert.equal(geometry.carouselLayouts, layoutCatalog);
  assert.deepEqual(layoutCatalog.filter(entry => entry.media === "none").map(entry => entry.id), typographic);
  assert.deepEqual(geometry.footerGeometry("cover"), { rule: { x: 72, y: 1248, width: 936, height: 2, size: 0 }, text: { x: 72, y: 1270, width: 790, height: 60, size: 24 }, right: 1008, baseline: 1295, countBaseline: 1310 });
  assert.deepEqual(geometry.footerGeometry("panel-right").rule, { x: 600, y: 1248, width: 408, height: 2, size: 0 }); assert.equal(geometry.footerGeometry("panel-right").text.width, 290);
  // A typographic layout that carries an image draws as the standard boxed-image composition.
  for (const layout of typographic) assert.deepEqual(geometry.layoutGeometry(layout, true), geometry.layoutGeometry("editorial", true));
});
test("full-bleed geometry keeps every part of the copy on its panel, in order, at its tallest", () => {
  for (const layout of bleed) {
    const plan = geometry.layoutGeometry(layout, true), parts = [plan.heading, plan.body, plan.spec, plan.button];
    assert.deepEqual(plan.media, { x: 0, y: 0, width: 1080, height: 1350, size: 0 }); assert.equal(plan.bleed, true);
    assert.deepEqual(geometry.layoutGeometry(layout, false), plan, "the same geometry with or without an image");
    assert.ok(parts[0].y >= plan.flow.top + 8, layout);
    parts.forEach((part, i) => { if (i) assert.ok(parts[i - 1].y + parts[i - 1].height + plan.flow.gap <= part.y, `${layout}: part ${i} follows the one before`); });
    assert.ok(plan.button.y + plan.button.height <= plan.flow.bottom, `${layout}: tallest copy ends inside the flow area`);
    assert.ok(plan.flow.bottom < 1248, layout);
    for (const part of parts) assert.ok(part.x >= 72 && part.x + part.width <= 1008, layout);
    // Side panels: the copy column stays inside every panel outline, with room to spare, down the whole slide.
    if (plan.panel !== "side") continue;
    const side = layout === "panel-right" ? "right" : "left";
    for (const shape of [...geometry.panelShapes, undefined]) {
      const [, top, third, bottom] = geometry.sidePanelPath(side, shape);
      for (let y = 0; y <= 1350; y += 50) {
        const t = y / 1350, edge = third[0] === "Q" ? (1 - t) ** 2 * top[1] + 2 * t * (1 - t) * third[1] + t * t * third[3] : top[1] + (third[1] - top[1]) * t;
        assert.equal(bottom[0], "L");
        if (side === "left") assert.ok(edge >= plan.heading.x + plan.heading.width + 30, `${layout} ${shape}: column inside the panel at y=${y}`);
        else assert.ok(edge <= plan.heading.x - 30, `${layout} ${shape}: column inside the panel at y=${y}`);
      }
    }
  }
});
test("readable copy keeps its new layout; overlong copy falls back, but never by dropping a spec line or button", () => {
  for (const layout of bleed) {
    assert.deepEqual(geometry.checkCarouselFit({ ...tokens, layout, assetId: "a", ...product }), { layout, valid: true, issues: [] });
    const long = { ...tokens, layout, assetId: "a", heading: "界".repeat(100), body: "界".repeat(280) };
    assert.equal(geometry.checkCarouselFit(long).layout, "editorial"); assert.equal(geometry.checkCarouselFit(long).valid, true);
    const kept = geometry.checkCarouselFit({ ...long, button: "Order" });
    assert.equal(kept.layout, layout); assert.equal(kept.valid, false); assert.match(kept.issues.join(" "), /Heading exceeds/);
    // The widest allowed label fits across the slide but not on a side panel.
    const wide = geometry.checkCarouselFit({ ...tokens, layout, ...product, button: "界".repeat(32) });
    if (layout.startsWith("panel-") && layout !== "panel-bottom") assert.match(wide.issues.join(" "), /Button label is too long/); else assert.equal(wide.valid, true, layout);
    assert.match(geometry.checkCarouselFit({ ...tokens, layout, ...product, spec: "界".repeat(80), button: undefined }).issues.join(" "), /Spec line exceeds/);
  }
  // A long footer has less room on a side panel than across the slide.
  assert.equal(geometry.checkCarouselFit({ ...tokens, layout: "panel-left", ...product, spec: undefined, button: undefined, footer: "界".repeat(60) }).layout, "editorial");
  assert.equal(geometry.checkCarouselFit({ ...tokens, layout: "panel-bottom", ...product, footer: "x".repeat(60) }).valid, true);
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
test("a full-bleed slide draws the image edge to edge, then its panel, then real text on the panel", async () => {
  stage();
  for (const layout of bleed) {
    const value = { ...tokens, layout, assetId: "asset", ...product }, drawn = await calls(value), plan = geometry.layoutGeometry(layout, true);
    assert.equal(JSON.stringify(drawn), JSON.stringify(await calls(value)), `${layout}: deterministic`);
    // The portrait image is scaled to cover 1080x1350 and cropped equally top and bottom.
    const image = drawn.find(call => call[0] === "image" && call.length === 9);
    assert.deepEqual(image.slice(5), [0, 0, 1080, 1350], layout); assert.equal(image[1], 0); assert.equal(image[3], 1024);
    assert.ok(Math.abs(image[4] - 1280) < 0.001 && Math.abs(image[2] - 128) < 0.001, `${layout}: 4:5 crop`);
    const text = drawn.filter(call => call[0] === "text"), find = value => text.filter(call => call[1] === value);
    const heading = text.filter(call => call[4].startsWith("700") && size(call) > 30 && call[1] !== "MAPLE STUDIOS" && call[1] !== product.button), body = text.filter(call => call[5] === "#8D425F");
    assert.equal(heading.map(call => call[1]).join(" "), product.heading, layout); assert.ok(heading.every(call => call[5] === "#321F2B"));
    // The benefit line is in the accent colour; spec line and button label follow below it.
    assert.equal(body.map(call => call[1]).join(" "), product.body, layout);
    const spec = text.filter(call => size(call) === 26 && call[4].startsWith("400")), button = find(product.button)[0];
    assert.equal(spec.map(call => call[1]).join(" "), product.spec, layout); assert.ok(button, layout);
    const pill = drawn.find(call => call[0] === "path" && call[2].some(step => step[0] === "A"));
    assert.equal(pill[1], "#8D425F"); assert.equal(button[5], "#F5E8EC");
    const order = [heading[0][3], body[0][3], spec[0][3], pill[2][0][2]];
    assert.deepEqual([...order].sort((a, b) => a - b), order, `${layout}: heading, benefit, spec, button`);
    assert.ok(order[0] >= plan.flow.top && pill[2][0][2] + plan.button.height <= plan.flow.bottom + 1, layout);
    // Every glyph stays inside the copy column, and the footer carries the page count.
    for (const call of text) assert.ok(call[2] >= plan.heading.x && call[2] <= plan.heading.x + plan.heading.width && call[3] <= 1310, `${layout}: ${call[1]}`);
    assert.equal(find("3 / 7").length, 1); assert.equal(find("MAPLE STUDIOS").length, 1); assert.equal(find("Maple Studios").length, 1);
    // The image is drawn before the panel, and the panel before any copy.
    const at = name => drawn.findIndex(call => call[0] === name && (name !== "path" || !call[2].some(step => step[0] === "A")));
    assert.ok(drawn.indexOf(image) < drawn.indexOf(heading[0]), layout);
    if (plan.panel === "side") {
      const panel = drawn[at("path")];
      assert.equal(panel[1], "#F5E8EC"); assert.deepEqual(panel[2], geometry.sidePanelPath(layout === "panel-right" ? "right" : "left", "curve"));
      assert.ok(drawn.indexOf(image) < at("path") && at("path") < drawn.indexOf(heading[0]));
    } else if (plan.panel === "bottom") {
      const fade = drawn.find(call => call[0] === "rect" && typeof call[1] === "object"), solid = drawn.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[2] === 0 && call[3] > 0 && call[4] === 1080);
      assert.deepEqual(fade[1].stops, [[0, "#F5E8EC00"], [1, "#F5E8EC"]]); assert.equal(fade[3] + fade[5], solid[3]);
      assert.equal(solid[3] + solid[5], 1350); assert.ok(solid[3] <= heading[0][3] - 60, "copy sits on the solid part");
    } else {
      const band = drawn.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[3] === 0 && call[4] === 1080 && call[5] < 1350), strip = drawn.find(call => call[0] === "rect" && call[1] === "#F5E8EC" && call[3] === 1236);
      assert.ok(band[5] >= pill[2][0][2] + plan.button.height + 40 && band[5] < 700); assert.equal(strip[5], 114);
    }
  }
});
test("style choices on the slide change the panel outline, the accent treatment and the heading case", async () => {
  stage();
  const base = { ...tokens, layout: "panel-left", assetId: "asset", ...product };
  for (const shape of ["straight", "slant"]) assert.deepEqual((await calls({ ...base, panelShape: shape })).find(call => call[0] === "path")[2], geometry.sidePanelPath("left", shape));
  // "benefit": the line carries the accent and the button is outlined. "button": the reverse.
  const benefit = await calls({ ...base, accentStyle: "benefit" }), button = await calls({ ...base, accentStyle: "button" });
  assert.ok(benefit.some(call => call[0] === "stroke" && call[1] === "#8D425F" && call[2] === 3)); assert.equal(benefit.find(call => call[1] === product.button)[5], "#321F2B");
  assert.equal(button.find(call => call[0] === "text" && call[1].startsWith("Warm light"))[5], "#321F2B"); assert.ok(button.some(call => call[0] === "path" && call[1] === "#8D425F" && call[2].some(step => step[0] === "A")));
  // An accent too pale to read on the panel never carries text; the label on a filled button always reaches 4.5:1.
  const pale = await calls({ ...base, accent: "#F0D9E0" });
  assert.equal(pale.find(call => call[0] === "text" && call[1].startsWith("Warm light"))[5], "#321F2B"); assert.equal(pale.find(call => call[1] === product.button)[5], "#321F2B");
  for (const accent of ["#777777", "#00AA00", "#FFE08A", "#102030"]) assert.ok(contrastRatio(geometry.slideColors({ ...tokens, accent }).buttonText, accent) >= 4.5, accent);
  const upper = (await calls({ ...base, headingCase: "upper" })).filter(call => call[0] === "text").map(call => call[1]).join(" ");
  assert.ok(upper.includes("AURORA") && upper.includes("LAMP") && !upper.includes("Aurora"));
  // Without an image the picture area is a field of the accent colour; without spec or button nothing is drawn for them.
  const bare = await calls({ ...tokens, layout: "panel-right", heading: product.heading, body: product.body });
  assert.deepEqual(bare[1], ["rect", "#8D425F", 0, 0, 1080, 1350]); assert.equal(bare.filter(call => call[0] === "image" && call.length === 9).length, 0);
  assert.ok(!bare.some(call => call[0] === "stroke" || (call[0] === "path" && call[2].some(step => step[0] === "A"))));
  await assert.rejects(renderSlide({ ...base, assetId: "missing" }, 0, 2, undefined, async () => ({})), /unavailable/);
  await assert.rejects(renderSlide({ ...base, textColor: "#F5E8EC" }, 0, 2, {}, async () => ({ naturalWidth: 10, naturalHeight: 10 })), /contrast/);
});
test("list, big number, comparison and testimonial draw their own structure inside the safe area", async () => {
  stage();
  for (const layout of typographic) {
    const value = { ...tokens, layout, ...sample[layout] }, drawn = await calls(value), text = drawn.filter(call => call[0] === "text");
    assert.deepEqual(drawn, await calls(value), `${layout}: deterministic`);
    assert.ok(text.every(call => call[2] >= 72 && call[2] <= 1008 && call[3] >= 56 && call[3] <= 1310), layout);
    assert.ok(text.some(call => call[1] === "MAPLE STUDIOS") && text.some(call => call[1] === "3 / 7"), layout);
    // Copy stays between the header and the footer rule.
    for (const call of text.filter(call => call[7] === "top")) assert.ok(call[3] >= 150 && call[3] + size(call) * 1.25 <= 1210, `${layout}: ${call[1]}`);
  }
  const list = (await calls({ ...tokens, layout: "list", ...sample.list })).filter(call => call[0] === "text");
  const numerals = list.filter(call => /^0\d$/.test(call[1]) && call[2] === 72 && call[7] === "top");
  assert.deepEqual(numerals.map(call => call[1]), ["01", "02", "03", "04"]); assert.ok(numerals.every(call => call[5] === "#8D425F" && call[4].startsWith("700")));
  // Typed markers are removed, and each item starts on its numeral's line.
  for (const [n, first] of ["Write the steps down", "Remove what nobody needs", "Give the process one owner", "Measure it for two weeks"].entries()) assert.deepEqual(list.find(call => call[1] === first).slice(2, 4), [190, numerals[n][3]]);
  const stat = (await calls({ ...tokens, layout: "stat", ...sample.stat })).filter(call => call[0] === "text");
  const figure = stat.find(call => call[1] === "3 in 4");
  assert.equal(size(figure), 240); assert.equal(figure[5], "#8D425F"); assert.ok(stat.find(call => call[1].startsWith("small teams"))[3] > figure[3] + 300);
  const compare = await calls({ ...tokens, layout: "compare", ...sample.compare }), labels = compare.filter(call => call[0] === "text" && (call[1] === "Before" || call[1] === "After"));
  assert.deepEqual(labels.map(call => [call[2], call[5], call[4].slice(0, 3)]), [[72, "#8D425F", "700"], [588, "#8D425F", "700"]]); assert.equal(labels[0][3], labels[1][3]);
  const divider = compare.find(call => call[0] === "rect" && call[2] === 536 && call[4] === 8);
  assert.equal(divider[3], labels[0][3]); assert.ok(divider[5] > 100 && divider[5] < 660, "the divider is as tall as the taller column");
  const quote = (await calls({ ...tokens, layout: "testimonial", ...sample.testimonial })).filter(call => call[0] === "text");
  assert.equal(quote.find(call => call[1] === "\u201C")[5], "#8D425F"); assert.ok(quote.find(call => call[1] === sample.testimonial.body)[3] > quote.find(call => call[1].startsWith("We stopped"))[3]);
  // Copy too long for the layout at readable size uses the editorial layout, as the original layouts do.
  const long = await calls({ ...tokens, layout: "list", heading: "Fifteen short lines", body: Array.from({ length: 15 }, (_, i) => `Line ${i + 1}`).join("\n") });
  assert.ok(long.some(call => call[0] === "rect" && call[2] === 72 && call[3] === 170 && call[4] === 72) && !long.some(call => call[1] === "01"));
});
