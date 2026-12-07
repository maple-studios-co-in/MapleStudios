import assert from "node:assert/strict";
import { test } from "node:test";
import * as shared from "../../../../../../shared/carousel-layout.mjs";
import { loadModule } from "./load-module.mjs";
const { layoutOptions, layoutSource, layoutLabel, knownLayouts, withLayout, styleViews, styleTokens, applyStyle, optionalStyleTokens, imageGuidance, layoutGroups, boxesImage, textOnImageLayouts, styleLayoutFor, styleLayoutPlan } = loadModule("./picker-data.ts", import.meta.url);
const ids = (options) => options.map((option) => option.id);

const unlisted = { layoutGeometry: shared.layoutGeometry };

test("the picker offers Classic plus what the shared module lists, or the renderer's six until it lists any", () => {
  // Written to hold on either side of the engine merge: the real module may or may not export a list yet.
  const listed = Array.isArray(shared.carouselLayouts) ? shared.carouselLayouts.map((entry) => (typeof entry === "string" ? entry : entry.id)) : knownLayouts;
  assert.deepEqual(ids(layoutOptions(shared)), ["", ...listed]);
  assert.equal(layoutSource(shared), Array.isArray(shared.carouselLayouts) ? "module" : "fallback");
  assert.deepEqual(ids(layoutOptions(unlisted)), ["", ...knownLayouts]);
  assert.equal(layoutOptions(shared)[0].name, "Classic");
  // Every offered layout is one the shared geometry can lay out.
  for (const id of ids(layoutOptions(shared))) assert.ok(shared.layoutGeometry(id || undefined, false).heading.width > 0, id);
});

test("a layout list exported by the shared module replaces the fallback without an editor change", () => {
  const withList = { ...shared, carouselLayouts: [{ id: "cover", name: "Cover" }, { id: "full-bleed", description: "Image edge to edge", media: "required" }, { id: "comparison", label: "Compare" }, { id: "secret", hidden: true }, { id: "bad id!" }, 42] };
  assert.equal(layoutSource(withList), "module");
  assert.equal(layoutSource(unlisted), "fallback");
  const options = layoutOptions(withList);
  assert.deepEqual(ids(options), ["", "cover", "full-bleed", "comparison"]);
  assert.deepEqual(options[2], { id: "full-bleed", name: "Full bleed", description: "Image edge to edge", media: "required" });
  assert.equal(options[3].name, "Compare");
});

test("a list may also be plain ids or an object keyed by id, under any accepted name", () => {
  assert.deepEqual(ids(layoutOptions({ layouts: ["numberList", "quote"] })), ["", "numberList", "quote"]);
  assert.equal(layoutOptions({ layouts: ["numberList"] })[1].name, "Number list");
  assert.deepEqual(ids(layoutOptions({ LAYOUTS: { cover: { name: "Cover" }, panel: true } })), ["", "cover", "panel"]);
  assert.deepEqual(ids(layoutOptions({ carouselLayouts: [], layoutCatalog: ["grid"] })), ["", "grid"], "an empty list falls through to the next name");
});

test("layouts already used in a deck, result or style example are offered even if unlisted", () => {
  assert.deepEqual(ids(layoutOptions(unlisted, ["quote", "full-bleed", undefined, null, "full-bleed", ""])), ["", ...knownLayouts, "full-bleed"]);
  assert.equal(layoutLabel("full_bleed-image"), "Full bleed image");
});

test("a layout thumbnail changes only the layout", () => {
  const slide = { id: "s1", heading: "H", layout: "cover", accent: "#000000" };
  assert.deepEqual(withLayout(slide, "quote"), { ...slide, layout: "quote" });
  assert.deepEqual(withLayout(slide, ""), { id: "s1", heading: "H", accent: "#000000" });
  assert.equal(slide.layout, "cover");
});

const full = { id: "maple-editorial", name: "Maple Editorial", revision: 3, active: true, markdown: "private guidance", tokens: { background: "#F5E8EC", foreground: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios" }, examples: [{ heading: "A calm cover", body: "One idea.", visualPrompt: "", layout: "cover" }, { heading: "Then a quote", body: "", layout: "quote" }] };

test("a style with tokens becomes a renderable sample, and its private guidance never leaves the list", () => {
  const [view] = styleViews([full]);
  assert.deepEqual(view, { id: "maple-editorial", name: "Maple Editorial", revision: 3, layouts: ["cover", "quote"], sample: { background: "#F5E8EC", textColor: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios", heading: "A calm cover", body: "One idea.", layout: "cover" } });
  assert.equal(JSON.stringify(view).includes("private guidance"), false);
});

test("a style listed without tokens still appears, without a sample", () => {
  assert.deepEqual(styleViews([{ id: "retro", name: "Retro", revision: 1, active: true }]), [{ id: "retro", name: "Retro", revision: 1, layouts: [] }]);
});

test("inactive and malformed styles are dropped; new optional fields are read", () => {
  const views = styleViews([{ ...full, active: false }, null, "x", { name: "No id" }, { id: "bare" }, { id: "bad", tokens: { background: "red", foreground: "#000000" } }, { id: "pack", name: "Pack", description: "Bold panels", tokens: { background: "#101010", foreground: "#FFFFFF" }, examples: [] }]);
  assert.deepEqual(views.map((view) => view.id), ["bare", "bad", "pack"]);
  assert.equal(views[1].sample, undefined, "invalid colors give no sample");
  assert.deepEqual(views[2].sample, { background: "#101010", textColor: "#FFFFFF", accent: "#FFFFFF", font: "sans", footer: "", heading: "Pack", body: "" });
  assert.equal(views[2].description, "Bold panels");
  assert.deepEqual(styleViews(undefined), []);
});

test("applying a style changes the look only, and skips protected slides unless one is named", () => {
  const { sample } = styleViews([full])[0];
  assert.deepEqual({ ...styleTokens(sample) }, { background: "#F5E8EC", textColor: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios", panelShape: undefined, accentStyle: undefined, headingCase: undefined, surface: undefined });
  assert.equal(JSON.stringify(styleTokens(sample)), JSON.stringify({ background: "#F5E8EC", textColor: "#48232E", accent: "#8D425F", font: "serif", footer: "Maple Studios" }), "unset choices are not sent");
  const slides = [{ id: "a", heading: "A", layout: "quote", background: "#FFFFFF", locked: false }, { id: "b", heading: "B", background: "#FFFFFF", locked: true }];
  const all = applyStyle(slides, sample);
  assert.equal(all[0].background, "#F5E8EC");
  assert.equal(all[0].heading, "A");
  assert.equal(all[0].layout, "quote");
  assert.equal(all[1], slides[1], "protected slide untouched");
  assert.equal(applyStyle(slides, sample, "b")[1].background, "#F5E8EC", "a named slide is changed even when protected");
  assert.equal(applyStyle(slides, sample, "b")[0], slides[0]);
});

test("a layout's kind, drawn fields and body reading are passed through for the picker and inspector", () => {
  const [, panel, list] = layoutOptions({ carouselLayouts: [
    { id: "panel-left", name: "Side panel, left", kind: "full-bleed", media: "required", placement: "fills", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image edge to edge." },
    { id: "list", name: "Numbered list", kind: "typographic", media: "none", slots: ["heading", "body"], body: "lines" },
  ] });
  assert.deepEqual(panel, { id: "panel-left", name: "Side panel, left", description: "Image edge to edge.", media: "required", kind: "full-bleed", slots: ["heading", "body", "spec", "button"], body: "plain", placement: "fills" });
  assert.equal(list.body, "lines");
  assert.equal(list.media, "none");
});

const packed = { id: "product-hero", name: "Product hero", revision: 1, active: true,
  tokens: { background: "#F7F4EF", foreground: "#1B1B1F", accent: "#C2410C", font: "sans", footer: "Maple Studios", panelShape: "slant", accentStyle: "button", headingCase: "upper" },
  examples: [{ heading: "Built to last", body: "One clear benefit.", layout: "panel-left", spec: "Oak · 120 cm", button: "See the range" }],
  pack: { summary: "A product hero on a coloured backdrop.", layouts: ["panel-left", "panel-bottom", "not valid!"], references: 2 } };

test("a style pack's extra choices, example lines and summary reach the sample", () => {
  const [view] = styleViews([packed]);
  assert.equal(view.description, "A product hero on a coloured backdrop.");
  assert.deepEqual(view.layouts, ["panel-left", "panel-bottom"]);
  assert.deepEqual(view.sample, { background: "#F7F4EF", textColor: "#1B1B1F", accent: "#C2410C", font: "sans", footer: "Maple Studios", heading: "Built to last", body: "One clear benefit.", layout: "panel-left", spec: "Oak · 120 cm", button: "See the range", panelShape: "slant", accentStyle: "button", headingCase: "upper" });
  assert.deepEqual([...optionalStyleTokens], ["panelShape", "accentStyle", "headingCase", "surface"]);
  // A soft surface is a style choice like the others: applying a style sets it, and a style without it clears it.
  const soft = styleViews([{ ...packed, tokens: { ...packed.tokens, surface: "soft" } }])[0].sample;
  assert.equal(applyStyle([{ id: "a", locked: false }], soft)[0].surface, "soft");
  assert.equal(applyStyle([{ id: "a", locked: false, surface: "soft" }], view.sample)[0].surface, undefined);
});

test("applying a style copies its extra choices and clears the ones it does not make", () => {
  const slide = { id: "a", heading: "A", spec: "Kept", button: "Kept too", layout: "panel-left", background: "#FFFFFF", locked: false };
  const [styled] = applyStyle([slide], styleViews([packed])[0].sample);
  assert.equal(styled.panelShape, "slant");
  assert.equal(styled.accentStyle, "button");
  assert.equal(styled.headingCase, "upper");
  assert.equal(styled.spec, "Kept", "copy is the slide's own, not the example's");
  const [plain] = applyStyle([styled], styleViews([full])[0].sample);
  assert.equal(JSON.stringify(plain).includes("panelShape"), false);
  assert.equal(JSON.stringify(plain).includes("headingCase"), false);
  assert.equal(plain.spec, "Kept");
});

test("the image guidance follows what the shared module says a layout does with an image", () => {
  const options = layoutOptions(shared);
  const find = (test) => options.find(test);
  const bleed = find((option) => option.media === "required"), boxed = find((option) => option.id === "cover"), none = find((option) => option.media === "none");
  assert.equal(imageGuidance(boxed, true), null);
  assert.equal(imageGuidance(boxed, false), null);
  assert.equal(imageGuidance(undefined, true), null);
  if (bleed) {
    assert.equal(imageGuidance(bleed, false).kind, "needs-image");
    assert.match(imageGuidance(bleed, false).message, /built around an image that fills the slide/);
    assert.equal(imageGuidance(bleed, true).kind, "cropped");
    assert.match(imageGuidance(bleed, true).message, /fills the slide and may be cropped/);
  }
  if (none) assert.equal(imageGuidance(none, true).kind, "unused");
  if (none) assert.equal(imageGuidance(none, false), null);
  // The same answers for a list this editor has never seen.
  const made = layoutOptions({ carouselLayouts: [{ id: "poster", name: "Poster", media: "required", placement: "fills" }, { id: "memo", name: "Memo", media: "none", placement: "none" }] });
  assert.deepEqual(imageGuidance(made[1], false), { kind: "needs-image", message: "Poster is built around an image that fills the slide. Until this slide has one, the picture area is a flat field of the accent colour." });
  assert.equal(imageGuidance(made[1], true).kind, "cropped");
  assert.equal(imageGuidance(made[2], true).kind, "unused");
});

const same = (option) => option;
test("the layouts that draw the whole frame are listed last with Classic, under their own heading", () => {
  const listed = { carouselLayouts: [
    { id: "cover", kind: "typographic", chrome: "full", media: "optional", placement: "boxed" }, { id: "closing", kind: "typographic", chrome: "full", media: "optional", placement: "boxed" },
    { id: "headline", kind: "typographic", chrome: "none", media: "none", placement: "none" }, { id: "panel-left", kind: "full-bleed", chrome: "none", media: "required", placement: "fills" },
    { id: "collage", kind: "typographic", chrome: "none", media: "optional", placement: "collage" }, { id: "poster", kind: "poster", chrome: "none", media: "optional", placement: "grid" },
  ] };
  const groups = layoutGroups(layoutOptions(listed), same);
  assert.deepEqual(groups.map((group) => [group.title, ids(group.items)]), [
    ["Text only", ["headline"]], ["Text on the image", ["panel-left"]], ["Cover from the deck's pictures", ["collage"]], ["Poster", ["poster"]], ["Original layouts", ["cover", "closing", ""]],
  ]);
  assert.match(groups.find((group) => group.id === "collage").note, /other slides/);
  // A slide with an image is shown the layouts that put the text on it first; one without is shown them last of the newer ones.
  const titles = (hasImage) => layoutGroups(layoutOptions(listed), same, hasImage).map((group) => group.title);
  assert.deepEqual(titles(true), ["Text on the image", "Text only", "Cover from the deck's pictures", "Poster", "Original layouts"]);
  assert.deepEqual(titles(false), ["Text only", "Cover from the deck's pictures", "Poster", "Text on the image", "Original layouts"]);
  // The module may mark the original layouts by kind as well as by their frame; either way there is one such section.
  const byKind = { carouselLayouts: [{ id: "headline", kind: "typographic", chrome: "none", media: "none" }, { id: "cover", kind: "original", chrome: "full" }, { id: "quote", kind: "original" }] };
  assert.deepEqual(layoutGroups(layoutOptions(byKind), same).map((group) => [group.title, ids(group.items)]), [["Text only", ["headline"]], ["Original layouts", ["cover", "quote", ""]]]);
  // Nothing is dropped: every option is in exactly one section.
  assert.equal(groups.flatMap((group) => group.items).length, layoutOptions(listed).length);
});

test("with nothing to tell layouts apart the picker is one untitled list, in its usual order", () => {
  const groups = layoutGroups(layoutOptions(unlisted), same);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].title, "");
  assert.deepEqual(ids(groups[0].items), ["", ...knownLayouts]);
  assert.deepEqual(layoutGroups([], same), []);
});

test("in the shared module as it stands, the six original layouts come after every newer one", () => {
  if (!Array.isArray(shared.carouselLayouts)) return;
  const groups = layoutGroups(layoutOptions(shared), same);
  const last = groups.at(-1);
  assert.equal(last.title, "Original layouts");
  assert.deepEqual(ids(last.items), ["cover", "split", "editorial", "quote", "steps", "closing", ""]);
  assert.ok(groups.length > 1);
  for (const group of groups.slice(0, -1)) assert.ok(group.items.every((option) => option.chrome !== "full" && option.id), group.title);
});

test("in the shared module as it stands, a slide with an image is offered text on the image first", () => {
  if (!Array.isArray(shared.carouselLayouts)) return;
  const first = layoutGroups(layoutOptions(shared), same, true)[0];
  assert.equal(first.title, "Text on the image");
  assert.ok(first.items.every((option) => option.placement === "fills"));
  assert.equal(layoutGroups(layoutOptions(shared), same, false)[0].title, "Text only");
});

test("a layout boxes the image unless it fills the slide with it, and only when there is an image", () => {
  const options = layoutOptions({ carouselLayouts: [
    { id: "closing", chrome: "full", media: "optional", placement: "boxed" }, { id: "split", chrome: "full", media: "optional", placement: "side" },
    { id: "headline", media: "none", placement: "none" }, { id: "panel-left", media: "required", placement: "fills" }, { id: "panel-bottom", media: "required", placement: "fills" },
  ] });
  const by = (id) => options.find((option) => option.id === id);
  for (const id of ["", "closing", "split", "headline"]) assert.equal(boxesImage(by(id), true), true, id || "classic");
  assert.equal(boxesImage(by("panel-left"), true), false);
  assert.equal(boxesImage(by("closing"), false), false);
  assert.equal(boxesImage(undefined, true), false);
  // The bottom panel leads unless the style favours another; a layout that does not fill is never offered.
  assert.deepEqual(textOnImageLayouts(options), ["panel-bottom", "panel-left"]);
  assert.deepEqual(textOnImageLayouts(options, ["closing", "panel-left"]), ["panel-left", "panel-bottom"]);
  assert.deepEqual(textOnImageLayouts(layoutOptions(unlisted)), []);
});

test("a style's layouts are offered by whether the slide has an image, and never one that does not suit", () => {
  const options = layoutOptions({ carouselLayouts: [
    { id: "cover", media: "optional", placement: "boxed" }, { id: "headline", media: "none", placement: "none" },
    { id: "panel-left", media: "required", placement: "fills" }, { id: "panel-bottom", media: "required", placement: "fills" },
  ] });
  assert.equal(styleLayoutFor(["headline", "panel-bottom", "panel-left"], options, true), "panel-bottom");
  assert.equal(styleLayoutFor(["headline", "panel-bottom"], options, false), "headline");
  assert.equal(styleLayoutFor(["cover"], options, true), "cover");
  assert.equal(styleLayoutFor(["panel-left"], options, false), null);
  assert.equal(styleLayoutFor(["headline"], options, true), null);
  assert.equal(styleLayoutFor(["unknown"], options, true), null);
  assert.equal(styleLayoutFor([], options, true), null);
});

test("the collage cover and the closing keyword have their place in the deck and are never picked for a boxed picture", () => {
  const options = layoutOptions({ carouselLayouts: [
    { id: "collage", kind: "typographic", media: "optional", placement: "collage", chrome: "none" }, { id: "headline", media: "none", placement: "none" },
    { id: "panel-bottom", media: "required", placement: "fills" }, { id: "keyword", kind: "full-bleed", media: "required", placement: "fills" },
    { id: "finale", media: "required", placement: "fills", position: "last" },
  ] });
  const by = (id) => options.find((option) => option.id === id);
  assert.equal(by("collage").position, "first");
  assert.equal(by("keyword").position, "last");
  assert.equal(by("finale").position, "last");
  assert.equal(by("panel-bottom").position, undefined);
  // A cover with an image of its own is not a boxed picture that needs the offer.
  assert.equal(boxesImage(by("collage"), true), false);
  assert.deepEqual(textOnImageLayouts(options, ["keyword", "finale"]), ["panel-bottom"]);
  // A style that favours them gives the cover to the first slide only and the keyword to the last only.
  const favoured = ["collage", "keyword", "panel-bottom", "headline"];
  assert.equal(styleLayoutFor(favoured, options, false, { index: 0, total: 5 }), "collage");
  assert.equal(styleLayoutFor(favoured, options, false, { index: 2, total: 5 }), "headline");
  assert.equal(styleLayoutFor(favoured, options, true, { index: 4, total: 5 }), "keyword");
  assert.equal(styleLayoutFor(favoured, options, true, { index: 2, total: 5 }), "panel-bottom");
  assert.equal(styleLayoutFor(favoured, options, true), "panel-bottom");
});

test("in the shared module as it stands, the collage cover has its own section and the keyword sits with text on the image", () => {
  if (!Array.isArray(shared.carouselLayouts) || !shared.carouselLayouts.some((entry) => entry.id === "collage")) return;
  const groups = layoutGroups(layoutOptions(shared), same, true);
  assert.deepEqual(groups.map((group) => group.title), ["Text on the image", "Text only", "Cover from the deck's pictures", "Original layouts"]);
  assert.ok(ids(groups[0].items).includes("keyword"));
  assert.deepEqual(ids(groups[2].items), ["collage"]);
  assert.ok(!textOnImageLayouts(layoutOptions(shared)).includes("keyword"));
});

test("a style's layouts go only to slides whose copy fits them, and the ones left alone are counted", () => {
  const options = layoutOptions({ carouselLayouts: [
    { id: "headline", media: "none", placement: "none", body: "plain" }, { id: "stat", media: "none", placement: "none", body: "plain" },
    { id: "list", media: "none", placement: "none", body: "lines" }, { id: "panel-bottom", media: "required", placement: "fills", body: "plain" },
    { id: "panel-left", media: "required", placement: "fills", body: "plain" },
  ] });
  const favoured = ["headline", "stat", "panel-bottom", "panel-left"];
  const slides = [
    { id: "short", layout: "cover", heading: "Short" },
    { id: "long", layout: "cover", heading: "A heading far too long for a headline" },
    { id: "steps", layout: "list", heading: "Three steps" },
    { id: "pictured", layout: "closing", heading: "Short", assetId: "a1", type: "image" },
    { id: "wordy", layout: "closing", heading: "A heading far too long for any panel", assetId: "a2", type: "image" },
    { id: "kept", layout: "cover", heading: "Short", locked: true },
    { id: "film", layout: "cover", heading: "Short", type: "video", assetId: "v1" },
    { id: "already", layout: "headline", heading: "Short" },
  ];
  // The renderer's check, stood in for: long headings fit only the big-number layout, and never a panel.
  const fits = (slide, layout) => slide.heading.length < 20 || layout === "stat";
  const plan = styleLayoutPlan(slides, favoured, options, fits);
  assert.deepEqual(plan.changes, { short: "headline", long: "stat", pictured: "panel-bottom" });
  // The numbered list has no favoured layout that reads a list, and the wordy picture fits no panel: both are left and counted.
  assert.equal(plan.skipped, 2);
  // Protected and video slides are neither changed nor counted, and a slide already on a fitting favoured layout is left.
  assert.ok(!("kept" in plan.changes) && !("film" in plan.changes) && !("already" in plan.changes));
  // A named slide is changed even when protected, and nothing else is.
  assert.deepEqual(styleLayoutPlan(slides, favoured, options, fits, "kept"), { changes: { kept: "headline" }, skipped: 0 });
  assert.deepEqual(styleLayoutPlan(slides, favoured, options, fits, "wordy"), { changes: {}, skipped: 1 });
  // Nothing fits anything: nothing changes and every candidate slide is counted.
  assert.deepEqual(styleLayoutPlan(slides.slice(0, 2), favoured, options, () => false), { changes: {}, skipped: 2 });
});
