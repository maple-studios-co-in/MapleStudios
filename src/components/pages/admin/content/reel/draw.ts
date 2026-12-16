/** Draws the words and the preview of a reel. The same drawing is shown on screen and uploaded for the finished video, so what is approved is what is made. */
import { fitReelText } from "../reel-renderer";
import { captionSize, twoLines, type Plan, type Span } from "./assemble";
import type { DirectionId, Look } from "./model";

export const frame = { width: 1080, height: 1920 } as const;
/** Kept clear of an app's own buttons and text: the same working margins the review measures against. */
export const safe = { top: 220, bottom: 400, side: 84, right: 130 } as const;
const face = '"Geist Sans", "Helvetica Neue", Arial, sans-serif';
export const loadFace = async () => { try { await Promise.all([500, 600, 700, 800].map((w) => document.fonts.load(`${w} 48px "Geist Sans"`))); } catch { /* the fallback face is used */ } };
type Ctx = CanvasRenderingContext2D;
const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * channel((n >> 16) / 255) + 0.7152 * channel(((n >> 8) & 255) / 255) + 0.0722 * channel((n & 255) / 255); };
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** The most readable of the brand's own colours on a ground, or plain black or white when none is readable. */
export function inkOn(ground: string, look: Look): string {
  const own = [look.background, look.foreground].sort((a, b) => contrast(b, ground) - contrast(a, ground))[0];
  return contrast(own, ground) >= 4.5 ? own : contrast("#ffffff", ground) >= contrast("#111111", ground) ? "#ffffff" : "#111111";
}
const fit = (ctx: Ctx, text: string, weight: number, width: number, height: number, most: number) => {
  // The shared fitter starts at its own size; a smaller start is asked for by measuring the text as if it were larger.
  const scale = 86 / most, found = fitReelText(text, (value, size) => { ctx.font = `${weight} ${size / scale}px ${face}`; return ctx.measureText(value).width; }, width, height * scale);
  return { size: found.fontSize / scale, lines: found.lines };
};
/** A scene's words over a clear frame, in the manner of the reel's direction. */
export function drawWords(ctx: Ctx, text: string, direction: DirectionId, look: Look) {
  const words = text.trim(), width = frame.width - safe.side - safe.right;
  if (!words) return;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  if (direction === "field-guide") {
    const f = fit(ctx, words, 700, width - 72, 360, 92), line = f.size * 1.12, w = Math.max(...f.lines.map((l) => { ctx.font = `700 ${f.size}px ${face}`; return ctx.measureText(l).width; })) + 72, h = f.lines.length * line + 56;
    ctx.fillStyle = look.accent;
    ctx.beginPath(); ctx.roundRect(safe.side, safe.top + 40, w, h, 22); ctx.fill();
    ctx.fillStyle = inkOn(look.accent, look);
    f.lines.forEach((l, i) => ctx.fillText(l, safe.side + 36, safe.top + 68 + line * i + f.size * 0.86));
  } else if (direction === "photo-essay") {
    const shade = ctx.createLinearGradient(0, 0, 0, 900);
    shade.addColorStop(0, "rgba(10,12,16,0.62)"); shade.addColorStop(0.55, "rgba(10,12,16,0.36)"); shade.addColorStop(1, "rgba(10,12,16,0)");
    ctx.fillStyle = shade; ctx.fillRect(0, 0, frame.width, 900);
    const f = fit(ctx, words, 500, width, 360, 84), line = f.size * 1.18;
    ctx.fillStyle = "#ffffff";
    f.lines.forEach((l, i) => ctx.fillText(l, safe.side, safe.top + 60 + line * i + f.size));
  } else {
    const f = fit(ctx, words, 800, width - 56, 760, 168), line = f.size * 1.16, top = 560 - (f.lines.length * line) / 2;
    f.lines.forEach((l, i) => {
      ctx.font = `800 ${f.size}px ${face}`;
      const w = ctx.measureText(l).width + 56, ground = i % 2 ? look.accent : look.foreground;
      ctx.fillStyle = ground; ctx.fillRect(safe.side, top + i * line, w, line - 6);
      ctx.fillStyle = inkOn(ground, look); ctx.fillText(l, safe.side + 28, top + i * line + f.size * 0.92);
    });
  }
  ctx.restore();
}
/** One caption on its strip, sitting at the strip's lower edge so one and two lines end in the same place. */
export function drawCaption(ctx: Ctx, text: string) {
  ctx.save();
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
  const room = captionSize.width - safe.side * 2 - 100;
  ctx.font = `600 60px ${face}`;
  let f = { size: 60, lines: twoLines(text, (l) => ctx.measureText(l).width <= room) };
  if (f.lines.some((l) => ctx.measureText(l).width > room)) f = fit(ctx, text, 600, room, 170, 60);
  const line = f.size * 1.22;
  ctx.font = `600 ${f.size}px ${face}`;
  const w = Math.max(...f.lines.map((l) => ctx.measureText(l).width)) + 64, h = f.lines.length * line + 36, top = captionSize.height - h - 12;
  ctx.fillStyle = "rgba(12,14,18,0.82)";
  ctx.beginPath(); ctx.roundRect((captionSize.width - w) / 2, top, w, h, 20); ctx.fill();
  ctx.fillStyle = "#ffffff";
  f.lines.forEach((l, i) => ctx.fillText(l, captionSize.width / 2, top + 18 + line * i + f.size * 0.92));
  ctx.restore();
}
export type Shown = { image: CanvasImageSource; width: number; height: number };
function cover(ctx: Ctx, shown: Shown, zoom: number, x: number, y: number) {
  const scale = Math.max(frame.width / shown.width, frame.height / shown.height) * zoom, w = shown.width * scale, h = shown.height * scale;
  ctx.drawImage(shown.image, -(w - frame.width) * x, -(h - frame.height) * y, w, h);
}
/** One span at a moment of its own time: its picture as the finished video moves over it, then its words. */
function drawSpan(ctx: Ctx, span: Span, ms: number, shown: Shown | undefined, words: CanvasImageSource | undefined, look: Look) {
  const along = Math.min(1, Math.max(0, (ms - span.from) / (span.to - span.from)));
  if (shown) {
    const still = !span.take, m = still ? span.movement : "hold";
    const zoom = m === "push-in" ? 1 + 0.1 * along : m === "pull-out" ? 1.1 - 0.1 * along : m === "hold" ? 1 : 1.1;
    cover(ctx, shown, zoom, m === "pan-right" ? along : m === "pan-left" ? 1 - along : 0.5, m === "tilt-down" ? along : m === "tilt-up" ? 1 - along : 0.5);
  } else {
    // A scene with no picture yet is a quiet card in the brand's own ground, never a fake photograph.
    ctx.fillStyle = look.background; ctx.fillRect(0, 0, frame.width, frame.height);
    ctx.fillStyle = look.foreground; ctx.globalAlpha *= 0.12; ctx.font = `800 620px ${face}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(span.n), frame.width / 2, frame.height / 2); ctx.globalAlpha /= 0.12;
  }
  if (words) {
    const t = ms - span.from, left = span.to - ms, alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * Math.min(1, Math.max(0, t / 220), Math.max(0, left / 220));
    ctx.drawImage(words, 0, t < 350 ? 48 * (1 - t / 350) ** 2 : 0);
    ctx.globalAlpha = alpha;
  }
}
export type Media = { picture: (span: Span) => Shown | undefined; words: (span: Span) => CanvasImageSource | undefined; caption: (text: string) => CanvasImageSource | undefined };
/** The whole reel at one moment. */
export function drawMoment(ctx: Ctx, plan: Plan, ms: number, media: Media, look: Look, captionY: number) {
  ctx.clearRect(0, 0, frame.width, frame.height);
  const on = plan.spans.filter((s) => ms >= s.from && ms < s.to);
  if (!on.length && plan.spans.length) on.push(plan.spans.at(-1)!);
  const show = (s: Span) => drawSpan(ctx, s, Math.min(ms, s.to - 1), media.picture(s), media.words(s), look);
  const [first, second] = on.slice(-2);
  if (first) show(first);
  if (first && second) {
    const k = Math.min(1, (ms - second.from) / second.joinMs);
    ctx.save();
    if (second.transition === "slide") ctx.translate(frame.width * (1 - k), 0);
    else if (second.transition === "wipe") { ctx.beginPath(); ctx.rect(frame.width * (1 - k), 0, frame.width * k, frame.height); ctx.clip(); }
    else if (second.transition === "dip") { ctx.fillStyle = `rgba(0,0,0,${1 - Math.abs(k * 2 - 1)})`; if (k < 0.5) { ctx.fillRect(0, 0, frame.width, frame.height); ctx.restore(); ctx.save(); } }
    else ctx.globalAlpha = k;
    if (second.transition !== "dip" || k >= 0.5) { show(second); if (second.transition === "dip") ctx.fillRect(0, 0, frame.width, frame.height); }
    ctx.restore();
  }
  const cue = plan.cues.find((c) => ms >= c.startMs && ms < c.endMs), strip = cue && media.caption(cue.text);
  if (strip) ctx.drawImage(strip, 0, captionY);
}
export function canvasOf(width: number, height: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  paint(c.getContext("2d")!);
  return c;
}
export const pngOf = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(Error("This browser could not draw the text."))), "image/png"));
/** An uploaded image cut to the reel's frame around a point the person can move, as the PNG the server keeps. */
export type Framing = { x: number; y: number; zoom: number };
export const centred: Framing = { x: 0.5, y: 0.5, zoom: 1 };
export async function framePicture(file: Blob, focus: Framing = centred): Promise<Blob> {
  const image = await createImageBitmap(file);
  try {
    if (image.width < 480 || image.height < 640) throw Error("This image is too small for a full-screen video. Use one at least 640 pixels wide.");
    return await pngOf(canvasOf(frame.width, frame.height, (ctx) => cover(ctx, { image, width: image.width, height: image.height }, focus.zoom, focus.x, focus.y)));
  } finally { image.close(); }
}
