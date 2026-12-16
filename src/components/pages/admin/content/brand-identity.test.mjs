import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import * as layout from "../../../../../shared/carousel-layout.mjs";
const compiled = ts.transpileModule(readFileSync(new URL("./brand-identity.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exported = {};
new Function("exports", "require", compiled)(exported, () => layout);
const { initialStyle, visualProblem } = exported;
const options = [{ id: "general" }, { id: "identity" }, { id: "existing" }];
test("existing decks keep their active style, new ones open with the approved identity", () => {
  assert.equal(initialStyle(options, "existing", "identity", "general"), "existing");
  assert.equal(initialStyle(options, undefined, "identity", "general"), "identity");
  assert.equal(initialStyle(options, "archived", "missing", "general"), "general");
  assert.equal(initialStyle([], undefined, "identity", "missing"), "");
});
test("a reference is optional and each direction needs a distinct usable brief", () => {
  const visual = {
    background: "#ffffff",
    foreground: "#202020",
    photography: "Daylight",
    typography: "Left aligned",
    routes: { "field-guide": "A", "photo-essay": "B", "bold-type": "C" },
  };
  assert.equal(visualProblem(), "");
  assert.equal(visualProblem(visual), "");
  assert.match(visualProblem({ ...visual, foreground: "#fafafa" }), /contrast/);
  assert.ok(visualProblem({ ...visual, photography: " " }));
  assert.ok(visualProblem({ ...visual, routes: { ...visual.routes, "bold-type": " a " } }));
});
