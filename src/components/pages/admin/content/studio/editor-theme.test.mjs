import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

function loadTheme() {
  return loadModule("./editor-theme.ts", import.meta.url, () => ({
    useSyncExternalStore: (_subscribe, read) => read(),
  }));
}

test("white by default, with explicit light and dark preferences restored on reload", (t) => {
  const values = new Map();
  globalThis.window = { localStorage: {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
  } };
  t.after(() => { delete globalThis.window; });
  let editor = loadTheme();
  assert.equal(editor.useEditorTheme(), "light");
  assert.equal(editor.surface("light")["--background"], "#ffffff");
  for (const choice of ["dark", "light"]) {
    editor.setEditorTheme(choice);
    editor = loadTheme();
    assert.equal(editor.useEditorTheme(), choice);
    assert.equal(editor.surface(choice).colorScheme, choice);
  }
});

test("theme can be switched for the session with storage blocked", () => {
  const editor = loadTheme();
  assert.equal(editor.useEditorTheme(), "light");
  editor.setEditorTheme("dark");
  assert.equal(editor.useEditorTheme(), "dark");
});

test("editor text and actions meet 4.5:1 contrast in both themes", () => {
  const { surface } = loadTheme();
  function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map((pair) => {
      const c = parseInt(pair, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  }
  for (const theme of ["light", "dark"]) {
    const palette = surface(theme);
    for (const [text, background] of [
      ["foreground", "background"], ["muted-foreground", "muted"], ["muted-foreground", "studio-stage"],
      ["primary-foreground", "primary"], ["accent-foreground", "accent"], ["secondary-foreground", "secondary"],
      ["studio-select", "background"], ["studio-ok", "background"], ["studio-warn", "background"],
    ]) {
      const a = luminance(palette["--" + text]), b = luminance(palette["--" + background]);
      assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, theme + " " + text);
    }
  }
});
