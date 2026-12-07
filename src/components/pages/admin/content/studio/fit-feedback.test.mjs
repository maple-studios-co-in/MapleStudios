import assert from "node:assert/strict";
import { test } from "node:test";
import * as geometry from "../../../../../../shared/carousel-layout.mjs";
import { loadModule } from "./load-module.mjs";
const { fitFeedback, notesFor, fieldLevel, advisedLength } = loadModule("./fit-feedback.ts", import.meta.url);
const slide = (overrides = {}) => ({ heading: "Ideas with room to grow", body: "One clear idea per slide.", background: "#FBF0F3", textColor: "#48232E", layout: "cover", ...overrides });
const words = (count) => Array.from({ length: count }, () => "word").join(" ");

test("copy that fits its layout reports nothing to fix", () => {
  const report = fitFeedback(slide(), geometry);
  assert.equal(report.ok, true);
  assert.equal(report.moved, false);
  assert.equal(report.drawnLayout, "cover");
  assert.deepEqual(report.notes, []);
  assert.deepEqual(report.counts.heading, { length: 23, advised: 60, limit: 160 });
});

test("the report agrees with the renderer's own check for every layout", () => {
  for (const layout of ["cover", "split", "editorial", "quote", "steps", "closing"]) for (const assetId of [undefined, "asset"]) for (const size of [10, 60, 140, 400]) {
    const value = slide({ layout, assetId, heading: words(Math.ceil(size / 6)), body: words(size) });
    const checked = geometry.checkCarouselFit(value), report = fitFeedback(value, geometry);
    assert.equal(report.ok, checked.valid, `${layout} ${assetId} ${size}`);
    assert.equal(report.drawnLayout, checked.layout);
    assert.equal(report.moved, checked.valid && checked.layout !== layout);
  }
});

test("copy that only fits the editorial layout says which field moved the slide and why", () => {
  let body = words(20);
  while (geometry.checkCarouselFit(slide({ layout: "split", assetId: "a", body })).layout === "split") body += " " + words(10);
  const value = slide({ layout: "split", assetId: "a", body });
  assert.equal(geometry.checkCarouselFit(value).valid, true, "still fits editorial");
  const report = fitFeedback(value, geometry);
  assert.equal(report.ok, true);
  assert.equal(report.moved, true);
  assert.equal(report.drawnLayout, "editorial");
  const [note] = notesFor(report, "body").filter((entry) => entry.level === "warning");
  assert.match(note.message, /Body is too long for the Split layout/);
  assert.match(note.why, /drawn with the Editorial layout instead/);
  assert.equal(notesFor(report, "heading").some((entry) => entry.level === "warning"), false, "the heading is not blamed");
  assert.equal(fieldLevel(report, "body"), "warning");
});

test("copy that fits nowhere is an error on that field and blocks export", () => {
  const report = fitFeedback(slide({ heading: words(120) }), geometry);
  assert.equal(report.ok, false);
  assert.equal(fieldLevel(report, "heading"), "error");
  assert.match(notesFor(report, "heading")[0].why, /36px/);
  assert.equal(fieldLevel(report, "body"), null);
});

test("classic slides are warned, not blocked, because only the canvas measures them exactly", () => {
  const report = fitFeedback(slide({ layout: undefined, body: words(400) }), geometry);
  assert.equal(report.ok, true);
  assert.equal(report.drawnLayout, undefined);
  assert.equal(fieldLevel(report, "body"), "warning");
  assert.match(notesFor(report, "body")[0].why, /canvas shows the exact result/);
});

test("weak contrast blocks a styled slide and warns on a classic one", () => {
  const weak = { background: "#FFFFFF", textColor: "#BBBBBB" };
  const styled = fitFeedback(slide(weak), geometry);
  assert.equal(styled.ok, false);
  assert.equal(fieldLevel(styled, "colors"), "error");
  assert.match(notesFor(styled, "colors")[0].why, /contrast ratio of 1\.9; 4\.5 is needed/);
  const classic = fitFeedback(slide({ ...weak, layout: undefined }), geometry);
  assert.equal(classic.ok, true);
  assert.equal(fieldLevel(classic, "colors"), "warning");
  assert.equal(fieldLevel(fitFeedback(slide({ background: "not-a-color" }), geometry), "colors"), null);
});

test("long but fitting copy gets a quiet length note", () => {
  const report = fitFeedback(slide({ layout: "editorial", heading: "A heading that runs comfortably past the sixty character house limit" }), geometry);
  assert.equal(report.ok, true);
  assert.equal(fieldLevel(report, "heading"), "info");
  assert.match(notesFor(report, "heading")[0].why, new RegExp(`under ${advisedLength.heading} characters`));
});

test("issues the renderer reports about other fields are passed on and block export", () => {
  const checks = { contrastRatio: geometry.contrastRatio, checkCarouselFit: (value) => ({ layout: value.layout, valid: false, issues: ["Spec line exceeds readable space.", "Button label is too long.", "Footer exceeds readable space.", "Something new."] }) };
  const report = fitFeedback(slide({ layout: "panel-left", spec: "x", button: "y" }), checks);
  assert.equal(report.ok, false);
  assert.equal(report.moved, false);
  assert.deepEqual(report.notes.map((note) => [note.field, note.level, note.message]), [
    ["spec", "error", "Spec line exceeds readable space."], ["button", "error", "Button label is too long."],
    ["footer", "error", "Footer exceeds readable space."], ["other", "error", "Something new."],
  ]);
});

test("a slide held in its layout by a spec line or button says why it was not moved", () => {
  const checks = { contrastRatio: geometry.contrastRatio, checkCarouselFit: (value) => ({ layout: value.layout, valid: false, issues: ["Heading exceeds readable space."] }) };
  const held = fitFeedback(slide({ layout: "panel-left", button: "See the range" }), checks);
  assert.match(notesFor(held, "heading")[0].why, /cannot move to Editorial because that layout has no spec line or button/);
  const plain = fitFeedback(slide({ layout: "editorial" }), checks);
  assert.match(notesFor(plain, "heading")[0].why, /Even in the roomier Editorial layout/);
});

test("a keyword that needs a second line is told it must fit one line, a word or two", () => {
  // The shared module moves a keyword that does not fit to Editorial; the note must say what the layout asks for.
  const checks = {
    contrastRatio: () => 10,
    checkCarouselFit: (value) => ({ layout: value.layout === "keyword" && value.heading.length > 9 ? "editorial" : value.layout, valid: true, issues: [] }),
    oneLineHeading: (layout) => layout === "keyword",
  };
  const base = { heading: "Book a free review today", body: "One line.", layout: "keyword", background: "#FFFFFF", textColor: "#111111" };
  const long = fitFeedback(base, checks);
  assert.equal(long.ok, true);
  assert.equal(long.moved, true);
  assert.equal(long.drawnLayout, "editorial");
  const [note] = notesFor(long, "heading");
  assert.equal(note.message, "The keyword has to fit on one line.");
  assert.match(note.why, /a word or two/);
  assert.match(note.why, /drawn with the Editorial layout instead/);
  assert.equal(fitFeedback({ ...base, heading: "Start now" }, checks).moved, false);
  // Any other layout keeps the usual wording, and so does a module that does not say which layouts are one line.
  assert.match(notesFor(fitFeedback({ ...base, layout: "cover" }, { ...checks, checkCarouselFit: () => ({ layout: "editorial", valid: true, issues: [] }) }), "heading")[0].message, /too long for the Cover layout/);
  assert.match(notesFor(fitFeedback(base, { ...checks, oneLineHeading: undefined }), "heading")[0].message, /too long for the Keyword layout/);
});
