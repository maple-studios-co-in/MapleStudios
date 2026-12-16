import { describe, expect, it, vi } from "vitest";
import { PNG } from "pngjs";
import { balancePhoto } from "../modules/content/carousel-contrast.js";
import { clearCrowdedDrawing } from "../modules/content/carousel-critic.js";
import { directLayout, photoProof, readFrame } from "../modules/content/carousel-direction.js";
import { artworkSchema } from "../modules/content/carousel-layer-schema.js";
import type { Slide } from "../modules/content/studio.js";
import type { DeckText } from "../modules/content/carousel-deck-pdf.js";

const drawing = {
  x: 10,
  y: 10,
  width: 60,
  height: 40,
  paths: [
    {
      ink: "ink",
      weight: 4,
      commands: [
        ["M", 0, 0],
        ["Q", 10, 10, 80, 80],
      ],
    },
  ],
};
const slide = {
  heading: "Pour now",
  background: "#102030",
  textColor: "#ffffff",
  type: "image",
  assetId: "private",
  layers: { strokes: [], photo: { zoom: 100, opacity: 0 }, shade: "none", artwork: drawing },
} as unknown as Slide;
const boxes = [{ role: "heading", x: 130, y: 165, width: 400, height: 100 }] as DeckText[];
const png = new PNG({ width: 200, height: 125 });
png.data.fill(255);
const bright = PNG.sync.write(png);

describe("photo-led composition", () => {
  it("uses dark ink on a bright photo without obscuring it, leaving protected slides alone", () => {
    const result = balancePhoto(slide, bright, boxes);
    expect(result.slide.textColor).toBe(slide.background);
    expect(result.slide.layers?.photo.opacity).toBe(0);
    expect(result.warning).toBe(false);
    const locked = { ...slide, locked: true };
    expect(balancePhoto(locked, bright, boxes).slide).toBe(locked);
  });
  it("rejects out-of-bounds frames and arbitrary drawing instructions", () => {
    expect(artworkSchema.safeParse(drawing).success).toBe(true);
    expect(artworkSchema.safeParse({ ...drawing, x: 95 }).success).toBe(false);
    expect(
      artworkSchema.safeParse({
        ...drawing,
        paths: [
          {
            ...drawing.paths[0],
            commands: [
              ["M", 1, 1],
              ["text", "unsafe"],
            ],
          },
        ],
      }).success,
    ).toBe(false);
    expect(artworkSchema.safeParse({ ...drawing, paths: Array(25).fill(drawing.paths[0]) }).success).toBe(false);
  });
  it("removes an illustration touching a measured title and preserves a clear one", () => {
    expect(clearCrowdedDrawing(slide, boxes).layers).not.toHaveProperty("artwork");
    expect(clearCrowdedDrawing(slide, []).layers?.artwork).toBe(drawing);
  });
  it("does not transmit a prior asset, a locked page or a placed product", async () => {
    const send = vi.fn();
    const slides = [
      slide,
      { ...slide, locked: true, assetId: "current" },
      { ...slide, assetId: "current", layers: { ...slide.layers!, treatment: "product" as const } },
    ];
    const { slides: next } = await directLayout(
      slides,
      new Map([["current", { bytes: bright, mime: "image/png" }]]),
      "test",
      send,
    );
    expect(next).toEqual(slides);
    expect(send).not.toHaveBeenCalled();
  });
  it("shows only the portrait centre crop in a selection proof", () => {
    const p = PNG.sync.read(bright);
    for (let y = 0; y < p.height; y++)
      for (let x = 0; x < p.width; x++) if (x < 50 || x >= 150) p.data[4 * (y * p.width + x)] = 0;
    const proof = PNG.sync.read(photoProof([PNG.sync.write(p)]));
    expect(proof.width).toBe(358);
    expect(proof.height).toBe(446);
    expect(proof.data.every((v) => v === 255)).toBe(true);
    expect(() => photoProof([])).toThrow();
  });
});

it("bounds a low caption, isolates a malformed illustration and rejects an invalid heading", () => {
  const row = {
    position: 3,
    tone: "base",
    align: "left",
    shade: "none",
    opacity: 0,
    heading: { x: 5, y: 69, width: 85, size: 96 },
    body: { x: 5, y: 92, width: 85, size: 40 },
    artwork: drawing,
  };
  expect(readFrame(row)?.row.body.y).toBe(91);
  expect(readFrame(row)?.row.artwork).toEqual(drawing);
  expect(readFrame({ ...row, artwork: { svg: "bad" } })?.droppedArt).toBe(true);
  expect(readFrame({ ...row, heading: null })).toBeUndefined();
});
