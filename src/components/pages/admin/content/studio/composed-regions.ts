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

const sameStyle = (a: TextOp, b: TextOp) => a.size === b.size && a.weight === b.weight && a.family === b.family && a.align === b.align && a.x === b.x && a.color === b.color;

/**
 * The run of consecutive text operations that spell out `value`, ignoring case and spacing (a heading
 * may be drawn in capitals, and a long word may be broken across lines). Every line of a run is set
 * the same way in the same column, so a label followed by its text, or two columns, is not a run.
 * Null when the field is not drawn as one run, for example a list whose items are separated by numerals.
 */
function findRun(texts: TextOp[], used: Set<number>, value: string): [number, number] | null {
  const target = squash(value);
  if (!target) return null;
  for (let start = 0; start < texts.length; start++) {
    if (used.has(start)) continue;
    let joined = "";
    for (let end = start; end < texts.length && !used.has(end) && sameStyle(texts[start], texts[end]); end++) {
      joined += squash(texts[end].text);
      if (!target.startsWith(joined)) break;
      if (joined === target) return [start, end];
    }
  }
  return null;
}

const order: ComposedField[] = ["heading", "body", "spec", "button", "footer"];
export type RegionOptions = {
  /** Fields that must not be offered, because the layout draws them in pieces (a list, two columns). */
  skip?: ComposedField[];
  /** Line spacing as a multiple of the type size, where the layout's geometry gives one. 1.25 otherwise. */
  leading?: Partial<Record<ComposedField, number | undefined>>;
};

/**
 * A region for every field whose text is found in the draw list. `columns` gives the width each
 * field has to wrap in, where the layout's geometry says; `measure` gives the width of a drawn line.
 * Line height comes from the type size and the layout's line spacing, never from the gap to the next
 * drawn row, which is larger wherever a blank line separates two paragraphs.
 */
export function composedRegions(
  ops: AnyOp[] | null | undefined,
  values: Partial<Record<ComposedField, string | undefined>>,
  columns: Partial<Record<ComposedField, number | undefined>> = {},
  measure: (op: TextOp) => number = (op) => op.text.length * op.size * 0.56,
  options: RegionOptions = {},
): ComposedRegion[] {
  if (!ops) return [];
  const texts = ops.filter(isText);
  const used = new Set<number>(), regions: ComposedRegion[] = [];
  for (const field of order) {
    const value = values[field];
    if (!value || options.skip?.includes(field)) continue;
    const run = findRun(texts, used, value);
    if (!run) continue;
    const [start, end] = run, first = texts[start], last = texts[end];
    for (let n = start; n <= end; n++) used.add(n);
    const block = field === "heading" || field === "body";
    const lineHeight = first.size * (block ? options.leading?.[field] ?? 1.25 : 1.2);
    // Rows the text spans, counting the blank rows between paragraphs, which are not drawn.
    const lines = Math.max(end - start + 1, Math.round(Math.abs(last.y - first.y) / lineHeight) + 1);
    const widest = Math.max(...texts.slice(start, end + 1).map(measure));
    // A wrapped block keeps its column, so text typed in place wraps where the layout wraps it.
    const width = Math.max(widest, block ? columns[field] ?? 0 : 0, first.size * 2);
    const x = first.align === "center" ? first.x - width / 2 : first.align === "right" ? first.x - width : first.x;
    const top = first.baseline === "top" ? first.y : first.baseline === "middle" ? first.y - lineHeight / 2 : first.y - first.size * 0.82;
    regions.push({ field, x, y: top, width, height: lines * lineHeight, size: first.size, weight: first.weight, family: first.family, align: first.align, lineHeight, color: first.color, lines });
  }
  return regions.sort((a, b) => a.y - b.y);
}
