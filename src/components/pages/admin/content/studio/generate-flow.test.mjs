import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { costCheckIsDue, refusalDropsEstimate, resultAtStake, saveWarning, resultBlock, whileRunning, opensGenerate, appliesItself, arrivesApplied, appliedItselfNotice } = loadModule("./generate-flow.ts", import.meta.url);

const due = { open: true, onResults: false, canGenerate: true, loaded: true, defaultsLoading: false, stylesFailed: false, hasStyle: true, hasEstimate: false, refused: false, clean: true, busy: false, pending: false, running: false, locked: false, overRoom: false, partOnly: false };

test("the cost is checked unasked only when nothing stands in the way, and never while the item is locked", () => {
  assert.equal(costCheckIsDue(due), true);
  // A locked item sends no request, so a check that can never start is not announced as due.
  assert.equal(costCheckIsDue({ ...due, locked: true }), false);
  for (const [key, value] of Object.entries({ open: false, onResults: true, canGenerate: false, loaded: false, defaultsLoading: true, stylesFailed: true, hasStyle: false, hasEstimate: true, refused: true, clean: false, busy: true, pending: true, running: true, overRoom: true, partOnly: true }))
    assert.equal(costCheckIsDue({ ...due, [key]: value }), false, key);
});

test("a refused request drops the cost on screen so it is checked again; a failure that may be retried keeps it", () => {
  for (const status of [400, 403, 409, 422, 429]) assert.equal(refusalDropsEstimate(status), true, String(status));
  for (const status of [undefined, 500, 502, 503, 200]) assert.equal(refusalDropsEstimate(status), false, String(status));
});

test("a result is at stake only for the revision that is saved now", () => {
  const ready = { state: "generated", revision: 7, result: [{}] }, running = { state: "running", revision: 7 };
  assert.equal(resultAtStake([ready, running], 7), "ready");
  assert.equal(resultAtStake([running], 7), "running");
  assert.equal(resultAtStake([{ state: "queued" }], 7), "running");
  assert.equal(resultAtStake([ready, running], 8), null, "made for an older revision: already unusable, nothing left to lose");
  assert.equal(resultAtStake([{ state: "applied", revision: 7 }, { state: "failed", revision: 7 }, { state: "generated", revision: 7 }], 7), null);
  assert.equal(resultAtStake([ready], undefined), null);
});

test("Save warns before it makes a result unusable, and says the cost is not returned", () => {
  assert.equal(saveWarning(null), null);
  assert.match(saveWarning("ready"), /waiting to be used/);
  assert.match(saveWarning("running"), /being generated/);
  for (const stake of ["ready", "running"]) { assert.match(saveWarning(stake), /makes that result unusable/); assert.match(saveWarning(stake), /not returned/); assert.match(saveWarning(stake), /Save anyway\?$/); }
});

test("with unsaved edits the result line never tells the person to save, and offers to discard them instead", () => {
  const free = { canApply: true, dirty: false, otherDirty: false, conflict: false };
  assert.equal(resultBlock(free), null);
  const edits = resultBlock({ ...free, dirty: true });
  assert.equal(edits.action, "discard");
  assert.match(edits.reason, /Undo or discard them/);
  assert.match(edits.reason, /Do not save them first/);
  assert.doesNotMatch(edits.reason, /Save your (own )?edits first/);
  const elsewhere = resultBlock({ ...free, otherDirty: true });
  assert.equal(elsewhere.action, null);
  assert.match(elsewhere.reason, /Saving anything on this item first makes the result unusable/);
  assert.deepEqual(resultBlock({ ...free, canApply: false, dirty: true }), { reason: "Your role cannot change this carousel.", action: null });
  assert.equal(resultBlock({ ...free, conflict: true, dirty: true }).action, null);
  assert.match(whileRunning, /Do not save/);
});

test("the cost check opens by itself only for a start that asked for it, on an empty deck, for someone who may generate", () => {
  const ok = { canGenerate: true, savedSlides: 0, stylesFailed: false };
  assert.equal(opensGenerate({ generate: true }, ok), true);
  // The box told this person AI is not offered here; the studio must not open the dialog because the server would let their role in.
  assert.equal(opensGenerate({ generate: false }, ok), false);
  assert.equal(opensGenerate({}, ok), false);
  assert.equal(opensGenerate(undefined, ok), false);
  assert.equal(opensGenerate({ generate: true }, { ...ok, canGenerate: false }), false);
  assert.equal(opensGenerate({ generate: true }, { ...ok, savedSlides: 4 }), false);
  assert.equal(opensGenerate({ generate: true }, { ...ok, stylesFailed: true }), false);
});

test("a cost and its refusal are always dropped together, wherever the studio drops one", () => {
  const source = readFileSync(new URL("./useCarouselStudio.ts", import.meta.url), "utf8");
  const bare = source.split("\n").filter((line) => /setEstimate\(null\)|setEstimateError\(null\)/.test(line) && !/function dropEstimate|const dropEstimate/.test(line));
  assert.deepEqual(bare, [], "use dropEstimate() so a refusal never outlives the request it was about");
  assert.match(source, /dropEstimate/);
});

test("one illustration, or a carousel for a deck with no saved slides, goes onto the slides by itself; nothing else does", () => {
  assert.equal(appliesItself("image", 0), true);
  assert.equal(appliesItself("image", 7), true);
  assert.equal(appliesItself("carousel", 0), true);
  // A carousel that would replace saved slides, and new copy, wait to be used.
  assert.equal(appliesItself("carousel", 1), false);
  assert.equal(appliesItself("storyboard", 0), false);
  assert.equal(appliesItself("storyboard", 5), false);
});

test("a result that applies itself does so only when nothing else is at stake", () => {
  const free = { block: null, locked: false, pending: false, dialogOpen: false, otherRunning: false, otherReady: false };
  assert.equal(arrivesApplied(free), true);
  // Unsaved edits, a conflict or a role that cannot change the deck: it waits as an offer.
  assert.equal(arrivesApplied({ ...free, block: { reason: "You have unsaved edits on these slides.", action: "discard" } }), false);
  // Using one result makes every other result for the same slides unusable, so nothing is applied over another request.
  assert.equal(arrivesApplied({ ...free, otherRunning: true }), false);
  assert.equal(arrivesApplied({ ...free, otherReady: true }), false);
  // Nor while the person is confirming something, has a dialog open, or the item is locked.
  for (const key of ["pending", "dialogOpen", "locked"]) assert.equal(arrivesApplied({ ...free, [key]: true }), false, key);
});

test("what is said after a result applied itself names the slide, and points to a carousel's notes nobody was shown first", () => {
  assert.equal(appliedItselfNotice("image", 3, 0), "The illustration is on slide 3 and saved. The version before it is kept under Results.");
  assert.equal(appliedItselfNotice("carousel", 0, 0), "Your carousel is on the slides and saved. Check each slide, then export it or send it for review.");
  assert.match(appliedItselfNotice("carousel", 0, 1), /left 1 thing to check, under Results/);
  assert.match(appliedItselfNotice("carousel", 0, 4), /left 4 things to check, under Results/);
});
