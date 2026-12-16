type Card = {
  heading: string;
  body: string;
  textColor: string;
  background: string;
  layout?: string;
  assetId?: string;
  brand?: string;
  font?: string;
  layers?: unknown;
  sourceIds?: readonly string[];
};
export type Finding = { index: number; group: string; reason: string; fix: string; severity: "fix" | "review" };
export function reviewCarousel(slides: readonly Card[]): {
  findings: Finding[];
  groups: { name: string; count: number }[];
  clear: number;
};
