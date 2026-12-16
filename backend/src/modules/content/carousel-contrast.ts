import type { Slide } from "./studio.js";
import type { DeckText } from "./carousel-deck-pdf.js";
import { decode } from "./studio-mask.js";
import { fadeStops } from "../../../../shared/carousel-layers.mjs";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const linear = Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const lum = (r: number, g: number, b: number) =>
  0.2126 * linear[Math.round(r)]! + 0.7152 * linear[Math.round(g)]! + 0.0722 * linear[Math.round(b)]! + 0.05;
const directions = ["left", "top", "right", "bottom"] as const;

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
