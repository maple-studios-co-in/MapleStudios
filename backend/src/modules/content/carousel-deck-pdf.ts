import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { create, type Font } from "fontkit";
import { AppError } from "../../lib/AppError.js";
import { checkCarouselFit, slideBrand, slideFooter, layoutGeometry, composeSlide, headingText, listItems, compareColumns, type DrawOp, type PathCommand, type SlideMeasure, type TextRole } from "../../../../shared/carousel-layout.mjs";
import type { Slide } from "./studio.js";

/**
 * Builds the saved carousel deck as a PDF with real, selectable text so a design
 * tool can import it as editable layers. It mirrors the browser canvas renderer
 * (carousel-renderer.ts): same geometry, shrink-to-fit rules and ornaments.
 * Coordinates below are slide pixels (1080 x 1350); `pt` converts them to PDF points.
 */
export const DECK_PDF_MAX_BYTES = 15 * 1024 * 1024;
export const DECK_IMAGE_BUDGET_BYTES = 12 * 1024 * 1024;
export type DeckImage = { mime: string; bytes: Buffer };
/**
 * One piece of text as the deck file carries it: the slide field it came from (`part` is the list item, or the
 * comparison label or text), the field's text before wrapping, the lines as drawn, and the box they occupy in slide pixels.
 * It is what lets text edited in a design tool be matched back to its field without relying on layer names.
 */
export type DeckText = { role: TextRole; part: number; source: string; lines: string[]; x: number; y: number; width: number; height: number };
export type DeckPdf = { bytes: Buffer; pages: number; notes: string[]; texts: DeckText[][] };
type Tag = { role: TextRole; part: number; source: string };
/** The text of a slide field, or of one part of its body, before it is wrapped. */
const sourceOf = (slide: Slide, role: TextRole, part: number) => role === "heading" ? headingText(slide) : role === "spec" ? slide.spec ?? "" : role === "button" ? slide.button ?? "" : role === "footer" ? slideFooter(slide)
  : slide.layout === "list" ? listItems(slide.body)[part] ?? "" : slide.layout === "compare" ? (part % 2 ? compareColumns(slide.body)[part >> 1]?.text : compareColumns(slide.body)[part >> 1]?.label) ?? "" : slide.body;

const WIDTH = 1080, HEIGHT = 1350, UNIT = 1000;
const pt = (pixels: number) => pixels * 0.75;
// Noto Sans ships as script subsets. Earlier entries win, so Latin text stays in one face.
const subsets = ["latin", "latin-ext", "vietnamese", "cyrillic", "cyrillic-ext", "greek", "devanagari"] as const;
type Face = { name: string; bytes: Buffer; font: Font };
type Faces = { regular: Face[]; bold: Face[]; black: Face[] };
let cachedFaces: Faces | undefined;
let cachedLogo: Buffer | undefined;
function faces(): Faces {
  if (!cachedFaces) {
    const local = createRequire(import.meta.url);
    const load = (weight: 400 | 700 | 800) => subsets.map((subset) => {
      const bytes = readFileSync(local.resolve(`@fontsource/noto-sans/files/noto-sans-${subset}-${weight}-normal.woff`));
      return { name: `noto-${subset}-${weight}`, bytes, font: create(bytes) as Font };
    });
    // 800 is the display weight of the full-bleed layouts and the big-number slide.
    cachedFaces = { regular: load(400), bold: load(700), black: load(800) };
  }
  return cachedFaces;
}
function logo() {
  cachedLogo ??= readFileSync(fileURLToPath(new URL("../../../assets/carousel/maple-mark.png", import.meta.url)));
  return cachedLogo;
}
const invisible = (codePoint: number) => codePoint < 32 || codePoint === 0x7f || /\s/u.test(String.fromCodePoint(codePoint));
const graphemes = (word: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word), (part) => part.segment);
// Keeps line breaks and tabs; drops other control characters that have no glyph.
const clean = (value: string) => Array.from(value.replace(/\r\n?/g, "\n")).filter((char) => { const code = char.codePointAt(0)!; return code === 9 || code === 10 || (code >= 32 && code !== 0x7f); }).join("");

/** Characters the embedded fonts cannot draw. The deck is refused rather than sent with missing glyphs. */
export function unsupportedDeckCharacters(slides: Pick<Slide, "heading" | "body" | "footer" | "spec" | "button" | "headingCase" | "brand">[]) {
  const chain = faces().regular, missing = new Set<string>();
  for (const slide of slides) for (const text of [headingText(slide), slide.body, slideFooter(slide), slide.spec ?? "", slide.button ?? ""]) for (const part of graphemes(clean(text))) {
    if (Array.from(part).some((char) => { const code = char.codePointAt(0)!; return !invisible(code) && !chain.some((face) => face.font.hasGlyphForCodePoint(code)); })) missing.add(part);
  }
  return [...missing];
}

export async function carouselDeckPdf(input: { title: string; slides: Slide[]; images: Map<string, DeckImage> }): Promise<DeckPdf> {
  const { slides } = input;
  if (slides.length < 2 || slides.length > 10) throw AppError.conflict("Create and save two to ten carousel slides before sending the deck to Canva.");
  const missing = unsupportedDeckCharacters(slides);
  if (missing.length) throw AppError.conflict(`The editable deck cannot carry these characters yet: ${missing.slice(0, 8).join(" ")}. Replace them in the carousel designer, or create a blank Canva design instead.`);
  const all = faces(), notes: string[] = [], texts: DeckText[][] = [];
  let page: DeckText[] = [];
  const doc = new PDFDocument({ size: [pt(WIDTH), pt(HEIGHT)], margin: 0, autoFirstPage: false, info: { Title: input.title, ...(slides.some((slide) => slide.brand === undefined) ? { Creator: "Maple Studios" } : {}) } });
  const chunks: Buffer[] = []; let size = 0;
  doc.on("data", (chunk: Buffer) => { chunks.push(chunk); size += chunk.length; });
  const finished = new Promise<void>((resolve, reject) => { doc.on("end", resolve); doc.on("error", reject); });
  for (const face of [...all.regular, ...all.bold, ...all.black]) doc.registerFont(face.name, face.bytes);

  const widths = new Map<string, number>();
  type Weight = boolean | number;
  const weightOf = (bold: Weight) => typeof bold === "number" ? (bold >= 800 ? 800 : bold >= 700 ? 700 : 400) : bold ? 700 : 400;
  const runs = (text: string, bold: Weight) => {
    const weight = weightOf(bold), chain = weight === 800 ? all.black : weight === 700 ? all.bold : all.regular, out: { face: Face; text: string }[] = [];
    for (const char of text) {
      const code = char.codePointAt(0)!;
      const face = invisible(code) ? out.at(-1)?.face ?? chain[0]! : chain.find((candidate) => candidate.font.hasGlyphForCodePoint(code)) ?? chain[0]!;
      if (out.at(-1)?.face === face) out[out.length - 1]!.text += char; else out.push({ face, text: char });
    }
    return out;
  };
  // Width at a font size of 1000; widths scale linearly, so each string is measured once.
  const unitWidth = (text: string, bold: Weight) => {
    const key = weightOf(bold) + ":" + text;
    let width = widths.get(key);
    if (width === undefined) {
      width = runs(text, bold).reduce((total, run) => total + doc.font(run.face.name).fontSize(UNIT).widthOfString(run.text), 0);
      widths.set(key, width);
    }
    return width;
  };
  const wrap = (value: string, width: number, fontSize: number, bold: Weight) => {
    const measure = (text: string) => unitWidth(text, bold) * fontSize / UNIT, space = measure(" "), lines: string[] = [];
    for (const paragraph of value.split("\n")) {
      let line = "", used = 0;
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const wordWidth = measure(word);
        if (wordWidth > width) {
          if (line) { lines.push(line); line = ""; used = 0; }
          for (const part of graphemes(word)) {
            const partWidth = measure(part);
            if (partWidth > width) throw new Error("A character cannot fit inside this slide. Shorten the copy.");
            if (line && used + partWidth > width) { lines.push(line); line = ""; used = 0; }
            line += part; used += partWidth;
          }
        } else if (line && used + space + wordWidth > width) { lines.push(line); line = word; used = wordWidth; }
        else { used = line ? used + space + wordWidth : wordWidth; line = line ? `${line} ${word}` : word; }
      }
      lines.push(line);
    }
    return lines;
  };
  type Box = { x: number; y: number; width: number; height: number; size: number };
  const fit = (text: string, bounds: Box, minimum: number, bold: boolean) => {
    for (let fontSize = bounds.size; fontSize >= minimum; fontSize -= 2) {
      const lines = wrap(text, bounds.width, fontSize, bold);
      if (lines.length * fontSize * 1.25 <= bounds.height) return { size: fontSize, lines };
    }
    throw new Error(`This slide has more text than fits readably. Shorten the ${minimum === 36 ? "heading" : "body"} or choose an editorial layout.`);
  };
  const draw = (text: string, x: number, y: number, fontSize: number, bold: Weight, color: string, baseline: "top" | "middle" | "alphabetic", align: "left" | "right" | "center" = "left", tag?: Tag) => {
    const width = align === "left" && !tag ? 0 : unitWidth(text, bold) * fontSize / UNIT;
    let cursor = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    if (tag) {
      // The line's box: 1.25 em tall, placed from the baseline the text was drawn on.
      const top = baseline === "top" ? y : baseline === "middle" ? y - fontSize * 0.625 : y - fontSize, height = fontSize * 1.25;
      const unit = tag.role === "chrome" ? undefined : page.find((entry) => entry.role === tag.role && entry.part === tag.part);
      if (!unit) page.push({ role: tag.role, part: tag.part, source: tag.role === "chrome" ? text : tag.source, lines: [text], x: cursor, y: top, width, height });
      else {
        const right = Math.max(unit.x + unit.width, cursor + width), bottom = Math.max(unit.y + unit.height, top + height);
        unit.lines.push(text); unit.x = Math.min(unit.x, cursor); unit.y = Math.min(unit.y, top); unit.width = right - unit.x; unit.height = bottom - unit.y;
      }
    }
    for (const run of runs(text, bold)) {
      doc.font(run.face.name).fontSize(pt(fontSize)).fillColor(color).text(run.text, pt(cursor), pt(y), { lineBreak: false, baseline });
      cursor += unitWidth(run.text, bold) * fontSize / UNIT;
    }
  };
  const fill = (color: string, x: number, y: number, width: number, height: number) => { doc.rect(pt(x), pt(y), pt(width), pt(height)).fill(color); };
  const measure: SlideMeasure = { wrap: (text, width, fontSize, weight) => wrap(text, width, fontSize, weight), width: (text, fontSize, weight) => unitWidth(text, weight) * fontSize / UNIT };
  const trace = (commands: PathCommand[]) => {
    for (const command of commands) {
      if (command[0] === "M") doc.moveTo(pt(command[1]), pt(command[2]));
      else if (command[0] === "L") doc.lineTo(pt(command[1]), pt(command[2]));
      else if (command[0] === "Q") doc.quadraticCurveTo(pt(command[1]), pt(command[2]), pt(command[3]), pt(command[4]));
      else if (command[0] === "C") doc.bezierCurveTo(pt(command[1]), pt(command[2]), pt(command[3]), pt(command[4]), pt(command[5]), pt(command[6]));
      else doc.closePath();
    }
  };
  // One note per slide whose picture the file cannot carry, however many places it would have been drawn in.
  const left = new Set<string>();
  const leftOut = (index: number, note: string) => { if (!left.has(index + note)) { left.add(index + note); notes.push(`Slide ${index + 1}: ${note}`); } };
  // A picture is opened once and its data embedded once, however many pages draw it (its own slide and a collage cover).
  // pdfkit's `openImage` is not in its type declarations; `image` accepts what it returns.
  type Opened = Parameters<typeof doc.image>[0];
  const open = (bytes: Buffer) => (doc as unknown as { openImage(source: Buffer): Opened }).openImage(bytes), opened = new Map<string, Opened | null>();
  /** Places the picture of the slide at `from`, or notes why it was left out. `place` receives the opened image. */
  const picture = (from: number, place: (image: Opened) => void) => {
    const source = slides[from], image = source?.assetId ? input.images.get(source.assetId) : undefined;
    if (!image || (image.mime !== "image/png" && image.mime !== "image/jpeg")) return leftOut(from, `its ${source?.type === "video" ? "video" : "image"} was not carried over. Place it in Canva.`);
    let ready = opened.get(source!.assetId!);
    if (ready === undefined) { try { ready = open(image.bytes); } catch { ready = null; } opened.set(source!.assetId!, ready); }
    if (!ready) return leftOut(from, "the image could not be embedded. Place it in Canva.");
    try { place(ready); } catch { leftOut(from, "the image could not be embedded. Place it in Canva."); }
  };
  /** Executes the shared draw list of the full-bleed and newer typographic layouts, as the browser canvas does. */
  const paint = (ops: DrawOp[], slide: Slide, index: number) => {
    for (const op of ops) {
      if (op.op === "fill") fill(op.color, 0, 0, WIDTH, HEIGHT);
      else if (op.op === "rect") fill(op.color, op.x, op.y, op.width, op.height);
      else if (op.op === "fade") {
        // Opaque at the `solid` edge; each stop is [distance from that edge, opacity].
        const gradient = op.solid === "bottom" ? doc.linearGradient(pt(op.x), pt(op.y + op.height), pt(op.x), pt(op.y)) : op.solid === "top" ? doc.linearGradient(pt(op.x), pt(op.y), pt(op.x), pt(op.y + op.height)) : op.solid === "left" ? doc.linearGradient(pt(op.x), pt(op.y), pt(op.x + op.width), pt(op.y)) : doc.linearGradient(pt(op.x + op.width), pt(op.y), pt(op.x), pt(op.y));
        for (const [at, opacity] of op.stops) gradient.stop(at, op.color, opacity);
        doc.rect(pt(op.x), pt(op.y), pt(op.width), pt(op.height)).fill(gradient);
      } else if (op.op === "glow") {
        const gradient = doc.radialGradient(pt(op.x), pt(op.y), 0, pt(op.x), pt(op.y), pt(op.r));
        for (const [at, opacity] of op.stops) gradient.stop(at, op.color, opacity);
        doc.rect(0, 0, pt(WIDTH), pt(HEIGHT)).fill(gradient);
      } else if (op.op === "shape") {
        // Opacity is set for this shape alone, so the text after it is drawn solid.
        doc.save(); trace(op.commands);
        if (op.weight) doc.lineWidth(pt(op.weight)).strokeOpacity(op.opacity).stroke(op.color); else doc.fillOpacity(op.opacity).fill(op.color);
        doc.restore();
      } else if (op.op === "path") {
        trace(op.commands);
        if (op.fade) {
          const gradient = doc.linearGradient(0, pt(op.fade.y + op.fade.height), 0, pt(op.fade.y));
          for (const [at, opacity] of op.fade.stops) gradient.stop(at, op.color, opacity);
          doc.fill(gradient);
        } else doc.fill(op.color);
      } else if (op.op === "tile") {
        // One picture of a collage cover: the image of another slide (or of this one), clipped to the tile. A picture the file
        // cannot carry leaves the tile in the accent colour, with the same note its own slide gets.
        trace(op.commands); doc.fill(op.color);
        // The faint picture behind a rich slide is decoration: left out without a note where it cannot be carried.
        const own = slides[op.slide], held = own?.assetId ? input.images.get(own.assetId) : undefined;
        if (op.behind && op.slide !== index && (!held || (held.mime !== "image/png" && held.mime !== "image/jpeg"))) continue;
        picture(op.slide, (image) => { doc.save(); trace(op.commands); doc.clip(); try { doc.image(image, pt(op.x), pt(op.y), { cover: [pt(op.width), pt(op.height)], align: "center", valign: "center" }); } finally { doc.restore(); } });
      } else if (op.op === "pill") {
        const inset = op.filled ? 0 : 1.5, shape = doc.roundedRect(pt(op.x + inset), pt(op.y + inset), pt(op.width - inset * 2), pt(op.height - inset * 2), pt(Math.min(op.radius, op.height / 2)));
        if (op.filled) shape.fill(op.color); else shape.lineWidth(pt(3)).stroke(op.color);
      } else if (op.op === "arrow") {
        const head = op.width * 0.36;
        doc.moveTo(pt(op.x), pt(op.y)).lineTo(pt(op.x + op.width), pt(op.y)).moveTo(pt(op.x + op.width - head), pt(op.y - head)).lineTo(pt(op.x + op.width), pt(op.y)).lineTo(pt(op.x + op.width - head), pt(op.y + head))
          .lineWidth(pt(op.weight)).lineCap("round").lineJoin("round").stroke(op.color);
      } else if (op.op === "image") {
        // The image fills the page and is cropped by it, as the canvas crops to the slide.
        picture(index, (image) => doc.image(image, pt(op.x), pt(op.y), { cover: [pt(op.width), pt(op.height)], align: "center", valign: "center" }));
      } else if (op.op === "logo") {
        fill("#FFFFFF", op.x, op.y, op.size, op.size);
        doc.image(logo(), pt(op.x + (op.size - 48) / 2), pt(op.y + (op.size - 48) / 2), { fit: [pt(48), pt(48)], align: "center", valign: "center" });
      } else draw(op.text, op.x, op.y, op.size, op.weight, op.color, op.baseline, op.align, { role: op.role, part: op.part, source: sourceOf(slide, op.role, op.part) });
    }
  };

  slides.forEach((raw, index) => {
    const slide = { ...raw, heading: clean(raw.heading), body: clean(raw.body), footer: raw.footer === undefined ? undefined : clean(raw.footer), ...(raw.spec === undefined ? {} : { spec: clean(raw.spec) }), ...(raw.button === undefined ? {} : { button: clean(raw.button) }) };
    page = []; texts.push(page);
    try {
      const hasMedia = !!slide.assetId;
      const readable = slide.layout ? checkCarouselFit(slide) : null;
      if (readable && !readable.valid) throw new Error(`${readable.issues.join(" ")} Shorten the copy before exporting.`);
      let layout = readable?.layout ?? slide.layout;
      let composed: ReturnType<typeof composeSlide> = null;
      try { composed = composeSlide({ ...slide, layout }, index, slides.length, hasMedia, measure, slides); }
      catch (error) {
        // Real metrics can be tighter than the conservative check. The editorial layout is the free fallback, unless it would drop a spec line or button.
        if (slide.layers || slide.spec || slide.button) throw error;
        layout = "editorial";
        if (slide.surface === "rich") try { composed = composeSlide({ ...slide, layout }, index, slides.length, hasMedia, measure, slides); } catch { /* drawn as the original layout */ }
      }
      if (composed) { doc.addPage({ size: [pt(WIDTH), pt(HEIGHT)], margin: 0 }); paint(composed.ops, slide, index); return; }
      let plan = layoutGeometry(layout, hasMedia);
      // A style may set headings in capitals; the heading is drawn the way the fit check measured it.
      const fitted = (current: typeof plan) => ({ heading: fit(headingText(slide), current.heading, 36, true), body: fit(slide.body, current.body, 24, false) });
      let text: ReturnType<typeof fitted>;
      try { text = fitted(plan); }
      catch (error) {
        if (!slide.layout) throw error;
        layout = "editorial"; plan = layoutGeometry(layout, hasMedia); text = fitted(plan);
      }
      doc.addPage({ size: [pt(WIDTH), pt(HEIGHT)], margin: 0 });
      fill(slide.background, 0, 0, WIDTH, HEIGHT);
      const accent = slide.accent ?? "#B75B77";
      if (slide.layout) {
        if (plan.media) fill(accent, 72, plan.heading.y - 24, 72, 8);
        else if (layout === "closing") { fill(accent, 72, plan.heading.y - 80, 936, 6); fill(accent, 72, plan.body.y + plan.body.height + 24, 936, 6); }
        else if (layout === "quote") fill(accent, plan.heading.x - 48, plan.heading.y, 8, plan.heading.height);
        else if (layout === "steps") fill(accent, plan.body.x - 48, plan.body.y, 8, plan.body.height);
        else fill(accent, 72, 170, layout === "cover" ? 180 : 72, 8);
        // A white plaque keeps the brand mark legible on custom style colours.
        const mine = slideBrand(slide), chain = faces().regular;
        // A name cannot be edited on the slide, so characters the embedded fonts lack are left out of it instead of refusing the deck.
        const brand = { ...mine, name: graphemes(mine.name).filter((part) => Array.from(part).every((char) => { const code = char.codePointAt(0)!; return invisible(code) || chain.some((face) => face.font.hasGlyphForCodePoint(code)); })).join("").trim() };
        if (brand.mark) { fill("#FFFFFF", 72, 56, 64, 64); doc.image(logo(), pt(80), pt(64), { fit: [pt(48), pt(48)], align: "center", valign: "center" }); }
        if (brand.name) draw(brand.name, brand.mark ? 154 : 72, 88, 24, true, slide.textColor, "middle", "left", { role: "chrome", part: 0, source: "" });
        draw(String(index + 1).padStart(2, "0"), 1008, 88, 22, false, slide.textColor, "middle", "right", { role: "chrome", part: 1, source: "" });
      }
      if (hasMedia && plan.media) {
        const region = plan.media;
        picture(index, (image) => doc.image(image, pt(region.x), pt(region.y), { fit: [pt(region.width), pt(region.height)], align: "center", valign: "center" }));
      }
      for (const role of ["heading", "body"] as const)
        text[role].lines.forEach((line, n) => { if (line) draw(line, plan[role].x, plan[role].y + n * text[role].size * 1.25, text[role].size, role === "heading", slide.textColor, "top", "left", { role, part: 0, source: role === "heading" ? headingText(slide) : slide.body }); });
      if (slide.layout) {
        fill(accent, 72, 1248, 936, 2);
        const foot = fit(slideFooter(slide), { x: 72, y: 1270, width: 790, height: 60, size: 24 }, 16, false);
        foot.lines.forEach((line, n) => { if (line) draw(line, 72, 1295 + n * foot.size * 1.25, foot.size, false, slide.textColor, "alphabetic", "left", { role: "footer", part: 0, source: slideFooter(slide) }); });
        draw(`${index + 1} / ${slides.length}`, 1008, 1310, foot.size, false, slide.textColor, "alphabetic", "right", { role: "chrome", part: 2, source: "" });
      } else draw(`${index + 1} / ${slides.length}`, 72, 1310, 22, false, slide.textColor, "alphabetic", "left", { role: "chrome", part: 2, source: "" });
    } catch (error) {
      doc.end();
      throw AppError.conflict(`Slide ${index + 1}: ${error instanceof Error ? error.message : "could not be laid out."}`);
    }
  });
  if (slides.some((slide) => slide.font === "serif")) notes.push("Serif slides are set in Noto Sans in the editable deck. Change the typeface in Canva if you need the serif.");
  doc.end();
  await finished;
  if (size > DECK_PDF_MAX_BYTES) throw AppError.conflict("This deck is too large to send as one file. Remove or replace large slide images, then try again.");
  return { bytes: Buffer.concat(chunks), pages: slides.length, notes, texts };
}
