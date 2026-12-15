"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { LockKeyhole, Plus, Video } from "lucide-react";
import { useWide } from "./editor-theme";
import { cn } from "@/lib/utils";
import { SlideCanvas } from "./SlideCanvas";
import { renderPriority } from "./render-queue";
import { maxSlides } from "./slide-ops";
import type { DeckContext, MediaLoader, Slide } from "./types";

type Drop = { id: string; half: "before" | "after" } | null;

/**
 * The slides in order: a desktop rail, a row under the canvas on smaller screens,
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
  const desktop = useWide("(min-width: 1024px)");
  const vertical = !grid && desktop;
  // Scroll only the thumbnails, including when the rail changes orientation.
  useEffect(() => {
    const rail = list.current, item = rail?.children[position] as HTMLElement | undefined;
    if (!rail || !item || grid) return;
    const box = rail.getBoundingClientRect(), target = item.getBoundingClientRect();
    if (vertical) {
      if (target.top < box.top) rail.scrollTop -= box.top - target.top + 8;
      else if (target.bottom > box.bottom) rail.scrollTop += target.bottom - box.bottom + 8;
    } else if (target.left < box.left) rail.scrollLeft -= box.left - target.left + 8;
    else if (target.right > box.right) rail.scrollLeft += target.right - box.right + 8;
  }, [position, slides.length, grid, vertical]);
  const half = (event: DragEvent<HTMLElement>): "before" | "after" => {
    const box = event.currentTarget.getBoundingClientRect();
    if (vertical) return event.clientY - box.top < box.height / 2 ? "before" : "after";
    return event.clientX - box.left < box.width / 2 ? "before" : "after";
  };
  return (
    <nav aria-label={grid ? "All slides" : "Slides"} data-focus-zone={grid ? undefined : "thumbs"}
      className={cn("min-w-0", !grid && "flex shrink-0 items-center bg-background", vertical ? "min-h-0 w-32 flex-col border-r xl:w-36" : !grid && "h-[84px] border-t")}>
      {vertical && <div className="flex h-14 w-full shrink-0 items-center justify-between px-4 text-sm font-semibold">
        Slides <span className="rounded-md bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{slides.length}</span>
      </div>}
      <ol ref={list} className={grid ? "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5" : vertical
        ? "flex min-h-0 w-full flex-1 flex-col items-center gap-4 overflow-y-auto px-2 py-2 [scrollbar-width:thin]"
        : "mx-auto flex max-w-full items-center gap-2 overflow-x-auto px-3 py-2 [scrollbar-width:thin]"}>
        {slides.map((value, n) => {
          const current = value.id === selected;
          const marker = drop?.id === value.id && dragging !== value.id ? drop.half : null;
          return (
            <li
              key={value.id}
              className={cn("relative shrink-0", grid ? "min-w-0" : vertical ? "w-[82px] xl:w-[92px]" : "w-[52px]", dragging === value.id && "opacity-40")}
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
              {marker && <span aria-hidden="true" className={cn("pointer-events-none absolute z-10 rounded-full bg-[var(--studio-select)]",
                vertical ? "inset-x-0 h-1" : "inset-y-0 w-1",
                vertical ? (marker === "before" ? "-top-2" : "-bottom-2") : (marker === "before" ? "-left-1" : "-right-1"))} />}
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
                  current ? "border-transparent ring-2 ring-[var(--studio-select)] ring-offset-2 ring-offset-background" : "hover:border-ring",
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
        {!grid && !vertical && canEditDeck && onAdd && (
          <li className="w-[52px] shrink-0">
            <button type="button" aria-label="Add a slide" title={slides.length >= maxSlides ? `A carousel has at most ${maxSlides} slides` : "Add a slide after the selected one"} disabled={!editable || slides.length >= maxSlides} onClick={onAdd}
              className="flex aspect-[4/5] w-full items-center justify-center rounded-md border border-dashed text-muted-foreground outline-offset-2 hover:border-ring hover:text-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-40">
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </li>
        )}
      </ol>
      {vertical && canEditDeck && onAdd && (
        <div className="w-full shrink-0 border-t p-3">
          <button type="button" aria-label="Add a slide" title="Add after the current slide" disabled={!editable || slides.length >= maxSlides} onClick={onAdd}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-[13px] font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
            <Plus className="size-4" aria-hidden="true" />Add slide
          </button>
        </div>
      )}
    </nav>
  );
}
