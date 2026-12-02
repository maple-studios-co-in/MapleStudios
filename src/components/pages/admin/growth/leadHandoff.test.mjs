import assert from "node:assert/strict";
import test from "node:test";
import { toNextActionInput } from "./leadHandoff.ts";

test("clearing a saved follow-up sends explicit null across the JSON request boundary", () => {
  const patch = JSON.parse(JSON.stringify({ nextAction: toNextActionInput("", "", true) }));
  assert.deepEqual(patch, { nextAction: null });
});

test("creating a lead without a follow-up omits the optional field", () => {
  const body = JSON.parse(JSON.stringify({ nextAction: toNextActionInput("", "", false) }));
  assert.deepEqual(body, {});
});

test("saving a scheduled follow-up retains its instant and trims the next step", () => {
  assert.deepEqual(toNextActionInput("2026-12-03T04:30:00.000Z", "  Review the website before calling  ", true), {
    at: "2026-12-03T04:30:00.000Z",
    note: "Review the website before calling",
  });
});
