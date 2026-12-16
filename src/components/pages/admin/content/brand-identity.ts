import { contrastRatio } from "../../../../../shared/carousel-layout.mjs";
import type { Direction } from "./carousel-brief";

export type Identity = { styleId: string; preferred: Direction; routes: Record<Direction, string> };
export type Visual = Omit<Identity, "styleId"> & {
  observation: string;
  photography: string;
  typography: string;
  font: "sans" | "serif";
  background: string;
  foreground: string;
  accent: string;
};

export function initialStyle(
  available: { id: string }[],
  previous: string | undefined,
  projectStyle: string | undefined,
  fallback: string,
) {
  return (
    [previous, projectStyle, fallback].find((id) => id && available.some((style) => style.id === id)) ??
    available[0]?.id ??
    ""
  );
}
export function visualProblem(v?: Visual) {
  if (!v) return "";
  if (contrastRatio(v.background, v.foreground) < 4.5)
    return "Choose text and paper colours with at least 4.5 to 1 contrast.";
  if (!v.photography.trim() || !v.typography.trim()) return "Add a photography and a type note.";
  const notes = Object.values(v.routes).map((x) => x.trim().toLowerCase());
  return notes.includes("") || new Set(notes).size !== 3 ? "Give each direction a distinct description." : "";
}
