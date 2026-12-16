import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./studio/load-module.mjs";
const { nextMonth, monthDays, draftSelection, addDrafts } = loadModule("./month-plan.ts", import.meta.url);
const fixture = () => ({
  saved: [null, null, null],
  result: {
    strategy: {
      slots: ["instagram", "linkedin", "instagram"].map((channel, day) => ({ day, channel, time: "13:00" })),
    },
    concepts: { ideas: ["One", "Two", "Three"].map((title) => ({ title, hook: "Opening" })) },
  },
});

test("month rollover handles leap years and December", () => {
  assert.equal(nextMonth("2026-12-16"), "2027-01-01");
  assert.equal(monthDays("2028-02-01"), 29);
  assert.equal(monthDays("2027-02-01"), 28);
  assert.equal(monthDays("2027-04-01"), 30);
});
test("approval validates selected edits and platform conflicts before any write", () => {
  const plan = fixture();
  const edit = { day: 0, time: "13:00", title: "Revision", hook: "Hook" };
  assert.throws(() => draftSelection(plan, { 2: edit }, [0, 2]), /same platform/);
  assert.throws(() => draftSelection(plan, { 2: { ...edit, title: " " } }, [2]), /title/);
  assert.deepEqual(
    draftSelection(plan, { 1: edit }, [0, 1, 1]).map((p) => p.title),
    ["One", "Revision"],
  );
});
test("partial failure resumes with only the remaining approved slots", async () => {
  let plan = fixture();
  const calls = [];
  const run = () =>
    addDrafts(
      plan,
      {},
      [0, 2],
      async (post) => {
        calls.push(post.index);
        if (calls.length === 2) throw Error("Collision");
        return { id: "post-" + post.index };
      },
      (next) => {
        plan = next;
      },
    );
  await assert.rejects(run(), /Collision/);
  assert.deepEqual(plan.saved, ["post-0", null, null]);
  await run();
  assert.deepEqual(calls, [0, 2, 2]);
  assert.deepEqual(plan.saved, ["post-0", null, "post-2"]);
});
