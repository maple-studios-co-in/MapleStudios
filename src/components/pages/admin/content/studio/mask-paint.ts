export type Tool = "brush" | "erase" | "box";
export type Point = { x: number; y: number };
export type Stroke = { tool: Tool; size: number; points: Point[] };
export type MaskHistory = { strokes: Stroke[]; cursor: number };
export const emptyMask: MaskHistory = { strokes: [], cursor: 0 };

export function addStroke(history: MaskHistory, stroke: Stroke): MaskHistory {
  const strokes = [...history.strokes.slice(0, history.cursor), stroke];
  return { strokes, cursor: strokes.length };
}

export function pixel(value: number, length: number) {
  return Math.max(0, Math.min(length - 1, Math.floor(value)));
}

// Native image pixels, even when the canvas is zoomed or displayed at phone size.
// Hard edges keep the highlighted pixels identical to the alpha cutout.
export function paint(mask: Uint8Array, width: number, height: number, stroke: Stroke) {
  const { points, tool, size } = stroke;
  const first = points[0], last = points[points.length - 1];
  if (!first || !last) return;
  if (tool === "box") {
    const left = Math.min(first.x, last.x), right = Math.max(first.x, last.x);
    for (let y = Math.min(first.y, last.y); y <= Math.max(first.y, last.y); y++)
      mask.fill(1, y * width + left, y * width + right + 1);
    return;
  }
  const radius = (size - 1) / 2, value = tool === "brush" ? 1 : 0;
  function stamp(x: number, y: number) {
    const cx = x + (size % 2 ? 0 : .5), cy = y + (size % 2 ? 0 : .5);
    for (let row = Math.max(0, Math.ceil(cy - radius)); row <= Math.min(height - 1, cy + radius); row++) {
      const extent = Math.sqrt(size * size / 4 - (row - cy) ** 2);
      mask.fill(value, row * width + Math.max(0, Math.ceil(cx - extent)), row * width + Math.min(width, Math.floor(cx + extent) + 1));
    }
  }
  stamp(first.x, first.y);
  for (let n = 1; n < points.length; n++) {
    const a = points[n - 1], b = points[n], dx = b.x - a.x, dy = b.y - a.y;
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, size / 12));
    for (let i = 1; i <= steps; i++) stamp(Math.round(a.x + dx * i / steps), Math.round(a.y + dy * i / steps));
  }
}

export function raster(width: number, height: number, history: MaskHistory) {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < history.cursor; i++) paint(mask, width, height, history.strokes[i]);
  return mask;
}

export function alphaMask(mask: Uint8Array, rgba: Uint8ClampedArray) {
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    rgba[4 * i + 3] = mask[i] ? 0 : 255;
    count += mask[i];
  }
  return count;
}
