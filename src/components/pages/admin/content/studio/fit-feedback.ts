/**
 * Turns the renderer's own fit checks into feedback a person can act on while typing.
 * Pure: the checks are passed in, so this never drifts from `shared/carousel-layout.mjs`.
 */
export type FitSlide = { heading: string; body: string; assetId?: string; layout?: string; background: string; textColor: string; spec?: string; button?: string };
export type FitChecks = {
  checkCarouselFit: (slide: { heading: string; body: string; assetId?: string; layout?: never }) => { layout: string | undefined; valid: boolean; issues: string[] };
  contrastRatio: (a: string, b: string) => number;
  /** True for a layout that sets its heading as one unbroken line (the closing keyword's pill), where the shared module says so. */
  oneLineHeading?: (layout: string | undefined) => boolean;
};
export type FitField = "heading" | "body" | "colors" | "spec" | "button" | "footer" | "other";
export type FitNote = { field: FitField; level: "error" | "warning" | "info"; message: string; why: string };
export type FitReport = {
  /** False when the renderer will refuse to draw or export this slide. */
  ok: boolean;
  /** The layout the slide is actually drawn with, which differs from the chosen one when copy was moved. */
  drawnLayout: string | undefined;
  moved: boolean;
  notes: FitNote[];
  counts: Record<"heading" | "body", { length: number; advised: number; limit: number }>;
};

/** House limits the generator writes to; the form itself allows more. */
export const advisedLength = { heading: 60, body: 180 } as const;
export const fieldLimit = { heading: 160, body: 800 } as const;
export const minimumContrast = 4.5;
const hex = /^#[0-9a-f]{6}$/i;
const label = { heading: "Heading", body: "Body" } as const;
const minimumSize = { heading: 36, body: 24 } as const;
const layoutName = (layout: string | undefined) => (layout ? layout[0].toUpperCase() + layout.slice(1) : "Classic");
const count = (value: string) => Array.from(value).length;

export function fitFeedback(slide: FitSlide, checks: FitChecks): FitReport {
  const check = (value: FitSlide) => checks.checkCarouselFit(value as never);
  const result = check(slide);
  const notes: FitNote[] = [];
  const styled = !!slide.layout;
  const moved = styled && result.valid && result.layout !== slide.layout;
  let ok = true;

  // A layout that draws a spec line or button is not moved to Editorial, which has no place for them.
  const held = styled && !result.valid && result.layout === slide.layout && slide.layout !== "editorial" && !!(slide.spec || slide.button);
  for (const field of ["heading", "body"] as const) {
    const issue = result.issues.find((entry) => entry.toLowerCase().startsWith(field));
    if (issue && styled) {
      ok = false;
      notes.push({
        field, level: "error", message: `${label[field]} does not fit.`,
        why: held
          ? `It is too long for the ${layoutName(slide.layout)} layout, and the slide cannot move to Editorial because that layout has no spec line or button. Shorten it, or remove the spec line and button; the slide cannot be exported until it fits.`
          : `Even in the roomier Editorial layout it needs more lines than its box holds at the smallest readable size (${minimumSize[field]}px). Shorten it; the slide cannot be exported until it fits.`,
      });
    } else if (issue) {
      notes.push({
        field, level: "warning", message: `${label[field]} may not fit.`,
        why: `It is long for the Classic layout's ${field} box. The canvas shows the exact result; shorten it or choose a layout if the canvas reports that it does not fit.`,
      });
    } else if (moved) {
      // Find which field forced the move by checking each one alone in the chosen layout.
      const alone = check({ ...slide, heading: field === "heading" ? slide.heading : "", body: field === "body" ? slide.body : "" });
      // A keyword is one line and is never broken, so "too long" there means something much shorter than anywhere else.
      if (alone.layout !== slide.layout && field === "heading" && checks.oneLineHeading?.(slide.layout)) notes.push({
        field, level: "warning", message: "The keyword has to fit on one line.",
        why: `The ${layoutName(slide.layout)} layout sets the heading as a single keyword, a word or two (about nine characters), and never breaks it. This heading is longer, so the slide is drawn with the ${layoutName(result.layout)} layout instead. Shorten the heading to a word or two to keep ${layoutName(slide.layout)}.`,
      });
      else if (alone.layout !== slide.layout) notes.push({
        field, level: "warning", message: `${label[field]} is too long for the ${layoutName(slide.layout)} layout.`,
        why: `It does not fit that layout's ${field} box at a readable size, so this slide is drawn with the ${layoutName(result.layout)} layout instead. Shorten the ${field} to keep ${layoutName(slide.layout)}.`,
      });
    }
    const length = count(slide[field]);
    if (!issue && length > advisedLength[field]) notes.push({
      field, level: "info", message: `${label[field]} is ${length} characters.`,
      why: `${label[field]}s read best under ${advisedLength[field]} characters on a phone.`,
    });
  }
  // Anything else the renderer's check reports (a spec line, a button label, a footer) is passed on as it is worded.
  for (const issue of result.issues) {
    const start = issue.toLowerCase();
    if (start.startsWith("heading") || start.startsWith("body")) continue;
    const field: FitField = start.startsWith("spec") ? "spec" : start.startsWith("button") ? "button" : start.startsWith("footer") ? "footer" : "other";
    if (styled) ok = false;
    notes.push({ field, level: styled ? "error" : "warning", message: issue, why: styled ? "Shorten it; the slide cannot be exported until it fits." : "The canvas shows the exact result." });
  }
  if (moved && !notes.some((note) => note.level === "warning")) notes.push({
    field: "body", level: "warning", message: `The copy is too long for the ${layoutName(slide.layout)} layout.`,
    why: `Together the heading and body do not fit, so this slide is drawn with the ${layoutName(result.layout)} layout instead.`,
  });

  if (hex.test(slide.background) && hex.test(slide.textColor)) {
    const ratio = checks.contrastRatio(slide.background, slide.textColor);
    if (ratio < minimumContrast) {
      if (styled) ok = false;
      notes.push({
        field: "colors", level: styled ? "error" : "warning", message: "Text needs stronger contrast.",
        why: `The text and background have a contrast ratio of ${ratio.toFixed(1)}; ${minimumContrast} is needed to stay readable.${styled ? " Choose a darker text colour or a lighter background before exporting." : ""}`,
      });
    }
  }
  return {
    ok, drawnLayout: styled ? result.layout : undefined, moved, notes,
    counts: {
      heading: { length: slide.heading.length, advised: advisedLength.heading, limit: fieldLimit.heading },
      body: { length: slide.body.length, advised: advisedLength.body, limit: fieldLimit.body },
    },
  };
}

export const notesFor = (report: FitReport, field: FitField) => report.notes.filter((note) => note.field === field);
/** The most serious level among a field's notes, for colouring its control. */
export function fieldLevel(report: FitReport, field: FitField): FitNote["level"] | null {
  const levels = notesFor(report, field).map((note) => note.level);
  return levels.includes("error") ? "error" : levels.includes("warning") ? "warning" : levels.includes("info") ? "info" : null;
}
