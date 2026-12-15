import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Runs the panel's inline script against stand-ins for the DOM and the two windows Figma puts above it.
// In Figma (desktop, 6 December 2026) plugin replies arrive from the top window, not from the direct parent frame.
function panel() {
  const html = readFileSync(new URL("./ui.html", import.meta.url), "utf8");
  const script = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
  const elements = new Map();
  const element = id => { if (!elements.has(id)) elements.set(id, { id, disabled: false, hidden: true, textContent: "", value: "", files: [] }); return elements.get(id); };
  const sent = [];
  const parent = { postMessage: message => sent.push(message) };
  const top = { name: "figma" };
  const window = {};
  const context = { window, parent, top, document: { getElementById: element }, URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} }, Blob };
  vm.runInNewContext(script, context);
  return { element, sent, parent, top, receive: (source, pluginMessage) => window.onmessage({ source, data: { pluginMessage } }) };
}

test("a reply from Figma's top window ends the busy state and shows the result", () => {
  const ui = panel();
  ui.element("export").onclick();
  assert.equal(ui.element("import").disabled, true);
  assert.equal(ui.sent.length, 1);
  ui.receive(ui.top, { type: "error", text: "Select all 2–10 Maple slide frames to export." });
  assert.equal(ui.element("import").disabled, false);
  assert.equal(ui.element("export").disabled, false);
  assert.equal(ui.element("status").textContent, "Select all 2–10 Maple slide frames to export.");
});

test("a reply from the direct parent frame is accepted too", () => {
  const ui = panel();
  ui.element("export").onclick();
  ui.receive(ui.parent, { type: "status", text: "Imported." });
  assert.equal(ui.element("export").disabled, false);
  assert.equal(ui.element("status").textContent, "Imported.");
});

test("a manifest reply offers the download named after the deck and revision", () => {
  const ui = panel();
  ui.element("export").onclick();
  ui.receive(ui.top, { type: "manifest", manifest: { deckId: "deck-1", revision: 4, frames: [] } });
  assert.equal(ui.element("download").hidden, false);
  assert.equal(ui.element("download").download, "carousel-deck-1-r4-figma.json");
});

test("a message from any other window is ignored", () => {
  const ui = panel();
  ui.element("export").onclick();
  ui.receive({ name: "another frame" }, { type: "status", text: "spoofed" });
  assert.equal(ui.element("export").disabled, true);
  assert.notEqual(ui.element("status").textContent, "spoofed");
});
