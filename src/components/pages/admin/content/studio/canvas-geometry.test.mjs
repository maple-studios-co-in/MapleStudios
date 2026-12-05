import assert from "node:assert/strict";
import { test } from "node:test";
import * as geometry from "../../../../../../shared/carousel-layout.mjs";
import { loadModule } from "./load-module.mjs";
const { fitZoom, stepZoom, zoomLabel, zoomSteps, editRegions, regionStyle, regionAt, footerBox, hasFixedText } = loadModule("./canvas-geometry.ts", import.meta.url);

test("fit zoom shows the whole slide and never enlarges it", () => {
  assert.equal(fitZoom({ width: 588, height: 5000 }), 0.5);
  assert.equal(fitZoom({ width: 5000, height: 723 }), 0.5);
  assert.equal(fitZoom({ width: 5000, height: 5000 }), 1);
  assert.equal(fitZoom({ width: 0, height: 0 }), 0.1);
  assert.equal(fitZoom({ width: NaN, height: 100 }), 0.25);
});

test("zoom steps move to the next stop in either direction and stop at the ends", () => {
  assert.equal(stepZoom(0.5, 1), 0.67);
  assert.equal(stepZoom(0.5, -1), 0.33);
  assert.equal(stepZoom(0.41, 1), 0.5, "from a fitted zoom between stops");
  assert.equal(stepZoom(0.41, -1), 0.33);
  assert.equal(stepZoom(zoomSteps.at(-1), 1), zoomSteps.at(-1));
  assert.equal(stepZoom(zoomSteps[0], -1), zoomSteps[0]);
  assert.equal(zoomLabel(0.67), "67%");
});

test("every layout's heading and body can be clicked, plus the footer on styled slides", () => {
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) for (const media of [false, true]) {
    const plan = geometry.layoutGeometry(layout, media), regions = editRegions(plan, !!layout);
    assert.deepEqual(regions.map((region) => region.field), layout ? ["heading", "body", "footer"] : ["heading", "body"]);
    for (const region of regions) {
      assert.ok(region.x >= 0 && region.x + region.width <= 1080 && region.y >= 0 && region.y + region.height <= 1350, `${layout} ${region.field}`);
      assert.equal(regionAt(regions, region.x + region.width / 2, region.y + region.height / 2).field, region.field, "regions do not hide each other");
    }
    if (plan.media) assert.equal(regionAt(regions, plan.media.x + plan.media.width / 2, plan.media.y + plan.media.height / 2), null, "media is not a text region");
  }
});

test("a layout without a text box simply offers no region for it", () => {
  assert.deepEqual(editRegions(null, false), []);
  assert.deepEqual(editRegions({ heading: { x: 0, y: 0, width: 100, height: 0 } }, false), []);
  assert.deepEqual(editRegions({}, true), [{ field: "footer", ...footerBox }]);
});

test("region styles are percentages of the slide, so they hold at any zoom", () => {
  assert.deepEqual(regionStyle({ x: 108, y: 135, width: 540, height: 675 }), { left: "10%", top: "10%", width: "50%", height: "50%" });
});

test("the footer's place comes from the shared module when it gives one", () => {
  const plan = geometry.layoutGeometry("cover", false);
  const [, , footer] = editRegions(plan, true, { x: 96, y: 1270, width: 300, height: 60, size: 22 });
  assert.deepEqual(footer, { field: "footer", x: 96, y: 1262, width: 300, height: footerBox.height, size: 22 });
  assert.deepEqual(editRegions(plan, true, undefined)[2], { field: "footer", ...footerBox }, "a module that does not say");
  assert.deepEqual(editRegions(plan, true, { x: 0, y: 0, width: 0, height: 0 })[2], { field: "footer", ...footerBox });
  assert.deepEqual(editRegions(plan, true, null).map((region) => region.field), ["heading", "body"], "a layout that draws no footer has no footer area");
});

test("a layout that places copy from its own height offers no heading or body area on the canvas", () => {
  const flowing = { heading: { x: 72, y: 200, width: 408, height: 400, size: 64 }, body: { x: 72, y: 700, width: 408, height: 300, size: 34 }, flow: { top: 180, bottom: 1180, gap: 28, align: "center" } };
  assert.equal(hasFixedText(flowing), false);
  assert.deepEqual(editRegions(flowing, true).map((region) => region.field), ["footer"]);
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) for (const media of [false, true]) assert.equal(hasFixedText(geometry.layoutGeometry(layout, media)), true, `${layout} ${media}`);
  assert.equal(hasFixedText(null), false);
});
