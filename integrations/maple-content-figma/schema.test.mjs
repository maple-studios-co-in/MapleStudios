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
