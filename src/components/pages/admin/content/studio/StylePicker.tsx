"use client";

import { Check } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { SlideCanvas } from "./SlideCanvas";
import { optionalStyleTokens, type StyleView } from "./picker-data";
import type { MediaLoader, Slide } from "./types";

const noMedia: MediaLoader = () => Promise.reject(new Error("Style samples carry no media."));

/** A sample slide in the style's own colors, type and footer, built from the first approved example. */
function sampleSlide(style: StyleView): Slide | null {
  const sample = style.sample;
  if (!sample) return null;
  // Whatever else the style sets (a panel shape, a heading case, an example's spec line or button) rides along for the renderer.
  const extras = Object.fromEntries([...optionalStyleTokens, "spec", "button"].flatMap((key) => (sample[key as keyof typeof sample] ? [[key, sample[key as keyof typeof sample]]] : [])));
  return {
    id: `style:${style.id}:${style.revision}`, type: "image", heading: sample.heading, body: sample.body, visualPrompt: "",
    background: sample.background, textColor: sample.textColor, accent: sample.accent, font: sample.font, footer: sample.footer || undefined,
    layout: (sample.layout ?? "cover") as Slide["layout"], locked: false, sourceIds: [], ...extras,
  };
}

/**
 * Every available style as a rendered sample. A style the API lists without its design tokens (which
 * is all a non-owner receives today) appears as a named tile instead.
 */
export function StylePicker({ styles, value, disabled, legend, columns = 3, onChoose }: {
  styles: StyleView[];
  value?: string;
  disabled?: boolean;
  legend: string;
  columns?: 2 | 3 | 4;
  onChoose: (style: StyleView) => void;
}) {
  const samples = useMemo(() => styles.map((style) => ({ style, slide: sampleSlide(style) })), [styles]);
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">{legend}</legend>
      {!styles.length && <p className="text-xs text-muted-foreground">No active styles are available.</p>}
      <ul className={cn("grid gap-2", columns === 2 ? "grid-cols-2" : columns === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
        {samples.map(({ style, slide }) => {
          const chosen = style.id === value;
          return (
            <li key={style.id} className="min-w-0">
              <button
                type="button"
                aria-pressed={value === undefined ? undefined : chosen}
                title={style.description ?? `${style.name} · v${style.revision}`}
                aria-label={style.description ? `${style.name}, version ${style.revision}. ${style.description}` : undefined}
                onClick={() => onChoose(style)}
                className={cn(
                  "relative block w-full rounded-xl border bg-card p-1.5 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 motion-reduce:transition-none",
                  chosen ? "border-ring ring-1 ring-ring" : "hover:border-ring",
                )}
              >
                {chosen && <span className="absolute top-3 right-3 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground shadow"><Check className="size-3.5" aria-hidden="true" /></span>}
                <span className="pointer-events-none block overflow-hidden rounded-md border bg-muted">
                  {slide ? (
                    <SlideCanvas slide={slide} index={0} total={6} loadMedia={noMedia} previewAllowed size="thumb" label={`${style.name} style sample`} />
                  ) : (
                    <span className="flex aspect-[4/5] flex-col items-center justify-center gap-1 p-2 text-center">
                      <span className="text-xs font-semibold leading-4 text-foreground">{style.name}</span>
                      <span className="text-[10px] leading-3 text-muted-foreground">Sample not included for your role</span>
                    </span>
                  )}
                </span>
                <span className={cn("mt-1.5 block truncate px-0.5 text-xs", chosen ? "font-semibold text-foreground" : "text-muted-foreground")}>{style.name}<span className="sr-only"> · v{style.revision}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
