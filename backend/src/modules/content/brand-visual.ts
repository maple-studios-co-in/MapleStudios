import { z } from "zod";
import { contrastRatio } from "../../../../shared/carousel-layout.mjs";
import type { StyleProfile } from "./studio-styles.js";
import { createHash } from "node:crypto";
const hex = z.string().regex(/^#[a-f0-9]{6}$/i);
const sentence = z.string().trim().min(1).max(240);
export const visualInput = z
  .object({
    observation: sentence,
    photography: sentence,
    typography: sentence,
    background: hex,
    foreground: hex,
    accent: hex,
    font: z.enum(["serif", "sans"]),
    routes: z.object({ "field-guide": sentence, "photo-essay": sentence, "bold-type": sentence }).strict(),
    preferred: z.enum(["field-guide", "photo-essay", "bold-type"]),
  })
  .strict()
  .refine(
    (v) => new Set(Object.values(v.routes).map((s) => s.toLowerCase())).size === 3,
    "Describe three different directions.",
  );
export const approvedVisual = visualInput.refine(
  (v) => contrastRatio(v.background, v.foreground) >= 4.5,
  "Increase text contrast to at least 4.5.",
);
export type Visual = z.infer<typeof approvedVisual>;
// This option is resolved from this project's settings, never the global style store.
export const visualId = (projectId: string) => "brand-" + projectId;
export function visualStyle(
  projectId: string,
  name: string,
  visual: Visual,
  direction = visual.preferred,
): StyleProfile {
  const { background, foreground, accent, font } = visual;
  const revision = parseInt(createHash("sha256").update(JSON.stringify([name,visual,direction])).digest("hex").slice(0, 12), 16) + 1;
  return {
    id: visualId(projectId),
    revision,
    active: true,
    name: (name + " · Brand").slice(0, 80),
    markdown: [visual.photography, visual.typography, visual.routes[direction]].join("\n"),
    tokens: { background, foreground, accent, font, footer: name.replace(/[\r\n\t]/g, " ").slice(0, 60) },
    examples: [],
  };
}
