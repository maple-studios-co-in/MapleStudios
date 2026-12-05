"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import { SlideCanvas } from "./SlideCanvas";
import { withLayout, type LayoutOption } from "./picker-data";
import type { MediaLoader, Slide } from "./types";

/** Each layout drawn with the current slide's own copy, colors and image, so the choice is visible before it is made. */
export function LayoutPicker({ slide, index, total, options, asset, loadMedia, previewAllowed, disabled, onChoose }: {
  slide: Slide;
  index: number;
  total: number;
  options: LayoutOption[];
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  disabled: boolean;
  onChoose: (layoutId: string) => void;
}) {
  const current = slide.layout ?? "";
  const key = JSON.stringify(slide);
  const previews = useMemo(() => {
    const base = JSON.parse(key) as Slide;
    return options.map((option) => ({ option, slide: withLayout(base as Slide & { layout?: string }, option.id) as Slide }));
  }, [key, options]);
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Layout</legend>
      <ul className="grid grid-cols-3 gap-2">
        {previews.map(({ option, slide: preview }) => {
          const chosen = option.id === current;
          const needsImage = option.media === "required" && !slide.assetId;
          return (
            <li key={option.id || "classic"} className="min-w-0">
              <button
                type="button"
                aria-pressed={chosen}
                title={[option.description, needsImage ? "Needs an image on this slide." : ""].filter(Boolean).join(" ") || undefined}
                onClick={() => onChoose(option.id)}
                className={cn(
                  "block w-full rounded-lg border bg-card p-1 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 motion-reduce:transition-none",
                  chosen ? "border-primary ring-1 ring-primary" : "hover:border-ring",
                )}
              >
                <span className="pointer-events-none block overflow-hidden rounded-md border bg-muted">
                  <SlideCanvas slide={preview} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} size="thumb" delay={500} label={`${option.name} layout preview`} />
                </span>
                <span className={cn("mt-1 block truncate px-0.5 text-[11px]", chosen ? "font-semibold text-foreground" : "text-muted-foreground")}>{option.name}</span>
                {needsImage && <span className="block truncate px-0.5 text-[10px] text-amber-700">Needs an image</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
