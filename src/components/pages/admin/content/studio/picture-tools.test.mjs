import test from "node:test";
import assert from "node:assert/strict";
import { loadModule } from "./load-module.mjs";

const { pictureTargets, patchPictures, picturePrompt, samplePalette, fitInside } = loadModule("./picture-tools.ts", import.meta.url);
const slides = ["a", "b", "c", "d", "e", "f"].map(id => ({
  id, type: id === "d" ? "video" : "image", locked: id === "b",
  heading: "Heading " + id, body: "Short copy", visualPrompt: id === "c" ? "Clouds" : "",
  assetId: id === "f" ? undefined : id,
}));
const ids = (scope, picked = [], needsPicture = false) =>
  pictureTargets(slides, scope, "c", picked, new Set(["e"]), needsPicture).map(s => s.id);

test("current slide stays independent of the multi-selection", () => {
  assert.deepEqual(ids("one", ["f"]), ["c"]);
  assert.deepEqual(ids("some"), []);
  assert.deepEqual(ids("some", ["c", "b", "a", "c", "gone"]), ["a", "c"]);
});
test("all skips protected slides, video and collage, adjustments need a photo", () => {
  assert.deepEqual(ids("all"), ["a", "c", "f"]);
  assert.deepEqual(ids("all", [], true), ["a", "c"]);
  assert.deepEqual(ids("some", ["f"], true), []);
});
test("one operation changes only chosen pictures, keeps the original and text intact", () => {
  const next = patchPictures(slides, [{ id: "f", assetId: "new" }, { id: "a", assetId: "other" }]);
  assert.equal(next[5].assetId, "new");
  assert.equal(slides[5].assetId, undefined);
  assert.equal(next[0].heading, slides[0].heading);
  assert.equal(next[2], slides[2]);
  assert.equal(next[1], slides[1]);
});
test("no partial changes on a stale, invalid or protected selection", () => {
  for (const id of ["a", "gone", "b", "d"]) assert.equal(patchPictures(slides, [{ id: "a", assetId: "ok" }, { id, assetId: "test" }]), null);
  assert.equal(patchPictures(slides, [{id:"c", visualPrompt:"x".repeat(3001)}]), null);
  assert.equal(patchPictures(slides, []), null);
});
test("shared instructions keep each scene and the direct prompt can be cleared", () => {
  assert.equal(picturePrompt(slides[2], "generate", "", [], true), "");
  assert.equal(picturePrompt(slides[2], "add", "Santa", [], true), "Clouds\nInclude this element: Santa");
  assert.equal(picturePrompt(slides[0], "generate", "snow", [], false), "Heading a. Short copy\nsnow");
  assert.equal(picturePrompt(slides[2], "edit", "winter", [], false), "Clouds\nwinter");
});
test("reference extracts predominant colours, skips transparency and adds notes", () => {
  const palette = samplePalette(new Uint8ClampedArray([0,0,0,0,255,0,0,255,0,0,255,255,255,0,0,255]));
  assert.deepEqual(palette, ["#ff0000", "#0000ff"]);
  assert.equal(picturePrompt(slides[2], "reference", "Matte", palette, false), "Clouds\nUse this colour palette: #ff0000, #0000ff. Matte");
});
test("device and cutout bounds preserve aspect ratio at both edges", () => {
  for (const ratio of [.48, .75, 1.6, 3]) for (const place of [0, 50, 100]) {
    const {x,y,w,h} = fitInside(480, 860, ratio, 94, place, place);
    assert.ok(Math.abs(w/h - ratio) < .0001);
    assert.ok(x >= 0 && y >= 0 && x+w <= 480 && y+h <= 860);
  }
});
test("carousel toolbar offers scoped pictures only with eligible slides and generation access", () => {
  const { barActions } = loadModule("./editor-shell.ts", import.meta.url);
  const args = { level: "carousel", canEdit: true, canGenerate: true, imageSlide: true };
  assert.ok(barActions(args).includes("illustration"));
  assert.ok(!barActions({...args, imageSlide: false}).includes("illustration"));
  assert.ok(!barActions({...args, canGenerate: false}).includes("illustration"));
});

test("automatic device placement follows the text panel, with a manual override", () => {
  const { placement, initialAdjustments } = loadModule("./picture-tools.ts", import.meta.url);
  const box = layout => placement(layout, initialAdjustments, .48, 1080, 1350);
  const left = box("panel-left"), right = box("panel-right"), bottom = box("panel-bottom");
  assert.ok(left.x > 540 && right.x + right.w < 540 && bottom.y + bottom.h < 675);
  assert.deepEqual(placement("panel-left", { ...initialAdjustments, auto: false }, .48, 1080, 1350), fitInside(1080,1350,.48,76,50,50));
});
