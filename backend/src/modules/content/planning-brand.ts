import { approvedVisual } from "./brand-visual.js";
import { z } from "zod";
import { safeEvidenceUrl } from "./research.js";

const field = (max: number) => z.string().trim().min(1).max(max);
const reference = z
  .object({
    title: field(100),
    url: field(500)
      .refine((value) => !!safeEvidenceUrl(value), "Use a public HTTPS address.")
      .transform((value) => safeEvidenceUrl(value)!),
    excerpt: field(650).min(5),
  })
  .strict();

export const brandPlanning = z
  .object({
    visual: approvedVisual.optional(),
    accent: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .optional(),
    offer: field(300),
    audience: field(300),
    goal: field(240),
    themes: z
      .array(field(70))
      .min(1)
      .max(6)
      .refine((rows) => new Set(rows.map((t) => t.toLowerCase())).size === rows.length),
    example: z.string().trim().max(400),
    avoid: z.string().trim().max(400),
    sources: z.array(reference).max(4),
    competitors: z.array(reference).max(4),
  })
  .strict()
  .refine((value) => {
    const urls = [...value.sources, ...value.competitors].map((s) => s.url);
    return new Set(urls).size === urls.length;
  }, "Use each source only once.");
