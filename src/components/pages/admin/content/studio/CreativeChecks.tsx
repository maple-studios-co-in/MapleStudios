"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Palette, ArrowUpRight, Check, ScanLine } from "lucide-react";
import { reviewCarousel } from "../../../../../../shared/carousel-review.mjs";
import type { StudioController } from "./useCarouselStudio";
import { SlideCanvas } from "./SlideCanvas";
import { cn } from "@/lib/utils";
export function CreativeChecks({ s, inspect }: { s: StudioController; inspect: (id: string) => void }) {
  const { slides, assetFor } = s;
  const deck = useMemo(() => ({ slides, assetFor }), [slides, assetFor]);
  const { findings, groups } = useMemo(() => reviewCarousel(slides), [slides]);
  const [filter, set] = useState("");
  const rows = findings.filter((f) => !filter || f.group === filter);
  if (!slides.length) return <p>Add a slide to start a review.</p>;
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex items-start gap-3">
        <ScanLine aria-hidden className="mt-1 size-5 shrink-0" />
        <div>
          <h3 className="font-semibold">
            {findings.length
              ? findings.length + (findings.length === 1 ? " suggestion" : " suggestions")
              : "No issues detected by local checks"}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">Choose a slide or a suggestion to open it in the editor.</p>
        </div>
      </div>
      {s.editable&&s.studio?.capabilities.export&&<Button type="button" variant="outline" onClick={()=>s.setDialog("direction")}><Palette/>Compare art directions</Button>}
      <div role="group" aria-label="Review slides" className="flex min-w-0 gap-3 overflow-x-auto px-1 py-1">
        {slides.map((slide, i) => {
          const count = rows.filter((f) => f.index === i).length;
          return (
            <button
              type="button"
              key={slide.id}
              onClick={() => inspect(slide.id)}
              aria-label={"Edit slide " + (i + 1) + ", " + count + (count === 1 ? " suggestion" : " suggestions")}
              className="w-20 shrink-0 rounded-lg text-left outline-offset-2 sm:w-32"
            >
              <span
                className={cn(
                  "block overflow-hidden rounded-lg border",
                  count && "ring-2 ring-amber-600 ring-offset-1 ring-offset-background",
                )}
              >
                <SlideCanvas
                  slide={slide}
                  index={i}
                  total={slides.length}
                  deck={deck}
                  asset={assetFor(slide)}
                  size="thumb"
                  previewAllowed={!!s.studio?.capabilities.export}
                  loadMedia={s.loadMedia}
                />
              </span>
              <span className="mt-2 flex items-center justify-between text-xs font-medium">
                Slide {i + 1}
                {!!count && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-950">{count}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter findings">
        {[{ name: "", count: findings.length }, ...groups].map((g) => (
          <button
            key={g.name}
            type="button"
            aria-pressed={filter === g.name}
            onClick={() => set(g.name)}
            className={cn(
              "inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-sm",
              filter === g.name && "border-foreground bg-foreground text-background",
            )}
          >
            {g.name || "All"}
            {g.count ? (
              <span className="text-xs tabular-nums">{g.count}</span>
            ) : (
              <Check aria-label="Clear" className="size-3.5" />
            )}
          </button>
        ))}
      </div>
      <ol className="divide-y border-y">
        {rows.map((f) => (
          <li key={f.index + f.reason}>
            <button
              type="button"
              className="flex w-full items-start gap-3 py-4 text-left hover:bg-muted"
              onClick={() => inspect(slides[f.index].id)}
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-sm font-medium tabular-nums"
                aria-label={"Slide " + (f.index + 1)}
              >
                {String(f.index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted-foreground">
                  {f.group} · {f.severity === "fix" ? "Fix" : "Check"}
                  {slides[f.index].locked ? " · Locked" : ""}
                </span>
                <span className="my-1 block text-sm font-semibold">{f.reason}</span>
                <span className="block text-sm text-muted-foreground">{f.fix}</span>
              </span>
              <ArrowUpRight className="mt-2 size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      {!rows.length && <p className="text-sm">No automatic flags in this view.</p>}
      <p className="rounded-xl bg-muted p-4 text-sm leading-6">
        Before submitting, compare product details, lighting and crops across the photos. Verify claims against the
        source and read the closing line aloud.
      </p>
    </div>
  );
}
