import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { test } from "node:test";

const context = vm.createContext({ Uint8Array });
vm.runInContext(readFileSync(new URL("./code.js", import.meta.url), "utf8"), context);
const api = vm.runInContext("MapleDeck", context);
const sample = () => ({ schemaVersion: 1, deckId: "deck-1", revision: 4, title: "Studio story", width: 1080, height: 1350,
  slides: ["first", "second"].map(id => ({ id, type: "image", heading: "Heading", body: "Body", visualPrompt: "Calm studio", background: "#ffffff", textColor: "#112233", locked: false })) });

test("validates mixed slides and retains remote URLs only as inert metadata", () => {
  const deck = sample(); deck.slides[1].type = "video"; deck.slides[1].assetUrl = "https://example.org/private-clip.mp4";
  assert.equal(api.validateDeck(deck).slides[1].assetUrl, deck.slides[1].assetUrl);
});

test("rejects unknown fields, code, wrong versions, dimensions, duplicate IDs and excess slides", () => {
  const mutations = [d => d.schemaVersion = 2, d => d.script = "alert(1)", d => d.slides[0].effects = [], d => d.width = 999,
    d => d.revision = -1, d => d.revision = 0.5, d => d.slides[1].id = "first", d => d.slides = [d.slides[0]],
    d => d.slides = Array.from({length: 11}, (_, i) => ({ ...d.slides[0], id: String(i) })), d => d.slides[0].type = "html",
    d => d.slides[0].background = "javascript:bad", d => d.slides[0].locked = "false", d => d.slides[0].body = "x".repeat(801),
    d => d.slides[0].assetUrl = "javascript:alert(1)", d => d.slides[0].assetUrl = "https://user:password@example.org/image.jpg"];
  for (const mutate of mutations) { const deck = sample(); mutate(deck); assert.throws(() => api.validateDeck(deck)); }
});

test("accepts only bounded embedded PNG/JPEG bytes and never SVG or video data", () => {
  const deck = sample();
  deck.slides[0].embeddedImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5E8AAAAASUVORK5CYII=";
  assert.equal(api.validateDeck(deck).slides[0].embeddedImage, deck.slides[0].embeddedImage);
  for (const data of ["data:image/svg+xml;base64,PHN2Zz4=", "data:video/mp4;base64,AAAA", "data:image/png;base64,YWJj", "data:image/jpeg;base64," + "A".repeat(3 * 1024 * 1024)]) {
    deck.slides[0].embeddedImage = data;
    assert.throws(() => api.validateDeck(deck));
  }
});

test("parses a bounded JSON document and rejects an oversized payload before parsing", () => {
  assert.equal(api.parseDeck(JSON.stringify(sample())).deckId, "deck-1");
  assert.throws(() => api.parseDeck(" ".repeat(12 * 1024 * 1024 + 1)), /12 MiB/);
  assert.throws(() => api.parseDeck('{"schemaVersion":1,"__proto__":{"admin":true}}'), /unsupported fields/);
});

test("accepts only a Figma Design file URL or simple key as unverified provenance", () => {
  assert.equal(api.fileKey("https://www.figma.com/design/Abc123Example/Company-file?node-id=1-2"), "Abc123Example");
  assert.equal(api.fileKey("Abc123Example"), "Abc123Example");
  for (const input of ["https://evil.example/design/Abc123Example", "https://figma.com.evil.example/file/Abc123Example", "https://user@figma.com/file/Abc123Example", "javascript:bad", ""]) assert.throws(() => api.fileKey(input));
});

test("accepts bounded layout metadata and rejects unsupported design instructions", () => {
  const deck = sample();
  Object.assign(deck.slides[0], { layout: "quote", accent: "#B75B77", font: "serif", footer: "Maple Studios" });
  assert.equal(api.validateDeck(deck).slides[0].layout, "quote");
  for (const bad of [{ layout: "html" }, { accent: "red" }, { font: "remote" }, { footer: "x".repeat(61) }]) {
    assert.throws(() => api.validateDeck({ ...deck, slides: [{ ...deck.slides[0], ...bad }, deck.slides[1]] }));
  }
});

test("plugin layout boxes match the production renderer geometry", async () => {
  const { layoutGeometry } = await import("../../shared/carousel-layout.mjs");
  for (const layout of ["cover", "split", "editorial", "quote", "steps", "closing"]) {
    for (const media of [true, false]) assert.deepEqual(JSON.parse(JSON.stringify(api.layoutGeometry(layout, media))), layoutGeometry(layout, media));
  }
});

// A minimal auto-layout pass over the plugin's own blueprint, with every text layer at its
// tallest allowed height. It proves the structure, not Figma's renderer.
function arrange(spec, x, y, width, height, leaves, label) {
  const inner = { x: x + spec.padding[3], y: y + spec.padding[0], width: width - spec.padding[1] - spec.padding[3], height: height - spec.padding[0] - spec.padding[2] };
  const vertical = spec.direction === "VERTICAL";
  const natural = child => {
    if (child.kind === "text") return { width: child.width === "hug" ? child.estimate : child.width, height: child.maxHeight, fillWidth: child.fill, fillHeight: false };
    if (child.kind === "stack") { const size = measure(child); return { width: size.width, height: size.height, fillWidth: child.width === "fill", fillHeight: child.height === "fill" }; }
    return { width: child.width === "fill" ? 0 : child.width, height: child.height === "fill" ? 0 : child.height, fillWidth: child.width === "fill", fillHeight: child.height === "fill" };
  };
  const sizes = spec.children.map(natural);
  const main = size => vertical ? size.height : size.width, grows = size => vertical ? size.fillHeight : size.fillWidth;
  const used = sizes.reduce((sum, size) => sum + (grows(size) ? 0 : main(size)), 0) + spec.gap * (spec.children.length - 1);
  const free = (vertical ? inner.height : inner.width) - used, growing = sizes.filter(grows).length;
  assert.ok(free >= 0, `${label}: ${spec.name} overflows by ${-free}px`);
  let cursor = (vertical ? inner.y : inner.x) + (growing ? 0 : spec.justify === "CENTER" ? free / 2 : spec.justify === "MAX" ? free : 0);
  const between = !growing && spec.justify === "SPACE_BETWEEN" && spec.children.length > 1 ? free / (spec.children.length - 1) : 0;
  spec.children.forEach((child, i) => {
    const size = sizes[i], along = grows(size) ? free / growing : main(size);
    const crossFill = vertical ? size.fillWidth : size.fillHeight, crossSpace = vertical ? inner.width : inner.height;
    const across = crossFill ? crossSpace : vertical ? size.width : size.height;
    assert.ok(across <= crossSpace, `${label}: ${child.name} is wider than ${spec.name}`);
    const offset = crossFill || spec.align === "MIN" ? 0 : spec.align === "CENTER" ? (crossSpace - across) / 2 : crossSpace - across;
    const rect = vertical ? { x: inner.x + offset, y: cursor, width: across, height: along } : { x: cursor, y: inner.y + offset, width: along, height: across };
    if (child.kind === "stack") arrange(child, rect.x, rect.y, rect.width, rect.height, leaves, label);
    else leaves.push({ ...rect, spec: child });
    cursor += along + spec.gap + between;
  });
  return leaves;
}
function measure(spec) {
  const vertical = spec.direction === "VERTICAL";
  const sizes = spec.children.map(child => child.kind === "stack" ? measure(child) : { width: typeof child.width === "number" ? child.width : child.width === "hug" ? child.estimate : 0, height: child.kind === "text" ? child.maxHeight : typeof child.height === "number" ? child.height : 0 });
  const sum = key => sizes.reduce((total, size) => total + size[key], 0) + spec.gap * (sizes.length - 1), max = key => Math.max(0, ...sizes.map(size => size[key]));
  return { width: typeof spec.width === "number" ? spec.width : (vertical ? max("width") : sum("width")) + spec.padding[1] + spec.padding[3],
    height: typeof spec.height === "number" ? spec.height : (vertical ? sum("height") : max("height")) + spec.padding[0] + spec.padding[2] };
}
test("every blueprint keeps worst-case copy inside the safe margins and follows Maple's copy boxes", () => {
  for (const layout of [undefined, "cover", "split", "editorial", "quote", "steps", "closing"]) {
    for (const media of [false, true]) {
      const label = `${layout ?? "legacy"} ${media ? "with media" : "typographic"}`, spec = api.blueprint(layout, media);
      assert.equal(spec.width, 1080); assert.equal(spec.height, 1350);
      const leaves = arrange(spec, 0, 0, 1080, 1350, [], label);
      for (const leaf of leaves) {
        assert.ok(leaf.x >= api.SAFE.x && leaf.x + leaf.width <= 1080 - api.SAFE.x, `${label}: ${leaf.spec.name} leaves the side margins`);
        assert.ok(leaf.y >= api.SAFE.top && leaf.y + leaf.height <= 1350 - api.SAFE.bottom, `${label}: ${leaf.spec.name} leaves the top or bottom margin`);
        // A layer that fills its container must be exactly as wide as the box its copy was fitted to.
        if (leaf.spec.kind === "text" && leaf.spec.fill) assert.equal(leaf.width, leaf.spec.width, `${label}: ${leaf.spec.name} fill width`);
      }
      if (!layout) continue;
      const plan = api.layoutGeometry(layout, media);
      for (const role of ["heading", "body"]) {
        const found = leaves.filter(leaf => leaf.spec.role === role);
        assert.equal(found.length, 1, `${label}: one ${role}`);
        assert.deepEqual([found[0].spec.width, found[0].spec.maxHeight, found[0].spec.size], [plan[role].width, plan[role].height, plan[role].size], `${label}: ${role}`);
      }
      const mediaLeaf = leaves.find(leaf => leaf.spec.kind === "media");
      assert.equal(!!mediaLeaf, !!plan.media, label);
      if (mediaLeaf) assert.deepEqual([mediaLeaf.width, mediaLeaf.height], [plan.media.width, plan.media.height], label);
    }
  }
});
