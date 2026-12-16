import { z } from "zod";
const percent = z.number().int().min(0).max(100);
const frame = (min: number, max: number) =>
  z
    .object({
      x: percent.max(74),
      y: percent.max(91),
      width: percent.min(24),
      size: z.number().int().min(min).max(max),
    })
    .strict()
    .refine((f) => f.x + f.width <= 98, "Leave space for the right margin.");
export const strokes = z
  .array(
    z
      .array(z.tuple([percent, percent]))
      .min(2)
      .max(24),
  )
  .max(12);
export const designSchema = z
  .object({
    heading: frame(48, 220),
    body: frame(32, 90),
    align: z.enum(["left", "center", "right"]),
    shade: z.enum(["top", "bottom", "left", "right", "none"]),
    strokes,
  })
  .strict();
export const layersSchema = designSchema
  .extend({
    photo: z.object({ zoom: z.number().int().min(100).max(200), x: percent, y: percent, opacity: percent }).strict(),
    treatment:z.enum(["poster","folio","guide","product"]).optional(),
    weight: z.number().int().min(2).max(32),
    showBrand: z.boolean(),
  })
  .strict();
