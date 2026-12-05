import { readFileSync } from "node:fs";
import ts from "typescript";

/** Loads a dependency-free TypeScript module for `node --test`, as the other content tests do. */
export function loadModule(name, base, requireFn = () => ({})) {
  const source = readFileSync(new URL(name, base), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", compiled)(requireFn, loaded, loaded.exports);
  return loaded.exports;
}
