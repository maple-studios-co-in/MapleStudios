import * as layoutModule from "../../../../../../shared/carousel-layout.mjs";
import type { Box } from "./canvas-geometry";

type FooterGeometry = (layout: string | undefined) => { text?: Box } | null | undefined;

/**
 * Where the shared module says a layout's footer text goes: its box, `null` when the layout draws no
 * footer, or `undefined` when the module does not say (today's module), in which case the renderer's
 * long-standing position applies.
 */
export function footerTextBox(layout: string | undefined): Box | null | undefined {
  const footerGeometry = (layoutModule as unknown as { footerGeometry?: FooterGeometry }).footerGeometry;
  if (typeof footerGeometry !== "function") return undefined;
  try {
    return footerGeometry(layout)?.text ?? null;
  } catch {
    return undefined;
  }
}
