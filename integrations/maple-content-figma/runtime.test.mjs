// The Plugin API stand-in verifies our document mutations and manifest contract.
// It does not claim visual fidelity or substitute for a live company-file pilot.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { runtime } from "./figma-mock.mjs";

const layouts = ["cover", "split", "editorial", "quote", "steps", "closing"];
const deck = () => ({schemaVersion:1,deckId:"deck-1",revision:7,title:"Company deck",width:1080,height:1350,slides:[
  {id:"opening",type:"image",heading:"Opening",body:"Editable body",visualPrompt:"Studio",background:"#ffffff",textColor:"#112233",locked:false},
  {id:"clip",type:"video",heading:"Video",body:"Keep the clip",visualPrompt:"",assetId:"clip-media",background:"#ffffff",textColor:"#112233",locked:true}
]});
const styled = (count = 6) => ({...deck(),slides:Array.from({length:count},(_,i)=>({id:`s${i+1}`,type:"image",heading:`Heading ${i+1}`,body:"Body copy for the slide.",visualPrompt:"",
  background:"#FBF0F3",textColor:"#48232E",accent:"#B75B77",font:"sans",footer:"Maple Studios",locked:false,layout:layouts[i%layouts.length]}))});
const load = async (r, value, target) => r.send({type:"import",json:JSON.stringify(value),...(target?{target}:{})});
const exportIt = r => r.send({type:"export",fileKey:"Abc123Company"});
const names = frame => frame.findAll().map(layer => layer.name);

test("creates native text/frame revisions and exports supported edits with baseline identities",async()=>{
  const r=runtime(); const result=await load(r,deck());
  assert.equal(result.type,"status"); assert.equal(r.pages.length,1);
  const frames=r.figma.currentPage.selection;
  assert.equal(frames[0].width,1080); assert.equal(frames[0].height,1350);
  const heading=r.role(frames[0],"heading")[0];
  assert.equal(heading.type,"TEXT"); assert.equal(heading.fontName.family,"Inter");
  heading.characters="Manual refinement";
  frames[1].x=-1160; // explicit canvas reordering
  const exported=await exportIt(r);
  assert.equal(exported.type,"manifest");
  const manifest=exported.manifest;
  assert.equal(manifest.revision,7); assert.equal(manifest.fileKey,"Abc123Company");
  assert.equal(manifest.frames[0].slideId,"clip"); assert.equal(manifest.frames[0].assetId,"clip-media");
  assert.equal(manifest.frames[0].posterOnly,true); assert.equal(manifest.frames[0].locked,true);
  assert.equal(manifest.frames[1].heading,"Manual refinement");
  assert.equal(manifest.frames[1].texts[0].nodeId,heading.id);
  assert.equal(manifest.frames[1].texts[0].color,"#112233");
  // Maple accepts frame node IDs only in Figma's own "page:node" form.
  for(const frame of manifest.frames) assert.match(frame.nodeId,/^[0-9]+:[0-9]+$/);
  await load(r,deck());
  assert.equal(r.pages.length,2); assert.equal(heading.characters,"Manual refinement");
});

test("refuses single, duplicate, incomplete and mixed-revision selections",async()=>{
  const r=runtime(); await load(r,deck());
  const frames=[...r.figma.currentPage.selection];
  r.figma.currentPage.selection=[frames[0]];
  assert.match((await exportIt(r)).text,/2–10/);
  r.figma.currentPage.selection=[frames[0],frames[0]];
  assert.match((await exportIt(r)).text,/Duplicate slide IDs/);
  const next=deck(); next.revision=8; await load(r,next);
  r.figma.currentPage.selection=[frames[0],r.figma.currentPage.selection[1]];
  assert.match((await exportIt(r)).text,/baseline revision/);
  // Maple rejects a return that omits a slide, so say so before the designer leaves Figma.
  await load(r,styled(3));
  r.figma.currentPage.selection=r.figma.currentPage.selection.slice(0,2);
  assert.match((await exportIt(r)).text,/has 3 slides and 2 are selected/);
});

test("refuses mixed text color and leaves no page or styles after missing fonts",async()=>{
  const r=runtime(); await load(r,deck());
  r.role(r.figma.currentPage.selection[0],"body")[0].fills=[{type:"SOLID",color:{r:0,g:0,b:0}}];
  assert.match((await exportIt(r)).text,/same solid/);
  const before=r.styles.size;
  r.figma.loadFontAsync=async()=>{throw new Error("Missing font");};
  assert.match((await load(r,deck())).text,/Inter Regular and Bold/);
  assert.equal(r.pages.length,1); assert.equal(r.styles.size,before);
});

test("layout metadata and serif copy survive native frame roundtrip without inventing media", async () => {
  const r = runtime(); const value = deck();
  Object.assign(value.slides[0], { layout: "editorial", accent: "#B75B77", font: "serif", footer: "Made by Maple" });
  assert.equal((await load(r, value)).type, "status");
  const frame = r.figma.currentPage.selection[0];
  assert.equal(r.role(frame, "media").length, 0);
  assert.equal(r.role(frame, "heading")[0].fontName.family, "Georgia");
  const result = await exportIt(r);
  assert.equal(result.type, "manifest");
  for (const key of ["layout", "accent", "font", "footer"]) assert.equal(result.manifest.frames[0][key], value.slides[0][key]);
  // An untouched deck returns its colors exactly as Maple sent them, including letter case.
  assert.equal(result.manifest.frames[0].background, "#ffffff");
  assert.equal(result.manifest.frames[0].visualPrompt, undefined);
});

test("every layout is an auto-layout frame with safe margins, named layers and shared styles", async () => {
  for (const media of [false, true]) {
    const r = runtime(), value = styled();
    if (media) for (const slide of value.slides) slide.assetId = "asset-" + slide.id;
    assert.equal((await load(r, value)).type, "status");
    const frames = r.figma.currentPage.selection;
    assert.equal(frames.length, 6);
    frames.forEach((frame, i) => {
      const label = `${layouts[i]} ${media ? "with media" : "typographic"}`;
      assert.equal(frame.layoutMode, "VERTICAL", label);
      assert.deepEqual([frame.paddingTop, frame.paddingRight, frame.paddingBottom, frame.paddingLeft], [56, 72, 40, 72], label);
      assert.deepEqual(frame.children.map(layer => layer.name), ["Header", "Content", "Footer"], label);
      assert.match(frame.name, new RegExp(`^0${i + 1} · ${layouts[i][0].toUpperCase()}${layouts[i].slice(1)} · Heading ${i + 1}$`));
      // Every container is auto layout; nothing is positioned by hand.
      for (const layer of frame.findAll(layer => layer.type === "FRAME")) assert.ok(["VERTICAL", "HORIZONTAL"].includes(layer.layoutMode), `${label}: ${layer.name}`);
      const all = names(frame);
      for (const name of ["Brand", "Slide number", "Heading", "Body", "Footer rule", "Footer text", "Page label"]) assert.equal(all.filter(n => n === name).length, 1, `${label}: ${name}`);
      assert.equal(all.includes("Media"), media, label);
      assert.ok(all.some(name => name.startsWith("Accent")), label);
      for (const role of ["heading", "body", "brand", "footer", "label"]) assert.equal(r.role(frame, role).length, 1, `${label}: ${role}`);
    });
    // One background, text and accent style serves the whole deck; text styles are shared by size.
    const paints = [...r.styles.values()].filter(style => style.type === "PAINT").map(style => style.name).sort();
    assert.deepEqual(paints, media ? ["Maple/Accent", "Maple/Background", "Maple/Media note", "Maple/Media placeholder", "Maple/Text"] : ["Maple/Accent", "Maple/Background", "Maple/Text"]);
    assert.equal(new Set(frames.map(frame => frame.fillStyleId)).size, 1);
    assert.equal(new Set(frames.flatMap(frame => ["heading", "body", "brand", "footer", "label"].map(role => r.role(frame, role)[0].fillStyleId))).size, 1);
    assert.equal(new Set(frames.flatMap(frame => r.role(frame, "accent").map(layer => layer.fillStyleId))).size, 1);
    for (const frame of frames) for (const layer of frame.findAll(layer => layer.type === "TEXT")) assert.ok(layer.textStyleId, `${layer.name} has a text style`);
    const types = [...r.styles.values()].filter(style => style.type === "TEXT").map(style => style.name);
    assert.ok(types.includes(media ? "Maple/Sans/Heading 76" : "Maple/Sans/Heading 100") && types.includes("Maple/Meta/Bold 24") && types.every(name => name.startsWith("Maple/")));
    assert.equal(new Set(types).size, types.length);
  }
});

test("styles are created once per file, restyle every slide and survive later imports", async () => {
  const r = runtime(); await load(r, styled());
  const count = r.styles.size, first = [...r.figma.currentPage.selection];
  const second = await load(r, styled());
  assert.equal(r.styles.size, count); assert.match(second.text, /0 shared styles created, \d+ already in this file reused/);
  // The designer restyles the deck once, in the style.
  const background = [...r.styles.values()].find(style => style.name === "Maple/Background");
  background.paints = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];
  const text = [...r.styles.values()].find(style => style.name === "Maple/Text");
  text.paints = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
  const exported = await exportIt(r);
  assert.equal(exported.type, "manifest");
  for (const frame of exported.manifest.frames) { assert.equal(frame.background, "#000000"); assert.equal(frame.textColor, "#ffffff"); }
  // The first import shares the same styles, so it follows too.
  r.figma.currentPage.selection = first; r.figma.currentPage = first[0].parent;
  assert.equal((await exportIt(r)).manifest.frames[0].background, "#000000");
  // A new Maple token value gets its own style instead of overwriting the designer's edit.
  const changed = styled(); for (const slide of changed.slides) slide.background = "#102030";
  await load(r, changed);
  assert.ok([...r.styles.values()].some(style => style.name === "Maple/Background 2"));
  assert.equal(background.paints[0].color.r, 0);
  assert.equal((await exportIt(r)).manifest.frames[0].background, "#102030");
});

test("long copy steps down the shared type scale and unreadable copy rolls the import back", async () => {
  const r = runtime(), value = styled(2);
  value.slides[0].heading = "Long heading ".repeat(12).trim();
  assert.equal((await load(r, value)).type, "status");
  const heading = r.role(r.figma.currentPage.selection[0], "heading")[0];
  assert.ok(heading.fontSize < 100 && heading.fontSize >= 36 && heading.fontSize % 4 === 0);
  assert.ok(heading.height <= 440);
  assert.equal(r.styles.get(heading.textStyleId).name, `Maple/Sans/Heading ${heading.fontSize}`);
  const before = r.styles.size, pages = r.pages.length;
  value.slides[1].body = "Line\n".repeat(120);
  assert.match((await load(r, value)).text, /Slide 2 body is too long/);
  assert.equal(r.pages.length, pages); assert.equal(r.styles.size, before);
});

test("can add a revision below existing work on the current page when the file is at its page limit", async () => {
  const r = runtime({ pageLimit: 2 });
  assert.equal((await load(r, deck())).type, "status");
  assert.match((await load(r, deck())).text, /three pages.*Add to the current page/);
  const page = r.figma.currentPage, existing = [...page.children];
  const result = await load(r, styled(3), "current");
  assert.match(result.text, /below the existing content of this page/);
  assert.equal(r.pages.length, 1); assert.equal(r.figma.currentPage, page);
  assert.equal(page.children.length, existing.length + 3);
  for (const frame of r.figma.currentPage.selection) assert.equal(frame.y, 1350 + 400);
  // A failed import on the current page removes only what it added.
  const bad = styled(2); bad.slides[0].body = "Line\n".repeat(120);
  assert.equal((await load(r, bad, "current")).type, "error");
  assert.equal(page.children.length, existing.length + 3); assert.ok(existing.every(frame => !frame.removed));
});

test("finds re-nested layers, reports frame-local bounds and returns accent and footer edits", async () => {
  const r = runtime(); await load(r, styled(2));
  const [first, second] = r.figma.currentPage.selection;
  const heading = r.role(first, "heading")[0], group = r.node("GROUP");
  first.appendChild(group); group.x = 30; group.y = 40; group.appendChild(heading); heading.x = 5; heading.y = 6;
  r.role(first, "footer")[0].characters = "Edited in Figma";
  [...r.styles.values()].find(style => style.name === "Maple/Accent").paints = [{ type: "SOLID", color: { r: 0, g: 0, b: 1 } }];
  const exported = await exportIt(r);
  assert.equal(exported.type, "manifest"); assert.deepEqual(exported.notes, []);
  const frame = exported.manifest.frames[0];
  assert.equal(frame.heading, "Heading 1"); assert.equal(frame.texts[0].x, 35); assert.equal(frame.texts[0].y, 46);
  assert.equal(frame.footer, "Edited in Figma"); assert.equal(frame.accent, "#0000ff");
  // Accent layers that disagree cannot be one Maple accent: keep Maple's value and say so.
  r.role(second, "accent")[0].fills = [{ type: "SOLID", color: { r: 1, g: 0, b: 0 } }];
  const noted = await exportIt(r);
  assert.equal(noted.manifest.frames[1].accent, "#B75B77"); assert.match(noted.notes[0], /Slide 2: accent layers/);
  r.role(first, "footer")[0].characters = "x".repeat(61);
  assert.match((await exportIt(r)).text, /Slide 1 footer is too long/);
});

test("the largest non-Latin deck still returns within Maple's 100 KB limit", async () => {
  const r = runtime(), value = styled(10);
  for (const slide of value.slides) Object.assign(slide, { heading: "界".repeat(40), body: "界".repeat(200), visualPrompt: "界".repeat(3000), footer: "界".repeat(60) });
  assert.equal((await load(r, value)).type, "status");
  // Designers may lengthen copy in Figma up to Maple's own limits.
  for (const frame of r.figma.currentPage.selection) { r.role(frame, "heading")[0].characters = "界".repeat(160); r.role(frame, "body")[0].characters = "界".repeat(800); }
  const exported = await exportIt(r);
  assert.equal(exported.type, "manifest");
  assert.ok(Buffer.byteLength(JSON.stringify(exported.manifest, null, 2)) <= 100 * 1024);
});

test("frames imported by the earlier plugin version still export", async () => {
  const r = runtime(), page = r.figma.currentPage, value = deck();
  const frames = value.slides.map((slide, i) => {
    const frame = r.node("FRAME"); page.appendChild(frame); frame.resize(1080, 1350); frame.x = i * 1160; frame.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    frame.setPluginData("maple-content-v1", JSON.stringify({ deckId: value.deckId, revision: value.revision, slide }));
    for (const role of ["heading", "body"]) {
      const text = r.node("TEXT"); frame.appendChild(text); text.setPluginData("maple-role", role); text.characters = slide[role]; text.x = 80;
      text.fills = [{ type: "SOLID", color: { r: 17 / 255, g: 34 / 255, b: 51 / 255 } }];
    }
    return frame;
  });
  page.selection = frames;
  const exported = await exportIt(r);
  assert.equal(exported.type, "manifest");
  assert.deepEqual(exported.manifest.frames.map(frame => frame.slideId), ["opening", "clip"]);
  assert.equal(exported.manifest.frames[0].texts[0].x, 80);
});

// Captured from Maple's production export route on 4 December 2026: the synthetic review deck
// (project "Creative Integration Review — synthetic only"). It contains no client content.
test("the synthetic review deck exported by production Maple imports and returns unchanged", async () => {
  const json = readFileSync(new URL("./fixtures/synthetic-review-deck.json", import.meta.url), "utf8"), source = JSON.parse(json);
  const r = runtime(), result = await r.send({ type: "import", json });
  assert.equal(result.type, "status", result.text);
  const frames = r.figma.currentPage.selection;
  assert.deepEqual(Array.from(frames, frame => frame.name), ["01 · Cover · A clear idea.", "02 · Closing · Make space to create."]);
  // The two slides invert each other's colors, so each token value has its own style.
  const paints = [...r.styles.values()].filter(style => style.type === "PAINT").map(style => style.name).sort();
  assert.deepEqual(paints, ["Maple/Accent", "Maple/Background", "Maple/Background 2", "Maple/Text", "Maple/Text 2"]);
  const exported = await r.send({ type: "export", fileKey: "https://www.figma.com/design/UMZ5fy6LKp9JGOxBJs5yQA/Maple-connector-review-synthetic-only" });
  assert.equal(exported.type, "manifest", exported.text);
  assert.equal(exported.manifest.fileKey, "UMZ5fy6LKp9JGOxBJs5yQA"); assert.equal(exported.manifest.revision, 2);
  exported.manifest.frames.forEach((frame, i) => {
    for (const key of ["heading", "body", "background", "textColor", "layout", "accent", "font", "footer", "locked"]) assert.equal(frame[key], source.slides[i][key], `${source.slides[i].id} ${key}`);
    assert.equal(frame.slideId, source.slides[i].id);
  });
});

// The gallery is the deck the live Figma test imports to look at every layout; keep it importable.
test("the layout gallery fixture imports with every layout, media variant and font", async () => {
  const json = readFileSync(new URL("./fixtures/layout-gallery-deck.json", import.meta.url), "utf8"), source = JSON.parse(json);
  const r = runtime(), result = await r.send({ type: "import", json });
  assert.equal(result.type, "status", result.text);
  assert.equal(r.figma.currentPage.selection.length, source.slides.length);
  assert.deepEqual([...new Set(source.slides.map(slide => slide.layout))].sort(), [...layouts].sort());
  const long = r.role(r.figma.currentPage.selection[8], "heading")[0];
  assert.ok(long.fontSize < 100, "the long cover heading steps down the scale");
  assert.equal((await r.send({ type: "export", fileKey: "Abc123Company" })).type, "manifest");
});
