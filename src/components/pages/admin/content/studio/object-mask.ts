import type { Point } from "./mask-paint";

// A point prediction can include unrelated, similar objects. Keep only pixels
// reachable from the click, without filling genuine holes (e.g. a cup handle).
export function connectedObject(scores: Float32Array, width: number, height: number, point: Point) {
  const seed = point.y * width + point.x;
  if (scores.length !== width * height || !(scores[seed] >= .5)) return null;
  const mask = new Uint8Array(scores.length);
  const queue = new Uint32Array(scores.length);
  let count = 0;
  function add(i: number) {
    if (scores[i] >= .5 && !mask[i]) {
      mask[i] = 1;
      queue[count++] = i;
    }
  }
  add(seed);
  for (let head = 0; head < count; head++) {
    const i = queue[head], x = i % width;
    if (x > 0) add(i - 1);
    if (x + 1 < width) add(i + 1);
    add(i - width);
    add(i + width);
  }
  if (count === mask.length) return null;
  return { mask, count };
}

type Prediction = NonNullable<ReturnType<typeof connectedObject>>;

// A click near an edge may omit the middle of a multi-colour subject. Accept
// another pass there only if it independently finds almost the same object.
export function completeObject(first: Prediction, second: Prediction | null) {
  if (!second || second.count <= first.count || second.count > first.count * 1.35) return first.mask;
  let shared = 0;
  for (let i = 0; i < first.mask.length; i++) shared += first.mask[i] & second.mask[i];
  if (shared < first.count * .9) return first.mask;
  for (let i = 0; i < first.mask.length; i++) first.mask[i] |= second.mask[i];
  return first.mask;
}

// Probe the largest enclosed gap rather than the bounding-box centre, which
// often already belongs to the object. Tiny holes and open backgrounds don't
// warrant a second inference. The probe itself is always inside the gap.
export function interiorPoint({ mask, count }: Prediction, width: number, height: number): Point | null {
  const seen = mask.slice();
  const queue = new Uint32Array(mask.length);
  let best = Math.max(4, count * .01), point = null;
  for (let i = 0; i < mask.length; i++) {
    if (seen[i]) continue;
    let n = 0, border = false, sumX = 0, sumY = 0;
    function add(j: number) {
      if (seen[j] === 0) {
        seen[j] = 1;
        queue[n++] = j;
      }
    }
    add(i);
    for (let j = 0; j < n; j++) {
      const k = queue[j], x = k % width, y = Math.floor(k / width);
      sumX += x;
      sumY += y;
      if (!x || !y || x === width-1 || y === height-1) border = true;
      if (x > 0) add(k-1);
      if (x + 1 < width) add(k+1);
      add(k-width);
      add(k+width);
    }
    if (border || n <= best || n > count * .35) continue;
    best = n;
    let distance = Infinity;
    for (let j = 0; j < n; j++) {
      const x = queue[j] % width, y = Math.floor(queue[j] / width);
      const d = (x - sumX / n) ** 2 + (y - sumY / n) ** 2;
      if (d < distance) { point = { x, y }; distance = d; }
    }
  }
  return point;
}
