import * as layoutModule from "../../../../../../shared/carousel-layout.mjs";
import type { Box } from "./canvas-geometry";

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
