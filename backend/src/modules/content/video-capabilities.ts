/**
 * What video providers can do, as their own documentation states it, read on 16 December 2026.
 *
 * This is a planning table. Only a provider with an adapter in video-provider.ts can be used; the rest are here so a shot
 * can be matched to what it needs, and so a new adapter starts from facts with a page behind them. `null` means the
 * provider's pages did not say, which is not the same as "no".
 */
export type Need = "text" | "image" | "last-frame" | "references" | "extend" | "audio" | "camera-control" | "cancel";
export type ProviderFacts = {
  id: string; name: string; model: string; adapter: boolean; route: string;
  seconds: { min: number; max: number; only?: number[] }; resolution: string; referenceImages: number | null;
  can: Record<Need, boolean | null>; keptFor: string; perSecondUsd: number | null; priceNote: string;
  /** What has to be settled with the provider or a lawyer before customers could use it through Maple. */
  terms: string; pages: string[];
};
export const readOn = "2026-12-16";
export const providerFacts: ProviderFacts[] = [
  { id: "gemini-omni-flash", name: "Gemini Omni Flash", model: "gemini-omni-1.2-flash", adapter: true, route: "Gemini API, API key", seconds: { min: 3, max: 15 }, resolution: "720p; 1080p and 4K are upscaled", referenceImages: 6,
    can: { text: true, image: true, "last-frame": true, references: true, extend: true, audio: true, "camera-control": false, cancel: true }, keptFor: "up to 55 days, adjustable", perSecondUsd: 0.07, priceNote: "720p",
    terms: "Paid tier; apps for people over 18; the API itself may not be sublicensed. Last frame works for 3 to 10 second clips only.", pages: ["https://aistudio.google.com/docs/omni", "https://aistudio.google.com/docs/pricing", "https://aistudio.google.com/docs/terms"] },
  { id: "veo-3.1", name: "Google Veo 3.1", model: "veo-3.1-generate-001", adapter: false, route: "Google Cloud only; it left the Gemini API on 22 October 2026", seconds: { min: 4, max: 8, only: [4, 6, 8] }, resolution: "up to 4K", referenceImages: 3,
    can: { text: true, image: true, "last-frame": true, references: true, extend: true, audio: true, "camera-control": false, cancel: null }, keptFor: "your own storage bucket", perSecondUsd: 0.4, priceNote: "with audio; the page states the price per count, so the unit needs confirming",
    terms: "May be part of a product with its own value; reselling the service is barred.", pages: ["https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/veo/3-1-generate", "https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing", "https://cloud.google.com/terms"] },
  { id: "kling-4.0", name: "Kling 4.0", model: "kling-4.0", adapter: false, route: "Kling API, API key", seconds: { min: 3, max: 30 }, resolution: "up to 4K", referenceImages: 10,
    can: { text: true, image: true, "last-frame": true, references: true, extend: false, audio: true, "camera-control": false, cancel: null }, keptFor: "30 days", perSecondUsd: 0.157, priceNote: "720p",
    terms: "A key may not be given to any third party, so a customer's own key cannot be assumed to be allowed.", pages: ["https://kling.ai/document-api/guides/capability-map/video.md", "https://kling.ai/document-api/pricing/base/video.md", "https://kling.ai/document-api/guides/protocols/paid-service.md"] },
  { id: "runway-gen4.5", name: "Runway Gen-4.5", model: "gen4.5", adapter: false, route: "Runway API, API key; the same key also reaches hosted Kling, Veo, Omni and others", seconds: { min: 2, max: 10 }, resolution: "720p", referenceImages: 0,
    can: { text: true, image: true, "last-frame": false, references: false, extend: false, audio: false, "camera-control": false, cancel: true }, keptFor: "24 to 48 hours", perSecondUsd: 0.12, priceNote: "cancelling a running job is not refunded",
    terms: "“Powered by Runway” must be shown; keys may not be shared; inputs and outputs may train its models.", pages: ["https://docs.dev.runwayml.com/guides/models/", "https://docs.dev.runwayml.com/guides/pricing/", "https://runway.com/terms-of-use"] },
  { id: "higgsfield-cinema", name: "Higgsfield Cinema Studio 4.0", model: "cinema-studio-4", adapter: false, route: "Higgsfield API, key and secret", seconds: { min: 4, max: 30 }, resolution: "720p", referenceImages: 30,
    can: { text: true, image: true, "last-frame": null, references: true, extend: false, audio: true, "camera-control": true, cancel: true }, keptFor: "7 days", perSecondUsd: 0.2057, priceNote: "launch price; cancel works only while queued",
    terms: "Apps for end users are allowed, passing the service through without added value is not; outputs may train its models.", pages: ["https://docs.higgsfield.ai/docs/models/cinema-studio-4/generate", "https://higgsfield.ai/higgsfield-api", "https://higgsfield.ai/terms-of-use-agreement"] },
  { id: "minimax-h3", name: "MiniMax H3", model: "MiniMax-H3", adapter: false, route: "MiniMax API, API key", seconds: { min: 4, max: 15 }, resolution: "768p or 2K", referenceImages: 9,
    can: { text: true, image: true, "last-frame": true, references: true, extend: null, audio: true, "camera-control": null, cancel: true }, keptFor: "7 days for a lookup", perSecondUsd: 0.08, priceNote: "768p; references cannot be combined with frames; cancel works only while queued",
    terms: "Output is yours; no resale outside an integrated application.", pages: ["https://platform.minimax.io/docs/api-reference/video-generation-v2-create.md", "https://platform.minimax.io/docs/guides/pricing-paygo.md", "https://platform.minimax.io/protocol/terms-of-service"] },
];
/** The providers that can make a shot, cheapest first, with what is not known about each. A "no" in their own pages rules one out; silence does not. */
export function providersFor(shot: { seconds: number; needs: Need[] }) {
  return providerFacts
    .filter((p) => shot.seconds <= p.seconds.max && shot.needs.every((n) => p.can[n] !== false))
    .map((p) => {
      // A provider with fixed lengths bills the next one up, and the edit trims it.
      const billed = p.seconds.only ? p.seconds.only.find((s) => s >= shot.seconds)! : Math.max(p.seconds.min, Math.ceil(shot.seconds));
      return { id: p.id, name: p.name, ready: p.adapter, billedSeconds: billed, usd: p.perSecondUsd === null ? null : Math.round(billed * p.perSecondUsd * 1000) / 1000, unknown: shot.needs.filter((n) => p.can[n] === null) };
    })
    .sort((a, b) => (a.usd ?? Infinity) - (b.usd ?? Infinity));
}
