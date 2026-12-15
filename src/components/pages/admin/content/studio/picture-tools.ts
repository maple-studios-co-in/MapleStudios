import type { Slide } from "./types";

export type PictureScope = "one" | "some" | "all";
export type PictureMode = "generate" | "edit" | "add" | "reference" | "mockup";
export type PicturePatch = Pick<Slide, "id"> & ({ visualPrompt: string } | { assetId: string });

export function pictureTargets(slides: Slide[], scope: PictureScope, active: string, selected: string[], unavailable: Set<string>, needsPicture: boolean) {
  return slides.filter(s => !s.locked && s.type === "image" && !unavailable.has(s.id) && (!needsPicture || !!s.assetId)
    && (scope === "one" ? active === s.id : scope === "all" || selected.includes(s.id)));
}

// A single undo restores the entire selection. Reject stale or partial plans rather than
// attaching files by position after a reload, protection change or failed upload.
export function patchPictures(slides: Slide[], patches: PicturePatch[]) {
  const changes = new Map(patches.map(p => [p.id, p]));
  if (!changes.size || changes.size !== patches.length ||
    patches.some(p => ("visualPrompt" in p ? p.visualPrompt.length > 3000 : !p.assetId) ||
      !slides.some(s => s.id === p.id && !s.locked && s.type === "image"))) return null;
  return slides.map(s => changes.has(s.id) ? { ...s, ...changes.get(s.id) } : s);
}

export function picturePrompt(slide: Slide, mode: PictureMode, text: string, palette: string[], single: boolean) {
  if (mode === "generate" && single) return text;
  // Edits receive the original pixels. Previous prompts may contain unrelated changes.
  if (slide.assetId && (mode === "edit" || mode === "add")) return mode === "add" ? "Add this element: " + text.trim() : text.trim();
  const base = slide.visualPrompt.trim() || [slide.heading, slide.body].filter(Boolean).join(". ");
  const cue = mode === "reference" ? ["Use this colour palette: " + palette.join(", "), text.trim()].filter(Boolean).join(". ")
    : mode === "add" ? "Include this element: " + text.trim()
    : text.trim();
  return [base, cue].filter(Boolean).join("\n");
}

// Quantise a small sample to show the dominant colours of the first reference.
export function samplePalette(data: Uint8ClampedArray) {
  const bins = new Map<number, number[]>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = (data[i] >> 5) * 64 + (data[i + 1] >> 5) * 8 + (data[i + 2] >> 5);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    for (let j = 0; j < 3; j++) bin[j] += data[i + j];
    bin[3]++;
    bins.set(key, bin);
  }
  return [...bins.values()].sort((a,b) => b[3] - a[3]).slice(0, 5)
    .map(bin => "#" + bin.slice(0,3).map(sum => Math.round(sum / bin[3]).toString(16).padStart(2,"0")).join(""));
}

export type Frame = "Phone" | "Tablet" | "Laptop";
export type Adjustments = {
  auto: boolean; light: number; contrast: number; colour: number; x: number; y: number; scale: number; frame: Frame;
};
export const initialAdjustments: Adjustments = { auto: true, light: 100, contrast: 100, colour: 100, x: 50, y: 50, scale: 76, frame: "Phone" };

export function fitInside(width: number, height: number, ratio: number, scale: number, x: number, y: number) {
  const w = Math.min(width, height * ratio) * scale / 100, h = w / ratio;
  return { x: (width - w) * x / 100, y: (height - h) * y / 100, w, h };
}

// Position each overlay in the open part of its own slide until manually moved.
export function placement(layout: Slide["layout"], settings: Adjustments, ratio: number, width: number, height: number) {
  if (!settings.auto) return fitInside(width, height, ratio, settings.scale, settings.x, settings.y);
  const side = layout?.endsWith("-left") || layout?.endsWith("-right");
  const band = layout === "panel-bottom" || layout === "band-top";
  const areaWidth = width * (side ? .48 : 1), areaHeight = height * (band ? .50 : 1);
  const box = fitInside(areaWidth, areaHeight, ratio, settings.scale, 50, 50);
  return { ...box, x: box.x + (layout?.endsWith("-left") ? width - areaWidth : 0),
    y: box.y + (layout === "band-top" ? height - areaHeight : 0) };
}
