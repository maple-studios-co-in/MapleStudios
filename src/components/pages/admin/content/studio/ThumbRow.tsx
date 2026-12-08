"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { LockKeyhole, Plus, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { SlideCanvas } from "./SlideCanvas";
import { renderPriority } from "./render-queue";
import { maxSlides } from "./slide-ops";
import type { DeckContext, MediaLoader, Slide } from "./types";

type Drop = { id: string; half: "before" | "after" } | null;

/**
 * The slides as small thumbnails in order: a centred row under the canvas with an add tile at its end,
 * or, as `grid`, the overview of every slide at once. Dragging reorders; the move items in a slide's
 * menu and Alt + arrow keys do the same for keyboard and touch.
 */
export function ThumbRow({ slides, selected, deck, editable, canEditDeck, previewAllowed, loadMedia, variant = "row", onSelect, onAdd, onDrop }: {
  slides: Slide[];
  selected: string;
  deck: DeckContext;
  editable: boolean;
  canEditDeck: boolean;
  previewAllowed: boolean;
  loadMedia: MediaLoader;
  variant?: "row" | "grid";
  onSelect: (id: string) => void;
  onAdd?: () => void;
  onDrop: (id: string, overId: string, half: "before" | "after") => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const list = useRef<HTMLOListElement>(null);
  const position = slides.findIndex((slide) => slide.id === selected);
  const grid = variant === "grid";
  // Keep the selected thumbnail in view by scrolling the row only, never the page.
  useEffect(() => {
    const rail = list.current, item = rail?.children[position] as HTMLElement | undefined;
    if (!rail || !item || grid) return;
    const box = rail.getBoundingClientRect(), target = item.getBoundingClientRect();
    if (target.left < box.left) rail.scrollLeft -= box.left - target.left + 8;
    else if (target.right > box.right) rail.scrollLeft += target.right - box.right + 8;
  }, [position, slides.length, grid]);
  const half = (event: DragEvent<HTMLElement>): "before" | "after" => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX - box.left < box.width / 2 ? "before" : "after";
  };
  return (
    <nav aria-label={grid ? "All slides" : "Slides"} data-focus-zone={grid ? undefined : "thumbs"} 
      // In a short, wide window the row gives its height to the slides: the filmstrip already shows them all, the overview reorders them and a slide's menu adds one.
      className={cn("min-w-0", !grid && "flex h-[84px] shrink-0 items-center border-t bg-background md:[@media(max-height:700px)]:hidden")}>
      <ol ref={list} className={grid ? "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5" : "mx-auto flex max-w-full items-center gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:thin]"}>
        {slides.map((value, n) => {
          const current = value.id === selected;
          const marker = drop?.id === value.id && dragging !== value.id ? drop.half : null;
          return (
            <li
              key={value.id}
              className={cn("relative shrink-0", grid ? "min-w-0" : "w-[52px]", dragging === value.id && "opacity-40")}
              onDragOver={(event) => {
                if (!dragging || !editable) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const next = half(event);
                setDrop((old) => (old?.id === value.id && old.half === next ? old : { id: value.id, half: next }));
              }}
              onDrop={(event) => {
                if (!dragging || !editable) return;
                event.preventDefault();
                onDrop(dragging, value.id, half(event));
                setDragging(null);
                setDrop(null);
              }}
            >
              {marker && <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 z-10 w-1 rounded-full bg-[var(--studio-select)]", marker === "before" ? "-left-1" : "-right-1")} />}
              <button
                type="button"
                draggable={editable}
                aria-current={current ? "true" : undefined}
                data-rail-current={current && !grid ? "true" : undefined}
                aria-label={`Slide ${n + 1} of ${slides.length}: ${value.heading || "Untitled slide"}${value.locked ? ", protected from AI" : ""}${value.type === "video" ? ", video" : ""}`}
                onClick={() => onSelect(value.id)}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  // A private type, so dropping a slide on a text field inserts nothing.
                  event.dataTransfer.setData("application/x-maple-slide", value.id);
                  setDragging(value.id);
                }}
                onDragEnd={() => { setDragging(null); setDrop(null); }}
                className={cn(
                  "relative block w-full overflow-hidden rounded-md border bg-card outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] motion-reduce:transition-none",
                  current ? "border-[var(--studio-select)] ring-1 ring-[var(--studio-select)]" : "hover:border-ring",
                  editable && "cursor-grab active:cursor-grabbing",
                )}
              >
                <span className="pointer-events-none block">
                  <SlideCanvas slide={value} index={n} total={slides.length} asset={deck.assetFor(value)} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} size="thumb" delay={350} priority={renderPriority.rail} />
                </span>
                <span className="pointer-events-none absolute left-0.5 top-0.5 flex items-center gap-0.5 rounded bg-black/65 px-1 text-[10px] font-medium leading-4 tabular-nums text-white">
                  {n + 1}
                  {value.type === "video" && <Video className="size-2.5" aria-hidden="true" />}
                  {value.locked && <LockKeyhole className="size-2.5" aria-hidden="true" />}
                </span>
              </button>
              {grid && <p className="mt-1 truncate text-xs text-muted-foreground">{value.heading || "Untitled slide"}</p>}
            </li>
          );
        })}
        {!grid && canEditDeck && onAdd && (
          <li className="w-[52px] shrink-0">
            <button type="button" aria-label="Add a slide" title={slides.length >= maxSlides ? `A carousel has at most ${maxSlides} slides` : "Add a slide after the selected one"} disabled={!editable || slides.length >= maxSlides} onClick={onAdd}
              className="flex aspect-[4/5] w-full items-center justify-center rounded-md border border-dashed text-muted-foreground outline-offset-2 hover:border-ring hover:text-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-40">
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </li>
        )}
      </ol>
    </nav>
  );
}
