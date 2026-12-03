/** Empty saved decks expose an editable starter; it is not a user edit until changed. */
export function hasCarouselEdits<T>(slides: T[], saved: T[], pristineInitial: T[]) {
  const current = JSON.stringify(slides);
  return current !== JSON.stringify(saved) &&
    (saved.length > 0 || current !== JSON.stringify(pristineInitial));
}
