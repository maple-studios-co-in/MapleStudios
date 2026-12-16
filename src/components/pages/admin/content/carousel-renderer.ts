import type { Composition as LayerComposition } from "../../../../../shared/carousel-layers.mjs";
import { layoutGeometry, slideBrand, slideFooter, checkCarouselFit, contrastRatio, composeSlide, headingText, layoutIds, type Layout, type DrawOp, type PathCommand, type SlideMeasure, type TextFamily } from "../../../../../shared/carousel-layout.mjs";
/** One canvas renderer for previews, downloads and channel attachments. */
export type CarouselLayout = Layout;
export type CarouselSlide = {
  layers?: LayerComposition;
  id: string; type: "image" | "video"; heading: string; body: string;
  visualPrompt: string; assetId?: string; background: string; textColor: string;
  locked: boolean; sourceIds: string[]; layout?: CarouselLayout;
  accent?: string; font?: "sans" | "serif"; footer?: string;
  /** The brand the slide was made for. Absent on Maple's own slides, which are drawn with Maple's mark. */
  brand?: string;
  /** Drawn by the full-bleed layouts only: one spec line and one button label. */
  spec?: string; button?: string;
  /** Style choices a slide carries from its style pack. `surface`: "soft" gives its panels a soft gradient; "rich" adds colour, faded pictures and quiet shapes; without it they are flat. */
  panelShape?: "curve" | "straight" | "slant" | "arch"; accentStyle?: "benefit" | "button" | "both"; headingCase?: "upper"; surface?: "soft" | "rich";
};
/** The layout list and helpers, so pickers read layouts from data instead of a hard-coded list. */
export { layoutCatalog, carouselLayouts, layoutIds, isBleedLayout, fillsSlide, slideColors, listItems, compareColumns, footerGeometry, panelPath, extrasFit, collageSources, collageState, panelShade, deepTone, slideFooter } from "../../../../../shared/carousel-layout.mjs";
export type MediaLoader<A> = (asset: A) => Promise<HTMLImageElement | HTMLVideoElement>;
/**
 * The deck a slide belongs to: every slide in order, and how to find a slide's asset. Only the collage cover reads it,
 * to draw the other slides' pictures. Without it that cover is drawn as if the deck had no other pictures.
 */
export type RenderDeck<A> = { slides: readonly CarouselSlide[]; asset: (slide: CarouselSlide) => A | undefined };
type Box = { x: number; y: number; width: number; height: number; size: number };
export type Composition = { heading: Box; body: Box; media?: Box };
const box = (x: number, y: number, width: number, height: number, size = 0): Box => ({ x, y, width, height, size });

export const composition = layoutGeometry;

export function wrapText(ctx: Pick<CanvasRenderingContext2D, "measureText">, value: string, width: number) {
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (ctx.measureText(word).width > width) {
        if (line) { lines.push(line); line = ""; }
        // Keep combining marks and joined emoji together when wrapping Unicode text.
        const parts = typeof Intl.Segmenter === "function"
          ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word), s => s.segment)
          : Array.from(word);
        for (const char of parts) {
          if (ctx.measureText(char).width > width) throw new Error("A character cannot fit inside this slide. Shorten the copy.");
          if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = ""; }
          line += char;
        }
      } else if (line && ctx.measureText(`${line} ${word}`).width > width) { lines.push(line); line = word; }
      else line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines;
}
export function fitText(ctx: Pick<CanvasRenderingContext2D, "font" | "measureText">, text: string, bounds: Box, minimum: number, weight: number, family: string) {
  for (let size = bounds.size; size >= minimum; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrapText(ctx, text, bounds.width);
    if (lines.length * size * 1.25 <= bounds.height) return { size, lines, font: ctx.font };
  }
  throw new Error(`This slide has more text than fits readably. Shorten the ${minimum === 36 ? "heading" : "body"} or choose an editorial layout.`);
}
export {contrastRatio} from "../../../../../shared/carousel-layout.mjs";
let logoPromise: Promise<HTMLImageElement> | undefined;
function loadLogo() {
  if (!logoPromise) logoPromise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => { logoPromise = undefined; reject(new Error("The Maple logo could not load. Reload before exporting.")); };
    image.src = "/brand/maple-mark.png";
  });
  return logoPromise;
}
type Frame = HTMLImageElement | HTMLVideoElement;
const frameSize = (media: Frame) => ({ width: "videoWidth" in media ? media.videoWidth : media.naturalWidth, height: "videoHeight" in media ? media.videoHeight : media.naturalHeight });
// The newer layouts are set in Geist, the open-licence face the site already serves, with system faces behind it.
// "display" is the heaviest cut, for large names and figures; serif styles keep Georgia, which has no heavier cut than bold.
const STUDIO_SANS = '"Geist Sans", "Helvetica Neue", Arial, sans-serif';
const studioFont = (weight: number, size: number, kind: TextFamily, serif: boolean) =>
  kind === "ui" ? `${weight} ${size}px Arial, sans-serif` : serif ? `${Math.min(weight, 700)} ${size}px Georgia, serif` : `${weight} ${size}px ${STUDIO_SANS}`;
/** Waits for the studio face, where the browser can load fonts on request. Drawing still works without it, in the fallback face. */
async function loadStudioFonts() {
  const fonts = typeof document === "undefined" ? undefined : (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return;
  try { await Promise.all([400, 700, 800].map(weight => fonts.load(`${weight} 48px "Geist Sans"`))); } catch { /* the fallback face is used */ }
}
const alpha = (value: number) => Math.round(value * 255).toString(16).padStart(2, "0");
function trace(ctx: CanvasRenderingContext2D, commands: PathCommand[]) {
  ctx.beginPath();
  for (const command of commands) {
    if (command[0] === "M") ctx.moveTo(command[1], command[2]);
    else if (command[0] === "L") ctx.lineTo(command[1], command[2]);
    else if (command[0] === "Q") ctx.quadraticCurveTo(command[1], command[2], command[3], command[4]);
    else if (command[0] === "C") ctx.bezierCurveTo(command[1], command[2], command[3], command[4], command[5], command[6]);
    else ctx.closePath();
  }
}
/** Draws a frame scaled to cover a box, cropped from its centre. */
function cover(ctx: CanvasRenderingContext2D, media: Frame, box: { x: number; y: number; width: number; height: number }) {
  const size = frameSize(media), scale = Math.max(box.width / size.width, box.height / size.height), width = box.width / scale, height = box.height / scale;
  ctx.drawImage(media, (size.width - width) / 2, (size.height - height) / 2, width, height, box.x, box.y, box.width, box.height);
}
/** Executes the shared draw list of the full-bleed and newer typographic layouts on a canvas. `pictures` are a collage's images, by deck position. */
function paint(ctx: CanvasRenderingContext2D, ops: DrawOp[], serif: boolean, logo: HTMLImageElement | undefined, media: Frame | undefined, pictures?: Map<number, Frame>) {
  for (const op of ops) {
    if (op.op === "fill") { ctx.fillStyle = op.color; ctx.fillRect(0, 0, 1080, 1350); }
    else if (op.op === "rect") { ctx.fillStyle = op.color; ctx.fillRect(op.x, op.y, op.width, op.height); }
    else if (op.op === "fade") {
      // Opaque at the `solid` edge; each stop is [distance from that edge, opacity].
      const gradient = op.solid === "bottom" ? ctx.createLinearGradient(0, op.y + op.height, 0, op.y) : op.solid === "top" ? ctx.createLinearGradient(0, op.y, 0, op.y + op.height) : op.solid === "left" ? ctx.createLinearGradient(op.x, 0, op.x + op.width, 0) : ctx.createLinearGradient(op.x + op.width, 0, op.x, 0);
      for (const [at, opacity] of op.stops) gradient.addColorStop(at, op.color + alpha(opacity));
      ctx.fillStyle = gradient; ctx.fillRect(op.x, op.y, op.width, op.height);
    } else if (op.op === "glow") {
      const gradient = ctx.createRadialGradient(op.x, op.y, 0, op.x, op.y, op.r);
      for (const [at, opacity] of op.stops) gradient.addColorStop(at, op.color + alpha(opacity));
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1080, 1350);
    } else if (op.op === "shape") {
      trace(ctx, op.commands);
      if (op.weight) { ctx.strokeStyle = op.color + alpha(op.opacity); ctx.lineWidth = op.weight; ctx.stroke(); } else { ctx.fillStyle = op.color + alpha(op.opacity); ctx.fill(); }
    } else if (op.op === "path") {
      trace(ctx, op.commands);
      if (op.fade) {
        const gradient = ctx.createLinearGradient(0, op.fade.y + op.fade.height, 0, op.fade.y);
        for (const [at, opacity] of op.fade.stops) gradient.addColorStop(at, op.color + alpha(opacity));
        ctx.fillStyle = gradient;
      } else ctx.fillStyle = op.color;
      ctx.fill();
    } else if (op.op === "tile") {
      // The tile is the accent colour until its picture is drawn over it, clipped to the tile's rounded outline.
      trace(ctx, op.commands); ctx.fillStyle = op.color; ctx.fill();
      const picture = pictures?.get(op.slide);
      if (!picture) continue;
      ctx.save(); trace(ctx, op.commands); ctx.clip(); cover(ctx, picture, op); ctx.restore();
    } else if (op.op === "pill") {
      // An outlined button is drawn inside its box so both kinds occupy the same space.
      const inset = op.filled ? 0 : 1.5, x = op.x + inset, y = op.y + inset, width = op.width - inset * 2, height = op.height - inset * 2, radius = Math.min(op.radius, height / 2);
      ctx.beginPath(); ctx.moveTo(x + radius, y); ctx.lineTo(x + width - radius, y); ctx.arc(x + width - radius, y + radius, radius, -Math.PI / 2, 0);
      ctx.lineTo(x + width, y + height - radius); ctx.arc(x + width - radius, y + height - radius, radius, 0, Math.PI / 2);
      ctx.lineTo(x + radius, y + height); ctx.arc(x + radius, y + height - radius, radius, Math.PI / 2, Math.PI);
      ctx.lineTo(x, y + radius); ctx.arc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5); ctx.closePath();
      if (op.filled) { ctx.fillStyle = op.color; ctx.fill(); } else { ctx.strokeStyle = op.color; ctx.lineWidth = 3; ctx.stroke(); }
    } else if (op.op === "arrow") {
      const head = op.width * 0.36;
      ctx.beginPath(); ctx.moveTo(op.x, op.y); ctx.lineTo(op.x + op.width, op.y);
      ctx.moveTo(op.x + op.width - head, op.y - head); ctx.lineTo(op.x + op.width, op.y); ctx.lineTo(op.x + op.width - head, op.y + head);
      ctx.strokeStyle = op.color; ctx.lineWidth = op.weight; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
    } else if (op.op === "image") {
      if (media) cover(ctx, media, op);
    } else if (op.op === "logo") {
      if (!logo) continue;
      // A white plaque keeps the original brand mark legible with custom style colors.
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(op.x, op.y, op.size, op.size);
      const scale = Math.min(48 / logo.naturalWidth, 48 / logo.naturalHeight);
      ctx.drawImage(logo, op.x + op.size / 2 - logo.naturalWidth * scale / 2, op.y + op.size / 2 - logo.naturalHeight * scale / 2, logo.naturalWidth * scale, logo.naturalHeight * scale);
    } else {
      ctx.font = studioFont(op.weight, op.size, op.family, serif);
      ctx.textBaseline = op.baseline; ctx.textAlign = op.align; ctx.fillStyle = op.color; ctx.fillText(op.text, op.x, op.y);
    }
  }
  ctx.textAlign = "left";
}
function studioMeasure(ctx:CanvasRenderingContext2D,serif:boolean):SlideMeasure{
  return {
    wrap(text, width, size, weight, kind) { ctx.font = studioFont(weight, size, kind, serif); return wrapText(ctx, text, width); },
    width(text, size, weight, kind) { ctx.font = studioFont(weight, size, kind, serif); return ctx.measureText(text).width; },
  };
}

/** Uses the export renderer for both the bare artwork and a text-only mask. */
export async function createProofRenderer(){
  await loadStudioFonts();
  const width=288,height=360;
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw Error("Image analysis needs browser canvas support.");
  ctx.scale(width/1080,height/1350);
  return (s:CarouselSlide,index:number,total:number,media?:Frame)=>{
    const serif=s.font==="serif";
    const measure=studioMeasure(ctx,serif);
    const composed=composeSlide(s,index,total,!!media,measure);
    if(!composed)return null;
    const ops=composed.ops;
    const text=ops.filter((op):op is Extract<DrawOp,{op:"text"}>=>op.op==="text"&&(op.role==="heading"||op.role==="body"));
    if(!text.length||text.some(op=>op.color.toLowerCase()!==s.textColor.toLowerCase()))return null;
    const shot=(list:DrawOp[])=>{
      ctx.clearRect(0,0,1080,1350);
      paint(ctx,list,serif,undefined,media);
      return ctx.getImageData(0,0,width,height).data;
    };
    const background=shot(ops.filter(op=>op.op!=="text"));
    const mask=shot(text);
    return {background,mask,width,text,measure};
  };
}
export async function renderSlide<A>(slide: CarouselSlide, index: number, total: number, asset: A | undefined, loadMedia: MediaLoader<A>, deck?: RenderDeck<A>) {
  const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot create a slide image.");
  if (slide.layout && contrastRatio(slide.background, slide.textColor) < 4.5)
    throw new Error("Text needs stronger contrast. Choose a darker text color or lighter background before exporting.");
  const family = slide.font === "serif" ? "Georgia, serif" : "Arial, sans-serif";
  const readable = slide.layout ? checkCarouselFit(slide) : null;
  if (readable && !readable.valid) throw new Error(`${readable.issues.join(" ")} Shorten the copy before exporting.`);
  let effectiveLayout = readable?.layout ?? slide.layout;
  // The original six layouts keep their own drawing code below; everything newer is drawn from the shared list.
  const studio = !!slide.layers || !!effectiveLayout && (layoutIds.indexOf(effectiveLayout) > 5 || slide.surface === "rich"), serif = slide.font === "serif";
  if (studio) await loadStudioFonts();
  const measure = studioMeasure(ctx,serif);
  let composed: ReturnType<typeof composeSlide> = null;
  try { composed = composeSlide({ ...slide, layout: effectiveLayout }, index, total, !!slide.assetId, measure, deck?.slides); }
  catch (e) {
    // Real metrics can be tighter than the conservative check. The editorial layout is the free fallback, unless it would drop a spec line or button.
    if (slide.layers || slide.spec || slide.button) throw e;
    effectiveLayout = "editorial";
    // A rich slide keeps the look of its deck there too.
    if (slide.surface === "rich") try { composed = composeSlide({ ...slide, layout: effectiveLayout }, index, total, !!slide.assetId, measure, deck?.slides); } catch { /* drawn as the original layout */ }
  }
  if (composed) {
    let media: Frame | undefined;
    const load = async (source: A | undefined, missing: string) => {
      if (!source) throw new Error(missing);
      const frame = await loadMedia(source), size = frameSize(frame);
      if (!size.width || !size.height) throw new Error("The media has no readable frame.");
      return frame;
    };
    // A collage cover draws other slides' pictures, and its own only when it has fewer than two of theirs; every other layout draws its own.
    const pictures = new Map<number, Frame>();
    for (const op of composed.ops) if (op.op === "tile" && op.behind && op.slide === index) pictures.set(index, await load(asset, "The slide's media is unavailable. Reload the studio or choose another attached asset."));
    else if (op.op === "tile" && op.behind) {
      // The faint picture behind a rich slide belongs to another slide. If it cannot be read the slide is drawn without it; that slide says what is wrong.
      try { pictures.set(op.slide, await load(deck!.asset(deck!.slides[op.slide]!), "")); } catch { /* drawn without it */ }
    } else if (op.op === "tile" && !pictures.has(op.slide)) pictures.set(op.slide, op.slide === index
      ? await load(asset, "The slide's media is unavailable. Reload the studio or choose another attached asset.")
      : await load(deck!.asset(deck!.slides[op.slide]!), `The picture on slide ${op.slide + 1} is unavailable for the cover collage. Reload the studio or choose another attached asset.`));
    if (slide.assetId && composed.ops.some(op => op.op === "image")) media = await load(asset, "The slide's media is unavailable. Reload the studio or choose another attached asset.");
    // Full-bleed slides carry no brand mark, so the logo is loaded only for the layouts that draw it.
    paint(ctx, composed.ops, serif, composed.ops.some(op => op.op === "logo") ? await loadLogo() : undefined, media, pictures);
    return canvas;
  }
  let plan = composition(effectiveLayout, !!slide.assetId);
  // A style may set headings in capitals; the heading is drawn the way the fit check measured it.
  const fit = (p: Composition) => ({ heading: fitText(ctx, headingText(slide), p.heading, 36, 700, family), body: fitText(ctx, slide.body, p.body, 24, 400, family) });
  let fitted: ReturnType<typeof fit>;
  try { fitted = fit(plan); }
  catch (e) {
    if (!slide.layout) throw e;
    effectiveLayout = "editorial";
    plan = composition(effectiveLayout, !!slide.assetId); fitted = fit(plan);
  }
  ctx.fillStyle = slide.background; ctx.fillRect(0, 0, 1080, 1350);
  const accent = slide.accent ?? "#B75B77";
  if (slide.layout) {
    ctx.fillStyle = accent;
    if (plan.media) {
      // Media layouts have their own tighter copy boxes; keep ornaments above them.
      ctx.fillRect(72, plan.heading.y - 24, 72, 8);
    } else if (effectiveLayout === "closing") {
      ctx.fillRect(72, plan.heading.y - 80, 936, 6);
      ctx.fillRect(72, plan.body.y + plan.body.height + 24, 936, 6);
    } else if (effectiveLayout === "quote") {
      ctx.fillRect(plan.heading.x - 48, plan.heading.y, 8, plan.heading.height);
    } else if (effectiveLayout === "steps") {
      ctx.fillRect(plan.body.x - 48, plan.body.y, 8, plan.body.height);
    } else {
      ctx.fillRect(72, 170, effectiveLayout === "cover" ? 180 : 72, 8);
    }
    const brand = slideBrand(slide);
    if (brand.mark) {
      const logo = await loadLogo();
      // A white plaque keeps the original brand mark legible with custom style colors.
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(72, 56, 64, 64);
      const scale = Math.min(48 / logo.naturalWidth, 48 / logo.naturalHeight);
      ctx.drawImage(logo, 104 - logo.naturalWidth * scale / 2, 88 - logo.naturalHeight * scale / 2, logo.naturalWidth * scale, logo.naturalHeight * scale);
    }
    ctx.fillStyle = slide.textColor; ctx.font = "700 24px Arial, sans-serif"; ctx.textBaseline = "middle";
    if (brand.name) ctx.fillText(brand.name, brand.mark ? 154 : 72, 88);
    ctx.font = "400 22px Arial, sans-serif"; ctx.textAlign = "right"; ctx.fillText(String(index + 1).padStart(2, "0"), 1008, 88); ctx.textAlign = "left";
  }
  if (slide.assetId && plan.media) {
    if (!asset) throw new Error("The slide's media is unavailable. Reload the studio or choose another attached asset.");
    const media = await loadMedia(asset);
    const width = "videoWidth" in media ? media.videoWidth : media.naturalWidth;
    const height = "videoHeight" in media ? media.videoHeight : media.naturalHeight;
    if (!width || !height) throw new Error("The media has no readable frame.");
    const region = plan.media, ratio = Math.min(region.width / width, region.height / height);
    ctx.drawImage(media, region.x + (region.width - width * ratio) / 2, region.y + (region.height - height * ratio) / 2, width * ratio, height * ratio);
  }
  ctx.fillStyle = slide.textColor; ctx.textBaseline = "top";
  for (const role of ["heading", "body"] as const) {
    ctx.font = fitted[role].font;
    fitted[role].lines.forEach((line, n) => ctx.fillText(line, plan[role].x, plan[role].y + n * fitted[role].size * 1.25));
  }
  ctx.font = "400 22px Arial, sans-serif"; ctx.textBaseline = "alphabetic";
  if (slide.layout) {
    ctx.fillStyle = accent; ctx.fillRect(72, 1248, 936, 2);
    ctx.fillStyle = slide.textColor;
    const footer = slideFooter(slide);
    const foot = fitText(ctx, footer, box(72, 1270, 790, 60, 24), 16, 400, "Arial, sans-serif");
    ctx.font = foot.font;
    foot.lines.forEach((line, n) => ctx.fillText(line, 72, 1295 + n * foot.size * 1.25));
    ctx.textAlign = "right"; ctx.fillText(`${index + 1} / ${total}`, 1008, 1310);
  } else ctx.fillText(`${index + 1} / ${total}`, 72, 1310);
  return canvas;
}
