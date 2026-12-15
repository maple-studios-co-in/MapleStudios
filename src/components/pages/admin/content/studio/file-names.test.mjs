import test from "node:test";
import assert from "node:assert/strict";
import { fileStem, slideFile } from "./file-names.ts";

test("files are named after the creative, in order, and never after Maple", () => {
  assert.equal(slideFile("Where a small restaurant loses bookings!", 0, 5, "png"), "where-a-small-restaurant-loses-bookings-01.png");
  assert.equal(slideFile("Deck", 9, 10, "jpg", true), "deck-10-poster.jpg");
  assert.equal(fileStem("../..\\ : * ?"), "carousel"); assert.equal(fileStem("दीपावली के ऑफ़र"), "दीपावली-के-ऑफ़र".normalize("NFC"));
  assert.ok(Array.from(fileStem("a ".repeat(200))).length <= 60); assert.ok(!fileStem("x".repeat(59) + " yz").endsWith("-"));
});
