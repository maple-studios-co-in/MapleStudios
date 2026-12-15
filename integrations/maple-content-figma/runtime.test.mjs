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

// Full-bleed and newer typographic layouts.
const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5E8AAAAASUVORK5CYII=";
const tokens = { type: "image", visualPrompt: "", background: "#FBF0F3", textColor: "#48232E", accent: "#8D425F", font: "sans", footer: "Maple Studios", locked: false };
const studio = () => ({ ...deck(), slides: [
  { ...tokens, id: "left", layout: "panel-left", heading: "Aurora desk lamp", body: "Warm light that follows your day.", spec: "2700–5000 K · USB-C", button: "See the range", embeddedImage: pixel, panelShape: "curve" },
  { ...tokens, id: "right", layout: "panel-right", heading: "A calmer week", body: "One page, three priorities.", spec: "Ten minutes on Monday", button: "Try it", assetId: "asset-right", accentStyle: "benefit", headingCase: "upper", panelShape: "arch" },
  { ...tokens, id: "corner", layout: "panel-corner", heading: "Field kettle", body: "Boils fast, pours slowly.", button: "Compare sizes" },
  { ...tokens, id: "bottom", layout: "panel-bottom", heading: "Built for small teams", body: "Automate the hand-offs.", button: "Book a walkthrough" },
  { ...tokens, id: "band", layout: "band-top", heading: "Meet the field kit", body: "Everything a site visit needs.", spec: "11 tools · 2.4 kg" },
  { ...tokens, id: "wash", layout: "overlay-right", heading: "Trail camera", body: "Records every turn.", spec: "5K at 60 fps", button: "See the camera", font: "serif" },
  { ...tokens, id: "list", layout: "list", heading: "Four checks", body: "Write the steps down\nRemove what nobody needs\nGive it one owner" },
  { ...tokens, id: "stat", layout: "stat", heading: "3 in 4", body: "teams repeat the same hand-off every week." },
  { ...tokens, id: "compare", layout: "compare", heading: "Before and after", body: "Before\nThree people chase one update\n\nAfter\nOne person owns the hand-off" },
  { ...tokens, id: "quote", layout: "testimonial", heading: "We got our Fridays back.", body: "Operations lead, 12-person studio" },
] });
const styleName = (r, layer) => r.styles.get(layer.fillStyleId).name;

test("full-bleed layouts carry only large copy and a button, in auto layout, over a pinned image and panel", async () => {
  const r = runtime(); assert.equal((await load(r, studio())).type, "status");
  const [left, right, corner, bottom, band, wash] = r.figma.currentPage.selection;
  for (const frame of [left, right, corner, bottom, band, wash]) {
    // Every container is auto layout; only the image and the panel or wash are pinned, and they are not frames.
    for (const layer of frame.findAll(layer => layer.type === "FRAME")) assert.ok(["VERTICAL", "HORIZONTAL"].includes(layer.layoutMode), layer.name);
    const pinned = frame.findAll(layer => layer.layoutPositioning === "ABSOLUTE");
    assert.ok(pinned.length >= 1 && pinned.every(layer => layer.type !== "FRAME" && layer.type !== "TEXT"));
    const media = r.role(frame, "media");
    assert.equal(media.length, 1); assert.equal(media[0], frame.children[0]); assert.equal(media[0].width, 1080); assert.equal(media[0].height, 1350);
    // No header, rule or footer: the slide is its name, benefit, spec line and button.
    for (const role of ["heading", "body"]) assert.equal(r.role(frame, role).length, 1, `${frame.name}: ${role}`);
    for (const role of ["brand", "footer", "label", "index"]) assert.equal(r.role(frame, role).length, 0, `${frame.name}: no ${role}`);
    assert.ok(!names(frame).some(name => name === "Header" || name === "Footer" || name.startsWith("Accent rule")), frame.name);
    for (const layer of frame.findAll(layer => layer.type === "TEXT")) assert.ok(layer.textStyleId, `${layer.name} has a text style`);
    // The benefit line takes the accent colour when it is readable on the panel.
    assert.equal(styleName(r, r.role(frame, "body")[0]), "Maple/Accent"); assert.equal(styleName(r, r.role(frame, "heading")[0]), "Maple/Text");
  }
  // The name is display type: the heaviest cut, at the size Maple's renderer starts from.
  const name = r.role(left, "heading")[0];
  assert.deepEqual({ ...name.fontName }, { family: "Inter", style: "Extra Bold" }); assert.equal(r.styles.get(name.textStyleId).name, `Maple/Sans/Display ${name.fontSize}`); assert.ok(name.fontSize <= 104 && name.fontSize >= 48);
  assert.deepEqual({ ...r.role(left, "body")[0].fontName }, { family: "Inter", style: "Bold" });
  // Georgia has no heavier cut than Bold.
  assert.deepEqual({ ...r.role(wash, "heading")[0].fontName }, { family: "Georgia", style: "Bold" });
  // An embedded image fills the frame; an image that was not embedded leaves a placeholder; no image shows the accent field.
  assert.equal(r.role(left, "media")[0].fills[0].type, "IMAGE"); assert.equal(r.role(left, "media")[0].fills[0].scaleMode, "FILL"); assert.ok(r.role(left, "media")[0].fills[0].imageHash);
  assert.equal(styleName(r, r.role(right, "media")[0]), "Maple/Media placeholder"); assert.equal(styleName(r, r.role(bottom, "media")[0]), "Maple/Accent");
  // Side and corner panels are one vector in the background colour, placed at its own left edge.
  const panelLeft = r.role(left, "panel")[0], panelRight = r.role(right, "panel")[0], sweep = r.role(corner, "panel")[0];
  assert.equal(panelLeft.type, "VECTOR"); assert.equal(panelLeft.x, 0); assert.equal(panelLeft.vectorPaths[0].data, "M 0 0 L 556 0 Q 724 675 556 1350 L 0 1350 Z");
  // The arch on the right covers the whole slide except a window with one large rounded corner.
  assert.equal(panelRight.x, 0); assert.equal(panelRight.vectorPaths[0].data, "M 1080 0 L 0 0 L 0 44 L 356 44 Q 508 44 508 196 L 508 1350 L 1080 1350 Z");
  assert.equal(sweep.x, 0); assert.match(sweep.vectorPaths[0].data, /^M 0 0 L 1080 0 L 1080 30 C 840 110 720 330 620 580 C 540 790 300 1010 0 1100 Z$/);
  assert.equal(styleName(r, panelLeft), "Maple/Background"); assert.equal(left.primaryAxisAlignItems, "MIN"); assert.equal(right.primaryAxisAlignItems, "MAX"); assert.equal(wash.primaryAxisAlignItems, "MAX");
  assert.equal(r.role(bottom, "panel").length, 0); assert.equal(r.role(bottom, "fade")[0].fills[0].type, "GRADIENT_LINEAR");
  // The overlay has no panel: a pinned wash of the background colour, solid under the copy and gone before the middle.
  const veil = r.role(wash, "wash")[0];
  assert.equal(r.role(wash, "panel").length, 0); assert.equal(veil.layoutPositioning, "ABSOLUTE"); assert.equal(veil.x, 280); assert.equal(veil.width, 800);
  assert.equal(JSON.stringify(veil.fills[0].gradientStops.map(stop => [stop.position, stop.color.a])), "[[0,1],[0.55,1],[0.685,0.8],[1,0]]");
  // Spec line and button exist only where the slide has them; a filled button carries the accent, an outlined one a stroke, and both have an arrow.
  assert.equal(r.role(left, "spec")[0].characters, "2700–5000 K · USB-C"); assert.equal(r.role(bottom, "spec").length, 0); assert.equal(r.role(band, "button").length, 0); assert.equal(r.role(band, "arrow").length, 0);
  const filled = r.role(left, "button")[0].parent, outlined = r.role(right, "button")[0].parent;
  assert.equal(filled.cornerRadius, 12); assert.equal(styleName(r, filled), "Maple/Accent"); assert.equal(outlined.strokeWeight, 3); assert.equal(outlined.fills.length, 0);
  assert.equal(r.role(left, "arrow")[0].type, "VECTOR"); assert.equal(r.role(left, "arrow")[0].parent, filled); assert.equal(r.role(left, "arrow")[0].vectorPaths[0].data, "M 0 9 L 26 9 M 17 0 L 26 9 L 17 18");
  assert.equal(r.role(right, "heading")[0].textCase, "UPPER"); assert.match(r.styles.get(r.role(right, "heading")[0].textStyleId).name, /caps$/);
});

test("list, big number, comparison and testimonial build as auto layout and keep their copy", async () => {
  const r = runtime(); assert.equal((await load(r, studio())).type, "status");
  const [list, stat, compare, quote] = r.figma.currentPage.selection.slice(6);
  for (const frame of [list, stat, compare, quote]) {
    // Like the full-bleed slides, these carry no header, rule row or footer: one centred block of copy.
    assert.deepEqual(frame.children.map(layer => layer.name), ["Content"]);
    for (const role of ["brand", "footer", "label", "index"]) assert.equal(r.role(frame, role).length, 0, `${frame.name}: no ${role}`);
    assert.deepEqual([frame.paddingTop, frame.paddingRight, frame.paddingBottom, frame.paddingLeft], [96, 64, 96, 64]);
    assert.equal(frame.children[0].primaryAxisAlignItems, "CENTER");
    for (const layer of frame.findAll(layer => layer.type === "FRAME")) assert.ok(["VERTICAL", "HORIZONTAL"].includes(layer.layoutMode), layer.name);
    assert.equal(frame.findAll(layer => layer.layoutPositioning === "ABSOLUTE").length, 0);
    for (const layer of frame.findAll(layer => layer.type === "TEXT")) assert.ok(layer.textStyleId, `${layer.name} has a text style`);
  }
  const items = r.role(list, "body")[0];
  assert.deepEqual({ ...items.listOptions }, { start: 0, end: items.characters.length, type: "ORDERED" });
  assert.equal(r.styles.get(items.textStyleId).paragraphSpacing, Math.round(items.fontSize * 0.7));
  assert.equal(styleName(r, r.role(stat, "heading")[0]), "Maple/Accent"); assert.equal(styleName(r, r.role(stat, "body")[0]), "Maple/Text");
  assert.equal(r.role(stat, "heading")[0].fontName.style, "Extra Bold"); assert.equal(r.role(list, "heading")[0].fontName.style, "Extra Bold"); assert.equal(r.role(quote, "heading")[0].fontName.style, "Bold");
  assert.equal(r.role(compare, "compare-label-0")[0].characters, "Before"); assert.equal(r.role(compare, "body")[0].characters, "Three people chase one update");
  assert.equal(r.role(compare, "compare-label-1")[0].characters, "After"); assert.equal(r.role(compare, "body-right")[0].characters, "One person owns the hand-off");
  assert.equal(r.role(quote, "mark")[0].characters, "\u201C"); assert.equal(styleName(r, r.role(quote, "mark")[0]), "Maple/Accent");
  // Markers the writer typed stay as typed, so the body returns unchanged and is not numbered twice.
  const typed = studio(); typed.slides[6].body = "1. Write the steps down\n2. Remove what nobody needs";
  const second = runtime(); await load(second, typed);
  assert.equal(second.role(second.figma.currentPage.selection[6], "body")[0].listOptions, undefined);
});

test("the headline opens a deck with one brand line, and the closing call is centred with its button", async () => {
  const value = { ...deck(), slides: [
    { ...tokens, id: "open", layout: "headline", heading: "Automation that keeps people in charge", body: "Five places a small team wins back its week.", footer: "maplestudios.ai" },
    { ...tokens, id: "middle", layout: "headline", heading: "One owner per hand-off", body: "", footer: "maplestudios.ai" },
    { ...tokens, id: "close", layout: "cta", heading: "Start with one hand-off", body: "Write its steps down today.", button: "Send this to your team", footer: "maplestudios.ai" },
  ] };
  const r = runtime(); assert.equal((await load(r, value)).type, "status");
  const [open, middle, close] = r.figma.currentPage.selection;
  // Only the opening headline and the closing call name the brand; a headline inside the deck does not.
  assert.deepEqual(open.children.map(layer => layer.name), ["Content", "Brand line"]); assert.deepEqual(middle.children.map(layer => layer.name), ["Content"]); assert.deepEqual(close.children.map(layer => layer.name), ["Content", "Brand line"]);
  assert.equal(r.role(open, "footer")[0].characters, "maplestudios.ai"); assert.equal(r.role(middle, "footer").length, 0);
  const headline = r.role(open, "heading")[0];
  assert.deepEqual({ ...headline.fontName }, { family: "Inter", style: "Extra Bold" }); assert.ok(headline.fontSize <= 132 && headline.fontSize >= 56); assert.match(r.styles.get(headline.textStyleId).name, /^Maple\/Sans\/Display \d+$/);
  assert.ok(names(open).includes("Accent rule")); assert.ok(!names(open).some(name => name === "Header" || name === "Footer"));
  // The closing call centres its copy and its button.
  assert.equal(close.children[0].counterAxisAlignItems, "CENTER"); assert.equal(r.role(close, "heading")[0].textAlignHorizontal, "CENTER"); assert.equal(r.role(close, "body")[0].textAlignHorizontal, "CENTER"); assert.equal(r.role(close, "footer")[0].textAlignHorizontal, "CENTER");
  assert.equal(r.role(close, "button")[0].characters, "Send this to your team"); assert.equal(r.role(close, "arrow").length, 1); assert.equal(r.role(close, "button")[0].parent.cornerRadius, 12);
  // Untouched, everything returns as sent; an edited button label and brand line come back.
  const untouched = (await exportIt(r)).manifest.frames;
  value.slides.forEach((slide, i) => { for (const key of ["heading", "body", "layout", "footer", "button"]) assert.equal(untouched[i][key], slide[key], `${slide.id}: ${key}`); });
  r.role(close, "button")[0].characters = "Share it"; r.role(close, "footer")[0].characters = "Maple Studios";
  const edited = (await exportIt(r)).manifest.frames;
  assert.equal(edited[2].button, "Share it"); assert.equal(edited[2].footer, "Maple Studios"); assert.equal(edited[1].footer, "maplestudios.ai");
});

test("an untouched deck of new layouts returns exactly what Maple sent, and edits to the new copy come back", async () => {
  const r = runtime(), value = studio(); await load(r, value);
  const untouched = await exportIt(r);
  assert.equal(untouched.type, "manifest", untouched.text); assert.deepEqual(untouched.notes, []);
  value.slides.forEach((slide, i) => {
    const frame = untouched.manifest.frames[i];
    for (const key of ["heading", "body", "background", "textColor", "layout", "accent", "font", "footer", "spec", "button", "panelShape", "accentStyle", "headingCase"]) assert.equal(frame[key], slide[key], `${slide.id}: ${key}`);
  });
  const [left, right, , bottom] = r.figma.currentPage.selection, compare = r.figma.currentPage.selection[8];
  r.role(left, "spec")[0].characters = "Now with a dimmer"; r.role(left, "button")[0].characters = "Order";
  r.role(right, "button")[0].parent.remove();
  r.role(compare, "body-right")[0].characters = "One owner\nOne place for decisions";
  const edited = (await exportIt(r)).manifest.frames;
  assert.equal(edited[0].spec, "Now with a dimmer"); assert.equal(edited[0].button, "Order");
  // A deleted button clears the label in Maple instead of silently keeping the old one.
  assert.equal(edited[1].button, ""); assert.equal(edited[1].spec, "Ten minutes on Monday");
  assert.equal(edited[8].body, "Before\nThree people chase one update\n\nAfter\nOne owner\nOne place for decisions");
  // The benefit line may be the text colour or the accent; a third colour is refused with the slide named.
  r.role(bottom, "body")[0].fills = [{ type: "SOLID", color: { r: 0, g: 1, b: 0 } }];
  assert.match((await exportIt(r)).text, /Slide 4: set the body in the text colour or the accent colour/);
  r.role(bottom, "body")[0].fills = r.role(bottom, "heading")[0].fills;
  r.role(left, "spec")[0].characters = "x".repeat(81);
  assert.match((await exportIt(r)).text, /Slide 1 spec line is too long/);
});

test("a deck with a layout or panel shape this plugin does not know is refused before anything is created", async () => {
  for (const change of [slide => { slide.layout = "mosaic"; }, slide => { slide.panelShape = "zigzag"; }]) {
    const r = runtime(), value = studio(); change(value.slides[0]);
    const result = await load(r, value);
    assert.equal(result.type, "error"); assert.match(result.text, /Update the Maple Content plugin/);
    assert.equal(r.pages.length, 0); assert.equal(r.styles.size, 0);
  }
});

test("the studio-layouts fixture imports and returns unchanged, so it can be used to look at the new layouts in Figma", async () => {
  const json = readFileSync(new URL("./fixtures/studio-layouts-deck.json", import.meta.url), "utf8"), source = JSON.parse(json);
  assert.deepEqual(source.slides.map(slide => slide.layout), ["headline", "overlay-left", "panel-left", "panel-right", "panel-corner", "panel-bottom", "list", "compare", "testimonial", "cta"]);
  const r = runtime(); assert.equal((await r.send({ type: "import", json })).type, "status");
  assert.equal(r.figma.currentPage.selection.length, 10);
  const exported = await exportIt(r);
  assert.equal(exported.type, "manifest", exported.text); assert.deepEqual(exported.notes, []);
  exported.manifest.frames.forEach((frame, i) => { for (const key of ["heading", "body", "background", "textColor", "accent", "layout", "spec", "button", "panelShape", "accentStyle", "headingCase"]) assert.equal(frame[key], source.slides[i][key], `${source.slides[i].id}: ${key}`); });
});

test("a collage cover is built from the other slides' pictures and a closing keyword from its pill, and both return unchanged", async () => {
  const value = { ...deck(), slides: [
    { ...tokens, id: "cover", layout: "collage", heading: "Small rooms that feel bigger", body: "Five changes that cost less than a weekend.", footer: "maplestudios.ai", panelShape: "arch" },
    { ...tokens, id: "one", layout: "panel-left", heading: "Start with light", body: "Open the window wall.", assetId: "asset-1", embeddedImage: pixel },
    { ...tokens, id: "two", layout: "list", heading: "Three checks", body: "Measure\nClear\nChoose" },
    { ...tokens, id: "three", layout: "panel-bottom", heading: "One large rug", body: "It joins the room.", assetId: "asset-2" },
    { ...tokens, id: "clip", type: "video", layout: "editorial", heading: "A walk through", body: "The clip stays in Maple.", assetId: "asset-3" },
    { ...tokens, id: "four", layout: "overlay-left", heading: "Mirrors", body: "Opposite the window.", assetId: "asset-4", embeddedImage: pixel },
    { ...tokens, id: "close", layout: "keyword", heading: "SAVE", body: "Keep this for your next free weekend.", footer: "maplestudios.ai", assetId: "asset-2" },
  ] };
  const r = runtime(); assert.equal((await load(r, value)).type, "status");
  const [cover, , , , , , close] = r.figma.currentPage.selection;
  // Three pictures (the video is left out, and an image used twice counts once), in deck order, in auto-layout columns.
  const tiles = r.role(cover, "tile");
  assert.deepEqual(tiles.map(tile => tile.name), ["Collage · slide 2", "Collage · slide 4 · place its image here", "Collage · slide 6"]);
  assert.deepEqual(tiles.map(tile => tile.parent.name), ["Column 1", "Column 2", "Column 2"]); assert.equal(tiles[0].parent.parent.name, "Collage");
  for (const layer of cover.findAll(layer => layer.type === "FRAME")) assert.ok(["VERTICAL", "HORIZONTAL"].includes(layer.layoutMode), layer.name);
  assert.equal(cover.findAll(layer => layer.layoutPositioning === "ABSOLUTE").length, 0, "nothing on the cover is placed by hand");
  // A picture the deck carries is the tile's fill, cropped to it; one it does not carry is a placeholder to drop the image on.
  assert.equal(tiles[0].fills.length, 1); assert.equal(tiles[0].fills[0].type, "IMAGE"); assert.equal(tiles[0].fills[0].scaleMode, "FILL"); assert.equal(styleName(r, tiles[1]), "Maple/Media placeholder");
  assert.ok(tiles.every(tile => tile.layoutSizingHorizontal === "FILL" && tile.layoutSizingVertical === "FILL"));
  // The style's arch gives the first picture one large corner; the rest take the curved panels' 36px.
  assert.deepEqual([tiles[0].topLeftRadius, tiles[0].topRightRadius, tiles[0].bottomRightRadius, tiles[0].bottomLeftRadius], [152, 36, 36, 36]); assert.equal(tiles[1].topLeftRadius, 36);
  assert.equal(r.role(cover, "heading").length, 1); assert.equal(r.role(cover, "body").length, 1); assert.deepEqual(r.role(cover, "footer").map(layer => layer.characters), ["maplestudios.ai"]);
  assert.deepEqual({ ...r.role(cover, "heading")[0].fontName }, { family: "Inter", style: "Extra Bold" });
  // The closing keyword: its image pinned behind, the word in a fully rounded accent pill, one bold line and the brand line.
  const word = r.role(close, "heading")[0], pill = word.parent;
  assert.equal(word.characters, "SAVE"); assert.equal(pill.name, "Keyword"); assert.equal(pill.cornerRadius, 120); assert.equal(pill.height, 240); assert.equal(styleName(r, pill), "Maple/Accent");
  assert.equal(word.fontSize, 164); assert.equal(styleName(r, word), "Maple/Button text");
  assert.equal(pill.parent.name, "Keyword zone"); assert.equal(pill.parent.fills[0].type, "GRADIENT_LINEAR");
  assert.equal(r.role(close, "media").length, 1); assert.equal(r.role(close, "media")[0].layoutPositioning, "ABSOLUTE");
  assert.deepEqual(r.role(close, "footer").map(layer => layer.characters), ["maplestudios.ai"]); assert.deepEqual({ ...r.role(close, "body")[0].fontName }, { family: "Inter", style: "Bold" });
  // A longer keyword steps down until it fits its pill on one line.
  const long = runtime(), wide = JSON.parse(JSON.stringify(value)); wide.slides[6].heading = "CHECKLIST";
  assert.equal((await load(long, wide)).type, "status"); const stepped = long.role(long.figma.currentPage.selection[6], "heading")[0];
  assert.ok(stepped.fontSize < 164 && stepped.fontSize >= 72 && stepped.width <= 784, `${stepped.fontSize}px, ${stepped.width}px wide`);
  // One that Maple's fit check does not pass is drawn by Maple as an editorial slide, so the plugin builds that, instead of
  // a pill Maple would not draw or a refusal of the whole deck. It still returns as the slide it is.
  const moved = runtime(); wide.slides[6].heading = "Checklist templates"; wide.slides[6].headingCase = "upper";
  assert.equal((await load(moved, wide)).type, "status"); const last = moved.figma.currentPage.selection[6];
  assert.ok(names(last).includes("Header") && names(last).includes("Footer") && !names(last).includes("Keyword"), names(last).join());
  assert.equal(moved.role(last, "heading")[0].characters, "Checklist templates");
  const back = (await exportIt(moved)).manifest.frames[6]; assert.deepEqual([back.layout, back.heading, back.headingCase], ["keyword", "Checklist templates", "upper"]);
  // A closing keyword with no line beneath it keeps a hidden body layer, which returns as an empty body.
  const quiet = runtime(), silent = JSON.parse(JSON.stringify(value)); silent.slides[6].body = ""; silent.slides[0].body = "";
  await load(quiet, silent); const frames = quiet.figma.currentPage.selection;
  assert.equal(quiet.role(frames[6], "body")[0].visible, false); assert.equal(quiet.role(frames[0], "body")[0].visible, false); assert.notEqual(quiet.role(frames[1], "body")[0].visible, false);
  const returned = (await exportIt(quiet)).manifest.frames; assert.equal(returned[6].body, ""); assert.equal(returned[0].body, "");
  // The brand line of the closing keyword has the keyword's own width to fit in, as in Maple's renderer.
  assert.equal(r.role(close, "footer")[0].width, 784);
  // Untouched, the deck returns exactly what Maple sent; an edited keyword and cover headline come back as text.
  const untouched = await exportIt(r);
  assert.equal(untouched.type, "manifest", untouched.text); assert.deepEqual(untouched.notes, []);
  value.slides.forEach((slide, i) => { for (const key of ["heading", "body", "background", "textColor", "layout", "accent", "font", "footer", "panelShape"]) assert.equal(untouched.manifest.frames[i][key], slide[key], `${slide.id}: ${key}`); });
  word.characters = "KEEP"; r.role(cover, "heading")[0].characters = "Small rooms, bigger";
  const edited = (await exportIt(r)).manifest.frames;
  assert.equal(edited[6].heading, "KEEP"); assert.equal(edited[6].textColor, tokens.textColor); assert.equal(edited[0].heading, "Small rooms, bigger");
  // With no pictures on the other slides the cover is the opening headline, layer for layer.
  const bare = runtime(), plain = JSON.parse(JSON.stringify(value)); for (const slide of plain.slides) { delete slide.assetId; delete slide.embeddedImage; }
  await load(bare, plain); const headline = runtime(); plain.slides[0].layout = "headline"; await load(headline, plain);
  assert.deepEqual(names(bare.figma.currentPage.selection[0]), names(headline.figma.currentPage.selection[0])); assert.equal(bare.role(bare.figma.currentPage.selection[0], "tile").length, 0);
});

test("soft panels import with one shade layer over each panel, follow a side panel's outline, and return unchanged", async () => {
  const value = studio(); for (const slide of value.slides) slide.surface = "soft";
  const flat = runtime(), r = runtime(); await load(flat, studio()); assert.equal((await load(r, value)).type, "status");
  const frames = r.figma.currentPage.selection, before = flat.figma.currentPage.selection;
  frames.forEach((frame, i) => {
    const shades = r.role(frame, "shade"), layout = value.slides[i].layout;
    assert.equal(shades.length, layout.startsWith("overlay") ? 0 : 1, layout);
    // Apart from that layer the frame is what a flat slide builds.
    assert.deepEqual(names(frame).filter(name => name !== "Panel shade"), names(before[i]), layout);
    if (!shades.length) return;
    const [shade] = shades, fill = shade.fills[0];
    assert.equal(fill.type, "GRADIENT_LINEAR"); assert.equal(shade.layoutPositioning, "ABSOLUTE"); assert.equal(shade.fillStyleId, "");
    // Opaque at the bottom, gone at the top, in the tone the shared rule gives.
    // The corner panel ends 1100px down a 1350px slide, so its tone stops at the strength Maple's full-height fade has reached there.
    const reach = layout === "panel-corner" ? 1100 / 1350 : 1;
    assert.equal(fill.gradientStops.length, 2); assert.deepEqual([fill.gradientStops[0].position, fill.gradientStops[0].color.a, fill.gradientStops[1].position], [0, 0, 1]); assert.ok(Math.abs(fill.gradientStops[1].color.a - reach) < 1e-9, `${layout}: ${fill.gradientStops[1].color.a}`);
    assert.equal(Math.round(fill.gradientStops[1].color.r * 255), Math.round(0xFB * 0.86 + 0x8D * 0.14), "the background with 14% of the accent in it");
    if (layout === "panel-left" || layout === "panel-right" || layout === "panel-corner") {
      const panel = r.role(frame, "panel")[0];
      assert.equal(shade.type, "VECTOR"); assert.equal(shade.vectorPaths[0].data, panel.vectorPaths[0].data); assert.equal(shade.x, panel.x);
      assert.ok(frame.children.indexOf(shade) === frame.children.indexOf(panel) + 1, "the shade sits directly over the panel, behind the copy");
    } else { assert.equal(shade.type, "RECTANGLE"); assert.ok(["Slide", "Panel", "Band"].some(name => shade.parent.name === name || shade.parent === frame), shade.parent.name); assert.equal(shade.parent.children.indexOf(shade), shade.parent === frame && frame.children[0].name.startsWith("Media") ? 1 : 0); }
  });
  // The background still reads from the frame, and the choice returns with every slide.
  const exported = await exportIt(r);
  assert.equal(exported.type, "manifest", exported.text);
  exported.manifest.frames.forEach((frame, i) => { assert.equal(frame.surface, "soft"); assert.equal(frame.background, value.slides[i].background); });
  assert.ok((await exportIt(flat)).manifest.frames.every(frame => !("surface" in frame)));
});

test("rich slides import with a long eased fade and no hard panel, keep their copy, and return unchanged", async () => {
  const value = studio(); for (const slide of value.slides) slide.surface = "rich";
  const flat = runtime(), r = runtime(); await load(flat, studio()); const reply = await load(r, value); assert.equal(reply.type, "status", reply.text);
  const frames = r.figma.currentPage.selection, before = flat.figma.currentPage.selection, words = frame => names(frame).filter(name => ["Heading", "Body", "Spec line"].includes(name));
  frames.forEach((frame, i) => {
    const layout = value.slides[i].layout; assert.deepEqual(words(frame), words(before[i]), layout);
    if (/^(panel-left|panel-right|panel-corner|overlay)/.test(layout)) {
      assert.equal(r.role(frame, "panel").length, 0, `${layout}: no outline`); const [wash] = r.role(frame, "wash"), stops = wash.fills[0].gradientStops;
      assert.ok(stops.length > 8, layout); assert.deepEqual([stops[0].color.a, stops.at(-1).color.a], [1, 0], layout);
    }
    if (layout === "panel-bottom" || layout === "band-top") {
      const [fade] = r.role(frame, "fade"), stops = fade.fills[0].gradientStops; assert.equal(fade.height, 500, layout);
      // Solid where it meets the copy: the foot of the fade over a bottom panel, the head of the one under a top band.
      assert.deepEqual([stops[0].color.a, stops.at(-1).color.a], layout === "panel-bottom" ? [0, 1] : [1, 0], layout);
    }
  });
  const exported = await exportIt(r); assert.equal(exported.type, "manifest", exported.text);
  assert.ok(exported.manifest.frames.every(frame => frame.surface === "rich"));
});

test("a brand's slides carry the brand's name and no Maple name, and Maple's own are unchanged", async () => {
  const texts = frame => { const out = []; const walk = node => { if (typeof node.characters === "string") out.push(node.characters); (node.children || []).forEach(walk); }; walk(frame); return out; };
  const value = studio(); for (const slide of value.slides) { slide.brand = "Juniper"; delete slide.footer; }
  value.slides[0].layout = "editorial"; delete value.slides[0].spec; delete value.slides[0].button; const r = runtime(), reply = await load(r, value); assert.equal(reply.type, "status", reply.text);
  for (const frame of r.figma.currentPage.selection) assert.ok(!texts(frame).some(text => /maple/i.test(text)), texts(frame).join(" | "));
  assert.equal(texts(r.figma.currentPage.selection[0]).filter(text => text === "Juniper").length, 2);
  // Neither do the page, the layers or the shared styles, whose names the customer reads in their own file; a video slide included.
  const clip = JSON.parse(JSON.stringify(value)); clip.slides[1].type = "video"; delete clip.slides[1].embeddedImage; const c = runtime(); assert.equal((await load(c, clip)).type, "status");
  const layers = node => [node.name].concat((node.children || []).flatMap(layers));
  for (const file of [r, c]) { for (const name of [file.figma.currentPage.name].concat(file.figma.currentPage.selection.flatMap(layers), [...file.styles.values()].flatMap(style => [style.name, style.description]))) assert.ok(!/maple/i.test(name || ""), name); }
  assert.ok(!texts(c.figma.currentPage.selection[1]).some(text => /maple/i.test(text)));
  const own = JSON.parse(JSON.stringify(value)); for (const slide of own.slides) delete slide.brand; const m = runtime(); await load(m, own);
  assert.ok(texts(m.figma.currentPage.selection[0]).includes("MAPLE STUDIOS")); assert.ok(texts(m.figma.currentPage.selection[0]).includes("Maple Studios"));
});
