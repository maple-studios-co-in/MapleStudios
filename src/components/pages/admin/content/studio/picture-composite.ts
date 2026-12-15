import { composition } from "../carousel-renderer";
import { fitInside, placement, samplePalette, type Adjustments } from "./picture-tools";
import type { MediaLoader, Slide } from "./types";
import type { Asset } from "../api";

export async function decodePicture(file: Blob) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024)
    throw Error("Choose a PNG, JPEG or WebP up to 12 MB.");
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 32000000) throw Error();
    return image;
  } catch { throw Error("Choose a readable picture up to 32 megapixels."); }
  finally { URL.revokeObjectURL(url); }
}

function surface(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = width;
  node.height = height;
  const ctx = node.getContext("2d");
  if (!ctx) throw Error("Picture preview unavailable. Try a different browser.");
  return ctx;
}

export function colours(image: HTMLImageElement) {
  const ctx = surface(48, 48);
  ctx.drawImage(image, 0, 0, 48, 48);
  return samplePalette(ctx.getImageData(0, 0, 48, 48).data);
}

// Work on the underlying picture only. The existing slide renderer still owns
// typography, layout and export. Preview and upload use the same composition.
export async function composite(slide: Slide, asset: Asset | undefined, load: MediaLoader,
  mode: "edit" | "add" | "mockup", input: HTMLImageElement | undefined, settings: Adjustments) {
  const media = composition(slide.layout, true).media;
  const width = 1080, height = media ? Math.round(width * media.height / media.width) : 1350;
  const ctx = surface(width, height);
  const { frame, light, colour, contrast } = settings;
  ctx.fillStyle = slide.background;
  ctx.fillRect(0, 0, width, height);
  if (slide.assetId) {
    const bg = asset && await load(asset);
    if (!(bg instanceof HTMLImageElement)) throw Error("Couldn’t load a picture. Choose another slide or reload.");
    const w = bg.naturalWidth, h = bg.naturalHeight;
    const factor = Math.max(width / w, height / h);
    ctx.drawImage(bg, (width - w * factor) / 2, (height - h * factor) / 2, w * factor, h * factor);
  }
  if (mode === "edit") {
    const pixels = ctx.getImageData(0, 0, width, height), data = pixels.data;
    for (let i = 0; i < data.length; i += 4) {
      const grey = .213 * data[i] + .715 * data[i+1] + .072 * data[i+2];
      for (let k = i; k < i+3; k++) data[k] = ((grey + (data[k] - grey) * colour / 100 - 128) * contrast / 100 + 128) * light / 100;
    }
    ctx.putImageData(pixels, 0, 0);
  } else {
    if (!input) throw Error("Choose an image first.");
    const ratio = input.naturalWidth / input.naturalHeight;
    const device = mode === "mockup";
    const laptop = frame === "Laptop";
    const { x, y, w, h } = placement(slide.layout, settings, device ? laptop ? 1.6 : frame === "Tablet" ? .75 : .48 : ratio, width, height);
    if (device) {
      const radius = Math.min(w, h) * (laptop ? .04 : .12);
      ctx.fillStyle = "#101116";
      ctx.shadowColor = "#0006"; ctx.shadowBlur = 25; ctx.shadowOffsetY = 14;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#858891"; ctx.lineWidth = 3; ctx.stroke();
      if (laptop) {
        ctx.fillStyle = "#bfc3ca";
        ctx.beginPath(); ctx.roundRect(x, y + h * .97, w, h * .03, 6); ctx.fill();
      }
      const inset = Math.min(w, h) * .044;
      ctx.beginPath(); ctx.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, radius * .7); ctx.clip();
      const screen = fitInside(w - 2 * inset, h - 2 * inset, ratio, 100, 50, 50);
      ctx.drawImage(input, x + inset + screen.x, y + inset + screen.y, screen.w, screen.h);
    } else ctx.drawImage(input, x, y, w, h);
  }
  const blob = await new Promise<Blob>((resolve, reject) => ctx.canvas.toBlob(b => b ? resolve(b) : reject(Error("Couldn’t prepare the picture.")), "image/png"));
  return new File([blob], "picture.png", { type: blob.type });
}
