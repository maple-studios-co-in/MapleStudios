import { checkCarouselFit, contrastRatio } from "./carousel-layout.mjs";

const tokens = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const words = (s) => tokens(s).join(" ");
const filler =
  /^(?:discover the power of|unlock (?:your|the)|the ultimate guide to|everything you need to know|are you ready to|did you know|in today.s world)\b/i;
const numbers = /\b\d+(?:[.,]\d+)?\s*(?:%|percent\b|times\b|x\b)/i;

// Counts apply only to rules that can be measured locally. A clean scan
// never constitutes approval, a factual guarantee or a visual inspection.
export function reviewCarousel(slides) {
  const findings = [];
  const seenTitles = new Map(),
    seenImages = new Map();
  const fonts = new Set(),
    brands = new Set();
  const cover = slides[0];
  const checkNames = ["Copy", "Layout", "Brand", "Sequence", "Evidence"];
  const add = (index, group, reason, fix, severity = "review") =>
    findings.push({ index, group, reason, fix, severity });
  slides.forEach((s, i) => {
    const heading = s.heading.trim(),
      body = s.body.trim(),
      title = words(heading);
    const fit = checkCarouselFit(s);
    if (!fit.valid)
      add(i, "Layout", "Copy does not fit", fit.issues[0] || "Shorten the copy or use a wider text frame.", "fix");
    else if (s.layout && fit.layout && s.layout !== fit.layout)
      add(i, "Layout", "Layout changed to fit", "Check the rendered layout before export.");
    if (contrastRatio(s.textColor, s.background) < 4.5)
      add(i, "Layout", "Low type contrast", "Increase the difference between text and background colours.", "fix");
    if (!heading && !body && !s.assetId) add(i, "Copy", "Empty slide", "Add an image or a line of copy.", "fix");
    if (!i && filler.test(heading))
      add(i, "Copy", "Generic opening", "Start with a concrete detail, conflict or question from the brief.");
    if (title && seenTitles.has(title))
      add(
        i,
        "Sequence",
        "Same heading as slide " + (seenTitles.get(title) + 1),
        "Give this slide its own point or combine the two.",
      );
    if (title) seenTitles.set(title, i);
    if (body && heading) {
      const a = tokens(heading),
        b = tokens(body);
      if (a.length >= 2 && (words(body) === title || words(body).startsWith(title + " ")))
        add(i, "Copy", "The body repeats the headline", "Use the body for a consequence or a precise next step.");
      else if (i === slides.length - 1 && a.length && b[0]?.length >= 4 && a.slice(-2).includes(b[0]))
        add(
          i,
          "Copy",
          "Closing action is repeated",
          "Keep the action in one line and make the other line explain when or why.",
        );
    }
    if (tokens(body).length > 34)
      add(i, "Copy", "Dense body copy", "Keep one idea here. Move the supporting detail into the caption.");
    if (
      i &&
      i === slides.length - 1 &&
      title &&
      title !== words(cover.heading) &&
      words(body) &&
      words(body) === words(cover.body)
    )
      add(i, "Sequence", "Close repeats the opening", "End with the outcome of the opening action.");
    if (numbers.test(heading + " " + body) && !s.sourceIds?.length)
      add(i, "Evidence", "Figure has no linked source", "Check this number against the brief or remove the claim.");
    if (s.assetId) {
      if (seenImages.has(s.assetId))
        add(
          i,
          "Sequence",
          "Image reused from slide " + (seenImages.get(s.assetId) + 1),
          "Check whether a different crop or detail would advance the story.",
        );
      seenImages.set(s.assetId, i);
    }
    if (s.brand?.trim()) {
      brands.add(words(s.brand));
      if (brands.size > 1 && words(s.brand) !== brands.values().next().value)
        add(i, "Brand", "Brand name changes", "Check this slide against the project brand.");
    }
    if (s.font && !fonts.has(s.font)) {
      fonts.add(s.font);
      if (fonts.size > 2) add(i, "Brand", "Third typeface introduced", "Reuse a typeface from the opening slides.");
    }
    if (
      i >= 2 &&
      s.layout &&
      !s.layers &&
      slides[i - 1].layout === s.layout &&
      slides[i - 2].layout === s.layout &&
      !slides[i - 1].layers &&
      !slides[i - 2].layers &&
      (i === 2 || slides[i - 3].layout !== s.layout)
    )
      add(i, "Sequence", "Three identical layouts", "Consider a change of scale, framing or slide type.");
  });
  const groups = checkNames.map((name) => ({ name, count: findings.filter((f) => f.group === name).length }));
  return { findings, groups, clear: slides.length ? groups.filter((g) => !g.count).length : 0 };
}
