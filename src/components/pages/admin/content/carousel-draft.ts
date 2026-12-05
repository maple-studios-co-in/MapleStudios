/** Empty saved decks expose an editable starter; it is not a user edit until changed. */
export function hasCarouselEdits<T>(slides: T[], saved: T[], pristineInitial: T[]) {
  const current = JSON.stringify(slides);
  return current !== JSON.stringify(saved) &&
    (saved.length > 0 || current !== JSON.stringify(pristineInitial));
}

const lockingActions = ["save", "figma-import", "apply", "attach", "approve"];
/**
 * What the editor does after the server refuses an action with 409.
 * A refused Figma return says the returned file is out of date, not the editor: with nothing unsaved
 * here, load the latest deck and leave the editor usable. Any other refusal, or one with unsaved
 * edits, keeps those edits and asks for a reload, as before.
 */
export function afterConflict(label: string, dirty: boolean): "lock" | "refresh" | "none" {
  if (!lockingActions.includes(label)) return "none";
  return label === "figma-import" && !dirty ? "refresh" : "lock";
}
