import { expect, it } from "vitest";
import { slideSchema } from "../modules/content/studio.js";
import { startComposition } from "../../../shared/carousel-layers.mjs";
const slide = {
  id: "slide1",
  type: "image",
  heading: "The opening",
  body: "",
  background: "#ffffff",
  textColor: "#13283d",
  locked: false,
  visualPrompt: "",
  sourceIds: [],
  layout: "editorial" as const,
};
const layers = startComposition(slide);
it("keeps the new optional art settings through the studio save schema and keeps old layers intact", () => {
  expect(slideSchema.parse({ ...slide, layers }).layers).toEqual(layers);
  const art = { ...layers, masthead: true, captionBand: true };
  expect(slideSchema.parse({ ...slide, layers: art }).layers).toEqual(art);
  expect(slideSchema.safeParse({ ...slide, layers: { ...art, captionBand: "yes" } }).success).toBe(false);
});
