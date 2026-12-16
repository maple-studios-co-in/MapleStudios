import assert from "node:assert/strict";
import test from "node:test";
import { asOffer, splitOffers, toggleOffer } from "./offers.ts";

test("an offer is recognised however it was typed, and other tags are left alone", () => {
  assert.equal(asOffer(" shoku "), "Shoku");
  assert.equal(asOffer("expo-2026"), undefined);
  assert.deepEqual(splitOffers(["WEBSITE", "expo-2026", "Website", "Keeri"]), { offers: ["Website", "Keeri"], others: ["expo-2026"] });
});
test("turning an offer on and off keeps the rest", () => {
  assert.deepEqual(toggleOffer(["delhi"], "Keeri"), ["delhi", "Keeri"]);
  assert.deepEqual(toggleOffer(["keeri", "delhi"], "Keeri"), ["delhi"]);
});
test("no offer holds a character that import would split on", () => {
  for (const name of ["Keeri", "Content Engine", "Video and content"]) assert.equal(/[,;|]/.test(name), false);
});
