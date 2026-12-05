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
 */
export const layoutCatalog = [
  { id: "cover", name: "Cover", kind: "typographic", media: "optional", placement: "boxed", slots: ["heading", "body"], body: "plain", description: "Large opening headline with a short supporting line." },
  { id: "split", name: "Split", kind: "typographic", media: "optional", placement: "side", slots: ["heading", "body"], body: "plain", description: "Copy on the left, image on the right." },
  { id: "editorial", name: "Editorial", kind: "typographic", media: "optional", placement: "boxed", slots: ["heading", "body"], body: "plain", description: "Headline and a roomy paragraph. The fallback when copy runs long." },
  { id: "quote", name: "Quote", kind: "typographic", media: "optional", placement: "boxed", slots: ["heading", "body"], body: "plain", description: "One emphasised line beside an accent bar." },
  { id: "steps", name: "Steps", kind: "typographic", media: "optional", placement: "boxed", slots: ["heading", "body"], body: "plain", description: "Headline over an indented block of steps." },
  { id: "closing", name: "Closing", kind: "typographic", media: "optional", placement: "boxed", slots: ["heading", "body"], body: "plain", description: "Takeaway and one next step between two rules." },
  { id: "panel-left", name: "Side panel, left", kind: "full-bleed", media: "required", placement: "fills", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image fills the slide; copy sits on a shaped panel on the left." },
  { id: "panel-right", name: "Side panel, right", kind: "full-bleed", media: "required", placement: "fills", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image fills the slide; copy sits on a shaped panel on the right." },
  { id: "panel-bottom", name: "Bottom panel", kind: "full-bleed", media: "required", placement: "fills", slots: ["heading", "body", "spec", "button"], body: "plain", description: "Image fills the slide and fades into a solid panel of copy at the bottom." },
  { id: "band-top", name: "Top band", kind: "full-bleed", media: "required", placement: "fills", slots: ["heading", "body", "spec", "button"], body: "plain", description: "A solid band of copy at the top with the image below." },
  { id: "list", name: "Numbered list", kind: "typographic", media: "none", placement: "none", slots: ["heading", "body"], body: "lines", description: "Headline over numbered items. One item per line of the body." },
  { id: "stat", name: "Big number", kind: "typographic", media: "none", placement: "none", slots: ["heading", "body"], body: "plain", description: "One figure set very large, with a sentence that explains it." },
  { id: "compare", name: "Comparison", kind: "typographic", media: "none", placement: "none", slots: ["heading", "body"], body: "two-blocks", description: "Two columns. Separate them with a blank line; the first line of each is its label." },
  { id: "testimonial", name: "Testimonial", kind: "typographic", media: "none", placement: "none", slots: ["heading", "body"], body: "plain", description: "A quotation under a large quotation mark, with the speaker in the body." },
];
/** The same list under the name the editor's pickers look for first. */
export const carouselLayouts = layoutCatalog;
export const layoutIds = layoutCatalog.map(entry => entry.id);
const bleedIds = ["panel-left", "panel-right", "panel-bottom", "band-top"];
const composedIds = [...bleedIds, "list", "stat", "compare", "testimonial"];
export const isBleedLayout = layout => bleedIds.includes(layout);
export const panelShapes = ["curve", "straight", "slant"];

const mirror = commands => commands.map(command => command.map((value, i) => typeof value === "number" && i % 2 === 1 ? WIDTH - value : value));
const sidePath = { curve: [["M", 0, 0], ["L", 520, 0], ["Q", 700, 675, 520, 1350], ["L", 0, 1350], ["Z"]], straight: [["M", 0, 0], ["L", 560, 0], ["L", 560, 1350], ["L", 0, 1350], ["Z"]], slant: [["M", 0, 0], ["L", 600, 0], ["L", 520, 1350], ["L", 0, 1350], ["Z"]] };
/** Outline of a side panel, as absolute M/L/Q/Z commands in slide pixels. */
export function sidePanelPath(side, shape) {
  const path = sidePath[shape] ?? sidePath.curve;
  return side === "right" ? mirror(path) : path;
}
/** Where a flow layout's rule, heading, body, spec line and button land once their real heights are known. */
export function arrangeFlow(plan, heights) {
  const flow = plan.flow, present = ["heading", "body", "spec", "button"].filter(key => heights[key] > 0);
  const total = 8 + flow.ruleGap + present.reduce((sum, key) => sum + heights[key], 0) + flow.gap * Math.max(0, present.length - 1);
  const top = Math.round(flow.align === "top" ? flow.top : flow.align === "bottom" ? flow.bottom - total : flow.top + (flow.bottom - flow.top - total) / 2);
  const out = { top, rule: top, bottom: top + total };
  let y = top + 8 + flow.ruleGap;
  for (const key of present) { out[key] = y; y += heights[key] + flow.gap; }
  return out;
}
function bleedGeometry(layout) {
  const side = layout === "panel-left" || layout === "panel-right";
  const x = layout === "panel-right" ? 600 : 72, width = side ? 408 : 936;
  const plan = side
    ? { heading: box(x, 0, width, 360, 64), body: box(x, 0, width, 250, 36), spec: box(x, 0, width, 100, 26), button: box(x, 0, width, 76, 28), flow: { top: 190, bottom: 1215, gap: 28, ruleGap: 24, align: "center" } }
    : layout === "panel-bottom"
      ? { heading: box(x, 0, width, 180, 60), body: box(x, 0, width, 120, 34), spec: box(x, 0, width, 70, 26), button: box(x, 0, width, 64, 26), flow: { top: 690, bottom: 1225, gap: 22, ruleGap: 20, align: "bottom" } }
      : { heading: box(x, 0, width, 150, 60), body: box(x, 0, width, 110, 34), spec: box(x, 0, width, 70, 26), button: box(x, 0, width, 64, 26), flow: { top: 170, bottom: 655, gap: 20, ruleGap: 20, align: "top" } };
  // Box positions are where each part sits when every part is at its tallest; real positions come from arrangeFlow.
  const at = arrangeFlow(plan, { heading: plan.heading.height, body: plan.body.height, spec: plan.spec.height, button: plan.button.height });
  for (const key of ["heading", "body", "spec", "button"]) plan[key].y = at[key];
  return { ...plan, media: box(0, 0, WIDTH, HEIGHT), bleed: true, panel: side ? "side" : layout === "panel-bottom" ? "bottom" : "band",
    header: { x, right: x + width, chip: layout === "panel-bottom" }, footer: { x, right: x + width, text: box(x, 1270, side ? 290 : 790, 60, 24), strip: layout === "band-top" } };
}
export function layoutGeometry(layout, hasMedia) {
  if (!layout) return {
    heading: box(72, hasMedia ? 80 : 200, 936, hasMedia ? 260 : 400, 72),
    body: box(72, hasMedia ? 990 : 690, 936, hasMedia ? 285 : 500, 38),
    ...(hasMedia ? { media: box(72, 380, 936, 570) } : {}),
  };
  if (isBleedLayout(layout)) return bleedGeometry(layout);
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
    // In the four layouts below the body follows the heading's real height; the positions given are the lowest it can sit.
    case "list": return { heading: box(72, 200, 936, 250, 72), body: box(190, 514, 818, 640, 46), list: { numberX: 72, gap: 0.7, after: 64 } };
    case "stat": return { heading: box(72, 250, 936, 320, 240), body: box(72, 658, 880, 460, 44), follow: { ruleGap: 36, rule: box(72, 0, 180, 8), bodyGap: 44 } };
    case "compare": return { heading: box(72, 200, 936, 220, 68), body: box(72, 492, 420, 660, 40), columns: [box(72, 492, 420, 660, 40), box(588, 492, 420, 660, 40)], divider: box(536, 492, 8, 660), columnGap: 0.4, columnsAfter: 72 };
    case "testimonial": return { heading: box(120, 340, 840, 440, 64), body: box(120, 856, 840, 240, 34), follow: { ruleGap: 40, rule: box(120, 0, 96, 6), bodyGap: 30 }, mark: box(112, 150, 200, 200, 320) };
    default: return { heading: box(72, 230, 936, 330, 82), body: box(72, 670, 880, 480, 42) };
  }
}

/** Where the footer sits for a layout: the rule, the footer text box and the right edge the page count aligns to. */
export function footerGeometry(layout) {
  const footer = isBleedLayout(layout) ? layoutGeometry(layout, true).footer : { x: 72, right: 1008, text: box(72, 1270, 790, 60, 24) };
  return { rule: box(footer.x, 1248, footer.right - footer.x, 2), text: footer.text, right: footer.right, baseline: 1295, countBaseline: 1310 };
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
const BUTTON_PAD = 36;

function fits(value, bounds, minimum, gap = 0) {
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
  return count * minimum * 1.25 + (paragraphs - 1) * minimum * gap <= bounds.height;
}
export function checkCarouselFit(slide) {
  const hasMedia = !!slide.assetId;
  const inspect = layout => {
    const plan = layoutGeometry(layout, hasMedia), issues = [];
    if (!fits(headingText(slide), plan.heading, 36)) issues.push("Heading exceeds readable space.");
    const body = plan.columns ? compareColumns(slide.body).every((column, i) => fits([column.label, column.text].filter(Boolean).join("\n"), plan.columns[i], 24, plan.columnGap))
      : plan.list ? fits(listItems(slide.body).join("\n"), plan.body, 24, plan.list.gap) : fits(slide.body, plan.body, 24);
    if (!body) issues.push("Body exceeds readable space.");
    if (plan.spec && slide.spec && !fits(slide.spec, plan.spec, 20)) issues.push("Spec line exceeds readable space.");
    if (plan.button && slide.button && Array.from(slide.button).length * 20 * 1.2 + BUTTON_PAD * 2 > plan.button.width) issues.push("Button label is too long.");
    if (plan.footer && plan.footer.text.width < 790 && !fits(slide.footer ?? "Maple Studios", plan.footer.text, 16)) issues.push("Footer exceeds readable space.");
    return issues;
  };
  let layout = slide.layout;
  let issues = inspect(layout);
  // The editorial layout has no spec line or button, so a slide that carries one is refused rather than quietly losing it.
  const extras = isBleedLayout(layout) && !!(slide.spec || slide.button);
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

/**
 * Draw list for the full-bleed and newer typographic layouts, shared by the browser canvas and the
 * editable deck file so the two cannot drift. Returns null for the original layouts (and for any
 * typographic layout that carries an image), which keep their own drawing code unchanged.
 * `measure` supplies the renderer's own text metrics: wrap(text, width, size, bold, family) -> lines
 * and width(text, size, bold, family) -> pixels. `family` is "slide" (the slide's font) or "ui".
 */
export function composeSlide(slide, index, total, hasMedia, measure) {
  const layout = slide.layout;
  if (!composedIds.includes(layout) || (hasMedia && !isBleedLayout(layout))) return null;
  const plan = layoutGeometry(layout, hasMedia), colors = slideColors(slide), ops = [], text = slide.textColor;
  const block = (paragraphs, bounds, minimum, gap, label, height = bounds.height) => {
    for (let size = bounds.size; size >= minimum; size -= 2) {
      const blocks = paragraphs.map(part => measure.wrap(part.text, bounds.width, size, !!part.bold, "slide"));
      const used = blocks.reduce((sum, lines) => sum + lines.length, 0) * size * 1.25 + Math.max(0, blocks.length - 1) * size * gap;
      if (used <= height) return { size, blocks, height: used };
    }
    throw new Error(`This slide has more text than fits readably. Shorten the ${label} or choose an editorial layout.`);
  };
  // Draws fitted paragraphs from `y` down and returns the y after the last line.
  const lines = (fitted, x, y, gap, paint) => {
    fitted.blocks.forEach((rows, n) => {
      const style = paint(n);
      rows.forEach(row => { if (row) ops.push({ op: "text", text: row, x, y, size: fitted.size, bold: style.bold, color: style.color, baseline: "top", align: "left", family: "slide" }); y += fitted.size * 1.25; });
      y += fitted.size * gap;
    });
    return y - fitted.size * gap;
  };
  const rect = (color, bounds) => ops.push({ op: "rect", color, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
  const number = String(index + 1).padStart(2, "0");
  const header = (x, right, chip) => {
    if (chip) {
      // Small solid plaques keep the brand row readable where it sits on the image.
      rect(slide.background, box(x, 56, 82 + Math.ceil(measure.width("MAPLE STUDIOS", 24, true, "ui")) + 24, 64));
      const width = Math.ceil(measure.width(number, 22, false, "ui")) + 48;
      rect(slide.background, box(right - width, 56, width, 64));
    }
    ops.push({ op: "logo", x, y: 56, size: 64 });
    ops.push({ op: "text", text: "MAPLE STUDIOS", x: x + 82, y: 88, size: 24, bold: true, color: text, baseline: "middle", align: "left", family: "ui" });
    ops.push({ op: "text", text: number, x: chip ? right - 24 : right, y: 88, size: 22, bold: false, color: text, baseline: "middle", align: "right", family: "ui" });
  };
  const footer = (x, right, bounds) => {
    rect(colors.accent, box(x, 1248, right - x, 2));
    let foot;
    for (let size = bounds.size; size >= 16 && !foot; size -= 2) { const rows = measure.wrap(slide.footer ?? "Maple Studios", bounds.width, size, false, "ui"); if (rows.length * size * 1.25 <= bounds.height) foot = { size, rows }; }
    if (!foot) throw new Error("This slide has more text than fits readably. Shorten the footer or choose an editorial layout.");
    foot.rows.forEach((row, n) => { if (row) ops.push({ op: "text", text: row, x, y: 1295 + n * foot.size * 1.25, size: foot.size, bold: false, color: text, baseline: "alphabetic", align: "left", family: "ui" }); });
    ops.push({ op: "text", text: `${index + 1} / ${total}`, x: right, y: 1310, size: foot.size, bold: false, color: text, baseline: "alphabetic", align: "right", family: "ui" });
  };
  const heading = headingText(slide);
  ops.push({ op: "fill", color: slide.background });

  if (plan.bleed) {
    const fitted = {
      heading: heading.trim() ? block([{ text: heading, bold: true }], plan.heading, 36, 0, "heading") : null,
      body: slide.body.trim() ? block([{ text: slide.body }], plan.body, 24, 0, "body") : null,
      spec: slide.spec?.trim() ? block([{ text: slide.spec }], plan.spec, 20, 0, "spec line") : null,
    };
    let button = null;
    if (slide.button?.trim()) {
      for (let size = plan.button.size; size >= 20 && !button; size -= 2) { const width = Math.ceil(measure.width(slide.button, size, true, "slide")) + BUTTON_PAD * 2; if (width <= plan.button.width) button = { size, width }; }
      if (!button) throw new Error("The button label is too long for this layout. Shorten it.");
    }
    const at = arrangeFlow(plan, { heading: fitted.heading?.height ?? 0, body: fitted.body?.height ?? 0, spec: fitted.spec?.height ?? 0, button: button ? plan.button.height : 0 });
    // Without an image the picture area is a flat field of the accent colour, so the composition still reads.
    rect(colors.accent, box(0, 0, WIDTH, HEIGHT));
    if (hasMedia) ops.push({ op: "image", mode: "cover", x: 0, y: 0, width: WIDTH, height: HEIGHT });
    if (plan.panel === "side") ops.push({ op: "path", color: slide.background, commands: sidePanelPath(layout === "panel-right" ? "right" : "left", slide.panelShape) });
    else if (plan.panel === "bottom") { const solid = at.top - 40; ops.push({ op: "fade", color: slide.background, x: 0, y: solid - 180, width: WIDTH, height: 180 }); rect(slide.background, box(0, solid, WIDTH, HEIGHT - solid)); }
    else { rect(slide.background, box(0, 0, WIDTH, at.bottom + 44)); rect(slide.background, box(0, 1236, WIDTH, HEIGHT - 1236)); }
    header(plan.header.x, plan.header.right, plan.header.chip);
    rect(colors.accent, box(plan.heading.x, at.rule, 72, 8));
    if (fitted.heading) lines(fitted.heading, plan.heading.x, at.heading, 0, () => ({ bold: true, color: text }));
    if (fitted.body) lines(fitted.body, plan.body.x, at.body, 0, () => ({ bold: false, color: colors.benefit }));
    if (fitted.spec) lines(fitted.spec, plan.spec.x, at.spec, 0, () => ({ bold: false, color: text }));
    if (button) {
      ops.push({ op: "pill", color: colors.accent, filled: colors.buttonFilled, x: plan.button.x, y: at.button, width: button.width, height: plan.button.height });
      ops.push({ op: "text", text: slide.button, x: plan.button.x + BUTTON_PAD, y: at.button + plan.button.height / 2, size: button.size, bold: true, color: colors.buttonText, baseline: "middle", align: "left", family: "slide" });
    }
    footer(plan.footer.x, plan.footer.right, plan.footer.text);
    return { layout, ops };
  }

  header(72, 1008, false);
  // Everything between the header and the footer is laid out from the top, then moved down as one block
  // so short copy sits a little above the middle of the slide instead of leaving the lower half empty.
  const from = ops.length;
  const title = heading.trim() ? block([{ text: heading, bold: true }], plan.heading, 36, 0, "heading") : null;
  if (layout === "testimonial") ops.push({ op: "text", text: "\u201C", x: plan.mark.x, y: plan.mark.y, size: plan.mark.size, bold: true, color: colors.display, baseline: "top", align: "left", family: "slide" });
  else rect(colors.accent, box(72, 170, 72, 8));
  let end = title ? lines(title, plan.heading.x, plan.heading.y, 0, () => ({ bold: true, color: layout === "stat" ? colors.display : text })) : plan.heading.y;
  if (layout === "list") {
    const items = listItems(slide.body);
    if (items.length) {
      const fitted = block(items.map(item => ({ text: item })), plan.body, 24, plan.list.gap, "body");
      let y = Math.round(end + plan.list.after);
      fitted.blocks.forEach((rows, n) => {
        ops.push({ op: "text", text: String(n + 1).padStart(2, "0"), x: plan.list.numberX, y, size: fitted.size, bold: true, color: colors.display, baseline: "top", align: "left", family: "slide" });
        rows.forEach(row => { if (row) ops.push({ op: "text", text: row, x: plan.body.x, y, size: fitted.size, bold: false, color: text, baseline: "top", align: "left", family: "slide" }); y += fitted.size * 1.25; });
        y += fitted.size * plan.list.gap;
      });
      end = y - fitted.size * plan.list.gap;
    }
  } else if (layout === "compare") {
    const columns = compareColumns(slide.body).map(column => [column.label && { text: column.label, bold: true }, column.text && { text: column.text }].filter(Boolean));
    let fitted;
    for (let size = plan.columns[0].size; size >= 24 && !fitted; size -= 2) {
      try { fitted = columns.map((parts, i) => parts.length ? block(parts, { ...plan.columns[i], size }, size, plan.columnGap, "body") : null); } catch { fitted = undefined; }
    }
    if (!fitted) throw new Error("This slide has more text than fits readably. Shorten the body or choose an editorial layout.");
    const top = Math.round(end + plan.columnsAfter);
    end = top;
    fitted.forEach((column, i) => { if (column) end = Math.max(end, lines(column, plan.columns[i].x, top, plan.columnGap, n => columns[i][n].bold ? { bold: true, color: colors.label } : { bold: false, color: text })); });
    // The divider is as tall as the taller column.
    if (end > top) rect(colors.accent, { ...plan.divider, y: top, height: Math.ceil(end - top) });
  } else {
    // Big number and testimonial: the rule and the body follow the heading's real height.
    const ruleY = Math.round(end + plan.follow.ruleGap), bodyY = ruleY + plan.follow.rule.height + plan.follow.bodyGap;
    rect(colors.accent, { ...plan.follow.rule, y: ruleY });
    end = ruleY + plan.follow.rule.height;
    if (slide.body.trim()) end = lines(block([{ text: slide.body }], plan.body, 24, 0, "body"), plan.body.x, bodyY, 0, () => ({ bold: false, color: text }));
  }
  const shift = Math.max(0, Math.floor((1200 - end) * 0.4));
  for (const op of ops.slice(from)) op.y += shift;
  footer(72, 1008, box(72, 1270, 790, 60, 24));
  return { layout, ops };
}
