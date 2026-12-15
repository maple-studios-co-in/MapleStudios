/** The upper bound shown on the confirmation must never round the reservation down. */
export function costDisplay(micros: number) {
  const amount = micros / 1_000_000;
  const exact = amount.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
  const ceiling = (Math.ceil(micros / 10_000) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return { ceiling, exact };
}
