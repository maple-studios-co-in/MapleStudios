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
// Local coordinates in a bounded illustration frame. No markup or executable paths.
const coordinate = z.number().min(0).max(100);
const move = z.tuple([z.literal("M"), coordinate, coordinate]);
const command = z.union([
  move,
  z.tuple([z.literal("L"), coordinate, coordinate]),
  z.tuple([z.literal("Q"), coordinate, coordinate, coordinate, coordinate]),
  z.tuple([z.literal("C"), coordinate, coordinate, coordinate, coordinate, coordinate, coordinate]),
  z.tuple([z.literal("Z")]),
]);
export const artworkSchema = z
  .object({
    x: percent,
    y: percent,
    width: percent.min(4),
    height: percent.min(4),
    paths: z
      .array(
        z
          .object({
            ink: z.enum(["ink", "paper", "accent"]),
            weight: z.number().int().min(0).max(24),
            commands: z
              .array(command)
              .min(2)
              .max(32)
              .refine((c) => c[0]?.[0] === "M" && c.some((k) => k[0] !== "M" && k[0] !== "Z")),
          })
          .strict(),
      )
      .min(1)
      .max(24),
  })
  .strict()
  .refine((a) => a.width + a.x <= 100 && a.height + a.y <= 100);
export const layersSchema = designSchema
  .extend({
    photo: z.object({ zoom: z.number().int().min(100).max(200), x: percent, y: percent, opacity: percent }).strict(),
    artwork: artworkSchema.optional(),
    headingWeight: z.union([z.literal(400), z.literal(700), z.literal(800)]).optional(),
    leading: z.number().int().min(95).max(135).optional(),
    treatment: z.enum(["poster", "folio", "guide", "product"]).optional(),
    weight: z.number().int().min(2).max(32),
    captionBand: z.boolean().optional(),
    masthead: z.boolean().optional(),
    mark: z.boolean().optional(),
    showBrand: z.boolean(),
  })
  .strict();
