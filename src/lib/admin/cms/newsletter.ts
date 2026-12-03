import { NextResponse } from "next/server";
import { growthRequest, GrowthError } from "../../growth-server";
import { getRow, listRows, mutate, newId, stamp } from "./store";
import type { Subscriber } from "./types";

const normalize = (email: string) => email.trim().toLowerCase();
type Preference = { email: string; reason: string; unsubscribed: boolean };
async function preferences(emails: string[]) {
  const items: Preference[] = [];
  const unique = [...new Set(emails.map(normalize))];
  for (let i = 0; i < unique.length; i += 500) {
    const result = await growthRequest<{ items: Preference[] }>("/admin/newsletter/preferences", {
      method: "POST", body: JSON.stringify({ emails: unique.slice(i, i + 500) }),
    });
    items.push(...result.items);
  }
  return new Map(items.map(item => [item.email, item]));
}

/** Effective status is fail-closed: a failed shared-preference lookup is an error. */
export async function listSubscribers(): Promise<Subscriber[]> {
  const rows = await listRows<Subscriber>("newsletter");
  const blocked = await preferences(rows.map(row => row.email));
  return rows.map(row => {
    const preference = blocked.get(normalize(row.email));
    return { ...row, ...(preference ? { status: row.status === "unsubscribed" || preference.unsubscribed ? "unsubscribed" as const : "suppressed" as const, suppressionReason: preference.reason } : {}) };
  });
}

export async function createSubscriber(input: Record<string, unknown>): Promise<Subscriber> {
  if (typeof input.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email.trim()) || input.email.trim().length > 200)
    throw new GrowthError(400, "Enter a valid email address.");
  if (input.status !== "active") throw new GrowthError(400, "New subscribers require an explicit active status and consent evidence.");
  if (typeof input.consentEvidence !== "string" || input.consentEvidence.trim().length < 5 || input.consentEvidence.length > 500)
    throw new GrowthError(400, "Record how and when this person opted in (5–500 characters).");
  if (typeof input.source !== "string" || input.source.length > 200) throw new GrowthError(400, "Source must be text up to 200 characters.");
  const email = normalize(input.email);
  if ((await preferences([email])).has(email)) throw new GrowthError(409, "This address is suppressed. Adding a subscriber cannot clear an opt-out or delivery block.");
  const row: Subscriber = { id: newId(), ...stamp(), email, source: input.source.trim(), status: "active", consentEvidence: input.consentEvidence.trim(), consentRecordedAt: new Date().toISOString() };
  return (await mutate<Subscriber, Subscriber>("newsletter", rows => {
    if (rows.some(existing => normalize(existing.email) === email)) throw new GrowthError(409, "This email already has a subscriber record.");
    return { rows: [...rows, row], result: row };
  }))!;
}

export async function updateSubscriber(id: string, patch: Record<string, unknown>): Promise<Subscriber | null> {
  if (Object.keys(patch).some(key => key !== "status") || patch.status !== "unsubscribed")
    throw new GrowthError(400, "Only unsubscribe is supported here. Identity and consent evidence cannot be overwritten.");
  const existing = await getRow<Subscriber>("newsletter", id);
  if (!existing) return null;
  // Commit the durable address-level block first. A later JSON write failure can only over-block.
  await growthRequest("/admin/newsletter/unsubscribe", { method: "POST", body: JSON.stringify({ email: normalize(existing.email) }) });
  return mutate<Subscriber, Subscriber>("newsletter", rows => {
    const current = rows.find(row => row.id === id);
    if (!current) return null;
    const row = { ...current, status: "unsubscribed" as const, updatedAt: new Date().toISOString() };
    return { rows: rows.map(item => item.id === id ? row : item), result: row };
  });
}

export function newsletterError(error: unknown) {
  return NextResponse.json({ error: error instanceof GrowthError ? error.message : "Newsletter preferences could not be verified." }, { status: error instanceof GrowthError ? error.status : 503 });
}

/** Deletion must not erase a historical opt-out before the migration runs. */
export async function verifySubscriberDeletion(row: Subscriber): Promise<void> {
  if (row.status === "unsubscribed" && !(await preferences([row.email])).get(normalize(row.email))?.unsubscribed)
    throw new GrowthError(409, "Preserve this historical unsubscribe in shared suppression before deleting it. Unsubscribe it again or run the newsletter backfill.");
}
