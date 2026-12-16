import assert from "node:assert/strict";
import test from "node:test";
import { asOffer, choices, splitOffers, toggleOffer } from "./offers.ts";

const o = (name, group = "service", active = true) => ({ id: name, name, group, active, leads: 0 });
const list = [o("Keeri", "product"), o("Shoku", "product"), o("Voice agent", "ai"), o("Website"), o("Print", "service", false)];
test("an offer is recognised however it was typed, and other tags are left alone", () => {
  assert.equal(asOffer(" shoku ", list), "Shoku");
  assert.equal(asOffer("expo-2026", list), undefined);
  assert.deepEqual(splitOffers(["WEBSITE", "expo-2026", "Website", "Keeri", "print"], list), { offers: ["Website", "Keeri", "Print"], others: ["expo-2026"] });
});
test("turning an offer on and off keeps the rest", () => {
  assert.deepEqual(toggleOffer(["delhi"], "Keeri"), ["delhi", "Keeri"]);
  assert.deepEqual(toggleOffer(["keeri", "delhi"], "Keeri"), ["delhi"]);
});
test("a removed offer is not suggested, yet stays on a lead that has it", () => {
  const shown = (tags) => choices(list, tags).flatMap((g) => g.items.map((i) => i.name));
  assert.deepEqual(shown([]), ["Keeri", "Shoku", "Voice agent", "Website"]);
  assert.deepEqual(shown(["print"]), ["Keeri", "Shoku", "Voice agent", "Website", "Print"]);
  assert.deepEqual(choices([o("Keeri", "product")], []).map((g) => g.label), ["Our products"]);
});
