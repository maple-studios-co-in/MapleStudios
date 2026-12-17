import type { Slide } from "./studio.js";
import type { DeckText } from "./carousel-deck-pdf.js";
import { decode } from "./studio-mask.js";
import { fadeStops } from "../../../../shared/carousel-layers.mjs";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const linear = Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const lum = (r: number, g: number, b: number) =>
  0.2126 * linear[Math.round(r)]! + 0.7152 * linear[Math.round(g)]! + 0.0722 * linear[Math.round(b)]! + 0.05;
const directions = ["left", "top", "right", "bottom"] as const;

/** How busy each part of the photo is, as the slide crops it: a grid of 108 by 135 brightness values. */
function grid(photo: Buffer) {
  const p = decode(photo), w = Math.min(p.width, p.height * 0.8), h = w * 1.25, cols = 108, rows = 135;
  const cells = new Float64Array(cols * rows), step = w / cols;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      // Nine samples a cell, so film grain does not read as detail.
      for (let k = 0; k < 9; k++) {
        const px = Math.floor((p.width - w) / 2 + (x + ((k % 3) + 0.5) / 3) * step), py = Math.floor((p.height - h) / 2 + (y + (Math.floor(k / 3) + 0.5) / 3) * step);
        const at = 4 * (py * p.width + px);
        sum += 0.2126 * p.data[at]! + 0.7152 * p.data[at + 1]! + 0.0722 * p.data[at + 2]!;
      }
      cells[y * cols + x] = sum / 9;
    }
  return { cells, cols, rows };
}
/**
 * Moves the type of a photo slide to a calm part of the picture when it was set on a busy one, such as a face or hands. Heading and body
 * move together and keep their size, width and alignment, so the words wrap as they did. A slide whose type already sits well, or that
 * has nowhere clearly calmer, stays as designed.
 */
export function calmType(slide: Slide, photo: Buffer, boxes: DeckText[]) {
  const l = slide.layers, frames = boxes.filter((b) => b.role === "heading" || b.role === "body");
  if (!l || slide.locked || slide.type === "video" || l.treatment === "product" || l.photo.zoom !== 100 || l.captionBand || l.artwork || l.strokes.length || !frames.length)
    return { slide, boxes };
  const { cells, cols, rows } = grid(photo);
  const busy = (dx: number, dy: number) => {
    let sum = 0, n = 0, light = 0, square = 0;
    for (const f of frames) {
      // A little air around the words counts too, so a line does not touch what is beside it.
      const x0 = Math.max(0, Math.floor((f.x + dx - 20) / 10)), x1 = Math.min(cols - 2, Math.ceil((f.x + f.width + dx + 20) / 10));
      const y0 = Math.max(0, Math.floor((f.y + dy - 10) / 10)), y1 = Math.min(rows - 2, Math.ceil((f.y + f.height + dy + 10) / 10));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const v = cells[y * cols + x]!;
          sum += Math.abs(v - cells[y * cols + x + 1]!) + Math.abs(v - cells[(y + 1) * cols + x]!);
          light += v;
          square += v * v;
          n++;
        }
    }
    return sum / n + 0.35 * Math.sqrt(Math.max(0, square / n - (light / n) ** 2));
  };
  const used = [...(slide.heading.trim() ? [l.heading] : []), ...(slide.body.trim() ? [l.body] : [])];
  const left = Math.min(...used.map((f) => f.x)), right = Math.max(...used.map((f) => f.x + f.width)), top = Math.min(...used.map((f) => f.y));
  const foot = Math.max(...frames.map((f) => f.y + f.height)) / 13.5;
  const here = busy(0, 0);
  let best = here, move: [number, number] = [0, 0];
  for (let y = 13; y + (foot - top) <= 95; y += 2)
    for (let x = 6; x + (right - left) <= 94; x += 4) {
      const dx = x - left, dy = y - top;
      if (used.some((f) => f.y + dy > 91 || f.x + dx > 74)) continue;
      // The designer's place is kept between two that are about as calm.
      const score = busy(dx * 10.8, dy * 13.5) + 0.03 * (Math.abs(dx) + Math.abs(dy));
      if (score < best) [best, move] = [score, [dx, dy]];
    }
  if (here < 9 || best > here * 0.6) return { slide, boxes };
  const shift = <F extends { x: number; y: number }>(f: F, use: boolean) => (use ? { ...f, x: f.x + move[0], y: f.y + move[1] } : f);
  return {
    slide: { ...slide, layers: { ...l, heading: shift(l.heading, !!slide.heading.trim()), body: shift(l.body, !!slide.body.trim()) } },
    boxes: boxes.map((b) => (b.role === "heading" || b.role === "body" ? { ...b, x: b.x + move[0] * 10.8, y: b.y + move[1] * 13.5 } : b)),
  };
}

// Inspect the photo behind the actual measured copy, excluding the solid
// brand badges. Preserve the chosen typography and use the lightest wash
// that reads across each frame. Never move a placed product.
export function balancePhoto(slide: Slide, photo: Buffer, boxes: DeckText[]) {
  const l = slide.layers;
  if (!l || slide.locked || slide.type === "video" || l.treatment === "product" || l.photo.zoom !== 100)
    return { slide, warning: false };
  const frames = boxes.filter((b) => b.role === "heading" || b.role === "body");
  if (!frames.length) return { slide, warning: false };
  const p = decode(photo),
    w = Math.min(p.width, p.height * 0.8),
    h = w * 1.25;
  const samples = frames.map((frame) =>
    Array.from({ length: 96 }, (_, i) => {
      const x = Math.max(0, Math.min(0.999, (frame.x + (((i % 12) + 0.5) * frame.width) / 12) / 1080));
      const y = Math.max(0, Math.min(0.999, (frame.y + ((Math.floor(i / 12) + 0.5) * frame.height) / 8) / 1350));
      const pos = 4 * (Math.floor((p.height - h) / 2 + y * h) * p.width + Math.floor((p.width - w) / 2 + x * w));
      return {
        left: x,
        top: y,
        right: 1 - x,
        bottom: 1 - y,
        r: p.data[pos]!,
        g: p.data[pos + 1]!,
        b: p.data[pos + 2]!,
      };
    }),
  );
  let best = Infinity,
    result = slide,
    warning = false;
  for (const reverse of [false, true]) {
    const textColor = reverse ? slide.background : slide.textColor,
      background = reverse ? slide.textColor : slide.background;
    const ink = rgb(textColor),
      paper = rgb(background),
      fg = lum(ink[0]!, ink[1]!, ink[2]!);
    for (const edge of directions) {
      for (const opacity of [0, 16, 28, 40, 52, 64, 76, 88, 98]) {
        if (!opacity && edge !== "left") continue;
        const stops = fadeStops(opacity / 100, false);
        let worst = 0;
        for (const points of samples) {
          let missed = 0;
          for (const pt of points) {
            const offset = pt[edge],
              next = stops.findIndex((k) => k[0] >= offset);
            const [a, u] = stops[Math.max(0, next - 1)]!,
              [b, v] = stops[next]!;
            const k = a === b ? u : u + ((v - u) * (offset - a)) / (b - a);
            const bg = lum(
              pt.r * (1 - k) + k * paper[0]!,
              pt.g * (1 - k) + k * paper[1]!,
              pt.b * (1 - k) + k * paper[2]!,
            );
            if (Math.max(fg, bg) / Math.min(fg, bg) < 4.5) missed++;
          }
          worst = Math.max(worst, missed);
        }
        const cost = opacity + Math.max(0, worst - 2) * 15 + (reverse ? 5 : 0) + (opacity && edge !== l.shade ? 8 : 0);
        if (cost >= best) continue;
        best = cost;
        warning = worst > 5;
        result = {
          ...slide,
          textColor,
          background,
          layers: { ...l, shade: opacity ? edge : "none", photo: { ...l.photo, opacity } },
        };
      }
    }
  }
  return { slide: result, warning };
}
