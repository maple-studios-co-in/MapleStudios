import test from "node:test";
import assert from "node:assert/strict";
import { loadModule } from "./load-module.mjs";
const { pixel, addStroke, emptyMask, raster, alphaMask } = loadModule("./mask-paint.ts", import.meta.url);
const stroke = (tool, points, size = 1) => ({ tool, points: points.map(([x, y]) => ({ x, y })), size });

test("a single click selects one native pixel and clips to the edge", () => {
  assert.equal(pixel(-4, 6), 0);
  assert.equal(pixel(6, 6), 5);
  const one = raster(3, 2, addStroke(emptyMask, stroke("brush", [[2,1]])));
  assert.deepEqual([...one], [0,0,0,0,0,1]);
  const bytes = new Uint8ClampedArray(24);
  assert.equal(alphaMask(one, bytes), 1);
  assert.deepEqual([...bytes.filter((_, i) => i % 4 === 3)], [255,255,255,255,255,0]);
});
test("a reversed box includes both edges, erasing has no gaps, redo is discarded after a new stroke", () => {
  const box = addStroke(emptyMask, stroke("box", [[3,2],[1,0]]));
  const erase = addStroke(box, stroke("erase", [[2,0],[2,2]]));
  assert.deepEqual([...raster(4,3,erase)], [0,1,0,1,0,1,0,1,0,1,0,1]);
  const undo = {...erase,cursor:1};
  assert.deepEqual(raster(4,3,undo),raster(4,3,box));
  const next = addStroke(undo,stroke("brush",[[0,1]]));
  assert.equal(next.strokes.length,2);
  assert.deepEqual([...raster(4,3,next)], [0,1,1,1,1,1,1,1,0,1,1,1]);
});
test("edge strokes never wrap into the opposite row", () => {
  const result = raster(6,3,addStroke(emptyMask,stroke("brush",[[0,0],[0,2]],3)));
  assert.deepEqual([...result],[1,1,0,0,0,0,1,1,0,0,0,0,1,1,0,0,0,0]);
});
