/** Slide list operations for the rail. Pure: every function returns a new list or null when the rule refuses it. */
type WithId = { id: string };
export const maxSlides = 10;
export const minSlides = 2;
export type SlideChange<T> = { slides: T[]; selected: string };

const indexOf = <T extends WithId>(slides: T[], id: string) => slides.findIndex((slide) => slide.id === id);

/** Moves one slide to a new position. Out-of-range or unchanged moves return the same list. */
export function moveSlide<T>(slides: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= slides.length || to >= slides.length) return slides;
  const next = [...slides];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Where a dragged slide lands when dropped on the upper or lower half of another. */
export function dropPosition(from: number, over: number, half: "before" | "after"): number {
  const target = half === "before" ? over : over + 1;
  return from < target ? target - 1 : target;
}

export function moveSlideById<T extends WithId>(slides: T[], id: string, overId: string, half: "before" | "after"): T[] {
  const from = indexOf(slides, id), over = indexOf(slides, overId);
  return from < 0 || over < 0 ? slides : moveSlide(slides, from, dropPosition(from, over, half));
}

/** After a slide is removed the selection moves to the slide that takes its place, or the new last slide. */
export function selectionAfterDelete<T extends WithId>(slides: T[], id: string): string {
  const index = indexOf(slides, id);
  if (index < 0) return slides[0]?.id ?? "";
  return (slides[index + 1] ?? slides[index - 1])?.id ?? "";
}

export function removeSlide<T extends WithId>(slides: T[], id: string): SlideChange<T> | null {
  if (slides.length <= minSlides || indexOf(slides, id) < 0) return null;
  return { slides: slides.filter((slide) => slide.id !== id), selected: selectionAfterDelete(slides, id) };
}

/** Removing a slide other than the selected one leaves the selection where it was. */
export function removeKeepingSelection<T extends WithId>(slides: T[], id: string, selected: string): SlideChange<T> | null {
  const result = removeSlide(slides, id);
  return result && id !== selected && result.slides.some((slide) => slide.id === selected) ? { slides: result.slides, selected } : result;
}
/** One change to one slide by id. The same list when there is no such slide. */
export function changeOne<T extends WithId>(slides: T[], id: string, patch: Partial<T>): T[] {
  return slides.some((slide) => slide.id === id) ? slides.map((slide) => (slide.id === id ? { ...slide, ...patch } : slide)) : slides;
}
/** The same change on every slide that is not protected. */
export function changeEvery<T extends WithId & { locked?: boolean }>(slides: T[], patch: Partial<T>): T[] {
  return slides.map((slide) => (slide.locked ? slide : { ...slide, ...patch }));
}
/** Moves a slide one place by id; the moved slide becomes the selection, as it does when it is dragged. */
export function moveBy<T extends WithId>(slides: T[], id: string, offset: -1 | 1): SlideChange<T> | null {
  const from = indexOf(slides, id);
  const moved = moveSlide(slides, from, from + offset);
  return moved === slides ? null : { slides: moved, selected: id };
}

/** The copy sits right after the original and becomes the selection. */
export function duplicateSlide<T extends WithId>(slides: T[], id: string, newId: string): SlideChange<T> | null {
  const index = indexOf(slides, id);
  if (index < 0 || slides.length >= maxSlides) return null;
  const copy = { ...structuredClone(slides[index]), id: newId };
  return { slides: [...slides.slice(0, index + 1), copy, ...slides.slice(index + 1)], selected: newId };
}

/** A new slide goes after the selected one, or at the end when nothing is selected. */
export function addSlide<T extends WithId>(slides: T[], slide: T, afterId?: string): SlideChange<T> | null {
  if (slides.length >= maxSlides) return null;
  const index = afterId ? indexOf(slides, afterId) : -1;
  const at = index < 0 ? slides.length : index + 1;
  return { slides: [...slides.slice(0, at), slide, ...slides.slice(at)], selected: slide.id };
}

/**
 * The slide an undo or redo touched, so the canvas can show what just changed: the first slide that
 * is new or different in `after`, or the neighbour of one that was removed. Null when only the order moved.
 */
export function changedSlide<T extends WithId>(before: T[], after: T[]): string | null {
  const old = new Map(before.map((slide) => [slide.id, JSON.stringify(slide)]));
  const edited = after.find((slide) => old.get(slide.id) !== JSON.stringify(slide));
  if (edited) return edited.id;
  const kept = new Set(after.map((slide) => slide.id));
  const removed = before.findIndex((slide) => !kept.has(slide.id));
  if (removed < 0) return null;
  return (after[Math.min(removed, after.length - 1)])?.id ?? null;
}

/** Arrow keys and J/K stop at the ends rather than wrapping. */
export function stepSelection<T extends WithId>(slides: T[], selected: string, offset: 1 | -1): string {
  if (!slides.length) return "";
  const index = Math.max(0, indexOf(slides, selected));
  return slides[Math.min(slides.length - 1, Math.max(0, index + offset))].id;
}
