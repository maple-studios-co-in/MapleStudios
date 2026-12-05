import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { createHistory, record, select, undo, redo, canUndo, canRedo, historyLimit } = loadModule("./editor-history.ts", import.meta.url);
const deck = (...headings) => headings.map((heading, n) => ({ id: `s${n + 1}`, heading }));

test("undo and redo walk back and forward through slide edits", () => {
  let history = createHistory(deck("One", "Two"), "s1");
  assert.equal(canUndo(history), false);
  history = record(history, deck("One!", "Two"), "s1");
  history = record(history, deck("One!", "Two?"), "s2");
  assert.deepEqual(history.present.value, deck("One!", "Two?"));
  history = undo(history);
  assert.deepEqual(history.present, { value: deck("One!", "Two"), selected: "s1" });
  history = undo(history);
  assert.deepEqual(history.present.value, deck("One", "Two"));
  assert.equal(undo(history), history, "undo at the start is a no-op");
  assert.equal(canRedo(history), true);
  history = redo(redo(history));
  assert.deepEqual(history.present, { value: deck("One!", "Two?"), selected: "s2" });
  assert.equal(redo(history), history, "redo at the end is a no-op");
});

test("a new edit after undo discards the redo branch", () => {
  let history = record(createHistory(deck("A"), "s1"), deck("B"), "s1");
  history = record(undo(history), deck("C"), "s1");
  assert.equal(canRedo(history), false);
  assert.deepEqual(undo(history).present.value, deck("A"));
});

test("typing in one field within the window is a single undo step", () => {
  let history = createHistory(deck("", "Two"), "s1");
  "Hello".split("").forEach((_, n) => {
    history = record(history, deck("Hello".slice(0, n + 1), "Two"), "s1", { group: "heading:s1", at: 1000 + n * 200 });
  });
  assert.equal(history.past.length, 1);
  assert.deepEqual(undo(history).present.value, deck("", "Two"));
});

test("a pause, another field, another slide or a selection change starts a new step", () => {
  const start = createHistory(deck("", ""), "s1");
  const typed = record(start, deck("H", ""), "s1", { group: "heading:s1", at: 0 });
  assert.equal(record(typed, deck("Hi", ""), "s1", { group: "heading:s1", at: 5000 }).past.length, 2, "pause");
  assert.equal(record(typed, deck("H", "B"), "s1", { group: "body:s1", at: 100 }).past.length, 2, "another field");
  assert.equal(record(typed, deck("H", "B"), "s2", { group: "heading:s2", at: 100 }).past.length, 2, "another slide");
  assert.equal(record(select(typed, "s2"), deck("Hi", ""), "s1", { group: "heading:s1", at: 100 }).past.length, 2, "selection change");
  assert.equal(record(typed, deck("Hi", ""), "s1", { at: 100 }).past.length, 2, "ungrouped edit");
});

test("a change that alters nothing is not recorded, and selecting is never a step", () => {
  const history = createHistory(deck("A", "B"), "s1");
  assert.equal(record(history, deck("A", "B"), "s1"), history);
  const moved = select(history, "s2");
  assert.equal(moved.past.length, 0);
  assert.equal(moved.present.selected, "s2");
  // Undo returns to the slide that was being worked on, not to wherever the deck was first opened.
  assert.equal(undo(record(moved, deck("A", "B!"), "s2")).present.selected, "s2");
});

test("history is bounded", () => {
  let history = createHistory(0, "");
  for (let n = 1; n <= historyLimit + 25; n++) history = record(history, n, "");
  assert.equal(history.past.length, historyLimit);
  assert.equal(history.past[0].value, 25);
});
