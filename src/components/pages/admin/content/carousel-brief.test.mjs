import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
const compiled = ts.transpileModule(readFileSync(new URL("./carousel-brief.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loadedModule = { exports: {} };
new Function("module", "exports", compiled)(loadedModule, loadedModule.exports);
const { cleanBrief, carouselRequest, estimateQuery, sameRequest, briefFieldValue, skillSummary, guidanceSummary } = loadedModule.exports;
const options = { slideCount: 6, imageCount: 2, styleId: "maple-editorial" };
const automatic = { automatic: true, selected: [] };

test("a blank brief sends nothing and stated fields are trimmed", () => {
  assert.equal(cleanBrief({ audience: "  ", goal: "" }), undefined);
  assert.deepEqual(cleanBrief({ audience: " Store owners ", takeaway: "" }), { audience: "Store owners" });
  assert.deepEqual(carouselRequest(options, { audience: " " }, automatic), options);
});

test("automatic skill selection sends no list, and choosing none is still an explicit choice", () => {
  assert.equal("skillIds" in carouselRequest(options, {}, automatic), false);
  assert.equal(new URLSearchParams(estimateQuery(carouselRequest(options, {}, automatic))).has("skillIds"), false);
  // Ticked skills are ignored while automatic selection is on.
  assert.equal("skillIds" in carouselRequest(options, {}, { automatic: true, selected: ["a"] }), false);
  const none = carouselRequest(options, {}, { automatic: false, selected: [] });
  assert.deepEqual(none.skillIds, []);
  assert.equal(new URLSearchParams(estimateQuery(none)).get("skillIds"), "none");
  const two = carouselRequest(options, { goal: "Teach" }, { automatic: false, selected: ["a", "b"] });
  const query = new URLSearchParams(estimateQuery(two));
  assert.equal(query.get("skillIds"), "a,b");
  assert.equal(query.get("goal"), "Teach");
  assert.equal(query.get("slideCount"), "6");
});

test("an estimate stops being current as soon as the brief, the skills or the options change", () => {
  const estimated = carouselRequest(options, { audience: "Store owners", goal: "Teach" }, automatic);
  assert.equal(sameRequest(undefined, estimated), false);
  assert.equal(sameRequest(estimated, carouselRequest(options, { goal: "Teach ", audience: "Store owners" }, automatic)), true);
  assert.equal(sameRequest(estimated, carouselRequest(options, { audience: "Founders", goal: "Teach" }, automatic)), false);
  assert.equal(sameRequest(estimated, carouselRequest(options, { audience: "Store owners" }, automatic)), false);
  assert.equal(sameRequest(estimated, carouselRequest({ ...options, slideCount: 5 }, { audience: "Store owners", goal: "Teach" }, automatic)), false);
  assert.equal(sameRequest(estimated, carouselRequest(options, { audience: "Store owners", goal: "Teach" }, { automatic: false, selected: [] })), false);
  assert.equal(sameRequest(carouselRequest(options, {}, { automatic: false, selected: ["a"] }), carouselRequest(options, {}, { automatic: false, selected: ["a"] })), true);
});

test("an editable line shows what was resolved until the requester types, and clearing it returns to the default", () => {
  const assumed = { value: "Teach the reader something useful about the topic.", source: "assumed" };
  assert.equal(briefFieldValue({}, "goal", assumed), assumed.value);
  assert.equal(briefFieldValue({ goal: "Start conversations" }, "goal", assumed), "Start conversations");
  assert.equal(briefFieldValue({ goal: "" }, "goal", assumed), "");
  assert.equal(cleanBrief({ goal: "" }), undefined);
  assert.equal(briefFieldValue({}, "takeaway", { value: "", source: "missing" }), "");
  assert.equal(briefFieldValue({}, "audience", undefined), "");
});

test("the estimate names skills and other guidance without their text", () => {
  assert.equal(skillSummary([{ id: "a", name: "Brand voice", version: 2 }, { id: "b", name: "Self-check", version: 1, shortened: true }]), "Writing skills: Brand voice, Self-check (shortened to fit the size limit).");
  assert.match(skillSummary([], { brandVoice: true, preferences: 0, references: 0, learnedRules: 0, skillsReadable: false }), /does not include the skills library/);
  assert.match(skillSummary([], { brandVoice: true, preferences: 0, references: 0, learnedRules: 0, skillsReadable: true }), /No approved writing skills are in use/);
  assert.equal(guidanceSummary(undefined), "");
  assert.equal(guidanceSummary({ brandVoice: true, preferences: 2, references: 1, learnedRules: 3, skillsReadable: true, style: { id: "maple-editorial", name: "Maple Editorial", revision: 4 } }), "Also shaping the copy: the Maple Editorial style, the brand voice in creative settings, 1 brand reference, 3 learned editorial rules, 2 approved preferences.");
  assert.equal(guidanceSummary({ brandVoice: false, preferences: 0, references: 0, learnedRules: 0, skillsReadable: true }), "");
});

test("image size and quality are part of the request only when the run generates illustrations", () => {
  const choice = { imageSize: "portrait", imageQuality: "high" };
  const illustrated = carouselRequest({ ...options, ...choice }, {}, automatic);
  assert.deepEqual(illustrated, { ...options, ...choice });
  const query = new URLSearchParams(estimateQuery(illustrated));
  assert.equal(query.get("imageSize"), "portrait");
  assert.equal(query.get("imageQuality"), "high");
  const typography = carouselRequest({ ...options, imageCount: 0, ...choice }, {}, automatic);
  assert.equal("imageSize" in typography, false);
  assert.equal("imageQuality" in typography, false);
  assert.equal(new URLSearchParams(estimateQuery(typography)).has("imageSize"), false);
  assert.equal(new URLSearchParams(estimateQuery(carouselRequest(options, {}, automatic))).has("imageQuality"), false, "a request without a choice leaves the server's default in place");
});

test("changing the image size or quality makes the estimate on screen stale", () => {
  const estimated = carouselRequest({ ...options, imageSize: "square", imageQuality: "low" }, {}, automatic);
  assert.equal(sameRequest(estimated, carouselRequest({ ...options, imageSize: "square", imageQuality: "low" }, {}, automatic)), true);
  assert.equal(sameRequest(estimated, carouselRequest({ ...options, imageSize: "portrait", imageQuality: "low" }, {}, automatic)), false);
  assert.equal(sameRequest(estimated, carouselRequest({ ...options, imageSize: "square", imageQuality: "medium" }, {}, automatic)), false);
  // With no illustrations the choice is not part of the request, so changing it does not invalidate anything.
  const plain = { ...options, imageCount: 0 };
  assert.equal(sameRequest(carouselRequest({ ...plain, imageSize: "square", imageQuality: "low" }, {}, automatic), carouselRequest({ ...plain, imageSize: "portrait", imageQuality: "high" }, {}, automatic)), true);
});

test("a character is part of an illustrated request only, and no choice sends no field", () => {
  const id = "0123456789abcdef01234567";
  const withCharacter = carouselRequest({ ...options, characterId: id }, {}, automatic);
  assert.equal(withCharacter.characterId, id);
  assert.equal(new URLSearchParams(estimateQuery(withCharacter)).get("characterId"), id);
  const none = carouselRequest({ ...options, characterId: "" }, {}, automatic);
  assert.equal("characterId" in none, false);
  assert.deepEqual(none, carouselRequest(options, {}, automatic), "a run without a character is the request it always was");
  assert.equal(new URLSearchParams(estimateQuery(none)).has("characterId"), false);
  assert.equal("characterId" in carouselRequest({ ...options, imageCount: 0, characterId: id }, {}, automatic), false, "no illustrations, no character");
  assert.equal(sameRequest(withCharacter, carouselRequest({ ...options, characterId: id }, {}, automatic)), true);
  assert.equal(sameRequest(withCharacter, none), false, "choosing or removing a character makes the estimate stale");
  assert.equal(sameRequest(withCharacter, carouselRequest({ ...options, characterId: "fedcba9876543210fedcba98" }, {}, automatic)), false);
});

test("team estimates belong to one saved channel and cannot confirm quick generation", () => {
  const options = { slideCount: 6, imageCount: 3, styleId: "maple-editorial" };
  const skills = { automatic: true, selected: [] };
  const quick = carouselRequest(options, {}, skills);
  const team = carouselRequest({ ...options, agentChannel: "instagram" }, {}, skills);
  assert.equal(new URLSearchParams(estimateQuery(team)).get("agentChannel"), "instagram");
  assert.equal(sameRequest(quick, team), false);
  assert.equal(sameRequest(team, { ...team, agentChannel: "linkedin" }), false);
  assert.equal(sameRequest(team, team), true);
});

test("creative direction belongs to a saved channel and changes the estimate", () => {
  const request = carouselRequest({...options, agentChannel: "instagram", direction: "field-guide"}, {}, automatic);
  assert.equal(new URLSearchParams(estimateQuery(request)).get("direction"), "field-guide");
  assert.equal(sameRequest(request, {...request, direction: "photo-essay"}), false);
  assert.equal(carouselRequest({...options, direction:"bold-type"}, {}, automatic).direction, undefined);
});

test("the estimate is bound to the pitch, photograph and placement choice", () => {
  const selection = { ...options, agentChannel: "instagram", direction: "field-guide", pitchId: "pitch", productId: "photo", productMode: "place" };
  const request = carouselRequest(selection, {}, automatic);
  const params = new URLSearchParams(estimateQuery(request));
  for (const k of ["productMode", "productId", "pitchId"]) {
    assert.equal(params.get(k), selection[k]);
    assert.equal(sameRequest(request, { ...request, [k]: "different" }), false);
  }
  assert.deepEqual(carouselRequest({ ...selection, agentChannel: undefined }, {}, automatic), options);
  assert.equal(carouselRequest({ ...selection, imageCount: 0 }, {}, automatic).productId, undefined);
});

test("photography passes are opt-in, reflected in the estimate, and cleared for a brief or text only",()=>{
 const opts={...options,agentChannel:"instagram",direction:"field-guide",finish:"premium",takes:3};
 const row=carouselRequest(opts,{},automatic);
 const query=new URLSearchParams(estimateQuery(row));
 assert.equal(query.get("finish"),"premium");
 assert.equal(query.get("takes"),"3");
 assert.equal(sameRequest(row,{...row,finish:"directed"}),false);
 assert.equal(sameRequest(row,{...row,takes:undefined}),false);
 assert.equal(carouselRequest({...opts,agentChannel:undefined},{},automatic).finish,undefined);
 assert.equal(carouselRequest({...opts,imageCount:0},{},automatic).takes,undefined);
});
