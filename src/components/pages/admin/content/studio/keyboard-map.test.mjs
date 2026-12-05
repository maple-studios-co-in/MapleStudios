import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { editorCommand, isTypingTarget, shortcuts } = loadModule("./keyboard-map.ts", import.meta.url);
const idle = { typing: false }, typing = { typing: true };

test("Cmd and Ctrl shortcuts work everywhere, including while typing", () => {
  for (const mod of [{ metaKey: true }, { ctrlKey: true }]) for (const context of [idle, typing]) {
    assert.equal(editorCommand({ key: "z", ...mod }, context), "undo");
    assert.equal(editorCommand({ key: "Z", shiftKey: true, ...mod }, context), "redo");
    assert.equal(editorCommand({ key: "y", ...mod }, context), "redo");
    assert.equal(editorCommand({ key: "s", ...mod }, context), "save");
    assert.equal(editorCommand({ key: "d", ...mod }, context), "duplicate");
  }
});

test("plain keys move between slides only when nothing is being typed", () => {
  for (const key of ["ArrowUp", "ArrowLeft", "k", "K"]) assert.equal(editorCommand({ key }, idle), "previous");
  for (const key of ["ArrowDown", "ArrowRight", "j", "J"]) assert.equal(editorCommand({ key }, idle), "next");
  for (const key of ["Delete", "Backspace"]) assert.equal(editorCommand({ key }, idle), "delete");
  for (const key of ["ArrowUp", "ArrowDown", "j", "k", "Delete", "Backspace", "+", "-", "0"]) assert.equal(editorCommand({ key }, typing), null, key);
});

test("Alt with an arrow moves the slide, and zoom keys are plain", () => {
  assert.equal(editorCommand({ key: "ArrowUp", altKey: true }, idle), "move-earlier");
  assert.equal(editorCommand({ key: "ArrowDown", altKey: true }, idle), "move-later");
  assert.equal(editorCommand({ key: "ArrowDown", altKey: true }, typing), null);
  assert.equal(editorCommand({ key: "+" }, idle), "zoom-in");
  assert.equal(editorCommand({ key: "=" }, idle), "zoom-in");
  assert.equal(editorCommand({ key: "-" }, idle), "zoom-out");
  assert.equal(editorCommand({ key: "0" }, idle), "zoom-fit");
});

test("Escape always reaches the workspace; browser and unknown shortcuts are left alone", () => {
  assert.equal(editorCommand({ key: "Escape" }, typing), "escape");
  for (const event of [{ key: "r", metaKey: true }, { key: "-", ctrlKey: true }, { key: "s", metaKey: true, shiftKey: true }, { key: "z", ctrlKey: true, altKey: true }, { key: "a" }, { key: "Enter" }, { key: " " }])
    assert.equal(editorCommand(event, idle), null, JSON.stringify(event));
});

test("controls that need their own keys are treated as typing", () => {
  for (const target of [{ tagName: "TEXTAREA" }, { tagName: "SELECT" }, { tagName: "INPUT" }, { tagName: "INPUT", type: "text" }, { tagName: "INPUT", type: "color" }, { tagName: "INPUT", type: "file" }, { tagName: "DIV", isContentEditable: true }, { tagName: "BUTTON", role: "tab" }, { tagName: "DIV", role: "slider" }])
    assert.equal(isTypingTarget(target), true, JSON.stringify(target));
  for (const target of [null, undefined, { tagName: "BUTTON" }, { tagName: "DIV" }, { tagName: "INPUT", type: "checkbox" }, { tagName: "CANVAS" }])
    assert.equal(isTypingTarget(target), false, JSON.stringify(target));
});

test("the shortcut list names every required shortcut", () => {
  const listed = shortcuts.map((entry) => `${entry.keys} ${entry.action}`).join("\n");
  for (const expected of ["Cmd/Ctrl + Z", "Shift + Cmd/Ctrl + Z", "Cmd/Ctrl + S", "Cmd/Ctrl + D", "J / K", "Delete", "Esc"]) assert.ok(listed.includes(expected), expected);
});
