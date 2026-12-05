/** Undo and redo for slide edits. Pure: the caller supplies the clock. */
export type HistoryEntry<T> = { value: T; selected: string };
export type History<T> = {
  past: HistoryEntry<T>[];
  present: HistoryEntry<T>;
  future: HistoryEntry<T>[];
  /** The edit run that may still absorb the next change, e.g. typing in one field. */
  group?: { key: string; at: number };
};
export type RecordOptions = { group?: string; at?: number; window?: number };

export const historyLimit = 100;
export const typingWindow = 1000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function createHistory<T>(value: T, selected = ""): History<T> {
  return { past: [], present: { value, selected }, future: [] };
}

/**
 * Adds a change. Consecutive changes with the same group key inside the window become one step,
 * so undo removes a typed phrase rather than a single character. A change that alters nothing
 * leaves the history as it was.
 */
export function record<T>(history: History<T>, value: T, selected: string, options: RecordOptions = {}): History<T> {
  if (same(history.present.value, value)) return select(history, selected);
  const at = options.at ?? 0, window = options.window ?? typingWindow;
  const group = options.group ? { key: options.group, at } : undefined;
  const joins = !!group && history.group?.key === group.key && at - history.group.at <= window && history.past.length > 0;
  if (joins) return { ...history, present: { value, selected }, future: [], group };
  return { past: [...history.past, history.present].slice(-historyLimit), present: { value, selected }, future: [], group };
}

/** Changing the selection is not an undo step, but undo returns to the slide that was being worked on. */
export function select<T>(history: History<T>, selected: string): History<T> {
  if (history.present.selected === selected) return history.group ? { ...history, group: undefined } : history;
  return { ...history, present: { ...history.present, selected }, group: undefined };
}

export const canUndo = <T,>(history: History<T>) => history.past.length > 0;
export const canRedo = <T,>(history: History<T>) => history.future.length > 0;

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redo<T>(history: History<T>): History<T> {
  const next = history.future[0];
  if (!next) return history;
  return { past: [...history.past, history.present], present: next, future: history.future.slice(1) };
}
