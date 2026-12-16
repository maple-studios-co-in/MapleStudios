import test from "node:test";
import assert from "node:assert/strict";
import { loadModule } from "./studio/load-module.mjs";
const { performance, movable, conflicting, feedRows, workItems } = loadModule("./planner-tools.ts", import.meta.url);
function row(id, status = "idea", format = "carousel", channel = "instagram", day = 3) {
  const variant = { status, channel, intendedAt: "2027-01-0" + day + "T13:00:00.000Z" };
  return { variant, item: { id, format, variants: [variant] } };
}
test("only draft moves, including against hidden same-channel conflicts", () => {
  const a = row("a");
  assert.equal(movable(a), true);
  for (const state of ["approved", "published", "in_review"]) assert.equal(movable(row("c", state)), false);
  const locked = row("l");
  locked.item.publishingLock = "job";
  assert.equal(movable(locked), false);
  const archived = row("b");
  archived.item.archived = true;
  assert.equal(
    conflicting([a.item, archived.item, row("c", "idea", "carousel", "linkedin").item], a, a.variant.intendedAt),
    false,
  );
  assert.equal(conflicting([row("c", "approved").item], a, "2027-01-03T18:30:00+05:30"), true);
});
test("workload counts a creative once across channels and omits completed and archived work", () => {
  const a = row("a"),
    b = row("b");
  b.item.archived = true;
  const alternate = row("a","idea","carousel","linkedin").variant;
  a.item.variants.push(alternate);
  assert.deepEqual(workItems([a, {item:a.item,variant:alternate}, b, row("c", "published")]), [a.item]);
});
test("Instagram feed includes only grid formats newest first", () => {
  const a = row("a"),
    b = row("b", "approved", "reel", "instagram", 6);
  assert.deepEqual(feedRows([a, row("c", "idea", "story"), row("d", "idea", "image", "linkedin"), b]), [b, a]);
});
test("recommendations weight by views within the same platform and publication month in India", () => {
  const p = (format, views, interactions, channel = "instagram", publishedAt = "2026-12-31T18:31:00Z") => ({
    format,
    views,
    interactions,
    channel,
    publishedAt,
  });
  const entries = [
    p("reel", 900, 45),
    p("reel", 100, 35),
    p("image", 500, 25),
    p("image", 500, 25),
    p("image", 100, 91, "linkedin"),
    p("image", 100, 88, "instagram", "2026-12-31T18:29:59Z"),
  ];
  assert.equal(performance(entries.slice(1), "2027-01").suggestions.length, 0);
  const result = performance(entries, "2027-01");
  assert.equal(result.suggestions.length, 1);
  assert.equal(result.suggestions[0].first.rate, 8);
  assert.equal(result.suggestions[0].next.rate, 5);
  assert.equal(
    performance([p("reel", 10, 1), p("image", 10, 1), p("image", 10, 1), p("reel", 10, 1)], "2027-01").suggestions
      .length,
    0,
  );
});
