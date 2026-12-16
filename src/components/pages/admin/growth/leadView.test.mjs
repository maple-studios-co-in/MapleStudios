import assert from "node:assert/strict";
import test from "node:test";
import { chips, queues, whyEmpty } from "./leadView.ts";

const none = { stage: [], tags: "", q: "", owner: "", industry: "", city: "", hasEmail: false, hasPhone: false };
test("an empty day points at the leads this person can see", () => {
  const e = whyEmpty({ queue: "today", filtered: false, total: 8, matching: 8 });
  assert.deepEqual([e.title, e.body, e.act, e.label], ["No follow-ups due today", "You can see 8 leads in all.", "all", "Show all 8 leads"]);
  assert.equal(whyEmpty({ queue: "today", filtered: false, total: 1 }).label, "Show the lead");
  // The way on is there even before the count has arrived.
  assert.equal(whyEmpty({ queue: "today", filtered: false }).act, "all");
});
test("no matches and no records are different answers", () => {
  assert.equal(whyEmpty({ queue: "", filtered: true, total: 8, matching: 0 }).act, "clear");
  assert.equal(whyEmpty({ queue: "today", filtered: true, total: 8, matching: 0 }).title, "No leads match");
  for (const queue of queues.map((q) => q.id)) for (const filtered of [true, false]) assert.equal(whyEmpty({ queue, filtered, total: 0, matching: 0 }).title, "No leads yet");
});
test("a search that only fits elsewhere says where", () => {
  const e = whyEmpty({ queue: "overdue", filtered: true, total: 8, matching: 3 });
  assert.deepEqual([e.act, e.label, e.also], ["all", "Show all 3 in All leads", "clear"]);
});
test("every filter in force is listed, and removing one keeps the rest", () => {
  const f = { ...none, stage: ["new", "won"], tags: "website, content", city: "Pune", hasPhone: true, owner: "Old name" };
  const shown = chips(f, "Sana Kapoor", (s) => s);
  assert.deepEqual(shown.map((c) => c.label), ["new", "won", "Owner: Sana Kapoor", "Earlier owner: Old name", "Tag: website", "Tag: content", "City: Pune", "Has phone"]);
  assert.deepEqual(shown[0].without, { stage: ["won"] });
  assert.deepEqual(shown[4].without, { tags: "content" });
  assert.deepEqual(chips(none, "", (s) => s), []);
});
