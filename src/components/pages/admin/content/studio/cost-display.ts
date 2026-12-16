/**
 * What a request may be confirmed on. A person who may generate but not see money is not stopped by that: the project's
 * run, day and month limits are checked on the server whoever asks, so they are told it is covered and shown no amount.
 */
export function confirmation(estimate: { reservationMicros?: number } | null | undefined) {
  if (!estimate) return { allowed: false, amount: "", note: "" };
  return estimate.reservationMicros === undefined
    ? { allowed: true, amount: "", note: "This uses the project’s AI budget. Your project’s owner sets the limit." }
    : { allowed: true, amount: ` · up to ${costDisplay(estimate.reservationMicros).ceiling}`, note: "" };
}
/** The upper bound shown on the confirmation must never round the reservation down. */
export function costDisplay(micros: number) {
  const amount = micros / 1_000_000;
  const exact = amount.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
  const ceiling = (Math.ceil(micros / 10_000) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return { ceiling, exact };
}
