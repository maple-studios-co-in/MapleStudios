"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import { SlideCanvas } from "./SlideCanvas";
import { layoutLabel, withLayout, type LayoutOption } from "./picker-data";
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
  // Layouts are grouped when the shared module says what kind each is; otherwise they are one list.
  const kinds = [...new Set(previews.map(({ option }) => option.kind ?? ""))];
  const groups = kinds.length > 1 ? kinds.map((kind) => ({ kind, items: previews.filter(({ option }) => (option.kind ?? "") === kind) })) : [{ kind: "", items: previews }];
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Layout</legend>
      {groups.map((group) => (
        <div key={group.kind || "all"} className="space-y-1.5">
          {groups.length > 1 && <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{group.kind ? layoutLabel(group.kind) : "Basic"}</p>}
          <ul className="grid grid-cols-3 gap-2">
            {group.items.map(({ option, slide: preview }) => {
              const chosen = option.id === current;
              const hint = option.media === "required" && !slide.assetId ? "Made for an image" : option.media === "none" && slide.assetId ? "No place for the image" : "";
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
                      <SlideCanvas slide={preview} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} size="thumb" delay={500} label={`${option.name} layout preview`} />
                    </span>
                    <span className={cn("mt-1 block truncate px-0.5 text-[11px]", chosen ? "font-semibold text-foreground" : "text-muted-foreground")}>{option.name}</span>
                    {hint && <span className="block truncate px-0.5 text-[10px] text-amber-700">{hint}</span>}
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
