import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import * as geometry from "../../../../../shared/carousel-layout.mjs";
const source = readFileSync(new URL("./carousel-renderer.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(() => geometry, loadedModule, loadedModule.exports);
const { fitText, wrapText, renderSlide, contrastRatio } = loadedModule.exports;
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
