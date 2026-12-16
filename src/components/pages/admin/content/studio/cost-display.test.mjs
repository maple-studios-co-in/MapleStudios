import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

const { confirmation, costDisplay } = loadModule("./cost-display.ts", import.meta.url);

test("the confirmation rounds up to a cent but keeps the full amount in the breakdown", () => {
  assert.deepEqual(costDisplay(154700), { ceiling: "$0.16", exact: "$0.1547" });
  assert.deepEqual(costDisplay(1), { ceiling: "$0.01", exact: "$0.000001" });
  assert.deepEqual(costDisplay(999999), { ceiling: "$1.00", exact: "$0.999999" });
});

test("whole cents, including a zero-cost run, stay unchanged", () => {
  for (const [micros, amount] of [[0, "$0.00"], [70000, "$0.07"], [1230000, "$1.23"]]) {
    assert.deepEqual(costDisplay(micros), { ceiling: amount, exact: amount });
  }
});

test("someone who may generate but not see money can go ahead, and is shown no amount", () => {
  const blind = confirmation({});
  assert.equal(blind.allowed, true); assert.equal(blind.amount, ""); assert.match(blind.note, /AI budget/); assert.doesNotMatch(blind.note, /[$₹0-9]/);
  assert.deepEqual(confirmation({ reservationMicros: 154700 }), { allowed: true, amount: " · up to $0.16", note: "" });
  // Nothing has been checked yet, so there is nothing to confirm.
  assert.equal(confirmation(null).allowed, false);
});
