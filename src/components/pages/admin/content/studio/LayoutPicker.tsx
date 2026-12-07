"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import { SlideCanvas } from "./SlideCanvas";
import { layoutGroups, originalGroup, withLayout, type LayoutOption } from "./picker-data";
import type { DeckContext, MediaLoader, Slide } from "./types";

/** Each layout drawn with the current slide's own copy, colors and image, so the choice is visible before it is made. */
export function LayoutPicker({ slide, index, total, options, asset, loadMedia, previewAllowed, deck, disabled, onChoose }: {
  slide: Slide;
  index: number;
  total: number;
  options: LayoutOption[];
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  /** The deck, so the collage cover's tile shows this deck's pictures. */
  deck?: DeckContext;
  disabled: boolean;
  onChoose: (layoutId: string) => void;
}) {
  const current = slide.layout ?? "";
  const key = JSON.stringify(slide);
  const previews = useMemo(() => {
    const base = JSON.parse(key) as Slide;
    return options.map((option) => ({ option, slide: withLayout(base as Slide & { layout?: string }, option.id) as Slide }));
  }, [key, options]);
  // Sections come from what the shared module says about each layout; without that they are one list.
  // A slide with an image is shown the layouts that put the text on it first.
  const hasImage = slide.type === "image" && !!slide.assetId;
  const groups = layoutGroups(previews, (preview) => preview.option, hasImage);
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Layout</legend>
      {groups.map((group) => (
        <div key={group.id || "all"} role="group" aria-label={group.title || undefined} className="space-y-1.5">
          {group.title && <p className="text-xs font-medium text-muted-foreground">{group.title}{group.id === originalGroup && hasImage ? " · the image stays in a box" : ""}</p>}
          {group.note && <p className="text-[11px] leading-4 text-muted-foreground">{group.note}</p>}
          <ul className="grid grid-cols-3 items-start gap-2">
            {group.items.map(({ option, slide: preview }) => {
              const chosen = option.id === current;
              const hint = option.media === "required" && !slide.assetId ? "Needs an image" : option.media === "none" && slide.assetId ? "Has no image area" : "";
              return (
                <li key={option.id || "classic"} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={chosen}
                    title={[option.description, hint && `${hint}.`].filter(Boolean).join(" ") || undefined}
                    onClick={() => onChoose(option.id)}
                    className={cn(
                      "block w-full rounded-lg border bg-card p-1 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 motion-reduce:transition-none",
                      chosen ? "border-primary ring-1 ring-primary" : "hover:border-ring",
                    )}
                  >
                    <span className="pointer-events-none block overflow-hidden rounded-md border bg-muted">
                      <SlideCanvas slide={preview} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} size="thumb" delay={500} label={`${option.name} layout preview`} />
                    </span>
                    <span className={cn("mt-1 block px-0.5 text-[11px] leading-[1.25]", chosen ? "font-semibold text-foreground" : "text-muted-foreground")}>{option.name}</span>
                    {hint && <span className="block px-0.5 text-[10px] leading-[1.3] text-amber-700">{hint}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </fieldset>
  );
}
