/**
 * Where a composed layout actually drew each piece of copy. The newer layouts place their copy from
 * its own height, so the only reliable positions are the ones in the draw list the shared module
 * returns. This finds each field's lines in that list. Pure.
 */
export type ComposedField = "heading" | "body" | "spec" | "button" | "footer";
export type TextOp = { op: "text"; text: string; x: number; y: number; size: number; weight: number; color: string; baseline: "top" | "middle" | "alphabetic"; align: "left" | "right" | "center"; family: string };
export type ComposedRegion = {
  field: ComposedField; x: number; y: number; width: number; height: number; size: number;
  weight: number; family: string; align: "left" | "right" | "center"; lineHeight: number; color: string; lines: number;
};
type AnyOp = { op: string } & Record<string, unknown>;

const squash = (value: string) => value.replace(/\s+/g, "").toLowerCase();
const isText = (op: AnyOp): op is AnyOp & TextOp => op.op === "text" && typeof op.text === "string";

/**
 * The run of consecutive text operations that spell out `value`, ignoring case and spacing (a heading
 * may be drawn in capitals, and a long word may be broken across lines). Null when the field is not
 * drawn as one run, for example a list whose items are separated by numerals.
 */
function findRun(texts: TextOp[], used: Set<number>, value: string): [number, number] | null {
  const target = squash(value);
  if (!target) return null;
  for (let start = 0; start < texts.length; start++) {
    if (used.has(start)) continue;
    let joined = "";
    for (let end = start; end < texts.length && !used.has(end); end++) {
      joined += squash(texts[end].text);
      if (!target.startsWith(joined)) break;
      if (joined === target) return [start, end];
    }
  }
  return null;
}

const order: ComposedField[] = ["heading", "body", "spec", "button", "footer"];

/**
 * A region for every field whose text is found in the draw list. `columns` gives the width each
 * field has to wrap in, where the layout's geometry says; `measure` gives the width of a drawn line.
 */
export function composedRegions(
  ops: AnyOp[] | null | undefined,
  values: Partial<Record<ComposedField, string | undefined>>,
  columns: Partial<Record<ComposedField, number | undefined>> = {},
  measure: (op: TextOp) => number = (op) => op.text.length * op.size * 0.56,
): ComposedRegion[] {
  if (!ops) return [];
  const texts = ops.filter(isText);
  const used = new Set<number>(), regions: ComposedRegion[] = [];
  for (const field of order) {
    const value = values[field];
    if (!value) continue;
    const run = findRun(texts, used, value);
    if (!run) continue;
    const [start, end] = run, first = texts[start], lines = end - start + 1;
    for (let n = start; n <= end; n++) used.add(n);
    const lineHeight = lines > 1 ? Math.abs(texts[start + 1].y - first.y) : first.size * 1.2;
    const widest = Math.max(...texts.slice(start, end + 1).map(measure));
    // A wrapped block keeps its column, so text typed in place wraps where the layout wraps it.
    const width = Math.max(widest, lines > 1 || field === "heading" || field === "body" ? columns[field] ?? 0 : 0, first.size * 2);
    const x = first.align === "center" ? first.x - width / 2 : first.align === "right" ? first.x - width : first.x;
    const top = first.baseline === "top" ? first.y : first.baseline === "middle" ? first.y - lineHeight / 2 : first.y - first.size * 0.82;
    regions.push({ field, x, y: top, width, height: lines * lineHeight, size: first.size, weight: first.weight, family: first.family, align: first.align, lineHeight, color: first.color, lines });
  }
  return regions.sort((a, b) => a.y - b.y);
}
