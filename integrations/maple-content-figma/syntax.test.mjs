// The Figma plugin sandbox runs code.js as written: there is no bundler or transpiler in this
// folder. Newer syntax (object spread, optional chaining, ??, a bare catch) is a load-time
// syntax error there, so the file is held to ES2017.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";

test("code.js parses as ES2017 and declares no network access", async t => {
  const source = readFileSync(new URL("./code.js", import.meta.url), "utf8");
  let acorn;
  try { acorn = await import("acorn"); } catch { return t.skip("acorn is not installed; run from a checkout with the repository's dev dependencies"); }
  assert.doesNotThrow(() => acorn.parse(source, { ecmaVersion: 2017, sourceType: "script" }));
  assert.throws(() => acorn.parse("const a = { ...b };", { ecmaVersion: 2017 }), "the parser really rejects newer syntax");
  for (const name of ["fetch", "XMLHttpRequest", "WebSocket", "importScripts"]) assert.ok(!new RegExp(`\\b${name}\\s*\\(`).test(source), `${name} must not be called in the plugin`);
  const manifest = JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.networkAccess, { allowedDomains: ["none"] });
  const ui = readFileSync(new URL("./ui.html", import.meta.url), "utf8");
  assert.match(ui, /connect-src 'none'/); assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|src="http/.test(ui));
});
