import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { createKeyedCache } = loadModule("./keyed-cache.ts", import.meta.url);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the same key is loaded once, however many callers ask and however often", async () => {
  const cache = createKeyedCache();
  let loads = 0;
  const load = () => { loads++; return Promise.resolve("picture"); };
  const [a, b] = await Promise.all([cache.get("mira:4:ref", load), cache.get("mira:4:ref", load)]);
  assert.equal(a, "picture");
  assert.equal(b, "picture");
  assert.equal(await cache.get("mira:4:ref", load), "picture");
  assert.equal(loads, 1);
  await cache.get("mira:5:ref", load);
  assert.equal(loads, 2, "a new revision is a new key");
});

test("a failed load is forgotten, so it is tried again next time", async () => {
  const cache = createKeyedCache();
  let attempt = 0;
  const load = () => (++attempt === 1 ? Promise.reject(new Error("offline")) : Promise.resolve("picture"));
  await assert.rejects(cache.get("a", load), /offline/);
  await tick();
  assert.equal(cache.has("a"), false);
  assert.equal(await cache.get("a", load), "picture");
  assert.equal(attempt, 2);
});

test("past the limit the least recently used entry is dropped and handed back for release", async () => {
  const released = [];
  const cache = createKeyedCache({ limit: 2, onEvict: (value) => released.push(value) });
  await cache.get("a", () => Promise.resolve("A"));
  await cache.get("b", () => Promise.resolve("B"));
  // Reading "a" makes it the most recent, so "b" is the one to go.
  await cache.get("a", () => Promise.resolve("never"));
  await cache.get("c", () => Promise.resolve("C"));
  await tick();
  assert.deepEqual(released, ["B"]);
  assert.equal(cache.size, 2);
  assert.equal(cache.has("a"), true);
  assert.equal(cache.has("b"), false);
});
