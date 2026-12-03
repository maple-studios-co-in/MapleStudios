/** Portable geometry and conservative copy validation used before completion and by canvas. */
const box = (x, y, width, height, size = 0) => ({ x, y, width, height, size });
export function layoutGeometry(layout, hasMedia) {
  if (!layout) return {
    heading: box(72, hasMedia ? 80 : 200, 936, hasMedia ? 260 : 400, 72),
    body: box(72, hasMedia ? 990 : 690, 936, hasMedia ? 285 : 500, 38),
    ...(hasMedia ? { media: box(72, 380, 936, 570) } : {}),
  };
  if (hasMedia && layout === "split") return {
    heading: box(72, 230, 440, 350, 66), body: box(72, 630, 440, 570, 36), media: box(560, 230, 448, 880),
  };
  if (hasMedia) return {
    heading: box(72, 185, 936, 230, 76), body: box(72, 900, 936, 300, 36), media: box(72, 445, 936, 410),
  };
  switch (layout) {
    case "cover": return { heading: box(72, 290, 936, 440, 100), body: box(72, 860, 800, 340, 40) };
    case "quote": return { heading: box(120, 300, 840, 460, 84), body: box(120, 850, 840, 350, 38) };
    case "steps": return { heading: box(72, 200, 936, 280, 76), body: box(120, 570, 840, 570, 42) };
    case "closing": return { heading: box(100, 360, 880, 400, 90), body: box(100, 850, 880, 350, 40) };
    default: return { heading: box(72, 230, 936, 330, 82), body: box(72, 670, 880, 480, 42) };
  }
}
function fits(value, bounds, minimum) {
  // 1.2em per Unicode code point is deliberately wider than common Latin/CJK fonts.
  const capacity = Math.max(1, Math.floor(bounds.width / (minimum * 1.2)));
  let count = 0;
  for (const paragraph of value.split("\n")) {
    let line = 0;
    count++;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const length = Array.from(word).length;
      if (length > capacity) {
        if (line) { count++; line = 0; }
        count += Math.ceil(length / capacity) - 1;
        line = ((length - 1) % capacity) + 1;
      } else if (line && line + 1 + length > capacity) { count++; line = length; }
      else line += (line ? 1 : 0) + length;
    }
  }
  return count * minimum * 1.25 <= bounds.height;
}
export function checkCarouselFit(slide) {
  const inspect = layout => {
    const plan = layoutGeometry(layout, !!slide.assetId);
    return [!fits(slide.heading, plan.heading, 36) && "Heading exceeds readable space.", !fits(slide.body, plan.body, 24) && "Body exceeds readable space."].filter(Boolean);
  };
  let layout = slide.layout;
  let issues = inspect(layout);
  if (issues.length && layout && layout !== "editorial") { layout = "editorial"; issues = inspect(layout); }
  return { layout, valid: issues.length === 0, issues };
}

export function contrastRatio(a, b) {
  const luminance = (hex) => {
    const values = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  };
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
