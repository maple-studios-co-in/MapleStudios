import { z } from "zod";
import { suppress, Suppression } from "../modules/campaigns/suppression.model.js";

const snapshot = z.array(z.object({
  email: z.string().trim().email().max(200).transform(email => email.toLowerCase()),
  status: z.enum(["active", "unsubscribed"]),
}).passthrough());

/** Validate the entire source before writing. Never imports active memberships. */
export async function importNewsletterSuppressions(input: unknown, execute = false) {
  const rows = snapshot.parse(input);
  const emails = [...new Set(rows.filter(row => row.status === "unsubscribed").map(row => row.email))];
  const existing = await Suppression.find({ email: { $in: emails }, $or: [{ reason: "unsubscribe" }, { unsubscribedAt: { $exists: true } }] }).select("email").lean().exec();
  if (execute) for (const email of emails) await suppress(email, "unsubscribe", "Historical newsletter unsubscribe backfill");
  return { mode: execute ? "execute" : "dry-run", sourceRows: rows.length, uniqueUnsubscribed: emails.length, alreadyDurable: existing.length, toPreserve: emails.length - existing.length };
}
