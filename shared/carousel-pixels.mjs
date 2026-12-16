// A mask is rendered at the same scale as the background. Only pixels inside
// actual headline/body glyphs count. Keep chrome and decorative lines out.
const linear = Array.from({ length: 256 }, (_, n) => (n <= 10 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4));
function light(r, g, b) {
  return 0.2126 * linear[r] + 0.7152 * linear[g] + 0.0722 * linear[b];
}
export function inkStats(background, mask, width, ink) {
  const pen = light(
    ...ink
      .slice(1)
      .match(/../g)
      .map((v) => parseInt(v, 16)),
  );
  const lum = (i) => light(background[i], background[i + 1], background[i + 2]);
  let count = 0,
    weak = 0,
    detail = 0;
  for (let i = 0; i < mask.length; i += 4) {
    if (mask[i + 3] < 128) continue;
    const paper = lum(i);
    if ((Math.max(pen, paper) + 0.05) / (Math.min(pen, paper) + 0.05) < 4.5) weak++;
    if (i >= width * 4 && i % (width * 4) > 0)
      detail += Math.abs(paper - lum(i - 4)) + Math.abs(paper - lum(i - width * 4));
    count++;
  }
  return count ? { samples: count, weak, texture: detail / count } : null;
}
export function coverage(stats) {
  const count = stats.reduce((s, c) => s + c.samples, 0);
  return count ? 100 * (1 - stats.reduce((s, c) => s + c.weak, 0) / count) : null;
}

// Compare small source thumbnails, excluding transparent pixels. The red-blue
// difference describes the palette in the frame, not the physical light source.
export function photoTone(rgba) {
  let count = 0,
    bright = 0,
    redBlue = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 192) continue;
    count++;
    bright += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
    redBlue += rgba[i] - rgba[i + 2];
  }
  if (!count) return;
  return { brightness: Math.round(bright / (count * 2.55)), warmth: Math.round(redBlue / (count * 2.55)) };
}
export function averageTone(tones) {
  if (!tones.length) return;
  const mean = (key) => Math.round(tones.reduce((sum, t) => sum + t[key], 0) / tones.length);
  return { brightness: mean("brightness"), warmth: mean("warmth") };
}
export function toneDifference(current, reference) {
  const light = current.brightness - reference.brightness,
    temp = current.warmth - reference.warmth;
  return [
    Math.abs(light) >= 18 ? (light < 0 ? "darker" : "brighter") : "",
    Math.abs(temp) >= 12 ? (temp < 0 ? "cooler" : "warmer") : "",
  ]
    .filter(Boolean)
    .join(" and ");
}
