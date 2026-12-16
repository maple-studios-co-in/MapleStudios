import { it, expect, vi } from "vitest";
import {
  evidenceBank,
  editorialIssue,
  guideBeats,
  pictureIssue,
  similarity,
  unsupportedNumber,
} from "../modules/content/carousel-review.js";
import { critique } from "../modules/content/carousel-critic.js";
import type { Slide } from "../modules/content/studio.js";

const card: Slide = {
  id: "a",
  type: "image",
  heading: "Try a timer",
  body: "",
  visualPrompt: "",
  background: "#ffffff",
  textColor: "#000000",
  locked: false,
  sourceIds: [],
  layout: "headline",
};
const second: Slide = { ...card, id: "b", heading: "Take it slowly", layout: "closing" };
it("compares equivalent durations, distinguishes units and refuses new numbers", () => {
  const proof = "Allow 45 seconds to one minute.";
  expect(unsupportedNumber("45–60 seconds", proof)).toBeUndefined();
  expect(unsupportedNumber("Take 45 to 60 seconds", proof)).toBeUndefined();
  expect(unsupportedNumber("Take 45 to 90 seconds", proof)).toBeTruthy();
  expect(unsupportedNumber("Take 45 to 60 minutes", proof)).toBeTruthy();
  expect(unsupportedNumber("45 minutes", proof)).toBeTruthy();
  expect(unsupportedNumber("4 minutes", proof)).toBeTruthy();
  expect(unsupportedNumber("60 grams", proof)).toBeTruthy();
});
it("pairs guide beats with consecutive facts and uses the more precise range", () => {
  const facts = evidenceBank([
    {
      id: "s",
      excerpt:
        "Allow one minute for the plunge. Allow 45 seconds to one minute for the plunge. Serve immediately.",
    },
  ]);
  const beats = guideBeats(
    facts,
    [true, false, true, false].map((picture, i) => ({ picture, id: String(i), role: "point" })),
  );
  expect(beats.map((b) => b.focus?.id)).toEqual(["F2", "F2", "F3", "F3"]);
});
it("flags template copy, invented destinations and duplicate camera instructions", () => {
  expect(editorialIssue("Watch our video for details")).toBeTruthy();
  expect(editorialIssue("Save this for later")).toBe("");
  expect(editorialIssue("actual first line")).toBeTruthy();
  expect(similarity("Use a timer!", "Use a timer")).toBe(1);
  expect(pictureIssue(["A kettle on a white table.", "A kettle on a white table."])).toBeTruthy();
  expect(pictureIssue(["wide|product|file.jpg"])).toBeTruthy();
});
it("re-renders the changed slide and stops at the second visual review", async () => {
  const images: Buffer[] = [];
  const send = vi.fn(async (_: string, image: Buffer) => {
    images.push(image);
    return {
      summary: "Check contrast",
      changes: [{ position: 1, layout: "headline", tone: "reverse", reason: "Vary the colours" }],
    };
  });
  const result = await critique([card, second], new Map(), "bold-type", send);
  expect(result.approved).toBe(false);
  expect(send).toHaveBeenCalledTimes(2);
  expect(images[0]!.equals(images[1]!)).toBe(false);
  expect(result.slides[0]!.background).toBe("#000000");
  expect(card.background).toBe("#ffffff");
  expect(result.slides[1]).toEqual(second);
});
it("never lets a vision response change a protected page", async () => {
  const send = async () => ({
    summary: "Change the cover",
    changes: [{ position: 1, layout: "headline", tone: "reverse", reason: "Change contrast" }],
  });
  await expect(critique([{ ...card, locked: true }, second], new Map(), "field-guide", send)).rejects.toThrow(
    /outside the approved layouts/,
  );
});
