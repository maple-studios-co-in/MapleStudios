import { composeLayers } from "./carousel-layers.mjs";
/** Portable geometry and conservative copy validation used before completion and by canvas. */
const box = (x, y, width, height, size = 0) => ({ x, y, width, height, size });
const WIDTH = 1080, HEIGHT = 1350;

/**
 * Every layout Maple can draw, as data for pickers and for the copy generator.
 * `media` says whether the layout wants an image: "required" (full-bleed: without one the picture
 * area is a flat field of the accent colour), "optional", or "none" (a slide that carries an image
 * is drawn with the standard boxed-image composition instead). `placement` says where the image
 * goes: "fills" the slide behind a text panel, "side", "boxed", or "none".
 * `slots` are the slide fields the layout draws; fields outside the list are kept but not drawn.
 * `chrome` is "full" for the six original layouts, which draw the brand row, a rule and the footer, and "none"
 * for everything newer, which draws only its copy (the headline that opens a deck and the closing call add one brand line).
 */
export const layoutCatalog = [
  { id: "cover", name: "Cover", kind: "typographic", media: "optional", placement: "boxed", chrome: "full", slots: ["heading", "body"], body: "plain", description: "Large opening headline with a short supporting line." },
  { id: "split", name: "Split", kind: "typographic", media: "optional", placement: "side", chrome: "full", slots: ["heading", "body"], body: "plain", description: "Copy on the left, image on the right." },
  { id: "editorial", name: "Editorial", kind: "typographic", media: "optional", placement: "boxed", chrome: "full", slots: ["heading", "body"], body: "plain", description: "Headline and a roomy paragraph. The fallback when copy runs long." },
  { id: "quote", name: "Quote", kind: "typographic", media: "optional", placement: "boxed", chrome: "full", slots: ["heading", "body"], body: "plain", description: "One emphasised line beside an accent bar." },
  { id: "steps", name: "Steps", kind: "typographic", media: "optional", placement: "boxed", chrome: "full", slots: ["heading", "body"], body: "plain", description: "Headline over an indented block of steps." },
  { id: "closing", name: "Closing", kind: "typographic", media: "optional", placement: "boxed", chrome: "full", slots: ["heading", "body"], body: "plain", description: "Takeaway and one next step between two rules." },
  { id: "panel-left", name: "Side panel, left", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image fills the slide; large copy sits on a shaped panel on the left." },
  { id: "panel-right", name: "Side panel, right", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image fills the slide; large copy sits on a shaped panel on the right." },
  { id: "panel-corner", name: "Corner sweep", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Copy at the top left on a panel that sweeps away in one curve; the image fills the rest." },
  { id: "panel-bottom", name: "Bottom panel", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image fills the slide and fades into a solid panel of copy at the bottom." },
  { id: "band-top", name: "Top band", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "A solid band of copy at the top with the image below." },
  { id: "overlay-left", name: "Image with copy, left", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "No panel: large copy sits on the image at the left, over a soft wash of the background colour." },
  { id: "overlay-right", name: "Image with copy, right", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body", "spec", "button"], body: "plain", description: "No panel: large copy sits on the image at the right, over a soft wash of the background colour." },
  { id: "headline", name: "Headline", kind: "typographic", media: "none", placement: "none", chrome: "none", slots: ["heading", "body"], body: "plain", description: "One very large headline with a short supporting line. Opens a deck, or carries a single statement inside it." },
  { id: "list", name: "Numbered list", kind: "typographic", media: "none", placement: "none", chrome: "none", slots: ["heading", "body"], body: "lines", description: "Headline over numbered items. One item per line of the body." },
  { id: "stat", name: "Big number", kind: "typographic", media: "none", placement: "none", chrome: "none", slots: ["heading", "body"], body: "plain", description: "One figure set very large, with a sentence that explains it." },
  { id: "compare", name: "Comparison", kind: "typographic", media: "none", placement: "none", chrome: "none", slots: ["heading", "body"], body: "two-blocks", description: "Two columns. Separate them with a blank line; the first line of each is its label." },
  { id: "testimonial", name: "Testimonial", kind: "typographic", media: "none", placement: "none", chrome: "none", slots: ["heading", "body"], body: "plain", description: "A quotation under a large quotation mark, with the speaker in the body." },
  { id: "cta", name: "Closing call", kind: "typographic", media: "none", placement: "none", chrome: "none", slots: ["heading", "body", "button"], body: "plain", description: "Centred closing slide: the takeaway, one line, and one button." },
  { id: "collage", name: "Collage cover", kind: "typographic", media: "optional", placement: "collage", chrome: "none", slots: ["heading", "body"], body: "plain", description: "Opens a deck with a collage of the pictures on its other slides, above a large headline. Nothing is stored on the cover, so it follows the deck." },
  { id: "keyword", name: "Closing keyword", kind: "full-bleed", media: "required", placement: "fills", chrome: "none", slots: ["heading", "body"], body: "plain", description: "Closes a deck: one keyword in a very large pill over the image, with one line beneath it." },
];
export const layoutIds = layoutCatalog.map(entry => entry.id);
/**
 * Whose slide it is. A slide made for a brand carries its name in `brand` (an empty string shows none); every slide saved before
 * the field existed has none and is Maple's own, which is drawn with Maple's mark. `mark` says whether that mark is drawn.
 */
export const slideBrand = slide => slide.brand === undefined ? { name: "MAPLE STUDIOS", mark: true } : { name: slide.brand.trim(), mark: false };
/** The footer line as it is drawn: the slide's own, or the name of the brand it was made for. */
export const slideFooter = slide => slide.footer ?? slide.brand ?? "Maple Studios";
const bleedIds = ["panel-left", "panel-right", "panel-corner", "panel-bottom", "band-top", "overlay-left", "overlay-right"];
const originalIds = ["cover", "split", "editorial", "quote", "steps", "closing"];
const composedIds = [...bleedIds, "headline", "list", "stat", "compare", "testimonial", "cta", "collage", "keyword"];
/**
 * The list pickers show, under the name the editor's pickers look for first: the current layouts in the order a deck
 * uses them, then the six original layouts under a kind of their own ("original"), so a picker that groups by kind
 * lists them last under their own heading. They still draw exactly as they did; `layoutCatalog` keeps their kind.
 */
export const carouselLayouts = [...["headline", "collage", "list", "stat", "compare", "testimonial", "cta", ...bleedIds, "keyword"].map(id => layoutCatalog.find(entry => entry.id === id)),
  ...layoutCatalog.filter(entry => originalIds.includes(entry.id)).map(entry => ({ ...entry, kind: "original" }))];
export const isBleedLayout = layout => bleedIds.includes(layout);
/** Layouts whose own image covers the whole slide: the full-bleed panels and the closing keyword. */
export const fillsSlide = layout => bleedIds.includes(layout) || layout === "keyword";
// Layouts that place the slide's own image themselves; any other newer layout that carries one falls back to the boxed composition.
const placesMedia = layout => fillsSlide(layout) || layout === "collage";
export const panelShapes = ["curve", "straight", "slant", "arch"];

const mirror = commands => commands.map(command => command.map((value, i) => typeof value === "number" && i % 2 === 1 ? WIDTH - value : value));
// Left-hand outlines; the right-hand ones are mirrored. "arch" covers the whole slide except a window with one large rounded corner.
const sidePath = {
  curve: [["M", 0, 0], ["L", 556, 0], ["Q", 724, 675, 556, 1350], ["L", 0, 1350], ["Z"]],
  straight: [["M", 0, 0], ["L", 564, 0], ["L", 564, 1350], ["L", 0, 1350], ["Z"]],
  slant: [["M", 0, 0], ["L", 620, 0], ["L", 532, 1350], ["L", 0, 1350], ["Z"]],
  arch: [["M", 0, 0], ["L", 1080, 0], ["L", 1080, 44], ["L", 724, 44], ["Q", 572, 44, 572, 196], ["L", 572, 1350], ["L", 0, 1350], ["Z"]],
};
/** Outline of a side panel, as absolute M/L/Q/C/Z commands in slide pixels. */
export function sidePanelPath(side, shape) {
  const path = sidePath[shape] ?? sidePath.curve;
  return side === "right" ? mirror(path) : path;
}
/** Outline of the corner-sweep panel: the top left of the slide, falling away in one curve from the top right to the left edge. */
export const cornerPanelPath = () => [["M", 0, 0], ["L", 1080, 0], ["L", 1080, 30], ["C", 840, 110, 720, 330, 620, 580], ["C", 540, 790, 300, 1010, 0, 1100], ["Z"]];
/** Whether a point is inside a panel outline. Curves are flattened; used to prove copy stays on its panel. */
export function pathContains(commands, x, y) {
  const points = []; let at = [0, 0];
  for (const command of commands) {
    if (command[0] === "M" || command[0] === "L") { at = [command[1], command[2]]; points.push(at); }
    else if (command[0] === "Q") { const [, cx, cy, ex, ey] = command; for (let n = 1; n <= 24; n++) { const t = n / 24, u = 1 - t; points.push([u * u * at[0] + 2 * u * t * cx + t * t * ex, u * u * at[1] + 2 * u * t * cy + t * t * ey]); } at = [ex, ey]; }
    else if (command[0] === "C") { const [, ax, ay, bx, by, ex, ey] = command; for (let n = 1; n <= 24; n++) { const t = n / 24, u = 1 - t; points.push([u * u * u * at[0] + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex, u * u * u * at[1] + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey]); } at = [ex, ey]; }
  }
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Where a full-bleed layout's heading, body, spec line and button land once their real heights are known. */
export function arrangeFlow(plan, heights) {
  const flow = plan.flow, present = ["heading", "body", "spec", "button"].filter(key => heights[key] > 0);
  const total = present.reduce((sum, key, i) => sum + heights[key] + (i ? flow.gaps[key] : 0), 0);
  const top = Math.round(flow.align === "top" ? flow.top : flow.align === "bottom" ? flow.bottom - total : flow.top + (flow.bottom - flow.top - total) / 2);
  const out = { top, bottom: top + total };
  let y = top;
  present.forEach((key, i) => { if (i) y += flow.gaps[key]; out[key] = y; y += heights[key]; });
  return out;
}
// A copy box of a full-bleed layout: its own line spacing and the smallest size the copy may be set at.
const copy = (x, width, height, size, leading, min) => ({ x, y: 0, width, height, size, leading, min });
const copyAt = (x, y, width, height, size, leading, min) => ({ x, y, width, height, size, leading, min });
/** The button of a full-bleed slide: a rounded block with its label and an arrow. */
export const BUTTON = { height: 68, size: 28, min: 22, padX: 26, radius: 12, arrow: 26, arrowGap: 14 };
/**
 * The collage cover's picture area: 48px in from the slide's edges, tiles 16px apart, 48px above the copy.
 * `short` is the height of the smaller tile in a column of two; `lead` the width of the first picture's column.
 */
export const COLLAGE = { x: 48, top: 48, width: 984, gap: 16, after: 48, short: 250, lead: 572, max: 4 };
/** The very large pill of the closing keyword slide. */
export const PILL = { height: 240, padX: 84, size: 164, min: 72, gap: 48, wash: 300, lift: 36 };
/**
 * The pictures a collage cover is made of: the still images on the deck's other slides, in deck order, each image once,
 * four at most. Videos are left out, and so is the cover's own image. Derived every time the cover is drawn; nothing is stored.
 */
export function collageSources(slides, index) {
  const seen = new Set(), sources = [];
  (slides ?? []).forEach((slide, at) => {
    if (at === index || !slide || slide.type === "video" || !slide.assetId || seen.has(slide.assetId)) return;
    seen.add(slide.assetId);
    if (sources.length < COLLAGE.max) sources.push({ slide: at, assetId: slide.assetId });
  });
  return sources;
}
const slideList = numbers => numbers.length < 2 ? `slide ${numbers[0]}` : `slides ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
/**
 * How a collage cover is drawn for this deck, and what to tell the person about it: "collage" with pictures on two or
 * more other slides, otherwise "single" (the cover's own image in the picture area) or "plain" (an opening headline).
 */
export function collageState(slides, index) {
  const sources = collageSources(slides, index), own = !!slides?.[index]?.assetId;
  const others = (slides ?? []).filter((slide, at) => at !== index && slide?.assetId), videos = others.filter(slide => slide.type === "video").length;
  const left = new Set(others.filter(slide => slide.type !== "video").map(slide => slide.assetId)).size - sources.length;
  if (sources.length >= 2) return { mode: "collage", sources, note: `This cover is made from the pictures on ${slideList(sources.map(source => source.slide + 1))}. It follows the deck: reorder, replace or remove those pictures and the cover changes with them.`
    + (left > 0 ? ` Only the first ${COLLAGE.max} pictures are used.` : "") + (videos ? " Videos are left out." : "") + (own ? " This slide's own image is not shown while the deck has two or more other pictures." : "") };
  const need = "A collage cover is made from the pictures on the deck's other slides and needs at least two." + (videos ? " Videos do not count." : "");
  return { mode: own ? "single" : "plain", sources, note: `${need} Until then it ${own ? "shows this slide's own image" : "is drawn as a plain opening headline"}.` };
}
/** A rectangle with one radius per corner (top left, top right, bottom right, bottom left), as path commands. */
export function roundedRectPath(x, y, width, height, radii) {
  const k = 0.5523, [a, b, c, d] = radii.map(radius => Math.min(radius, width / 2, height / 2)), right = x + width, bottom = y + height;
  return [["M", x + a, y], ["L", right - b, y], ["C", right - b + b * k, y, right, y + b - b * k, right, y + b], ["L", right, bottom - c], ["C", right, bottom - c + c * k, right - c + c * k, bottom, right - c, bottom],
    ["L", x + d, bottom], ["C", x + d - d * k, bottom, x, bottom - d + d * k, x, bottom - d], ["L", x, y + a], ["C", x, y + a - a * k, x + a - a * k, y, x + a, y], ["Z"]];
}
/**
 * The tiles of a collage, in deck order, for a picture area `height` tall. One picture fills the area; two stand side by
 * side, the first wider; three put the first at full height beside two stacked; four are two staggered columns, so no two
 * tiles in a row share a height and the result does not read as a contact sheet. Corners follow the style's panel shape:
 * the button's 12px for straight and slanted panels, 36px for curved ones, and for the arch one large corner on the first tile.
 */
export function collageTiles(count, height, shape) {
  const { x, top, width, gap, short } = COLLAGE, corner = shape === "straight" || shape === "slant" ? 12 : 36;
  const tile = (left, y, w, h) => ({ x: left, y, width: w, height: h, radii: [corner, corner, corner, corner] });
  const wide = count === 4 ? (width - gap) / 2 : COLLAGE.lead, narrow = width - gap - wide, right = x + wide + gap, half = Math.floor((height - gap) / 2), tall = height - gap - short;
  const tiles = count <= 1 ? [tile(x, top, width, height)]
    : count === 2 ? [tile(x, top, wide, height), tile(right, top, narrow, height)]
    : count === 3 ? [tile(x, top, wide, height), tile(right, top, narrow, half), tile(right, top + half + gap, narrow, height - gap - half)]
    : [tile(x, top, wide, tall), tile(right, top, narrow, short), tile(x, top + tall + gap, wide, short), tile(right, top + short + gap, narrow, tall)];
  if (shape === "arch") tiles[0].radii[0] = 152;
  return tiles;
}
/**
 * Full-bleed layouts carry no header, rule or footer: only the copy, set large, and the button.
 * Copy is stacked from its real height (see arrangeFlow), so box positions here are where each part sits at its tallest.
 */
function bleedGeometry(layout) {
  const right = layout.endsWith("-right"), wide = layout === "panel-bottom" || layout === "band-top", corner = layout === "panel-corner", overlay = layout.startsWith("overlay");
  const width = wide ? 952 : overlay ? 470 : 448, x = right ? WIDTH - 64 - width : 64, gaps = { body: 28, spec: 16, button: 30 };
  const plan = wide
    ? { heading: copy(x, width, 200, 92, 1.02, 48), body: copy(x, width, 120, 50, 1.12, 30), spec: copy(x, width, 80, 30, 1.25, 22), button: box(x, 0, width, BUTTON.height, BUTTON.size),
        flow: layout === "panel-bottom" ? { top: 700, bottom: 1270, align: "bottom", gaps } : { top: 72, bottom: 640, align: "top", gaps } }
    : { heading: copy(x, width, corner ? 320 : 420, 104, 1.02, 48), body: copy(x, width, corner ? 130 : 200, 56, 1.12, 30), spec: copy(x, width, corner ? 90 : 120, 30, 1.25, 22), button: box(x, 0, corner ? 400 : width, BUTTON.height, BUTTON.size),
        flow: { top: 96, bottom: 1254, align: corner ? "top" : "center", gaps } };
  const at = arrangeFlow(plan, { heading: plan.heading.height, body: plan.body.height, spec: plan.spec.height, button: plan.button.height });
  for (const key of ["heading", "body", "spec", "button"]) plan[key].y = at[key];
  return { ...plan, media: box(0, 0, WIDTH, HEIGHT), bleed: true, panel: overlay ? "scrim" : corner ? "corner" : wide ? (layout === "panel-bottom" ? "bottom" : "band") : "side", side: right ? "right" : "left" };
}
/** The outline of a full-bleed slide's solid panel, or null where the panel is a rectangle or a wash sized by the copy. */
export function panelPath(slide) {
  const plan = isBleedLayout(slide.layout) ? bleedGeometry(slide.layout) : null;
  return !plan ? null : plan.panel === "side" ? sidePanelPath(plan.side, slide.panelShape) : plan.panel === "corner" ? cornerPanelPath() : null;
}
export function layoutGeometry(layout, hasMedia) {
  if (!layout) return {
    heading: box(72, hasMedia ? 80 : 200, 936, hasMedia ? 260 : 400, 72),
    body: box(72, hasMedia ? 990 : 690, 936, hasMedia ? 285 : 500, 38),
    ...(hasMedia ? { media: box(72, 380, 936, 570) } : {}),
  };
  if (isBleedLayout(layout)) return bleedGeometry(layout);
  if (layout === "collage") {
    // The copy of an opening headline, a size smaller, stacked up from the brand line; the pictures take whatever is left above it.
    const plan = { heading: copyAt(64, 0, 952, 300, 92, 1.02, 48), body: copyAt(64, 0, 900, 170, 44, 1.25, 28), collage: true, flow: { top: 0, bottom: 1180, align: "bottom", gaps: { body: 28, spec: 0, button: 0 } }, poster: { top: 96, bottom: 1180, brand: "first" } };
    const at = arrangeFlow(plan, { heading: plan.heading.height, body: plan.body.height, spec: 0, button: 0 });
    plan.flow.top = at.top; plan.heading.y = at.heading; plan.body.y = at.body;
    return plan;
  }
  if (layout === "keyword") {
    // One keyword on one line in a very large pill, one line beneath it, and the brand line; the image fills the slide behind them.
    const plan = { heading: copyAt(64 + PILL.padX, 0, 952 - PILL.padX * 2, PILL.size, PILL.size, 1, PILL.min), body: copyAt(140, 0, 800, 180, 48, 1.12, 28), media: box(0, 0, WIDTH, HEIGHT), pill: true, centre: true,
      flow: { top: 0, bottom: 1180, align: "bottom", gaps: { body: PILL.gap, spec: 0, button: 0 } }, poster: { top: 96, bottom: 1180, brand: "always" } };
    const at = arrangeFlow(plan, { heading: PILL.height, body: plan.body.height, spec: 0, button: 0 });
    plan.flow.top = at.top; plan.heading.y = at.heading + (PILL.height - PILL.size) / 2; plan.body.y = at.body;
    return plan;
  }
  if (hasMedia && layout === "split") return {
    heading: box(72, 230, 440, 350, 66), body: box(72, 630, 440, 570, 36), media: box(560, 230, 448, 880),
  };
  if (hasMedia) return {
    heading: box(72, 185, 936, 230, 76), body: box(72, 900, 936, 300, 36), media: box(72, 445, 936, 410),
  };
  switch (layout) {
    case "cover": return { heading: box(72, 290, 936, 440, 100), body: box(72, 860, 800, 340, 40) };
    case "quote": return { heading: box(120, 300, 840, 460, 84), body: box(120, 850, 840, 350, 38) };
    case "steps": return { heading: box(72, 200, 936, 280, 76), body: box(120, 570, 840, 570, 42) };
    case "closing": return { heading: box(100, 360, 880, 400, 90), body: box(100, 850, 880, 350, 40) };
    // The newer typographic layouts are stacked from the top of their area and then centred as one block,
    // so the positions given are where each part sits when everything above it is at its tallest.
    case "headline": return { heading: copyAt(64, 142, 952, 560, 132, 1.02, 56), body: copyAt(64, 738, 900, 200, 48, 1.25, 28), lead: { rule: box(64, 96, 96, 10), gap: 36 }, bodyGap: 36, poster: { top: 96, bottom: 1180, brand: "first" } };
    case "list": return { heading: copyAt(64, 96, 952, 270, 84, 1.04, 44), body: box(192, 422, 824, 640, 46), list: { numberX: 64, gap: 0.7, after: 56 }, poster: { top: 96, bottom: 1254 } };
    case "stat": return { heading: copyAt(64, 96, 952, 330, 280, 1, 48), body: copyAt(64, 502, 900, 420, 48, 1.25, 24), follow: { ruleGap: 28, rule: box(64, 454, 180, 8) }, bodyGap: 40, poster: { top: 96, bottom: 1254 } };
    case "compare": return { heading: copyAt(64, 96, 952, 190, 76, 1.04, 40), body: box(64, 350, 440, 640, 40), columns: [box(64, 350, 440, 640, 40), box(576, 350, 440, 640, 40)], divider: box(536, 350, 8, 640), columnGap: 0.4, columnsAfter: 64, poster: { top: 96, bottom: 1254 } };
    case "testimonial": return { heading: copyAt(64, 246, 952, 520, 68, 1.15, 36), body: copyAt(64, 846, 952, 160, 36, 1.25, 24), follow: { ruleGap: 44, rule: box(64, 810, 96, 6) }, bodyGap: 30, mark: box(56, 96, 200, 150, 360), poster: { top: 96, bottom: 1254 } };
    case "cta": return { heading: copyAt(64, 96, 952, 330, 92, 1.04, 48), body: copyAt(140, 454, 800, 180, 44, 1.25, 28), button: box(140, 678, 800, BUTTON.height, BUTTON.size), centre: true, bodyGap: 28, buttonGap: 44, poster: { top: 96, bottom: 1180, brand: "always" } };
    default: return { heading: box(72, 230, 936, 330, 82), body: box(72, 670, 880, 480, 42) };
  }
}

/**
 * Where the footer sits: the rule, the footer text box and the right edge the page count aligns to.
 * Only the six original layouts, the layout-less slide, and any typographic slide that carries an image
 * (which is drawn with the standard boxed-image composition) have a footer; everything newer returns null.
 */
export function footerGeometry(layout, hasMedia = false) {
  if (composedIds.includes(layout) && (placesMedia(layout) || !hasMedia)) return null;
  return { rule: box(72, 1248, 936, 2), text: box(72, 1270, 790, 60, 24), right: 1008, baseline: 1295, countBaseline: 1310 };
}
/** Numbered-list items: one per line, with any marker the writer typed ("1.", "2)", "-", "•") removed. */
export function listItems(body) {
  return body.split("\n").map(line => line.trim().replace(/^(?:\d{1,2}[.)]|[-–•*])\s+/, "")).filter(Boolean);
}
/** The two blocks of a comparison: split at the first blank line, or in half by lines; each block's first line is its label. */
export function compareColumns(body) {
  let parts = body.split(/\n[ \t]*\n/).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2) {
    const lines = body.split("\n").map(line => line.trim()).filter(Boolean), half = Math.ceil(lines.length / 2);
    parts = [lines.slice(0, half).join("\n"), lines.slice(half).join("\n")];
  } else if (parts.length > 2) parts = [parts[0], parts.slice(1).join("\n")];
  return parts.map(part => { const lines = part.split("\n").map(line => line.trim()).filter(Boolean); return { label: lines[0] ?? "", text: lines.slice(1).join("\n") }; });
}
/** The heading as it is drawn: a style may set headings in capitals. */
export const headingText = slide => slide.headingCase === "upper" ? slide.heading.toUpperCase() : slide.heading;

function fits(value, bounds, minimum, gap = 0, leading = 1.25) {
  // 1.2em per Unicode code point is deliberately wider than common Latin/CJK fonts.
  const capacity = Math.max(1, Math.floor(bounds.width / (minimum * 1.2)));
  let count = 0, paragraphs = 0;
  for (const paragraph of value.split("\n")) {
    let line = 0;
    count++; paragraphs++;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const length = Array.from(word).length;
      if (length > capacity) {
        if (line) { count++; line = 0; }
        count += Math.ceil(length / capacity) - 1;
        line = ((length - 1) % capacity) + 1;
      } else if (line && line + 1 + length > capacity) { count++; line = length; }
      else line += (line ? 1 : 0) + length;
    }
  }
  return count * minimum * leading + (paragraphs - 1) * minimum * gap <= bounds.height;
}
// A button label is one line. Latin and similar scripts are narrower than the 1.2em used for wrapped copy.
const labelWidth = (label, size) => Array.from(label).reduce((sum, char) => sum + (char.codePointAt(0) < 0x2E80 ? 0.64 : 1.05), 0) * size;
const specFits = (plan, slide) => !(plan.spec && slide.spec) || fits(slide.spec, plan.spec, plan.spec.min, 0, plan.spec.leading);
const buttonFits = (plan, slide) => !(plan.button && slide.button) || labelWidth(slide.button, BUTTON.min) + BUTTON.padX * 2 + BUTTON.arrowGap + BUTTON.arrow <= plan.button.width;
/** Whether a slide's spec line and button label fit the space its own layout gives them. A layout that draws neither answers true for both. */
export function extrasFit(slide) {
  const plan = layoutGeometry(slide.layout, !!slide.assetId);
  return { spec: specFits(plan, slide), button: buttonFits(plan, slide) };
}
export function checkCarouselFit(slide) {
  const hasMedia = !!slide.assetId;
  const inspect = layout => {
    const plan = layoutGeometry(layout, hasMedia), issues = [];
    // The keyword of a closing pill is one line and is never broken, so it is checked against the height of one line at its
    // smallest size, not against a box a second line would also fit. Every renderer then agrees with the check.
    const headingBox = plan.pill ? { ...plan.heading, height: plan.heading.min * plan.heading.leading } : plan.heading;
    if (!fits(headingText(slide), headingBox, plan.heading.min ?? 36, 0, plan.heading.leading)) issues.push("Heading exceeds readable space.");
    const body = plan.columns ? compareColumns(slide.body).every((column, i) => fits([column.label, column.text].filter(Boolean).join("\n"), plan.columns[i], 24, plan.columnGap))
      : plan.list ? fits(listItems(slide.body).join("\n"), plan.body, 24, plan.list.gap) : fits(slide.body, plan.body, plan.body.min ?? 24, 0, plan.body.leading);
    if (!body) issues.push("Body exceeds readable space.");
    if (!specFits(plan, slide)) issues.push("Spec line exceeds readable space.");
    if (!buttonFits(plan, slide)) issues.push("Button label is too long.");
    if (plan.poster?.brand && labelWidth(slideFooter(slide), 16) > plan.heading.width) issues.push("Footer exceeds readable space.");
    return issues;
  };
  let layout = slide.layout;
  let issues = inspect(layout);
  // The editorial layout has no spec line or button, so a slide that carries one is refused rather than quietly losing it.
  const own = layoutGeometry(layout, hasMedia), extras = !!((own.spec && slide.spec) || (own.button && slide.button));
  if (issues.length && layout && layout !== "editorial" && !extras) { layout = "editorial"; issues = inspect(layout); }
  return { layout, valid: issues.length === 0, issues };
}

export function contrastRatio(a, b) {
  const luminance = (hex) => {
    const values = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  };
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Where the accent colour may carry text. Body-size text needs 4.5:1 against the panel; display
 * type (numerals, the big number, the quotation mark) needs 3:1. Anything below falls back to the text colour.
 */
export function slideColors(slide) {
  const accent = slide.accent ?? "#B75B77", background = slide.background, text = slide.textColor, treatment = slide.accentStyle ?? "both";
  const ratio = contrastRatio(accent, background), filled = treatment !== "benefit";
  return { accent, benefit: treatment !== "button" && ratio >= 4.5 ? accent : text, label: ratio >= 4.5 ? accent : text, display: ratio >= 3 ? accent : text,
    buttonFilled: filled, buttonText: filled ? [background, text, "#FFFFFF", "#000000"].find(color => contrastRatio(color, accent) >= 4.5) ?? "#000000" : text };
}

const mix = (from, to, share) => "#" + [1, 3, 5].map(i => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - share) + parseInt(to.slice(i, i + 2), 16) * share).toString(16).padStart(2, "0")).join("").toUpperCase();
/**
 * A soft panel (`surface: "soft"`) runs from its background colour at the top to a deeper tone at the bottom. This is that tone:
 * the background with a little of the accent in it, or, where that would make text harder to read, the background moved a
 * little away from the text colour. Null when the slide's panels are flat, or when neither tone keeps every colour the slide
 * sets text in as readable on it as the rules above require (4.5:1 for copy, 3:1 for display type).
 */
/** Whether every colour a slide sets text in stays as readable on `tone` as the rules of slideColors require. */
function readableOn(slide, tone) {
  const colors = slideColors(slide), text = slide.textColor;
  return contrastRatio(text, tone) >= 4.5 && ((colors.benefit !== colors.accent && colors.label !== colors.accent) || colors.accent === text || contrastRatio(colors.accent, tone) >= 4.5)
    && (colors.display !== colors.accent || colors.accent === text || contrastRatio(colors.accent, tone) >= 3);
}
export function panelShade(slide) {
  if (slide.surface !== "soft") return null;
  const colors = slideColors(slide), text = slide.textColor, readable = tone => readableOn(slide, tone);
  const away = contrastRatio(text, "#FFFFFF") > contrastRatio(text, "#000000") ? "#FFFFFF" : "#000000";
  return [mix(slide.background, colors.accent, SHADE.tint), mix(slide.background, away, SHADE.lift)].find(tone => tone !== slide.background.toUpperCase() && readable(tone)) ?? null;
}
/** How much of the accent, or of white or black, the deeper tone of a soft panel takes, and how it fades up the panel. */
export const SHADE = { tint: 0.14, lift: 0.45, stops: [[0, 1], [1, 0]] };

/**
 * The rich finish (`surface: "rich"`): colour that moves across the slide, pictures that melt into it, and quiet shapes.
 * Every layer is the slide's own accent laid thinly over its background: `shade` from the bottom, a `glow` in one corner,
 * and a large `disc` that is cut by the slide's edge and finished on the next slide, so the deck reads as one strip when swiped.
 * RICH holds each layer at full strength; richLevel turns them all down together until text is readable where they overlap.
 */
export const RICH = { shade: 0.2, glow: 0.2, disc: 0.1, ring: 0.3, track: 0.3, backdrop: 0.16, fade: 500, lead: 40, side: { solid: 340, fade: 600 } };
/** Room kept above the copy of a top band on a rich slide, so it starts below the progress bars. */
const trackRoom = 48;
const richCover = level => 1 - (1 - RICH.shade * level) * (1 - RICH.glow * level) * (1 - RICH.disc * level);
/**
 * The tones a rich slide's copy may stand on at the worst: the lightest and the darkest part of a faint picture, each where no
 * colour layer reaches it and where `cover` of the accent lies over it (every layer overlapping, unless a layout draws fewer).
 */
const richTones = (slide, level, behind, cover = richCover(level)) => (behind ? ["#FFFFFF", "#000000"].map(tone => mix(slide.background, tone, RICH.backdrop)) : [slide.background])
  .flatMap(base => [base, mix(base, slide.accent ?? "#B75B77", cover)]);
/** Whether a colour of text reads on the slide's background laid at `opacity` over any picture, however light or dark. Asked for slightly more than 4.5:1, because a fade is drawn in straight steps that dip a little under its curve. */
export const readsOverPicture = (color, background, opacity) => ["#FFFFFF", "#000000"].every(tone => contrastRatio(color, mix(background, tone, 1 - opacity)) >= 4.6);
/** How strongly a rich slide's colour layers may be laid: 1, or less where the slide's text would stop reading on them (`behind`: with a faint picture under them). 0 is flat. */
export function richLevel(slide, behind = false) {
  if (slide.surface !== "rich") return 0;
  const levels = [1, 0.8, 0.6, 0.4, 0.2].filter(level => richTones(slide, level, behind).every(tone => contrastRatio(slide.textColor, tone) >= 4.5));
  // A little less colour behind is worth it where it lets numerals and big figures keep the accent.
  return levels.find(level => level >= 0.4 && richTones(slide, level, behind).every(tone => contrastRatio(slide.accent ?? "#B75B77", tone) >= 3)) ?? levels[0] ?? 0;
}
/**
 * The picture a rich slide without one of its own shows faintly behind its colour. The deck's still images are shared out in
 * order among the slides that would show one, each borrowed once, so no picture turns into wallpaper. Null where the picture's lightest or darkest part
 * would make the slide's text hard to read, and where the deck has none. Derived when the slide is drawn; nothing is stored.
 */
/** A rich slide whose layout has no place for a picture, but which carries one, shows it faintly behind its copy, where the copy stays readable, instead of in a box. */
const ownBehind = slide => !!slide.assetId && slide.type !== "video" && slide.surface === "rich" && !!slide.layout && !placesMedia(slide.layout) && richLevel(slide, true) > 0;
const borrows = slide => !!slide && !slide.assetId && !placesMedia(slide.layout) && slide.surface === "rich" && richLevel(slide, true) > 0;
export function richBackdrop(slide, deck, index) {
  if (ownBehind(slide)) return { slide: index, assetId: slide.assetId };
  if (!borrows(slide)) return null;
  const seen = new Set(), pictures = [];
  (deck ?? []).forEach((other, at) => { if (at !== index && other?.assetId && other.type !== "video" && !seen.has(other.assetId)) { seen.add(other.assetId); pictures.push({ slide: at, assetId: other.assetId }); } });
  const before = (deck ?? []).slice(0, index).filter(borrows).length;
  return pictures[before] ?? null;
}
/** slideColors for a rich slide: the accent carries text only where it still reads on the layers behind it; otherwise the text colour does. */
function richColors(slide, behind, cover) {
  const colors = slideColors(slide), ratio = Math.min(...richTones(slide, richLevel(slide, behind), behind, cover).map(tone => contrastRatio(colors.accent, tone))), text = slide.textColor;
  return { ...colors, benefit: ratio >= 4.5 ? colors.benefit : text, label: ratio >= 4.5 ? colors.label : text, display: ratio >= 3 ? colors.display : text };
}
/** A colour at another lightness (0..1), keeping its hue and its strength. */
function lighten(hex, lightness) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), span = max - min;
  const saturation = span ? Math.max(0.45, span / (1 - Math.abs(max + min - 1))) : 0, hue = !span ? 0 : max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  const reach = saturation * Math.min(lightness, 1 - lightness);
  return "#" + [0, 8, 4].map(n => { const k = (n + hue * 2) % 12; return Math.round((lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, "0"); }).join("").toUpperCase();
}
/**
 * The deep version of a light palette, for setting copy on photographs: the accent darkened until light text reads on it,
 * the palette's own background as the text colour, and a light tint of the accent to pick things out. A palette that is
 * already dark, or has no accent dark enough to build on, is returned as it is.
 */
export function deepTone(palette) {
  const { background, textColor, accent = "#B75B77" } = palette;
  if (contrastRatio(background, "#000000") < contrastRatio(textColor, "#000000")) return { background, textColor, accent };
  const deep = [0.5, 0.6, 0.7, 0.8].map(share => mix(accent, "#000000", share)).find(tone => contrastRatio(tone, background) >= 12);
  const light = [0.62, 0.68, 0.74, 0.8, 0.86].map(lightness => lighten(accent, lightness)).find(tone => deep && contrastRatio(tone, deep) >= 5.5);
  return deep && light ? { background: deep, textColor: background.toUpperCase(), accent: light } : { background, textColor, accent };
}
/** An eased fade: opaque at the solid edge, gone at the far one, with no visible start or end. `top` scales every stop. */
export const easedStops = (top = 1) => Array.from({ length: 9 }, (_, i) => { const at = i / 8; return [at, Math.round((1 - at * at * (3 - 2 * at)) * top * 1000) / 1000]; });
/** A circle as path commands, so every renderer that draws panels can draw it. */
export function circlePath(x, y, r) {
  const k = 0.5523 * r;
  return [["M", x + r, y], ["C", x + r, y + k, x + k, y + r, x, y + r], ["C", x - k, y + r, x - r, y + k, x - r, y], ["C", x - r, y - k, x - k, y - r, x, y - r], ["C", x + k, y - r, x + r, y - k, x + r, y], ["Z"]];
}
/** The original layouts on a rich slide. Every box holds at least what the same layout's own box holds, so the fit check stays true. */
const richRoomy = layout => ({ heading: copyAt(64, 96, 952, 460, 92, 1.04, 36), body: copyAt(64, 600, 936, 570, 44, 1.25, 24), lead: { rule: box(64, 96, 96, 10), gap: 36 }, bodyGap: 36,
  ...(layout === "closing" ? { centre: true, lead: undefined, body: copyAt(72, 600, 936, 570, 44, 1.25, 24) } : {}), poster: { top: 96, bottom: 1200, brand: "always" } });
const easedAt = at => { const t = Math.min(1, Math.max(0, at)); return 1 - t * t * (3 - 2 * t); };
/** Where a fade may start so that the slide's text reads at `edge`, the far side of its copy: `from`, or `edge` itself where the colours need it. */
export const richReach = (slide, edge, from, length) => readsOverPicture(slide.textColor, slide.background, easedAt((edge - from) / length)) ? from : Math.max(from, edge);
/** The colour of the benefit line at `at` of the way through a fade: its own, or the text colour where its own would not read. */
export const richBenefit = (slide, color, at) => readsOverPicture(color, slide.background, easedAt(at)) ? color : slide.textColor;
/**
 * Type on a rich slide: larger where the copy is short, because a name of two words should fill its line. Only the starting size
 * and the room grow; the smallest size stays, so whatever the fit check allows still fits. Sizes step down until the copy fits.
 */
export const RICH_TYPE = {
  wide: { heading: { size: 150, height: 330 }, body: { size: 54, height: 130 } }, side: { heading: { size: 132, height: 520 }, body: { size: 58, height: 240 } }, corner: { heading: { size: 124, height: 380 } },
  headline: { heading: { size: 176, height: 620 }, body: { size: 56, height: 220 } }, list: { heading: { size: 108, height: 300 }, body: { size: 58, height: 680 } }, stat: { heading: { size: 420, height: 430 }, body: { size: 60 } },
  compare: { heading: { size: 104, height: 230 }, columns: { size: 46 } }, testimonial: { heading: { size: 88, height: 600 }, body: { size: 42 } }, cta: { heading: { size: 136, height: 430 }, body: { size: 52, height: 220 } },
  collage: { heading: { size: 120, height: 330 } }, original: { heading: { size: 124 }, body: { size: 50 } },
};
/** A layout's plan with the type of a rich slide. */
export function richPlan(plan, layout) {
  const key = originalIds.includes(layout) ? "original" : !isBleedLayout(layout) ? layout : plan.panel === "bottom" || plan.panel === "band" ? "wide" : plan.panel === "corner" ? "corner" : "side", type = RICH_TYPE[key];
  if (!type) return plan;
  return { ...plan, heading: { ...plan.heading, ...type.heading }, body: { ...plan.body, ...type.body }, ...(plan.columns && type.columns ? { columns: plan.columns.map(column => ({ ...column, ...type.columns })) } : {}) };
}
/**
 * Lines of even length instead of full ones with a word left over: the narrowest width that takes no more lines than the full
 * width does. A single word is never split to get there.
 */
function balanced(wrap, text, width, longest) {
  const full = wrap(text, width), count = full.length;
  if (count < 2) return full;
  if (text.includes("\n")) { const parts = text.split("\n").flatMap(part => balanced(wrap, part, width, longest)); return parts.length > count ? full : parts; }
  let best = full;
  for (let narrow = width - 12; narrow >= Math.max(longest, width * 0.45); narrow -= 12) { const lines = wrap(text, narrow); if (lines.length > count) break; best = lines; }
  return best;
}
/** The disc each pair of neighbouring slides shares, by the gap between them: its height and size vary so the strip does not repeat. */
const discs = [{ y: 1190, r: 290 }, { y: 70, r: 230 }, { y: 1230, r: 330 }, { y: 50, r: 250 }];

/**
 * Draw list for the full-bleed and newer typographic layouts, shared by the browser canvas and the
 * editable deck file so the two cannot drift. Returns null for the original layouts (and for any
 * typographic layout that carries an image), which keep their own drawing code unchanged.
 * `measure` supplies the renderer's own text metrics: wrap(text, width, size, weight, family) -> lines
 * and width(text, size, weight, family) -> pixels. `family` is "slide" (the slide's font), "display"
 * (the slide's font at its heaviest, for large names and figures) or "ui" (the header and footer).
 */
export function composeSlide(slide, index, total, hasMedia, measure, deck) {
  const positioned = composeLayers(slide,index,total,hasMedia,measure);
  if (positioned) return positioned;
  if (!hasMedia || !ownBehind(slide)) return compose(slide, index, total, hasMedia, measure, deck);
  // The fit check measures the boxed picture's layout, which can hold more text than the layout with the picture behind it.
  // Copy that only the boxed one holds is drawn there, so a slide the check accepts is never refused here.
  try { return compose(slide, index, total, hasMedia, measure, deck); } catch { return null; }
}
function compose(slide, index, total, hasMedia, measure, deck) {
  const layout = slide.layout;
  // On a rich slide the six original layouts are drawn from this list too, as a headline over a roomy paragraph, so a slide whose
  // copy falls back to one of them keeps the look of its deck. Everywhere else they keep their own drawing code.
  const own = hasMedia && ownBehind(slide), roomy = slide.surface === "rich" && originalIds.includes(layout) && (!hasMedia || own);
  if (!roomy && (!composedIds.includes(layout) || (hasMedia && !placesMedia(layout) && !own))) return null;
  // A collage cover with fewer than two pictures to draw on, and no image of its own, is an opening headline.
  const pictures = layout === "collage" ? collageSources(deck, index) : [];
  if (layout === "collage" && pictures.length < 2 && !hasMedia) return { layout, ops: composeSlide({ ...slide, layout: "headline" }, index, total, false, measure).ops };
  const rich = slide.surface === "rich", behind = rich && (!hasMedia || own) && layout !== "collage" && !isBleedLayout(layout) && layout !== "keyword" ? richBackdrop(slide, deck, index) : null;
  const drawn = roomy ? richRoomy(layout) : layoutGeometry(layout, hasMedia && !own), plan = rich ? richPlan(drawn, layout) : drawn, 
    // A slide that fills with its picture draws one colour layer at most, the deeper foot of a bottom panel, laid no
    // stronger than lets the benefit line keep the accent.
    foot = layout === "panel-bottom" ? RICH.shade * ([1, 0.8, 0.6, 0.4].find(share => contrastRatio(slide.accent ?? "#B75B77", mix(slide.background, slide.accent ?? "#B75B77", RICH.shade * share)) >= 4.5) ?? 1) * richLevel(slide) : 0,
    colors = rich ? richColors(slide, !!behind, isBleedLayout(layout) ? foot : undefined) : slideColors(slide), ops = [], text = slide.textColor;
  // `whole` keeps large type from breaking inside a word: the size steps down until every word fits on a line of its own.
  const evened = ({ set, ...fitted }) => rich ? { ...fitted, blocks: set(true) } : fitted;
  const block = (paragraphs, bounds, minimum, gap, label, family = "slide", whole = false) => {
    const leading = bounds.leading ?? 1.25, most = plan.panel ? 3 : 4;
    let first;
    for (let size = bounds.size; size >= minimum; size -= 2) {
      if (whole && size > minimum && paragraphs.some(part => part.text.split(/\s+/).some(word => word && measure.width(word, size, part.weight ?? 400, family) > bounds.width))) continue;
      const set = even => paragraphs.map(part => {
        const weight = part.weight ?? 400, wrap = (value, width) => measure.wrap(value, width, size, weight, family);
        // Evening out the lines never adds one, so it is left until the plain lines are short enough.
        return rich && even ? balanced(wrap, part.text, bounds.width, Math.max(0, ...part.text.split(/\s+/).filter(Boolean).map(word => measure.width(word, size, weight, family) + 1))) : wrap(part.text, bounds.width);
      });
      const blocks = set(false), used = blocks.reduce((sum, lines) => sum + lines.length, 0) * size * leading + Math.max(0, blocks.length - 1) * size * gap;
      if (used > bounds.height) continue;
      const fitted = { size, blocks, height: used, leading, family, set };
      if (!rich || !whole) return evened(fitted);
      // A name reads better on three lines (four without a picture) a little smaller than on more, one word each.
      if (first && size < first.size * 0.68) return evened(first);
      if (blocks[0].length <= most) return evened(fitted);
      first ??= fitted;
    }
    if (first) return evened(first);
    throw new Error(`This slide has more text than fits readably. Shorten the ${label} or choose an editorial layout.`);
  };
  // Draws fitted paragraphs from `y` down and returns the y after the last line.
  // `role` names the slide field a row of text belongs to and `part` the piece of it (a list item, a comparison label or text),
  // so a tool that reads the text back knows where it came from. "chrome" is text Maple adds itself: numerals and the quotation mark.
  const lines = (fitted, x, y, gap, paint, align = "left", role = "body", part = () => 0) => {
    fitted.blocks.forEach((rows, n) => {
      const style = paint(n);
      rows.forEach(row => { if (row) ops.push({ op: "text", text: row, x, y, size: fitted.size, weight: style.weight, color: style.color, baseline: "top", align, family: fitted.family, role, part: part(n) }); y += fitted.size * fitted.leading; });
      y += fitted.size * gap;
    });
    return y - fitted.size * gap;
  };
  const rect = (color, bounds) => ops.push({ op: "rect", color, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
  const heading = headingText(slide);
  // The button: a rounded block, its label and an arrow. The label steps down a little before it is refused.
  const fitButton = room => {
    for (let size = BUTTON.size; size >= BUTTON.min; size -= 2) { const width = Math.ceil(measure.width(slide.button, size, 700, "slide")) + BUTTON.padX * 2 + BUTTON.arrowGap + BUTTON.arrow; if (width <= room) return { size, width }; }
    throw new Error("The button label is too long for this layout. Shorten it.");
  };
  const drawButton = (button, x, y) => {
    const middle = y + BUTTON.height / 2;
    ops.push({ op: "pill", color: colors.accent, filled: colors.buttonFilled, radius: BUTTON.radius, x, y, width: button.width, height: BUTTON.height });
    ops.push({ op: "text", text: slide.button, x: x + BUTTON.padX, y: middle, size: button.size, weight: 700, color: colors.buttonText, baseline: "middle", align: "left", family: "slide", role: "button", part: 0 });
    ops.push({ op: "arrow", color: colors.buttonText, x: x + button.width - BUTTON.padX - BUTTON.arrow, y: middle, width: BUTTON.arrow, weight: 3 });
  };
  // One quiet brand line, on the opening and closing slides only.
  const brandLine = (centred) => {
    const brand = slideFooter(slide);
    let size = 30;
    while (size > 16 && measure.width(brand, size, 700, "slide") > plan.heading.width) size -= 2;
    if (measure.width(brand, size, 700, "slide") > plan.heading.width) throw new Error("This slide has more text than fits readably. Shorten the footer or choose an editorial layout.");
    if (brand.trim()) ops.push({ op: "text", text: brand, x: centred ? WIDTH / 2 : 64, y: 1270, size, weight: 700, color: text, baseline: "alphabetic", align: centred ? "center" : "left", family: "slide", role: "footer", part: 0 });
  };
  ops.push({ op: "fill", color: slide.background });
  // A soft panel: its deeper tone at the bottom, fading to nothing at the top of the panel. A flat panel adds nothing.
  const shade = panelShade(slide);
  const soften = bounds => { if (shade) ops.push({ op: "fade", color: shade, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, solid: "bottom", stops: SHADE.stops }); };
  const level = richLevel(slide, !!behind);
  // The colour of a rich slide: deeper at the foot, lit from one upper corner. The corner alternates so neighbours differ.
  const atmosphere = () => {
    if (behind) {
      ops.push({ op: "tile", slide: behind.slide, color: slide.background, x: 0, y: 0, width: WIDTH, height: HEIGHT, radii: [0, 0, 0, 0], commands: [["M", 0, 0], ["L", WIDTH, 0], ["L", WIDTH, HEIGHT], ["L", 0, HEIGHT], ["Z"]], behind: true });
      ops.push({ op: "shape", color: slide.background, opacity: 1 - RICH.backdrop, commands: [["M", 0, 0], ["L", WIDTH, 0], ["L", WIDTH, HEIGHT], ["L", 0, HEIGHT], ["Z"]] });
    }
    if (!level) return;
    ops.push({ op: "fade", color: colors.accent, x: 0, y: 0, width: WIDTH, height: HEIGHT, solid: "bottom", stops: easedStops(RICH.shade * level) });
    ops.push({ op: "glow", color: colors.accent, x: index % 2 ? 0 : WIDTH, y: 0, r: 980, stops: easedStops(RICH.glow * level) });
  };
  // The quiet shapes: the discs a slide of text shares with its neighbours, near the top or the foot where copy seldom reaches.
  const ornaments = () => {
    if (!level) return;
    for (const [edge, gap] of [[0, index - 1], [WIDTH, index]]) {
      if (gap < 0 || gap >= total - 1) continue;
      const { y, r } = discs[gap % discs.length];
      ops.push({ op: "shape", color: colors.accent, opacity: RICH.disc * level, commands: circlePath(edge, y, r) });
      ops.push({ op: "shape", color: colors.accent, opacity: RICH.ring * level, weight: 2, commands: circlePath(edge, y, r + 36) });
    }
  };
  // How far through the deck this slide is: one short bar per slide, this one full.
  const track = () => {
    if (!rich || total < 2) return;
    const width = 34, gap = 10, from = WIDTH - 64 - total * width - (total - 1) * gap;
    for (let n = 0; n < total; n++) ops.push({ op: "shape", color: text, opacity: n === index ? 1 : RICH.track, commands: roundedRectPath(from + n * (width + gap), 60, width, 6, [3, 3, 3, 3]) });
  };

  if (plan.collage) {
    soften(box(0, 0, WIDTH, HEIGHT)); atmosphere();
    // The pictures come from the deck (or, with fewer than two, from this slide), so the cover follows it. Each tile is the accent
    // colour until its picture is drawn over it, which is what a renderer that cannot draw a picture leaves in its place.
    const shown = pictures.length >= 2 ? pictures : [{ slide: index, assetId: slide.assetId }];
    const fitted = { heading: heading.trim() ? block([{ text: heading, weight: 800 }], plan.heading, plan.heading.min, 0, "heading", "display", true) : null, body: slide.body.trim() ? block([{ text: slide.body }], plan.body, plan.body.min, 0, "body") : null };
    const at = arrangeFlow(plan, { heading: fitted.heading?.height ?? 0, body: fitted.body?.height ?? 0, spec: 0, button: 0 });
    collageTiles(shown.length, at.top - COLLAGE.after - COLLAGE.top, slide.panelShape).forEach((tile, n) =>
      ops.push({ op: "tile", slide: shown[n].slide, color: colors.accent, ...tile, commands: roundedRectPath(tile.x, tile.y, tile.width, tile.height, tile.radii) }));
    if (fitted.heading) lines(fitted.heading, plan.heading.x, at.heading, 0, () => ({ weight: 800, color: text }), "left", "heading");
    if (fitted.body) lines(fitted.body, plan.body.x, at.body, 0, () => ({ weight: 400, color: text }));
    if (index === 0) brandLine(false);
    return { layout, ops };
  }

  if (plan.pill) {
    // The keyword is one line. It steps down until it fits its pill, and is refused before it is broken.
    const word = heading.trim();
    let size = PILL.size, width = 0;
    if (word) {
      for (; size >= PILL.min; size -= 4) { width = Math.ceil(measure.width(word, size, 800, "display")); if (width <= plan.heading.width) break; }
      if (size < PILL.min) throw new Error("The keyword is too long for its pill. Shorten the heading to a word or two.");
    }
    const body = slide.body.trim() ? block([{ text: slide.body, weight: 700 }], plan.body, plan.body.min, 0, "body") : null;
    const at = arrangeFlow(plan, { heading: word ? PILL.height : 0, body: body?.height ?? 0, spec: 0, button: 0 });
    rect(colors.accent, box(0, 0, WIDTH, HEIGHT));
    if (hasMedia) ops.push({ op: "image", mode: "cover", x: 0, y: 0, width: WIDTH, height: HEIGHT });
    // The picture fades into the background colour behind the pill, and is solid from just above the line beneath it.
    const solid = (body ? at.body : at.bottom) - PILL.lift;
    ops.push({ op: "fade", color: slide.background, x: 0, y: solid - PILL.wash, width: WIDTH, height: PILL.wash, solid: "bottom", stops: [[0, 1], [0.35, 0.82], [1, 0]] });
    rect(slide.background, box(0, solid, WIDTH, HEIGHT - solid)); soften(box(0, solid, WIDTH, HEIGHT - solid));
    if (word) {
      // On a picture the pill is the accent colour; where the accent is kept for text, or there is no picture yet, it is the
      // background colour inside an accent ring, so the keyword is always readable.
      const filled = colors.buttonFilled && hasMedia, x = Math.round((WIDTH - width) / 2) - PILL.padX, span = width + PILL.padX * 2;
      ops.push({ op: "pill", color: filled ? colors.accent : slide.background, filled: true, radius: PILL.height / 2, x, y: at.heading, width: span, height: PILL.height });
      if (!filled) ops.push({ op: "pill", color: colors.accent, filled: false, radius: PILL.height / 2, x, y: at.heading, width: span, height: PILL.height });
      ops.push({ op: "text", text: word, x: WIDTH / 2, y: at.heading + PILL.height / 2, size, weight: 800, color: filled ? colors.buttonText : text, baseline: "middle", align: "center", family: "display", role: "heading", part: 0 });
    }
    if (body) lines(body, WIDTH / 2, at.body, 0, () => ({ weight: 700, color: text }), "center");
    brandLine(true);
    return { layout, ops };
  }

  if (plan.bleed) {
    const fitted = {
      heading: heading.trim() ? block([{ text: heading, weight: 800 }], plan.heading, plan.heading.min, 0, "heading", "display", true) : null,
      body: slide.body.trim() ? block([{ text: slide.body, weight: 700 }], plan.body, plan.body.min, 0, "body", "slide", true) : null,
      spec: slide.spec?.trim() ? block([{ text: slide.spec }], plan.spec, plan.spec.min, 0, "spec line") : null,
    };
    const button = slide.button?.trim() ? fitButton(plan.button.width) : null;
    const at = arrangeFlow(plan, { heading: fitted.heading?.height ?? 0, body: fitted.body?.height ?? 0, spec: fitted.spec?.height ?? 0, button: button ? BUTTON.height : 0 });
    if (rich && plan.panel === "band") for (const key of Object.keys(at)) at[key] += trackRoom;
    let benefit = colors.benefit;
    // Without an image the picture area is a flat field of the accent colour, so the composition still reads.
    rect(colors.accent, box(0, 0, WIDTH, HEIGHT));
    if (hasMedia) ops.push({ op: "image", mode: "cover", x: 0, y: 0, width: WIDTH, height: HEIGHT });
    if (rich) {
      // No panel outline: the picture melts into the slide's colour, and the colour is solid under the copy.
      if (plan.panel === "bottom" || plan.panel === "band") {
        const low = plan.panel === "bottom", edge = Math.round(low ? at.top - RICH.lead : at.bottom + RICH.lead);
        rect(slide.background, low ? box(0, edge, WIDTH, HEIGHT - edge) : box(0, 0, WIDTH, edge));
        ops.push({ op: "fade", color: slide.background, x: 0, y: low ? edge - RICH.fade : edge, width: WIDTH, height: RICH.fade, solid: low ? "bottom" : "top", stops: easedStops() });
      } else if (plan.panel === "corner") {
        // Round, from the upper left. Solid as far as the copy's outer corner where the fade alone would not keep it readable.
        const r = 1120, reach = Math.hypot(plan.heading.x + plan.heading.width, at.bottom - 160) / r, from = richReach(slide, reach, 0.42, 0.58);
        ops.push({ op: "glow", color: slide.background, x: 0, y: 160, r, stops: [[0, 1], ...easedStops().map(([at, opacity]) => [from + at * (1 - from), opacity])] });
        benefit = richBenefit(slide, colors.benefit, (reach - from) / (1 - from));
      } else {
        // Measured from the side the colour is on: at the right the copy starts at its far edge, at the left it ends there.
        const right = plan.side === "right", { fade } = RICH.side, far = fitted => right ? WIDTH - plan.heading.x : plan.heading.x + Math.max(0, ...(fitted ? fitted.blocks.flat().map(row => measure.width(row, fitted.size, 800, fitted.family)) : []));
        const line = far(fitted.body); let solid = richReach(slide, Math.max(far(fitted.heading), line, far(fitted.spec), button && !colors.buttonFilled ? (right ? WIDTH - plan.button.x : plan.button.x + button.width) : 0), RICH.side.solid, fade);
        // The colour reaches a little further where that lets the benefit line keep the accent.
        if (colors.benefit !== text) for (let reach = solid; reach <= Math.max(solid, line); reach += 20) if (readsOverPicture(colors.benefit, slide.background, easedAt((line - reach) / fade))) { solid = reach; break; }
        benefit = richBenefit(slide, colors.benefit, (line - solid) / fade);
        rect(slide.background, box(right ? WIDTH - solid : 0, 0, solid, HEIGHT));
        ops.push({ op: "fade", color: slide.background, x: right ? WIDTH - solid - fade : solid, y: 0, width: fade, height: HEIGHT, solid: plan.side, stops: easedStops() });
      }
      // The deeper foot of a rich slide belongs to the colour, so it is left off where the picture reaches the bottom edge.
      if (foot) ops.push({ op: "fade", color: colors.accent, x: 0, y: HEIGHT - 520, width: WIDTH, height: 520, solid: "bottom", stops: easedStops(foot) });
      track();
    } else if (plan.panel === "side" || plan.panel === "corner") {
      ops.push({ op: "path", color: slide.background, commands: panelPath(slide) });
      // The same outline again, filled with the fade, so the soft tone follows the panel's curve.
      if (shade) ops.push({ op: "path", color: shade, commands: panelPath(slide), fade: { y: 0, height: HEIGHT, stops: SHADE.stops } });
    }
    else if (plan.panel === "bottom") { const solid = at.top - 56; ops.push({ op: "fade", color: slide.background, x: 0, y: solid - 240, width: WIDTH, height: 240, solid: "bottom", stops: [[0, 1], [0.35, 0.82], [1, 0]] }); rect(slide.background, box(0, solid, WIDTH, HEIGHT - solid)); soften(box(0, solid, WIDTH, HEIGHT - solid)); }
    else if (plan.panel === "band") { rect(slide.background, box(0, 0, WIDTH, at.bottom + 64)); soften(box(0, 0, WIDTH, at.bottom + 64)); }
    else {
      // No panel: a wash of the background colour, solid under most of the copy and gone before the middle of the slide.
      const solid = 440, fade = 360;
      rect(slide.background, box(plan.side === "right" ? WIDTH - solid : 0, 0, solid, HEIGHT));
      ops.push({ op: "fade", color: slide.background, x: plan.side === "right" ? WIDTH - solid - fade : solid, y: 0, width: fade, height: HEIGHT, solid: plan.side, stops: [[0, 1], [0.3, 0.8], [1, 0]] });
    }
    if (fitted.heading) lines(fitted.heading, plan.heading.x, at.heading, 0, () => ({ weight: 800, color: text }), "left", "heading");
    if (fitted.body) lines(fitted.body, plan.body.x, at.body, 0, () => ({ weight: 700, color: benefit }));
    if (fitted.spec) lines(fitted.spec, plan.spec.x, at.spec, 0, () => ({ weight: 400, color: text }), "left", "spec");
    if (button) drawButton(button, plan.button.x, at.button);
    return { layout, ops };
  }

  // The newer typographic layouts follow the full-bleed standard: no header, rule or footer, large heavy type, and the
  // whole block set a little above the middle of the slide. Only the opening headline and the closing slide name the brand.
  const centre = !!plan.centre, align = centre ? "center" : "left", at = bounds => centre ? WIDTH / 2 : bounds.x, figure = layout === "stat", quote = layout === "testimonial";
  soften(box(0, 0, WIDTH, HEIGHT)); atmosphere(); ornaments(); track();
  const from = ops.length;
  let y = plan.poster.top;
  if (plan.lead) { rect(colors.accent, { ...plan.lead.rule, y }); y += plan.lead.rule.height + plan.lead.gap; }
  if (quote) { ops.push({ op: "text", text: "“", x: plan.mark.x, y, size: plan.mark.size, weight: 800, color: colors.display, baseline: "top", align: "left", family: "display", role: "chrome", part: 0 }); y += plan.mark.height; }
  if (heading.trim()) {
    const weight = quote ? 700 : 800;
    y = lines(block([{ text: heading, weight }], plan.heading, plan.heading.min, 0, "heading", quote ? "slide" : "display", true), at(plan.heading), y, 0, () => ({ weight, color: figure ? colors.display : text }), align, "heading");
  }
  if (layout === "list") {
    const items = listItems(slide.body);
    if (items.length) {
      let gap = rich ? 0.95 : plan.list.gap, fitted;
      // The wider spacing of a rich list is given up before a list the fit check allowed is refused.
      try { fitted = block(items.map(item => ({ text: item })), plan.body, 24, gap, "body"); }
      catch (error) { if (!rich) throw error; gap = plan.list.gap; fitted = block(items.map(item => ({ text: item })), plan.body, 24, gap, "body"); }
      y = Math.round(y + plan.list.after);
      fitted.blocks.forEach((rows, n) => {
        // On a rich slide a thin line parts one item from the next, so a short list still holds its space.
        if (rich && n) ops.push({ op: "shape", color: text, opacity: 0.22, commands: roundedRectPath(64, y - fitted.size * gap / 2 - 1, WIDTH - 128, 2, [0, 0, 0, 0]) });
        ops.push({ op: "text", text: String(n + 1).padStart(2, "0"), x: plan.list.numberX, y, size: fitted.size, weight: 800, color: colors.display, baseline: "top", align: "left", family: "display", role: "chrome", part: n });
        rows.forEach(row => { if (row) ops.push({ op: "text", text: row, x: plan.body.x, y, size: fitted.size, weight: 400, color: text, baseline: "top", align: "left", family: "slide", role: "body", part: n }); y += fitted.size * 1.25; });
        y += fitted.size * gap;
      });
      y -= fitted.size * gap;
    }
  } else if (layout === "compare") {
    const columns = compareColumns(slide.body).map(column => [column.label && { text: column.label, weight: 700 }, column.text && { text: column.text, weight: 400 }].filter(Boolean));
    let fitted;
    for (let size = plan.columns[0].size; size >= 24 && !fitted; size -= 2) {
      try { fitted = columns.map((parts, i) => parts.length ? block(parts, { ...plan.columns[i], size }, size, plan.columnGap, "body") : null); } catch { fitted = undefined; }
    }
    if (!fitted) throw new Error("This slide has more text than fits readably. Shorten the body or choose an editorial layout.");
    const top = Math.round(y + plan.columnsAfter);
    y = top;
    fitted.forEach((column, i) => { if (column) y = Math.max(y, lines(column, plan.columns[i].x, top, plan.columnGap, n => columns[i][n].weight === 700 ? { weight: 700, color: colors.label } : { weight: 400, color: text }, "left", "body", n => i * 2 + (columns[i][n].weight === 700 ? 0 : 1))); });
    // The divider is as tall as the taller column.
    if (y > top) rect(colors.accent, { ...plan.divider, y: top, height: Math.ceil(y - top) });
  } else {
    if (plan.follow) { y = Math.round(y + plan.follow.ruleGap); rect(colors.accent, { ...plan.follow.rule, y }); y += plan.follow.rule.height; }
    if (slide.body.trim()) y = lines(block([{ text: slide.body }], plan.body, plan.body.min ?? 24, 0, "body"), at(plan.body), Math.round(y + plan.bodyGap), 0, () => ({ weight: 400, color: text }), align);
    if (plan.button && slide.button?.trim()) {
      const button = fitButton(plan.button.width), x = centre ? Math.round((WIDTH - button.width) / 2) : plan.button.x;
      y = Math.round(y + plan.buttonGap);
      drawButton(button, x, y); y += BUTTON.height;
    }
  }
  const shift = Math.max(0, Math.floor((plan.poster.bottom - y) * 0.45));
  for (const op of ops.slice(from)) {
    if (op.op === "shape") op.commands = op.commands.map(command => command.map((value, i) => i && i % 2 === 0 ? value + shift : value));
    else op.y += shift;
  }
  if (plan.poster.brand === "always" || (plan.poster.brand === "first" && index === 0)) brandLine(centre);
  return { layout, ops };
}
