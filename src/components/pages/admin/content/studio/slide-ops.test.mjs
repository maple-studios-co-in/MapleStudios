import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { changedSlide, moveSlide, dropPosition, moveSlideById, selectionAfterDelete, removeSlide, removeKeepingSelection, changeOne, changeEvery, moveBy, duplicateSlide, addSlide, stepSelection, maxSlides } = loadModule("./slide-ops.ts", import.meta.url);
const deck = (count) => Array.from({ length: count }, (_, n) => ({ id: `s${n + 1}`, heading: `Slide ${n + 1}`, locked: n === 0, sourceIds: [`src${n}`] }));
const ids = (slides) => slides.map((slide) => slide.id).join(" ");

test("reorder moves one slide and leaves the input untouched", () => {
  const slides = deck(4);
  assert.equal(ids(moveSlide(slides, 0, 2)), "s2 s3 s1 s4");
  assert.equal(ids(moveSlide(slides, 3, 0)), "s4 s1 s2 s3");
  assert.equal(ids(slides), "s1 s2 s3 s4");
  for (const [from, to] of [[1, 1], [-1, 2], [0, 4], [9, 0]]) assert.equal(moveSlide(slides, from, to), slides);
});

test("a drop lands before or after the slide it was dropped on", () => {
  const slides = deck(5);
  assert.equal(ids(moveSlideById(slides, "s1", "s3", "after")), "s2 s3 s1 s4 s5");
  assert.equal(ids(moveSlideById(slides, "s1", "s3", "before")), "s2 s1 s3 s4 s5");
  assert.equal(ids(moveSlideById(slides, "s5", "s2", "before")), "s1 s5 s2 s3 s4");
  assert.equal(ids(moveSlideById(slides, "s5", "s2", "after")), "s1 s2 s5 s3 s4");
  assert.equal(moveSlideById(slides, "s2", "s2", "after"), slides, "dropping a slide on itself changes nothing");
  assert.equal(moveSlideById(slides, "s2", "s1", "after"), slides, "dropping just after the previous slide changes nothing");
  assert.equal(moveSlideById(slides, "missing", "s1", "before"), slides);
  assert.equal(dropPosition(0, 4, "after"), 4);
});

test("after a delete the next slide is selected, or the previous one at the end", () => {
  const slides = deck(4);
  assert.equal(selectionAfterDelete(slides, "s2"), "s3");
  assert.equal(selectionAfterDelete(slides, "s4"), "s3");
  assert.equal(selectionAfterDelete(slides, "s1"), "s2");
  assert.equal(selectionAfterDelete(slides, "missing"), "s1");
  const removed = removeSlide(slides, "s2");
  assert.equal(ids(removed.slides), "s1 s3 s4");
  assert.equal(removed.selected, "s3");
});

test("a deck never drops below two slides", () => {
  assert.equal(removeSlide(deck(2), "s1"), null);
  assert.equal(removeSlide(deck(3), "missing"), null);
});

test("duplicate copies everything but the id, sits after the original and is selected", () => {
  const slides = deck(3);
  const result = duplicateSlide(slides, "s1", "copy");
  assert.equal(ids(result.slides), "s1 copy s2 s3");
  assert.equal(result.selected, "copy");
  assert.deepEqual(result.slides[1], { ...slides[0], id: "copy" });
  result.slides[1].sourceIds.push("changed");
  assert.deepEqual(slides[0].sourceIds, ["src0"], "the copy does not share arrays with the original");
  assert.equal(duplicateSlide(deck(maxSlides), "s1", "copy"), null, "a full deck refuses a copy");
  assert.equal(duplicateSlide(slides, "missing", "copy"), null);
});

test("a new slide goes after the selection and a full deck refuses it", () => {
  const added = addSlide(deck(3), { id: "new" }, "s1");
  assert.equal(ids(added.slides), "s1 new s2 s3");
  assert.equal(added.selected, "new");
  assert.equal(ids(addSlide(deck(3), { id: "new" }).slides), "s1 s2 s3 new");
  assert.equal(addSlide(deck(maxSlides), { id: "new" }), null);
});

test("stepping through slides stops at both ends", () => {
  const slides = deck(3);
  assert.equal(stepSelection(slides, "s1", 1), "s2");
  assert.equal(stepSelection(slides, "s3", 1), "s3");
  assert.equal(stepSelection(slides, "s1", -1), "s1");
  assert.equal(stepSelection(slides, "missing", 1), "s2");
  assert.equal(stepSelection([], "s1", 1), "");
});

test("undo and redo land on the slide they changed", () => {
  const slides = deck(4);
  const edited = slides.map((slide) => (slide.id === "s3" ? { ...slide, heading: "Edited" } : slide));
  assert.equal(changedSlide(slides, edited), "s3");
  assert.equal(changedSlide(edited, slides), "s3");
  assert.equal(changedSlide(slides, [...slides.slice(0, 2), { id: "new" }, ...slides.slice(2)]), "new", "an added slide");
  assert.equal(changedSlide(slides, slides.filter((slide) => slide.id !== "s2")), "s3", "the slide that took a removed slide's place");
  assert.equal(changedSlide(slides, slides.slice(0, 3)), "s3", "the new last slide when the last was removed");
  assert.equal(changedSlide(slides, [...slides].reverse()), null, "a reorder alone keeps the selection");
  assert.equal(changedSlide(slides, slides), null);
});

test("removing a slide other than the selected one leaves the selection where it was", () => {
  const slides = deck(4);
  // The selected slide itself: the selection moves to its neighbour, as before.
  assert.equal(removeKeepingSelection(slides, "s2", "s2").selected, "s3");
  // Another slide: the selection stays.
  assert.deepEqual(removeKeepingSelection(slides, "s4", "s2"), { slides: slides.slice(0, 3), selected: "s2" });
  assert.equal(removeKeepingSelection(slides, "s1", "s3").selected, "s3");
  // A selection that names no slide falls back to the neighbour of the removed one.
  assert.equal(removeKeepingSelection(slides, "s1", "gone").selected, "s2");
  assert.equal(removeKeepingSelection(deck(2), "s1", "s2"), null);
});

test("a slide moved by a key or a menu becomes the selection, as one moved by dragging does", () => {
  const slides = deck(3);
  const later = moveBy(slides, "s1", 1);
  assert.equal(ids(later.slides), "s2 s1 s3");
  assert.equal(later.selected, "s1");
  assert.equal(moveBy(slides, "s1", -1), null);
  assert.equal(moveBy(slides, "s3", 1), null);
  assert.equal(moveBy(slides, "missing", 1), null);
});

test("a change by id touches that slide only, and a change to every slide leaves protected ones alone", () => {
  const slides = deck(3);
  const one = changeOne(slides, "s2", { heading: "New" });
  assert.equal(one[1].heading, "New");
  assert.equal(one[0], slides[0]);
  assert.equal(changeOne(slides, "missing", { heading: "New" }), slides);
  const every = changeEvery(slides, { footer: "Maple" });
  // The first slide of the fixture deck is protected.
  assert.equal(every[0], slides[0]);
  assert.deepEqual(every.slice(1).map((slide) => slide.footer), ["Maple", "Maple"]);
});
