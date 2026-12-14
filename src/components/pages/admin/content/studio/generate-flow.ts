/**
 * The rules of the generate flow that can be stated without a screen: when the cost is checked
 * unasked, what a refused request does to the cost on screen, and what to tell someone whose own
 * edits stand between them and a generated result. Pure.
 */

/** Everything the automatic cost check waits for. It asks the server for a figure and sets nothing aside. */
export type CostCheckState = {
  open: boolean; onResults: boolean; canGenerate: boolean; loaded: boolean; defaultsLoading: boolean; stylesFailed: boolean; hasStyle: boolean;
  hasEstimate: boolean; refused: boolean; clean: boolean; busy: boolean; pending: boolean; running: boolean;
  /** The item is busy with something else or out of date; no request leaves the studio then. */
  locked: boolean;
  /** The editor already knows this request asks for more illustrations than the deck has room for. */
  overRoom: boolean;
  /** The person is working on the copy-only or one-illustration path, which has its own cost check. */
  partOnly: boolean;
};
export function costCheckIsDue(state: CostCheckState) {
  return state.open && !state.onResults && state.canGenerate && state.loaded && !state.defaultsLoading && !state.stylesFailed && state.hasStyle
    && !state.hasEstimate && !state.refused && state.clean && !state.busy && !state.pending && !state.running && !state.locked && !state.overRoom && !state.partOnly;
}

/**
 * A request the server refuses (any 4xx) was refused for what it carried: the cost on screen is no
 * longer one to confirm, so it is dropped and checked again. A failure that may be the network's or
 * the server's own (no status, 5xx) keeps it, because the same request is retried.
 */
export const refusalDropsEstimate = (status: number | undefined) => status !== undefined && status >= 400 && status < 500;

type ResultJob = { state: string; revision?: number; result?: unknown };
/** A result made, or being made, for the deck as it is saved now. Saving anything on the item makes it unusable. */
export function resultAtStake(jobs: ResultJob[], revision: number | undefined): "running" | "ready" | null {
  if (revision === undefined) return null;
  const forThis = jobs.filter((job) => job.revision === undefined || job.revision === revision);
  if (forThis.some((job) => job.state === "generated" && !!job.result)) return "ready";
  return forThis.some((job) => job.state === "queued" || job.state === "running") ? "running" : null;
}
/** What Save asks before it saves over a result at stake, or null when nothing is. */
export function saveWarning(stake: "running" | "ready" | null) {
  if (!stake) return null;
  return `${stake === "ready" ? "A generated result is waiting to be used" : "A result is being generated"} for the slides as they are saved now. Saving your edits makes that result unusable, and what it cost is not returned.\n\nSave anyway?`;
}

export type ResultBlock = { reason: string; action: "discard" | null };
/**
 * Why a ready result cannot be used right now, and the one thing that would let it be. Saving is never
 * that thing: a result is made for one saved revision, and a save moves the deck past it.
 */
export function resultBlock(state: { canApply: boolean; dirty: boolean; otherDirty: boolean; conflict: boolean }): ResultBlock | null {
  if (!state.canApply) return { reason: "Your role cannot change this carousel.", action: null };
  if (state.conflict) return { reason: "The saved deck changed, so this result can no longer be used. Reload the saved deck.", action: null };
  if (state.dirty) return { reason: "You have unsaved edits on these slides. Undo or discard them to use this result. Do not save them first: a result is made for the slides as they were saved, and saving makes it unusable.", action: "discard" };
  if (state.otherDirty) return { reason: "Another section of this item has unsaved edits. Discard those to use this result. Saving anything on this item first makes the result unusable.", action: null };
  return null;
}
/** What goes onto the slides by itself when it is ready: one illustration, or a complete carousel for a deck that has no saved slides. */
export const appliesItself = (kind: string, savedSlides: number) => kind === "image" || (kind === "carousel" && savedSlides === 0);
/**
 * Decided once, when such a result arrives, and never again for the same result. It is applied only when nothing
 * else is at stake: nothing blocks it, no other request for these slides is running or waiting to be used (using
 * one result makes the others unusable), nothing is being confirmed and no dialog is open. Otherwise it waits as
 * the offer it always was, and is not applied later behind the person's back.
 */
export function arrivesApplied(state: { block: ResultBlock | null; locked: boolean; pending: boolean; dialogOpen: boolean; otherRunning: boolean; otherReady: boolean }) {
  return !state.block && !state.locked && !state.pending && !state.dialogOpen && !state.otherRunning && !state.otherReady;
}
/** What is said once a result has gone onto the slides by itself. A carousel's notes are pointed to, because nobody was shown them first. */
export function appliedItselfNotice(kind: string, slideNumber: number, checks: number) {
  if (kind === "image") return `The illustration is on slide ${slideNumber} and saved. The version before it is kept under Results.`;
  return `Your carousel is on the slides and saved. Check each slide${checks ? `; the generator left ${checks} thing${checks === 1 ? "" : "s"} to check, under Results` : ""}, then export it or send it for review.`;
}
/** Said while a run is in progress, so the result is still usable when it arrives. */
export const whileRunning = "Do not save changes to this item until it arrives: the result is made for the slides as they are saved now, and a save makes it unusable.";

/** Whether the studio opens the cost check by itself for an item that has just been made from the one-box start. */
export function opensGenerate(start: { generate?: boolean } | undefined, state: { canGenerate: boolean; savedSlides: number; stylesFailed: boolean }) {
  return !!start?.generate && state.canGenerate && state.savedSlides === 0 && !state.stylesFailed;
}
