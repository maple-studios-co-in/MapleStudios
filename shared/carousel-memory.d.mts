export const routeNames: { "field-guide": string; "photo-essay": string; "bold-type": string };
export type Route = keyof typeof routeNames;
export type Look = { brand: string; route: Route } & (
  | { mode: "avoid" }
  | {
      mode: "prefer";
      tone?: import("./carousel-pixels.mjs").PhotoTone;
      ink: string;
      paper: string;
      accent: string;
      font: "serif" | "sans";
    }
);
export function describeLook(look: Look): string;
export function activeLooks(
  profile: { learningEnabled: boolean; brand: { name: string } },
  guidance: readonly { status: string; look?: Look }[],
): Look[];
export function replacesLook(a: Look, b: Look): boolean;
export function describeTone(tone: import("./carousel-pixels.mjs").PhotoTone): string;
