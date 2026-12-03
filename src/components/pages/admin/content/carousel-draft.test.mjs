import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
const compiled = ts.transpileModule(readFileSync(new URL("./carousel-draft.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loadedModule = { exports: {} };
new Function("module", "exports", compiled)(loadedModule, loadedModule.exports);
const { hasCarouselEdits } = loadedModule.exports;
test("starter slides allow full generation and apply before the first deck save", () => {
  const initial = [{ id: "one", heading: "Item title", locked: false }, { id: "two", heading: "", locked: false }];
  assert.equal(hasCarouselEdits(structuredClone(initial), [], initial), false);
  for (const changed of [
    [{ ...initial[0], heading: "My draft" }, initial[1]],
    [{ ...initial[0], locked: true }, initial[1]],
    [...initial].reverse(),
    [...initial, { id: "three", heading: "", locked: false }],
  ]) assert.equal(hasCarouselEdits(changed, [], initial), true);
  assert.equal(hasCarouselEdits(initial, initial, []), false);
  assert.equal(hasCarouselEdits([{ ...initial[0], heading: "Edited" }, initial[1]], initial, []), true);
});
