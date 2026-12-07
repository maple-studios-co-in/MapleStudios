/** Zoom and click-to-edit geometry for the canvas. Pure. Slide space is 1080 × 1350. */
export const slideWidth = 1080;
export const slideHeight = 1350;
export const zoomSteps = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5];
export type Box = { x: number; y: number; width: number; height: number; size?: number };
export type EditField = "heading" | "body" | "footer" | "spec" | "button";
/**
 * An area of the slide that can be edited in place. `drawn` is set when the area was found in a
 * composed layout's draw list: the text is then where the layout put it, in the type it was drawn in.
 */
export type EditRegion = Required<Box> & { field: EditField; drawn?: { weight: number; family: string; align: "left" | "right" | "center"; lineHeight: number; color: string } };

/** The largest zoom at which the whole slide is visible inside the stage, never above 100%. */
export function fitZoom(stage: { width: number; height: number }, padding = 48): number {
  const zoom = Math.min((stage.width - padding) / slideWidth, (stage.height - padding) / slideHeight);
  return Number.isFinite(zoom) ? Math.min(1, Math.max(0.1, zoom)) : 0.25;
}

export function stepZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return zoomSteps.find((step) => step > current + 0.005) ?? zoomSteps[zoomSteps.length - 1];
  return [...zoomSteps].reverse().find((step) => step < current - 0.005) ?? zoomSteps[0];
}
export const zoomLabel = (zoom: number) => `${Math.round(zoom * 100)}%`;

/**
 * The footer line the renderer draws on styled slides. The renderer does not export this box,
 * so it is repeated here; see docs/platform/carousel-editor-notes.md.
 */
export const footerBox: Required<Box> = { x: 72, y: 1262, width: 790, height: 58, size: 24 };

const fixedKeys = ["heading", "body", "media"];
/**
 * True when the geometry is just fixed boxes. A layout whose geometry carries anything more (a flow,
 * a list, columns) positions its copy from the copy's own height, so its boxes are limits, not places.
 */
export const hasFixedText = (plan: object | null | undefined) => !!plan && Object.keys(plan).every((key) => fixedKeys.includes(key));

/**
 * The areas of the slide that can be clicked to edit, in slide space, top to bottom. The heading and
 * body are offered only where the layout draws them in fixed boxes. `footerText` is the footer's text
 * box when the shared module gives one, `null` when it says the layout draws no footer, and left out
 * when the module does not say, in which case the renderer's long-standing position is used.
 */
export function editRegions(plan: { heading?: Box; body?: Box } | null | undefined, styled: boolean, footerText?: Box | null): EditRegion[] {
  const regions: EditRegion[] = [];
  if (hasFixedText(plan)) for (const field of ["heading", "body"] as const) {
    const box = plan?.[field];
    if (box && box.width > 0 && box.height > 0) regions.push({ field, x: box.x, y: box.y, width: box.width, height: box.height, size: box.size ?? 0 });
  }
  if (styled && footerText !== null) regions.push(footerText && footerText.width > 0
    ? { field: "footer", x: footerText.x, y: footerText.y - 8, width: footerText.width, height: footerBox.height, size: footerText.size ?? footerBox.size }
    : { field: "footer", ...footerBox });
  return regions;
}

/** CSS percentages, so an overlay tracks the canvas at any zoom without measuring it. */
export function regionStyle(region: Box) {
  const percent = (value: number, of: number) => `${(value / of) * 100}%`;
  return { left: percent(region.x, slideWidth), top: percent(region.y, slideHeight), width: percent(region.width, slideWidth), height: percent(region.height, slideHeight) };
}

/** Which region a click in slide space lands in, preferring the smallest when they overlap. */
export function regionAt(regions: EditRegion[], x: number, y: number): EditRegion | null {
  const hits = regions.filter((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height);
  return hits.sort((a, b) => a.width * a.height - b.width * b.height)[0] ?? null;
}
