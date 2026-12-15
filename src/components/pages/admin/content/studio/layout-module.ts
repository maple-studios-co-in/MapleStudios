import * as layoutModule from "../../../../../../shared/carousel-layout.mjs";
import type { Box } from "./canvas-geometry";

type CollageSource = { slide: number; assetId: string };
type CollageState = { mode: "collage" | "single" | "plain"; sources: CollageSource[]; note: string };
type DeckSlide = { layout?: string; assetId?: string; type?: string };
const collage = layoutModule as unknown as {
  carouselLayouts?: { id?: string; placement?: string }[];
  collageSources?: (slides: readonly DeckSlide[], index: number) => CollageSource[];
  collageState?: (slides: readonly DeckSlide[], index: number) => CollageState;
};
/** True for a layout the shared module says is made of the deck's other pictures. */
export const isCollageLayout = (layout: string | undefined) =>
  !!layout && Array.isArray(collage.carouselLayouts) && collage.carouselLayouts.find((entry) => entry?.id === layout)?.placement === "collage";
/**
 * What a slide's drawing depends on beyond the slide itself: for a collage cover, which pictures of the
 * deck it shows and in what order, and for a rich slide the one behind its colour. Empty for every other slide, so nothing else is redrawn for it.
 */
export function collageKey(layout: string | undefined, slides: readonly DeckSlide[] | undefined, index: number) {
  const slide = slides?.[index];
  // A rich slide without a picture shows one of the deck's faintly behind its colour, so it follows that picture too.
  if (slides && slide && !isCollageLayout(layout)) { try { const behind = layoutModule.richBackdrop(slide as never, slides as never, index); return behind ? `${behind.slide}:${behind.assetId}` : ""; } catch { return ""; } }
  if (!slides || !isCollageLayout(layout) || typeof collage.collageSources !== "function") return "";
  try { return collage.collageSources(slides, index).map((source) => `${source.slide}:${source.assetId}`).join(","); } catch { return ""; }
}
/** How a collage cover is being drawn for this deck, with the shared module's own sentence about it. Null for any other layout. */
export function collageInfo(layout: string | undefined, slides: readonly DeckSlide[], index: number): CollageState | null {
  if (!isCollageLayout(layout) || typeof collage.collageState !== "function") return null;
  try { return collage.collageState(slides, index); } catch { return null; }
}
/** The deck as someone who may not download media sees it: every slide without its picture, so a cover falls back to plain type. */
export const withoutMedia = <T extends { assetId?: string }>(slides: readonly T[]): T[] => slides.map((slide) => (slide.assetId ? { ...slide, assetId: undefined } : slide));

type FooterGeometry = (layout: string | undefined, hasMedia?: boolean) => { text?: Box } | null | undefined;
type Geometry = (layout: string | undefined, hasMedia: boolean) => { poster?: { brand?: string } } | null | undefined;
const shared = layoutModule as unknown as { footerGeometry?: FooterGeometry; layoutGeometry?: Geometry };

/**
 * Where the shared module says a layout's footer text goes: its box, `null` when the layout draws no
 * footer, or `undefined` when the module does not say (today's module), in which case the renderer's
 * long-standing position applies. Some layouts have a footer only when the slide carries an image.
 */
export function footerTextBox(layout: string | undefined, hasMedia = false): Box | null | undefined {
  if (typeof shared.footerGeometry !== "function") return undefined;
  try {
    return shared.footerGeometry(layout, hasMedia)?.text ?? null;
  } catch {
    return undefined;
  }
}

/**
 * What a slide's footer text is used for: the footer line, a brand line the layout draws in its place
 * (on every slide, or only when the slide is first), or nothing. Read from the shared module's geometry.
 */
export function footerUse(layout: string | undefined, hasMedia: boolean, index: number): "footer" | "brand" | "none" {
  if (footerTextBox(layout, hasMedia) !== null) return "footer";
  try {
    const brand = shared.layoutGeometry?.(layout, hasMedia)?.poster?.brand;
    return brand === "always" || (brand === "first" && index === 0) ? "brand" : "none";
  } catch {
    return "none";
  }
}
