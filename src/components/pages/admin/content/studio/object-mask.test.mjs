import test from "node:test";
import assert from "node:assert/strict";
import { loadModule } from "./load-module.mjs";

const { connectedObject, completeObject, interiorPoint } = loadModule("./object-mask.ts", import.meta.url);
const { addStroke, objectStroke, emptyMask, raster, alphaMask } = loadModule("./mask-paint.ts", import.meta.url);
const pick = (rows, x = 0, y = 0) => connectedObject(Float32Array.from(rows.join("")), rows[0].length, rows.length, {x,y});

test("a click follows the connected object, not a matching neighbour or the next row", () => {
  const result = pick(["11101","10101","11101"]);
  assert.equal(result.count,8);
  assert.equal(result.mask.join(""), "111001010011100");
  assert.equal(pick(["001","110"],2,0).count,1);
  assert.equal(pick(["111", "111"]),null);
  assert.equal(pick(["010"]),null);
  assert.equal(connectedObject(Float32Array.of(.9),2,1,{x:0,y:0}),null);
});

test("a second pass can complete a subject but cannot substitute a distinct object inside the handle", () => {
  const ring = pick(["1111110","1000110","1000110","1111110","1111110"]);
  const hole = interiorPoint(ring,7,5);
  assert.equal(ring.mask[hole.y*7+hole.x],0);
  assert.equal(interiorPoint(pick(["1001110","1000110","1000110","1111110","1111110"]),7,5),null);
  const table = pick(["0000000","0111000","0111000","0000000","0000000"],2,1);
  assert.equal(completeObject(ring,table).join(""),ring.mask.join(""));
  const filled = pick(Array(5).fill("1111110"));
  assert.deepEqual(completeObject(ring,filled),filled.mask);
});

test("object operations interleave with hand edits and undo across byte boundaries", () => {
  const object = (mask,mode) => objectStroke(Uint8Array.from(mask),mode);
  const add = (h,mask,mode) => addStroke(h,object(mask,mode));
  const read = h => raster(5,2,h).join("");
  const one = add(emptyMask,"1100000111","replace");
  const two = add(one,"0000111100","add");
  assert.equal(read(two),"1100111111");
  const remove = add(two,"0100000011","subtract");
  assert.equal(read(remove),"1000111100");
  const hand = addStroke(remove,{tool:"erase",points:[{x:4,y:0}],size:1});
  assert.equal(read(hand),"1000011100");
  const replace = add(hand,"0000000001","replace");
  assert.equal(read(replace),"0000000001");
  assert.equal(read({...replace,cursor:2}),read(two));
  const rgba = new Uint8ClampedArray(40);
  assert.equal(alphaMask(raster(5,2,replace),rgba),1);
  assert.equal(rgba[35],255);
  assert.equal(rgba[39],0);
});
