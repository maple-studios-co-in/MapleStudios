import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

const { costDisplay } = loadModule("./cost-display.ts", import.meta.url);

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
