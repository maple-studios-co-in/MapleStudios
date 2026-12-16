import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./studio/load-module.mjs";
const { titleFromTopic, startRequest, startTopicLimit, startIntent } = loadModule("./carousel-start.ts", import.meta.url);

test("the title is the first sentence or line of what was typed, cut at a word", () => {
  assert.equal(titleFromTopic("Five checkout fixes small stores can ship this week"), "Five checkout fixes small stores can ship this week");
  assert.equal(titleFromTopic("Why your checkout loses orders. Three leaks we see in almost every small store, with the fix for each."), "Why your checkout loses orders");
  assert.equal(titleFromTopic("  Brand voice guides\n\nA voice guide people use fits on one page. What to cut."), "Brand voice guides");
  const long = titleFromTopic("How small direct to consumer stores can stop losing orders at the last step of checkout without redesigning the whole site or changing platform");
  assert.ok(long.length <= 91 && long.endsWith("…") && !long.includes("  "), long);
  assert.ok("How small direct to consumer stores can stop losing orders at the last step of checkout without redesigning".startsWith(long.slice(0, -1)));
  assert.equal(titleFromTopic("Pricing"), "Pricing");
  assert.equal(titleFromTopic("Can an AI\u2019s \u201cno\u201d be edited out?\nMicrosoft Research says so."), "Can an AI\u2019s \u201cno\u201d be edited out?");
  assert.equal(titleFromTopic("Is this the end of passwords?! Not yet."), "Is this the end of passwords?");
  assert.equal(titleFromTopic("   "), "Untitled carousel");
  // Punctuation alone is not a title, and an empty one would be refused when the item is created.
  for (const topic of ["...", "???", " . ", "—"]) assert.equal(titleFromTopic(topic), "Untitled carousel", topic);
  assert.equal(startRequest("???").title, "Untitled carousel");
});

test("a link on its own is named after where it points; a link in a sentence stays in the sentence", () => {
  assert.equal(titleFromTopic("https://www.example.test/blog/checkout-fixes?ref=1"), "Carousel from example.test");
  assert.equal(titleFromTopic("Turn https://example.test/post into a carousel"), "Turn https://example.test/post into a carousel");
});

test("the item to create carries everything typed as its brief, the carousel format and one channel", () => {
  const topic = "Five checkout fixes small stores can ship this week.\nAudience: owners of small D2C stores.";
  assert.deepEqual(startRequest(topic), { title: "Five checkout fixes small stores can ship this week", brief: topic, format: "carousel", channels: ["instagram"] });
  assert.deepEqual(startRequest(" Pricing ", { channel: "linkedin", ownerId: "u1" }), { title: "Pricing", brief: "Pricing", format: "carousel", channels: ["linkedin"], ownerId: "u1" });
  assert.equal(startRequest("x".repeat(startTopicLimit + 50)).brief.length, startTopicLimit);
  assert.equal("ownerId" in startRequest("A topic"), false);
});

test("the box asks the studio to open the cost check only where it offered generating", () => {
  assert.deepEqual(startIntent(true, "maple-editorial"), { generate: true, styleId: "maple-editorial" });
  assert.deepEqual(startIntent(true), { generate: true });
  // Told that AI is not available here: no style is carried and the dialog is not asked for.
  assert.deepEqual(startIntent(false, "maple-editorial"), { generate: false });
});
