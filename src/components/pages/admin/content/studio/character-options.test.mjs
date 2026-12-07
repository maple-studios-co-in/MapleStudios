import assert from "node:assert/strict";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const { characterViews, keptCharacter, characterImagePath, characterEstimateLine, jobCharacterLine } = loadModule("./character-options.ts", import.meta.url);
const id = (n) => String(n).repeat(24).slice(0, 24);
const character = (overrides = {}) => ({ id: id("a"), projectId: "p", name: "Mira", status: "approved", revision: 4,
  description: { ageRange: "an adult in their thirties", build: "slim", hair: "short", clothing: "a yellow raincoat", palette: "warm", personality: "curious", drawingStyle: "flat vector" },
  references: [{ assetId: id("b") }, { assetId: id("c") }], ...overrides });

test("only approved characters are offered, with their reference images in order", () => {
  const views = characterViews({ characters: [character(), character({ id: id("d"), name: "Pip", status: "draft" }), character({ id: id("e"), name: "Odo", status: "retired" }), character({ id: id("f"), name: "Lumo", references: [] })] });
  assert.deepEqual(views.map((view) => view.name), ["Mira", "Lumo"]);
  assert.deepEqual(views[0], { id: id("a"), name: "Mira", revision: 4, referenceIds: [id("b"), id("c")], summary: "an adult in their thirties · a yellow raincoat · flat vector" });
  assert.deepEqual(views[1].referenceIds, []);
});

test("a server that does not offer characters gives no list, and malformed entries are dropped", () => {
  for (const response of [undefined, null, {}, { error: "Not found" }, { characters: "none" }, []]) assert.equal(characterViews(response), null);
  assert.deepEqual(characterViews({ characters: [] }), []);
  assert.deepEqual(characterViews({ characters: [null, "x", { id: "short", name: "Bad", status: "approved" }, character({ name: "  " }), character({ id: id("1"), references: [{ assetId: "nope" }, { assetId: id("2") }, 7], description: null })] }),
    [{ id: id("1"), name: "Mira", revision: 4, referenceIds: [id("2")], summary: "" }]);
});

test("a chosen character that is no longer offered falls back to none", () => {
  const views = characterViews({ characters: [character()] });
  assert.equal(keptCharacter(id("a"), views), id("a"));
  assert.equal(keptCharacter(id("9"), views), "");
  assert.equal(keptCharacter(id("a"), null), "");
  assert.equal(keptCharacter("", views), "");
});

test("the reference image path is scoped to the project and the character", () => {
  assert.equal(characterImagePath("proj", id("a"), id("b")), `/projects/proj/studio/characters/${id("a")}/images/${id("b")}`);
});

test("the estimate and a finished run name the character that is used", () => {
  assert.equal(characterEstimateLine({ id: id("a"), name: "Mira", revision: 4, references: 2 }), "Character: Mira (revision 4). Its 2 reference images go with every illustration so it stays recognisable.");
  assert.equal(characterEstimateLine({ name: "Pip", references: 1 }), "Character: Pip. Its reference image goes with every illustration so it stays recognisable.");
  assert.equal(characterEstimateLine({ name: "Odo", revision: 2, references: 0 }), "Character: Odo (revision 2). It has no reference images to send.");
  assert.equal(characterEstimateLine(undefined), "");
  assert.equal(jobCharacterLine({ id: id("a"), revision: 4, name: "Mira" }), "Character: Mira · revision 4");
  assert.equal(jobCharacterLine(undefined), "");
  assert.equal(jobCharacterLine({ id: id("a") }), "");
});
