import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
const require = createRequire(import.meta.url);
const compiled = ts.transpileModule(readFileSync(new URL("./CarouselResultPreview.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const loadedModule = { exports: {} };
new Function("require", "module", "exports", compiled)(require, loadedModule, loadedModule.exports);
const { CarouselResultPreview } = loadedModule.exports;

test("twenty completed jobs mount only the selected result's canvases and none when collapsed", () => {
  let mounted = 0;
  function Canvas() { mounted++; return React.createElement("canvas", { width: 1080, height: 1350 }); }
  const history = selected => renderToStaticMarkup(React.createElement("section", null,
    Array.from({ length: 20 }, (_, job) => React.createElement("article", { key: job },
      React.createElement(CarouselResultPreview, { open: selected === job, onToggle() {}, label: `complete carousel ${job} · 6 slides` },
        Array.from({ length: 6 }, (_, slide) => React.createElement(Canvas, { key: slide }))),
      React.createElement("button", null, "Apply result")))));
  const closed = history(null);
  assert.equal(mounted, 0);
  assert.equal((closed.match(/Apply result/g) ?? []).length, 20);
  assert.equal((closed.match(/aria-expanded="false"/g) ?? []).length, 20);
  const open = history(4);
  assert.equal(mounted, 6);
  assert.equal((open.match(/<canvas/g) ?? []).length, 6);
  assert.equal((open.match(/aria-expanded="true"/g) ?? []).length, 1);
  mounted = 0;
  assert.doesNotMatch(history(null), /<canvas/);
  assert.equal(mounted, 0);
});
