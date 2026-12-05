/**
 * Slide renders create a full-size 1080 × 1350 bitmap each. A rail, a layout picker and a result
 * gallery can ask for dozens at once, so they are drawn one at a time.
 */
let tail: Promise<unknown> = Promise.resolve();
export function queueRender<T>(work: () => Promise<T>): Promise<T> {
  const next = tail.then(work, work);
  tail = next.catch(() => undefined);
  return next;
}
