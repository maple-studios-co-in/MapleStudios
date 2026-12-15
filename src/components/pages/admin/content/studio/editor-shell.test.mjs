import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadModule } from "./load-module.mjs";
const {
  stepOut, crumbs, scopeLabel, barActions, primaryAction, stripZoom, chooserCategories, filterLayouts, toggleFavourite, favouritesPlace, slideParts, validSelection, promotesSelection, shortcutsBlocked, sampleWords, sharedValue, copyLook, lookOf,
  allCategory, favouriteCategory,
} = loadModule("./editor-shell.ts", import.meta.url);

const carousel = { level: "carousel", part: null, sub: null };
const slide = { level: "slide", part: null, sub: null };
const heading = { level: "element", part: "heading", sub: null };

test("the panel steps back out one level at a time: a sub-panel, then the text, then the slide, then nothing", () => {
  assert.deepEqual(stepOut({ level: "slide", part: null, sub: "image" }), slide);
  assert.deepEqual(stepOut({ level: "carousel", part: null, sub: "style" }), carousel);
  assert.deepEqual(stepOut(heading), slide);
  assert.deepEqual(stepOut(slide), carousel);
  assert.equal(stepOut(carousel), null);
});

test("the breadcrumb names the carousel, the slide and the text, and its last crumb leads nowhere", () => {
  assert.deepEqual(crumbs(carousel, 2).map((crumb) => crumb.label), ["Carousel"]);
  assert.equal(crumbs(carousel, 2)[0].to, null);
  const text = crumbs(heading, 2);
  assert.deepEqual(text.map((crumb) => crumb.label), ["Carousel", "Slide 2", "Heading"]);
  assert.deepEqual(text[0].to, carousel);
  assert.deepEqual(text[1].to, slide);
  assert.equal(text[2].to, null);
  const sub = crumbs({ level: "slide", part: null, sub: "image" }, 3, "Image");
  assert.deepEqual(sub.map((crumb) => crumb.label), ["Carousel", "Slide 3", "Image"]);
  assert.deepEqual(sub[1].to, slide);
});

test("the bottom bar's chip follows the selection", () => {
  assert.equal(scopeLabel(carousel, 2), "All slides");
  assert.equal(scopeLabel(slide, 2), "Slide 2");
  assert.equal(scopeLabel(heading, 2), "Heading · slide 2");
  assert.equal(scopeLabel({ level: "element", part: "button", sub: null }, 6), "Button label · slide 6");
});

test("no generating action is offered to someone who may not generate, at any level", () => {
  const ai = ["generate", "copy", "illustration"];
  for (const level of ["carousel", "slide", "element"]) {
    const actions = barActions({ level, canEdit: true, canGenerate: false, editableInPlace: true, imageSlide: true, roomForSlide: true });
    assert.equal(actions.some((action) => ai.includes(action)), false, level);
  }
  assert.deepEqual(barActions({ level: "carousel", canEdit: true, canGenerate: true }), ["generate", "copy", "style", "results"]);
  assert.deepEqual(barActions({ level: "slide", canEdit: true, canGenerate: true, imageSlide: true, roomForSlide: true }), ["illustration", "layout", "duplicate", "results"]);
});

test("someone who may only look is offered results and nothing that changes the deck", () => {
  for (const level of ["carousel", "slide", "element"]) {
    assert.deepEqual(barActions({ level, canEdit: false, canGenerate: false, editableInPlace: true, imageSlide: true, roomForSlide: true }), ["results"], level);
  }
});

test("the bar leaves out what the slide cannot take: an illustration on a video slide, a copy of a slide in a full deck, editing where the layout draws no area", () => {
  assert.deepEqual(barActions({ level: "slide", canEdit: true, canGenerate: true, imageSlide: false, roomForSlide: false }), ["layout", "results"]);
  assert.deepEqual(barActions({ level: "element", canEdit: true, canGenerate: true, editableInPlace: false }), ["results"]);
  assert.deepEqual(barActions({ level: "element", canEdit: true, canGenerate: true, editableInPlace: true }), ["edit", "results"]);
});

test("the primary button is Save while there are edits to save and Export once they are saved", () => {
  assert.equal(primaryAction({ canEditDeck: true, unsaved: true, saving: false }), "save");
  assert.equal(primaryAction({ canEditDeck: true, unsaved: false, saving: true }), "save");
  assert.equal(primaryAction({ canEditDeck: true, unsaved: false, saving: false }), "export");
  // Someone who may only look is never shown Save, whatever the deck's state.
  assert.equal(primaryAction({ canEditDeck: false, unsaved: true, saving: false }), "export");
});

test("the filmstrip fits its slides to the stage's height, and a phone's single slide to its width", () => {
  const desktop = stripZoom({ width: 1130, height: 700 });
  assert.ok(Math.abs(desktop - (700 - 68 - 72) / 1350) < 1e-9);
  // With enough horizontal room, height determines the fitted zoom.
  assert.equal(stripZoom({ width: 700, height: 700 }), desktop);
  // A phone's leftover height does not shrink the slide: it is as wide as the stage and the stage scrolls.
  const phone = stripZoom({ width: 375, height: 560 });
  assert.ok(Math.abs(phone * 1080 - (375 - 48)) < 1e-9);
  assert.equal(stripZoom({ width: 375, height: 260 }), phone);
  assert.equal(stripZoom({ width: 4000, height: 4000 }), 1);
  assert.equal(stripZoom({ width: 0, height: 0 }), 0.12);
});

test("a short desktop with both side panels fits the slide, while a phone stays readable", () => {
  const stage = { width: 580, height: 586 };
  assert.equal(stripZoom({ ...stage, phone: false }), (586 - 140) / 1350);
  assert.equal(stripZoom({ ...stage, phone: true }), (580 - 48) / 1080);
  assert.equal(stripZoom({ width: 660, height: 1400, phone: false }), (660 - 48) / 1080);
});

const options = [
  { id: "", name: "Classic", description: "Plain heading and body." },
  { id: "cover", name: "Cover", media: "optional" },
  { id: "panel-left", name: "Side panel, left", description: "Image fills the slide.", media: "required" },
  { id: "list", name: "Numbered list", media: "none" },
];
const groups = [
  { id: "on-image", title: "Text on the image", items: [options[2]] },
  { id: "text", title: "Text only", items: [options[3]] },
  { id: "original", title: "Original layouts", items: [options[1], options[0]] },
];
const everything = { search: "", category: allCategory, withImage: false, fitsOnly: false };

test("the chooser's categories carry counts from the layout data, with All and Favourites first", () => {
  const list = chooserCategories(options, groups, ["list"]);
  assert.deepEqual(list.map((entry) => [entry.id, entry.count]), [[allCategory, 4], [favouriteCategory, 1], ["on-image", 1], ["text", 1], ["original", 2]]);
  // Layout data that tells nothing apart gives one untitled section, which is not listed as a category.
  assert.deepEqual(chooserCategories(options, [{ id: "", title: "", items: options }], []).map((entry) => entry.id), [allCategory, favouriteCategory]);
});

test("the chooser shows every layout once, in section order, and narrows by category, search and the two filters", () => {
  assert.deepEqual(filterLayouts(options, groups, everything, [], () => true).map((option) => option.id), ["panel-left", "list", "cover", ""]);
  assert.deepEqual(filterLayouts(options, groups, { ...everything, category: "text" }, [], () => true).map((option) => option.id), ["list"]);
  assert.deepEqual(filterLayouts(options, groups, { ...everything, category: favouriteCategory }, ["cover"], () => true).map((option) => option.id), ["cover"]);
  assert.deepEqual(filterLayouts(options, groups, { ...everything, search: "  PANEL left " }, [], () => true).map((option) => option.id), ["panel-left"]);
  // The description is searched too.
  assert.deepEqual(filterLayouts(options, groups, { ...everything, search: "plain" }, [], () => true).map((option) => option.id), [""]);
  assert.deepEqual(filterLayouts(options, groups, { ...everything, withImage: true }, [], () => true).map((option) => option.id), ["panel-left", "cover", ""]);
  assert.deepEqual(filterLayouts(options, groups, { ...everything, fitsOnly: true }, [], (id) => id !== "panel-left").map((option) => option.id), ["list", "cover", ""]);
  assert.deepEqual(filterLayouts(options, [], everything, [], () => true).map((option) => option.id), ["", "cover", "panel-left", "list"]);
});

test("favourites are kept under the person's account, and only for the session where there is no account to name", () => {
  assert.deepEqual(favouritesPlace("u1"), { key: "maple:carousel-layout-favourites:u1", lasting: true });
  assert.notEqual(favouritesPlace("u1").key, favouritesPlace("u2").key);
  for (const none of [undefined, null, "", "  "]) assert.deepEqual(favouritesPlace(none), { key: "maple:carousel-layout-favourites", lasting: false });
  // The chooser never reads or writes them anywhere else.
  const source = readFileSync(new URL("./LayoutChooser.tsx", import.meta.url), "utf8");
  assert.equal((source.match(/(local|session)Storage/g) ?? []).length, 2);
  assert.ok(source.includes("place.lasting ? window.localStorage : window.sessionStorage"));
});

test("a favourite is added once and removed again", () => {
  assert.deepEqual(toggleFavourite([], "cover"), ["cover"]);
  assert.deepEqual(toggleFavourite(["cover", "list"], "cover"), ["list"]);
  assert.equal(toggleFavourite(Array.from({ length: 80 }, (_, n) => `l${n}`), "new").length, 60);
});

test("sample words are shaped the way the layout reads its body", () => {
  assert.equal(sampleWords("lines").body.split("\n").length, 3);
  assert.equal(sampleWords("two-blocks").body.split("\n\n").length, 2);
  assert.equal(sampleWords(undefined).body.includes("\n"), false);
  assert.ok(sampleWords("plain").heading.length <= 60);
});

test("a deck-wide field reads what the unprotected slides share, and says when they differ", () => {
  const slides = [{ id: "a", footer: "Maple", locked: false }, { id: "b", footer: "Other", locked: true }, { id: "c", footer: "Maple", locked: false }];
  assert.deepEqual(sharedValue(slides, "footer"), { value: "Maple", mixed: false });
  assert.deepEqual(sharedValue([...slides, { id: "d", footer: "", locked: false }], "footer"), { value: "Maple", mixed: true });
  assert.equal(sharedValue([{ id: "b", footer: "x", locked: true }], "footer"), null);
});

test("using one slide's look everywhere copies its colours, type and style choices, clears the choices it does not make, and leaves protected slides, copy, layout and images alone", () => {
  const slides = [
    { id: "a", heading: "A", layout: "cover", background: "#111111", textColor: "#eeeeee", accent: "#aa3355", font: "serif", headingCase: "upper", locked: false },
    { id: "b", heading: "B", layout: "list", assetId: "x", background: "#ffffff", textColor: "#000000", panelShape: "arch", surface: "soft", locked: false },
    { id: "c", heading: "C", background: "#ffffff", textColor: "#000000", locked: true },
  ];
  const next = copyLook(slides, "a");
  assert.equal(next[0], slides[0]);
  assert.deepEqual(next[1], { id: "b", heading: "B", layout: "list", assetId: "x", background: "#111111", textColor: "#eeeeee", accent: "#aa3355", font: "serif", headingCase: "upper", locked: false });
  assert.equal(next[2], slides[2]);
  assert.equal(copyLook(slides, "missing"), slides);
  assert.deepEqual(Object.keys(lookOf(slides[0])).sort(), ["accent", "accentStyle", "background", "font", "headingCase", "panelShape", "surface", "textColor"]);
});

test("the parts of a slide follow its layout, and a selected text falls back to the slide when the layout no longer has it", () => {
  assert.deepEqual(slideParts(undefined, false, "none"), ["heading", "body"]);
  assert.deepEqual(slideParts(["heading", "body", "spec", "button"], true, "brand"), ["heading", "body", "spec", "button", "footer"]);
  assert.deepEqual(slideParts(["heading", "body"], true, "none"), ["heading", "body"]);
  // An unstyled (Classic) slide draws no footer, whatever the layout data says about one.
  assert.deepEqual(slideParts(undefined, false, "footer"), ["heading", "body"]);
  const spec = { level: "element", part: "spec", sub: null };
  assert.equal(validSelection(spec, ["heading", "body", "spec"]), spec);
  // Side panel to Cover: no spec line any more.
  assert.deepEqual(validSelection(spec, ["heading", "body", "footer"]), slide);
  assert.deepEqual(validSelection({ level: "element", part: "footer", sub: null }, ["heading", "body"]), slide);
  assert.deepEqual(validSelection({ level: "element", part: null, sub: null }, ["heading", "body"]), slide);
  // A slide or the carousel, with or without a sub-panel, is left as it is.
  const image = { level: "slide", part: null, sub: "image" };
  assert.equal(validSelection(image, ["heading"]), image);
  assert.equal(validSelection(carousel, []), carousel);
});

test("with no slide shown as selected, a key that removes, copies or moves one only shows which slide it means", () => {
  for (const command of ["delete", "duplicate", "move-earlier", "move-later"]) {
    assert.equal(promotesSelection(command, "carousel"), true, command);
    assert.equal(promotesSelection(command, "slide"), false, command);
    assert.equal(promotesSelection(command, "element"), false, command);
  }
  // Keys that harm nothing act at once at any level.
  for (const command of ["undo", "redo", "save", "previous", "next", "zoom-in", "zoom-out", "zoom-fit", "escape"]) assert.equal(promotesSelection(command, "carousel"), false, command);
});

test("shortcuts are off while anything is open over the editor, and the phone's sheet counts only where it is shown", () => {
  const open = { active: true, dialog: false, help: false, chooser: false, overview: false, preview: false, sheet: false, wide: true };
  assert.equal(shortcutsBlocked(open), false);
  for (const key of ["dialog", "help", "chooser", "overview", "preview"]) assert.equal(shortcutsBlocked({ ...open, [key]: true }), true, key);
  assert.equal(shortcutsBlocked({ ...open, active: false }), true);
  assert.equal(shortcutsBlocked({ ...open, sheet: true, wide: false }), true);
  // The window grew past the phone layout with the sheet open: the sheet is gone, and Save must still work.
  assert.equal(shortcutsBlocked({ ...open, sheet: true, wide: true }), false);
});

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");

test("the top bar offers Generate only to someone who may generate, and a download only where one is possible", () => {
  const bar = read("./TopBar.tsx");
  for (const line of bar.split("\n").filter((entry) => entry.includes("s.openGenerate("))) assert.ok(line.includes("s.canGenerate &&"), line.trim().slice(0, 80));
  // The title menu keeps the shortcut. The visible Generate action lives on the selection toolbar.
  const triggers = bar.split("\n").filter((entry) => entry.includes("s.openGenerate("));
  assert.equal(triggers.length, 1);
  assert.match(triggers[0], /<MenuItem /);
  for (const line of bar.split("\n").filter((entry) => entry.includes("s.exportImages("))) assert.ok(line.includes("disabled={!mayExport || !s.clean || !!busy"), line.trim().slice(0, 80));
  // Undo, redo and Save are for someone who may edit the deck.
  assert.ok(bar.includes("{s.canEditDeck && (\n          <div className=\"flex items-center\" role=\"group\" aria-label=\"History\">"));
  assert.ok(bar.includes("{s.canEditDeck && <MenuItem disabled={!s.canSave}"));
  // The controller refuses a download itself as well, now that more than one place can ask for one.
  assert.ok(read("./useCarouselStudio.ts").includes("if (!clean || !studio?.capabilities.export) return;"));
});

test("text is edited on a slide only by someone who may edit, and only the current slide's text areas are tab stops", () => {
  const strip = read("./Filmstrip.tsx");
  assert.ok(strip.includes("{editable && regions.map((region) => region.field !== editing && ("));
  assert.ok(strip.includes("tabIndex={current ? 0 : -1}"));
  assert.ok(strip.includes("readOnly={!canType}"));
});

test("focus can follow the selected slide whether or not the thumbnail row is shown", () => {
  // The filmstrip's label for the current slide is a focus target too; the thumbnail row is hidden in a short, wide window.
  assert.ok(read("./Filmstrip.tsx").includes('data-rail-current={current ? "true" : undefined}'));
  assert.ok(read("./Filmstrip.tsx").includes('data-focus-zone="strip"'));
  assert.ok(read("./ThumbRow.tsx").includes('data-focus-zone={grid ? undefined : "thumbs"}'));
  assert.ok(read("../CarouselStudio.tsx").includes("node.offsetParent !== null"));
});

test("what floats over the canvas stays above a selected slide", () => {
  // The slides raise the selected one among themselves only; the bar, zoom, overview and hint come after them and are not covered.
  const strip = read("./Filmstrip.tsx");
  assert.ok(strip.includes('<div ref={stage} className="relative isolate min-h-0 flex-1 overflow-auto'));
  assert.ok(strip.indexOf("<div ref={stage}") < strip.indexOf('aria-label="Zoom"'));
  assert.ok(strip.indexOf("<div ref={stage}") < strip.lastIndexOf("{bar}"));
});

test("the editor's menus, the layout chooser and the panel never fetch or embed anything from outside the app", () => {
  for (const file of ["../CarouselStudio.tsx", "../CarouselQuickStart.tsx", "StudioAlerts.tsx", "NextStep.tsx", "Menu.tsx", "TopBar.tsx", "Filmstrip.tsx", "ThumbRow.tsx", "PromptBar.tsx", "ContextPanel.tsx", "LayoutChooser.tsx", "editor-theme.ts", "editor-shell.ts"]) {
    const source = readFileSync(new URL(file.startsWith("../") ? file : `./${file}`, import.meta.url), "utf8");
    assert.equal(/https?:\/\//.test(source), false, `${file} names an outside address`);
  }
});

test("a generating control in the bar or the panel is rendered only where generating is allowed", () => {
  const panel = readFileSync(new URL("./ContextPanel.tsx", import.meta.url), "utf8");
  // Every call that opens the cost screen for a run sits behind `s.canGenerate`.
  for (const line of panel.split("\n").filter((entry) => /openGenerate\("(make|part)"(, "image")?\)/.test(entry))) assert.ok(line.includes("s.canGenerate") || panel.slice(Math.max(0, panel.indexOf(line) - 400), panel.indexOf(line)).includes("s.canGenerate"), line.trim().slice(0, 90));
  const bar = readFileSync(new URL("./PromptBar.tsx", import.meta.url), "utf8");
  assert.ok(bar.includes("canGenerate: s.canGenerate"));
});
