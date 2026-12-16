"use client";

import { useState } from "react";
import { Layers3, RotateCcw } from "lucide-react";
import { canLayer, startComposition, type Composition } from "../../../../../../shared/carousel-layers.mjs";
import type { Slide } from "./types";

const marks: Record<string, number[][][]> = {
  Underline: [
    [
      [8, 48],
      [18, 47],
      [31, 47],
      [39, 48],
    ],
  ],
  Arrow: [
    [
      [12, 46],
      [14, 50],
      [19, 53],
      [28, 55],
      [38, 55],
    ],
    [
      [32, 51],
      [38, 55],
      [32, 59],
    ],
  ],
  Ring: [
    [
      [7, 48],
      [9, 45],
      [16, 43],
      [27, 43],
      [32, 45],
      [34, 48],
      [31, 51],
      [24, 53],
      [15, 53],
      [9, 51],
      [7, 48],
    ],
  ],
};
const tabs = { heading: "Title", body: "Body", photo: "Photo", strokes: "Lines" };
type Part = keyof typeof tabs;
export function LayerPanel({
  slide,
  change,
}: {
  slide: Slide;
  change: (patch: Partial<Slide>, group?: string) => void;
}) {
  const [part, setPart] = useState<Part>("heading");
  if (!canLayer(slide)) return null;
  const layers = slide.layers;
  if (!layers)
    return (
      <button
        type="button"
        className="flex min-h-10 w-full items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-accent"
        onClick={() => change({ layers: startComposition(slide) })}
      >
        <Layers3 className="size-4" />
        Make layers editable
      </button>
    );
  const update = (patch: Partial<Composition>, group?: string) => change({ layers: { ...layers, ...patch } }, group);
  const range = (name: string, value: number, min: number, max: number, apply: (n: number) => void, unit = "%") => (
    <label className="grid grid-cols-[1fr_2fr_3rem] items-center gap-2 text-xs">
      {name}
      <input
        aria-label={name}
        type="range"
        className="h-7 w-full min-w-0 accent-[var(--studio-select)]"
        value={value}
        min={min}
        max={max}
        onChange={(e) => apply(e.target.valueAsNumber)}
      />
      <span className="text-right tabular-nums">
        {value}
        {unit}
      </span>
    </label>
  );
  const text = part === "heading" || part === "body" ? layers[part] : null;
  const points = layers.strokes.flat();
  const shift = (axis: number, value: number) =>
    update(
      { strokes: layers.strokes.map((line) => line.map((point) => point.map((n, i) => (i === axis ? n + value : n)))) },
      "lines" + axis,
    );
  const move = (axis: number) => {
    const coords = points.map((p) => p[axis]),
      from = Math.min(...coords);
    return range(axis ? "Top" : "Left", from, 0, 100 - Math.max(...coords) + from, (n) => shift(axis, n - from));
  };
  const choice =
    "min-h-9 rounded-md px-2 text-xs font-medium hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background";
  return (
    <section aria-label="Slide layers" className="space-y-3 rounded-xl border bg-background p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Layers3 className="size-4" />
        Layers
        <button
          type="button"
          className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground"
          onClick={() => change({ layers: undefined })}
        >
          <RotateCcw className="size-3" />
          Use layout
        </button>
      </div>
      <div className="grid grid-cols-4 gap-0.5 rounded-lg border p-0.5">
        {(Object.keys(tabs) as Part[]).map((k) => (
          <button type="button" key={k} className={choice} aria-pressed={k === part} onClick={() => setPart(k)}>
            {tabs[k]}
          </button>
        ))}
      </div>
      <label className="flex items-center justify-between gap-2 text-xs font-semibold">
        Type treatment
        <select
          className="rounded-lg border bg-background p-2 text-sm"
          value={layers.treatment ?? ""}
          onChange={(event) => update({ treatment: (event.target.value || undefined) as Composition["treatment"] })}
        >
          <option value="">Classic</option>
          <option value="poster">Poster</option>
          <option value="folio">Editorial</option>
          <option value="guide">Progress line</option>
          <option value="product">Product</option>
        </select>
      </label>
      {text && (
        <>
          {range("Left", text.x, 0, 98 - text.width, (x) => update({ [part]: { ...text, x } }, part + "-x"))}
          {range("Top", text.y, 0, 91, (y) => update({ [part]: { ...text, y } }, part + "-y"))}
          {range("Width", text.width, 24, 98 - text.x, (width) =>
            update({ [part]: { ...text, width } }, part + "-width"),
          )}
          {range(
            "Max type",
            text.size,
            part === "heading" ? 48 : 32,
            part === "heading" ? 220 : 90,
            (size) => update({ [part]: { ...text, size } }, part + "-size"),
            "px",
          )}
          <div className="flex items-center justify-between text-xs">
            Align both
            {(["left", "center", "right"] as const).map((align) => (
              <button
                key={align}
                type="button"
                aria-pressed={layers.align === align}
                className={choice + " capitalize"}
                onClick={() => update({ align })}
              >
                {align}
              </button>
            ))}
          </div>
          {!slide[part as "heading" | "body"] && (
            <p className="text-xs text-muted-foreground">Add text in the Text panel to see this layer.</p>
          )}
        </>
      )}
      {part === "photo" &&
        (slide.assetId ? (
          <>
            {range("Zoom", layers.photo.zoom, 100, 200, (zoom) => update({ photo: { ...layers.photo, zoom } }, "zoom"))}
            {layers.photo.zoom > 100 && (
              <>
                {range("Pan X", layers.photo.x, 0, 100, (x) => update({ photo: { ...layers.photo, x } }, "photo-x"))}
                {range("Pan Y", layers.photo.y, 0, 100, (y) => update({ photo: { ...layers.photo, y } }, "photo-y"))}
              </>
            )}
            <label className="flex items-center justify-between text-xs">
              Shade from
              <select
                className="rounded-md border bg-background p-2 capitalize"
                value={layers.shade}
                onChange={(e) => update({ shade: e.target.value as Composition["shade"] })}
              >
                {["none", "left", "right", "top", "bottom"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {layers.shade !== "none" &&
              range("Opacity", layers.photo.opacity, 0, 100, (opacity) =>
                update({ photo: { ...layers.photo, opacity } }, "opacity"),
              )}
          </>
        ) : (
          <p className="text-xs">Add a photo in Picture to adjust its crop.</p>
        ))}
      {part === "heading" && (
        <>
          <label className="grid gap-1 text-xs">
            Headline weight
            <select
              className="rounded-lg border bg-background p-2"
              value={layers.headingWeight ?? ""}
              onChange={(e) =>
                update({ headingWeight: e.target.value ? (Number(e.target.value) as 400 | 700 | 800) : undefined })
              }
            >
              <option value="">From treatment</option>
              <option value="400">Regular</option>
              <option value="700">Bold</option>
              <option value="800">Extra bold</option>
            </select>
          </label>
          {range(
            "Line height",
            layers.leading ?? (layers.treatment === "folio" ? 110 : layers.treatment === "poster" ? 98 : 104),
            95,
            135,
            (leading) => update({ leading }, "leading"),
          )}
        </>
      )}
      {part === "strokes" && layers.artwork && (
        <fieldset className="space-y-2 border-b pb-3">
          <legend className="text-xs font-semibold">Illustration</legend>
          {(["x", "y", "width", "height"] as const).map((k) => {
            const a = layers.artwork!;
            const minimum = k === "x" || k === "y" ? 0 : 4;
            const max = 100 - a[({ x: "width", y: "height", width: "x", height: "y" } as const)[k]];
            return (
              <div key={k}>
                {range({ x: "Left", y: "Top", width: "Width", height: "Height" }[k], a[k], minimum, max, (value) =>
                  update({ artwork: { ...a, [k]: value } }, "art-" + k),
                )}
              </div>
            );
          })}
          <button className={choice} type="button" onClick={() => update({ artwork: undefined })}>
            Remove illustration
          </button>
        </fieldset>
      )}
      {part === "strokes" && (
        <>
          <p className="text-xs text-muted-foreground">
            Replace the line drawing with a mark, or move it as a group. It uses your accent colour.
          </p>
          <div className="flex flex-wrap">
            {Object.entries(marks).map(([name, strokes]) => (
              <button type="button" key={name} className={choice} onClick={() => update({ strokes })}>
                {name}
              </button>
            ))}
          </div>
          {points.length > 0 && (
            <>
              {move(0)}
              {move(1)}
              {range("Stroke", layers.weight, 2, 32, (weight) => update({ weight }, "weight"), "px")}
              <button className={choice} type="button" onClick={() => update({ strokes: [] })}>
                Remove drawing
              </button>
            </>
          )}
        </>
      )}
      <label className="flex min-h-8 items-center gap-2 border-t pt-2 text-xs">
        <input type="checkbox" checked={layers.showBrand} onChange={(e) => update({ showBrand: e.target.checked })} />
        Brand and page number
      </label>
      {layers.showBrand && <label className="flex min-h-8 items-center gap-2 text-xs">
        <input type="checkbox" checked={!!layers.masthead} onChange={(e)=>update({masthead:e.target.checked})}/> Editorial header
      </label>}
      {slide.assetId && <label className="flex min-h-8 items-center gap-2 text-xs">
        <input type="checkbox" checked={!!layers.captionBand} onChange={(e)=>update({captionBand:e.target.checked})}/> Separate caption band
      </label>}
    </section>
  );
}
