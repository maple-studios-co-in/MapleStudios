import test from "node:test";
import assert from "node:assert/strict";
import { composeSlide } from "../../../../../shared/carousel-layout.mjs";
import { startComposition } from "../../../../../shared/carousel-layers.mjs";

const base = {
  type: "image",
  layout: "overlay-left",
  heading: "Walk in",
  body: "Hang a bag.",
  brand: "Fixture",
  textColor: "#102040",
  background: "#fffcee",
  accent: "#218803",
  assetId: "test",
};
const layers = startComposition(base);
const measure = { width: (v, size) => v.length * size * 0.5, wrap: (v) => [v] };
const draw = (patch = {}, slide = base) =>
  composeSlide({ ...slide, layers: { ...layers, ...patch } }, 0, 4, !!slide.assetId, measure).ops;

test("the same draw list places text frames, shade, strokes and a cropped photo in order", () => {
  const ops = draw({
    photo: { zoom: 150, x: 100, y: 0, opacity: 70 },
    strokes: [
      [
        [5, 12],
        [15, 20],
      ],
    ],
    align: "right",
  });
  assert.deepEqual(
    ops.slice(0, 4).map((o) => o.op),
    ["fill", "image", "fade", "shape"],
  );
  assert.equal(ops[1].x, -540);
  assert.equal(ops[1].width, 1620);
  assert.equal(ops[2].stops[0][1], 0.7);
  assert.deepEqual(ops[3].commands, [
    ["M", 54, 162],
    ["L", 162, 270],
  ]);
  const headline = ops.find((o) => o.role === "heading");
  assert.equal(headline.x, 1015);
  assert.equal(headline.align, "right");
  assert.equal(headline.y, 783);
  assert.ok(ops.some((o) => o.text === "01 / 04"));
});
test("hiding media and folios leaves only approved text in a layered card", () => {
  const ops = draw({ showBrand: false }, { ...base, assetId: undefined, layout: "editorial" });
  assert.deepEqual(
    ops.map((o) => o.op),
    ["fill", "text", "text"],
  );
  assert.deepEqual(
    ops.slice(1).map((o) => o.text),
    [base.heading, base.body],
  );
});
test("overlapping frames refuse to render instead of cutting off copy", () => {
  assert.throws(() => draw({ body: { ...layers.body, y: 59 } }), /heading layer/);
});
test("legacy layers can be removed without changing the original template", () => {
  const legacy = composeSlide(base, 0, 4, true, measure);
  assert.deepEqual(legacy, composeSlide({ ...base, layers: undefined }, 0, 4, true, measure));
  assert.notDeepEqual(draw(), legacy.ops);
});

test("product shading ends before the cutout, and the type shrinks before breaking a word", () => {
  const heading = "Screenshot";
  const ops = draw({ treatment: "product", shade: "left", heading: { x: 6, y: 24, width: 39, size: 117 } }, { ...base, heading });
  assert.equal(ops.find(o => o.op === "fade").stops.at(-1)[0], 0.54);
  const title = ops.find(o => o.text === heading);
  assert.ok(title.size < 117 && title.size >= 48);
});

test("each text treatment has its own graphic and the folio has a lighter headline", () => {
  const page = { ...base, assetId: undefined, type: "text" };
  for (const [treatment, width] of [["poster", 14], ["guide", 950], ["folio", 96]]) {
    const ops = draw({ treatment }, page);
    assert.ok(ops.some(o => o.op === "rect" && o.width === width), treatment);
    assert.equal(ops.find(o => o.text === page.heading).weight, treatment === "folio" ? 400 : 800);
  }
});

test("bounded artwork maps curves and closed fills into the same editable frame",()=>{
 const ops=draw({artwork:{x:10,y:20,width:40,height:60,paths:[
   {ink:"ink",weight:0,commands:[["M",0,0],["Q",50,50,100,100],["Z"]]},
   {ink:"accent",weight:5,commands:[["M",0,0],["L",100,100]]}
 ]},headingWeight:700});
 const shapes=ops.filter(o=>o.op==="shape");
 assert.deepEqual(shapes[0].commands,[["M",108,270],["Q",324,675,540,1080],["Z"]]);
 assert.equal(shapes[0].weight,undefined);
 assert.equal(shapes[1].weight,5);
 assert.equal(ops.find(o=>o.text===base.heading).weight,700);
});
