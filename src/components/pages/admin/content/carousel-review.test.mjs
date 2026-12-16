import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewCarousel } from "../../../../../shared/carousel-review.mjs";
const base = {
  heading: "Take the long way",
  body: "Look for the garden.",
  background: "#ffffff",
  textColor: "#111111",
  layout: "headline",
  type: "image",
};
const run = (cards) => reviewCarousel(cards.map((card) => ({ ...base, ...card })));
test("review detects repeated actions, flags numbers, preserves cited and locked copy", () => {
  const last = Object.freeze({ ...base, heading: "Ready, pour now", body: "Pour when ready. Save 30%.", locked: true });
  const report = run([{}, last]);
  assert.ok(report.findings.some((x) => x.index === 1 && x.reason.includes("action")));
  assert.ok(report.findings.some((x) => x.group === "Evidence"));
  assert.ok(!run([{}, { ...last, sourceIds: ["ref"] }]).findings.some((x) => x.group === "Evidence"));
  assert.equal(last.body, "Pour when ready. Save 30%.");
});
test("review distinguishes empty decks, duplicate Unicode headings and repeated photos", () => {
  assert.equal(reviewCarousel([]).clear, 0);
  const r = run([
    { heading: "Café!", assetId: "an-image" },
    { heading: "CAFÉ", assetId: "an-image" },
  ]);
  assert.equal(r.findings.filter((f) => f.group === "Sequence").length, 2);
  assert.equal(run([{}]).clear, 5);
});
test("flags style drift and illegible type, recalculates after correction", () => {
  const r = run([{ brand: "Flora" }, { brand: "Harbor", textColor: "#fefefe" }]);
  assert.ok(r.findings.some((f) => f.group === "Brand"));
  assert.ok(r.findings.some((f) => f.severity === "fix"));
  assert.equal(
    run([{ brand: "Flora" }, { brand: "Flora", heading: "Walk home", body: "Take the quiet way." }]).findings.length,
    0,
  );
});
