import { PNG } from "pngjs";
import { AppError } from "../../lib/AppError.js";
import { decode } from "./studio-mask.js";
import type { ReferenceImage } from "./studio-provider.js";
import type { Slide } from "./studio.js";
type Composition = NonNullable<Slide["layers"]>;

// A placed product never goes through an image model. Prepare it once per
// run. Reject white backgrounds instead of guessing which pixels to erase.
export function productCutout(image: ReferenceImage) {
  if (image.mime !== "image/png")
    throw AppError.badRequest("Place an original transparent PNG, or use the reference option.");
  const png = decode(image.bytes);
  let left = png.width,
    right = -1,
    top = png.height,
    bottom = -1,
    empty = 0,
    solid = 0;
  for (let y = 0; y < png.height; y++)
    for (let x = 0; x < png.width; x++) {
      const a = png.data[(png.width * y + x) * 4 + 3]!;
      if (a < 10) {
        empty++;
        continue;
      }
      if (a >= 220) solid++;
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = Math.max(y, bottom);
    }
  if (empty < png.width * png.height * 0.04 || solid < 128 || Math.min(right - left, bottom - top) < 16)
    throw AppError.badRequest("Use a visible product on a transparent background, or use the photo as a reference.");
  return { png, left, top, width: right - left + 1, height: bottom - top + 1 };
}

// Keep a free lane for the object across the entire photograph. The common
// renderer ends its type gradient before the edge of that lane.
export function stageProduct(layers: Composition, index: number): Composition {
  const left = index % 2 === 0;
  const x = left ? 6 : 55;
  return {
    ...layers,
    treatment: "product",
    heading: { x, y: 24, width: 39, size: Math.min(layers.heading.size, 117) },
    body: { x, y: 68, width: 39, size: 45 },
    align: "left",
    shade: left ? "left" : "right",
    strokes: [],
    photo: { zoom: 100, x: 50, y: 50, opacity: 98 },
  };
}
export function placeProduct(scene: Buffer, cutout: ReturnType<typeof productCutout>, slide: Slide) {
  const layers = slide.layers;
  if (layers?.treatment !== "product") throw AppError.conflict("The product needs a free picture frame.");
  const bg = decode(scene),
    { png, left, top, width, height } = cutout;
  // Layout in the visible 4:5 centre crop, even for a square source.
  const w = Math.min(bg.width, bg.height * 0.8),
    h = 1.25 * w;
  const scale = Math.min((w * 0.39) / width, (h * 0.65) / height);
  const dw = Math.max(1, Math.round(width * scale)),
    dh = Math.max(1, Math.round(height * scale));
  const x0 = Math.round((bg.width - w) / 2 + w * (layers.shade === "left" ? 0.745 : 0.255) - dw / 2);
  const y0 = Math.round((bg.height - h) / 2 + h * 0.815 - dh);
  // A soft contact shadow sits behind the cutout. Blend in premultiplied
  // alpha to keep semi-transparent glass and label edges clean.
  for (let y = Math.max(0, y0 + dh - Math.ceil(0.05 * h)); y < Math.min(bg.height, y0 + dh + Math.ceil(0.05 * h)); y++)
    for (let x = 0; x < bg.width; x++) {
      const d = ((x - x0 - dw / 2) / (0.42 * dw)) ** 2 + ((y - y0 - dh) / (0.017 * h)) ** 2;
      if (d > 7) continue;
      const pos = (y * bg.width + x) * 4;
      for (let k = 0; k < 3; k++) bg.data[pos + k] = Math.round(bg.data[pos + k]! * (1 - 0.27 * Math.exp(-d)));
    }
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      const sx = Math.max(0, ((x + 0.5) * width) / dw - 0.5),
        sy = Math.max(0, ((y + 0.5) * height) / dh - 0.5);
      const px = Math.floor(sx),
        py = Math.floor(sy),
        fx = sx - px,
        fy = sy - py;
      const dest = ((y0 + y) * bg.width + x0 + x) * 4;
      let alpha = 0,
        r = 0,
        g = 0,
        b = 0;
      for (let dy = 0; dy <= 1; dy++)
        for (let dx = 0; dx <= 1; dx++) {
          const src = ((top + Math.min(height - 1, py + dy)) * png.width + left + Math.min(width - 1, px + dx)) * 4;
          const weight = ((dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * png.data[src + 3]!) / 255;
          alpha += weight;
          r += png.data[src]! * weight;
          g += png.data[src + 1]! * weight;
          b += png.data[src + 2]! * weight;
        }
      bg.data[dest] = Math.round(r + bg.data[dest]! * (1 - alpha));
      bg.data[dest + 1] = Math.round(g + bg.data[dest + 1]! * (1 - alpha));
      bg.data[dest + 2] = Math.round(b + bg.data[dest + 2]! * (1 - alpha));
      bg.data[dest + 3] = 255;
    }
  return PNG.sync.write(bg);
}
