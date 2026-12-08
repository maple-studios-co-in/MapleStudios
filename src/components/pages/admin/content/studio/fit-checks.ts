import * as layoutModule from "../../../../../../shared/carousel-layout.mjs";
import { fitFeedback, type FitChecks, type FitReport } from "./fit-feedback";
import type { Slide } from "./types";

/** The shared module's own checks, as the editor's fit feedback reads them. */
export const fitChecks: FitChecks = {
  checkCarouselFit: layoutModule.checkCarouselFit, contrastRatio: layoutModule.contrastRatio,
  // The closing keyword's pill, as the shared module's geometry marks it.
  oneLineHeading: (layout: string | undefined) => { try { return !!(layoutModule.layoutGeometry(layout as never, true) as { pill?: unknown }).pill; } catch { return false; } },
} as FitChecks;

export const reportFor = (slide: Slide): FitReport => fitFeedback(slide, fitChecks);
/** The renderer's own answer: whether a slide's copy fits a layout as that layout, without falling back to another. */
export function fitsLayout(slide: Slide, layout: string): boolean {
  const fit = fitFeedback({ ...slide, layout } as Slide, fitChecks);
  return fit.ok && !fit.moved;
}
