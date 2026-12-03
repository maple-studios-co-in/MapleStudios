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

/** Send only explicit changes to independently authorized assignment/consent fields.
 * API checks remain authoritative; presentation capabilities are not access grants.
 */
export function prepareLeadHandoffInput(
  input: LeadHandoffInput,
  previous: Pick<Lead, "owner" | "ownerId" | "stage"> | null,
  capabilities: { canAssign: boolean; canConsent: boolean },
): LeadHandoffInput {
  const result = { ...input };
  if (!capabilities.canAssign || (previous && (input.owner ?? "") === (previous.owner ?? ""))) {
    delete result.owner;
  }
  if (!capabilities.canAssign || (previous && (input.ownerId ?? null) === (previous.ownerId ?? null))) delete result.ownerId;
  if (
    (previous && input.stage === previous.stage) ||
    (!capabilities.canConsent && (input.stage === "unsubscribed" || previous?.stage === "unsubscribed"))
  ) {
    delete result.stage;
  }
  return result;
}
