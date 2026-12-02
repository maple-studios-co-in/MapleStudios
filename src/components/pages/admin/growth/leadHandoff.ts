import type { Lead, LeadInput } from "./types";

/** Existing custom fields surfaced in the salesperson's handoff form. */
export const HANDOFF_KEYS: readonly string[] = ["service_interest", "service_fit", "source_url", "verified_at"];

/** The API accepts null to clear a follow-up; omission preserves the saved value. */
export type LeadHandoffInput = Omit<LeadInput, "nextAction"> & {
  nextAction?: Lead["nextAction"] | null;
};

export function toNextActionInput(at: string, note: string, editing: boolean): LeadHandoffInput["nextAction"] {
  if (!at) return editing ? null : undefined;
  return { at, note: note.trim() };
}
