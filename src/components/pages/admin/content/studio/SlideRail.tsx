"use client";

import { useMemo, useEffect, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, Copy, LockKeyhole, Plus, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import { SlideCanvas } from "./SlideCanvas";
import { renderPriority } from "./render-queue";
import { maxSlides, minSlides } from "./slide-ops";
import type { MediaLoader, Slide } from "./types";

type Drop = { id: string; half: "before" | "after" } | null;

/**
 * The slide rail: thumbnails in order, with add, duplicate, delete and reorder. Dragging is a
 * shortcut; the move buttons and Alt + arrow keys do the same for keyboard and touch.
 */
export function SlideRail({ slides, selected, editable, canEditDeck, previewAllowed, assetFor, loadMedia, onSelect, onAdd, onDuplicate, onRemove, onMove, onDrop }: {
  slides: Slide[];
  selected: string;
  editable: boolean;
  canEditDeck: boolean;
  previewAllowed: boolean;
  assetFor: (slide: Slide) => Asset | undefined;
  loadMedia: MediaLoader;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (offset: -1 | 1) => void;
  onDrop: (id: string, overId: string, half: "before" | "after") => void;
}) {
  const deck = useMemo(() => ({ slides, assetFor }), [slides, assetFor]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const list = useRef<HTMLOListElement>(null);
  const position = slides.findIndex((slide) => slide.id === selected);
  // Keep the selected thumbnail in view by scrolling the rail only, never the page.
  useEffect(() => {
    const rail = list.current, item = rail?.children[position] as HTMLElement | undefined;
    if (!rail || !item) return;
    const box = rail.getBoundingClientRect(), target = item.getBoundingClientRect();
    if (target.top < box.top) rail.scrollTop -= box.top - target.top + 8;
    else if (target.bottom > box.bottom) rail.scrollTop += target.bottom - box.bottom + 8;
    if (target.left < box.left) rail.scrollLeft -= box.left - target.left + 8;
    else if (target.right > box.right) rail.scrollLeft += target.right - box.right + 8;
  }, [position, slides.length]);
  // The rail is a row on narrow screens and a column beside the canvas on wide ones.
  const half = (event: DragEvent<HTMLElement>): "before" | "after" => {
    const box = event.currentTarget.getBoundingClientRect();
    const vertical = box.height > 0 && window.matchMedia("(min-width: 1024px)").matches;
    return (vertical ? event.clientY - box.top < box.height / 2 : event.clientX - box.left < box.width / 2) ? "before" : "after";
  };
  return (
    <nav aria-label="Slides" className="flex min-h-0 min-w-0 flex-col gap-2">
      <ol ref={list} className="flex min-w-0 gap-2 overflow-x-auto p-1 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto">
        {slides.map((value, n) => {
          const current = value.id === selected;
          const marker = drop?.id === value.id && dragging !== value.id ? drop.half : null;
          return (
            <li
              key={value.id}
              className={cn("relative w-24 shrink-0 lg:w-full", dragging === value.id && "opacity-40")}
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
              {marker && <span aria-hidden="true" className={cn("pointer-events-none absolute z-10 rounded-full bg-primary", marker === "before" ? "inset-y-0 -left-1.5 w-1 lg:inset-x-0 lg:-top-1.5 lg:bottom-auto lg:left-0 lg:h-1 lg:w-auto" : "inset-y-0 -right-1.5 w-1 lg:inset-x-0 lg:-bottom-1.5 lg:top-auto lg:right-0 lg:h-1 lg:w-auto")} />}
              <button
                type="button"
                draggable={editable}
                aria-current={current ? "true" : undefined}
                data-rail-current={current ? "true" : undefined}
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
                  "group block w-full rounded-lg border bg-card p-1.5 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none",
                  current ? "border-primary ring-1 ring-primary" : "hover:border-ring",
                  editable && "cursor-grab active:cursor-grabbing",
                )}
              >
                <span className="pointer-events-none block overflow-hidden rounded-md border bg-muted">
                  <SlideCanvas slide={value} index={n} total={slides.length} asset={assetFor(value)} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} size="thumb" delay={350} priority={renderPriority.rail} />
                </span>
                <span className="mt-1 flex items-center justify-between gap-1 px-0.5 text-[11px] tabular-nums text-muted-foreground">
                  <span className={cn(current && "font-semibold text-foreground")}>{n + 1}</span>
                  <span className="flex items-center gap-1">
                    {value.type === "video" && <Video className="size-3" aria-hidden="true" />}
                    {value.locked && <LockKeyhole className="size-3" aria-hidden="true" />}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {canEditDeck && (
        <div className="flex flex-wrap items-center gap-1 lg:grid lg:grid-cols-5 lg:gap-0.5 lg:[&_button]:size-auto lg:[&_button]:h-7 lg:[&_button]:w-full" role="group" aria-label="Slide actions">
          <Button type="button" size="icon-sm" variant="outline" aria-label="Add a slide" title="Add a slide after the selected one" disabled={!editable || slides.length >= maxSlides} onClick={onAdd}><Plus aria-hidden="true" /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Duplicate the selected slide" title="Duplicate (Cmd/Ctrl + D)" disabled={!editable || position < 0 || slides.length >= maxSlides} onClick={() => onDuplicate(selected)}><Copy aria-hidden="true" /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Move the selected slide earlier" title="Move earlier (Alt + ↑)" disabled={!editable || position <= 0} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Move the selected slide later" title="Move later (Alt + ↓)" disabled={!editable || position < 0 || position >= slides.length - 1} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove the selected slide" title="Remove (Delete)" disabled={!editable || position < 0 || slides.length <= minSlides} onClick={() => onRemove(selected)}><Trash2 aria-hidden="true" /></Button>
        </div>
      )}
      {canEditDeck && <p className="hidden text-center text-[11px] leading-4 text-muted-foreground lg:block"><span className="block tabular-nums">{slides.length} of {maxSlides} slides</span><span className="block">Drag to reorder</span></p>}
    </nav>
  );
}
