import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
const compiled = ts.transpileModule(readFileSync(new URL("./reel-plan.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loadedModule = { exports: {} };
new Function("module", "exports", compiled)(loadedModule, loadedModule.exports);
const { planProblems, cleanScenes, cuesByScene, seconds, cleanRegister, registerProblems, cueSheetProblem } = loadedModule.exports;
const scene = (id, durationMs = 4000, extra = {}) => ({ id, durationMs, onScreenText: "Point", narration: "", visualDirection: "", ...extra });
const source = { sourceUrl: "https://example.org/source", readOn: "2026-12-03" };

test("a plain storyboard has no problems and is sent unchanged", () => {
  const scenes = [scene("a"), scene("b")];
  assert.deepEqual(planProblems(scenes, []), []);
  assert.deepEqual(cleanScenes(scenes), scenes);
});

test("checked claims need an https source and a read date; attributed claims need a name", () => {
  const claims = [
    { id: "1", text: "Unchecked", status: "unverified" },
    { id: "2", text: "Dropped", status: "cut" },
    { id: "3", text: "No source", status: "verified" },
    { id: "4", text: "Plain http", status: "verified", sourceUrl: "http://example.org", readOn: "2026-12-03" },
    { id: "5", text: "No name", status: "attributed", ...source },
  ];
  assert.deepEqual(planProblems([scene("a", 4000, { claims })], []), [
    "Scene 1: a verified or attributed claim needs an https source link and the date it was read.",
    "Scene 1: a source link must start with https://.",
    "Scene 1: say whose claim an attributed claim is.",
  ]);
  assert.deepEqual(planProblems([scene("a", 4000, { claims: [{ id: "6", text: "Named", status: "attributed", attributedTo: "Example Vendor", ...source }] })], []), []);
  assert.deepEqual(planProblems([scene("a", 4000, { claims: [{ id: "7", text: " ", status: "unverified" }] })], []), ["Scene 1: write each claim, or remove the empty one."]);
});

test("beats must be named and exist, and shots must start inside their scene", () => {
  assert.deepEqual(planProblems([scene("a", 2000, { beatId: "gone", shots: [{ id: "s", startMs: 2000, description: "" }] })], [{ id: "b", name: " " }]), [
    "Name every beat.",
    "Scene 1: choose a beat from this storyboard.",
    "Scene 1: start each shot inside the scene.",
  ]);
});

test("blank optional fields and empty lists are left out of the saved storyboard", () => {
  const cleaned = cleanScenes([scene("a", 4000, { beatId: "", startsOn: "  ", shots: [], claims: [{ id: "c", text: " Fast ", status: "verified", sourceUrl: " https://example.org/a ", readOn: "2026-12-03", attributedTo: "Left over" }] }), scene("b", 4000, { startsOn: " Aap ", shots: [{ id: "s", startMs: 0, description: "Desk", startsOn: "" }] })]);
  assert.deepEqual(cleaned[0], { ...scene("a"), claims: [{ id: "c", text: "Fast", status: "verified", sourceUrl: "https://example.org/a", readOn: "2026-12-03" }] });
  assert.deepEqual(cleaned[1], { ...scene("b"), startsOn: "Aap", shots: [{ id: "s", startMs: 0, description: "Desk" }] });
});

test("cues are grouped under the scene they fall in, with the rest after the end", () => {
  const { groups, after } = cuesByScene([scene("a", 4000), scene("b", 3000)], [{ timeMs: 0, name: "Start" }, { timeMs: 3999, name: "Edge" }, { timeMs: 4000, name: "Cut" }, { timeMs: 7000, name: "Late" }]);
  assert.deepEqual(groups.map((g) => [g.sceneId, g.startMs, g.endMs, g.cues.map((c) => c.name)]), [["a", 0, 4000, ["Start", "Edge"]], ["b", 4000, 7000, ["Cut"]]]);
  assert.deepEqual(after.map((c) => c.name), ["Late"]);
  assert.equal(seconds(3730), "3.73 s");
  assert.equal(seconds(4000), "4 s");
});

test("the register drops links to removed scenes and asks for a description and https links", () => {
  const asset = { id: "x", description: " Rack photo ", sourceUrl: "", licence: "", licenceCode: " CC0 ", credit: "", sceneIds: ["a", "gone"] };
  assert.deepEqual(cleanRegister([asset], [scene("a")]), [{ id: "x", description: "Rack photo", sourceUrl: "", licence: "", licenceCode: "CC0", credit: "", sceneIds: ["a"] }]);
  assert.deepEqual(registerProblems([asset]), []);
  assert.deepEqual(registerProblems([{ ...asset, description: " ", sourceUrl: "ftp://example.org" }]), ["Say what each asset is.", "Use https links for asset sources, or leave the link empty."]);
});

test("spreadsheet files and oversized sheets are refused before they are read", () => {
  assert.match(cueSheetProblem({ name: "Sound sheet.XLSX", size: 100 }), /Export the sheet as CSV/);
  assert.equal(cueSheetProblem({ name: "cues.pdf", size: 100 }), "Choose a .csv file.");
  assert.match(cueSheetProblem({ name: "cues.csv", size: 60001 }), /60 KB/);
  assert.equal(cueSheetProblem({ name: "cues.csv", size: 0 }) === null, false);
  assert.equal(cueSheetProblem({ name: "cues.csv", size: 500 }), null);
});

test("a link or date the server would refuse is named before saving, whatever the claim's status", () => {
  const claims = [
    { id: "1", text: "Not checked yet", status: "unverified", sourceUrl: "http://example.org/page" },
    { id: "2", text: "Dropped", status: "cut", sourceUrl: "www.example.org" },
    { id: "3", text: "Checked", status: "verified", sourceUrl: "https://example.org/source", readOn: "2999-01-01" },
    { id: "4", text: "Checked", status: "unverified", readOn: "2026-02-31" },
  ];
  const problems = planProblems([scene("a", 4000, { claims })], []);
  assert.ok(problems.includes("Scene 1: a source link must start with https://."));
  assert.ok(problems.includes("Scene 1: the date a source was read must be a real date that is not in the future."));
  assert.deepEqual(planProblems([scene("a", 4000, { claims: [{ id: "5", text: "Not checked yet", status: "unverified", ...source }] })], []), []);
});
