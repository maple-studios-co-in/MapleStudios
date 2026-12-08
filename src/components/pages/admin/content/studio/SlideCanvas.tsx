"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { Asset } from "../api";
import { message } from "../../business/api";
import { renderSlide } from "../carousel-renderer";
import { cn } from "@/lib/utils";
import { isAbort, queueRender, renderPriority } from "./render-queue";
import { collageKey, withoutMedia } from "./layout-module";
import type { DeckContext, MediaLoader, Slide } from "./types";

// `mid` is for a slide shown small on the canvas: the same drawing, kept at a size that is still sharp there.
const sizes = { full: [1080, 1350], mid: [648, 810], thumb: [324, 405] } as const;

/**
 * Draws one slide with the shared renderer. Thumbnails keep a small bitmap; the full canvas keeps
 * the last good drawing on screen while a newer one is prepared, so typing does not flicker.
 */
export function SlideCanvas({ slide, index, total, asset, loadMedia, previewAllowed, deck, size = "full", delay = 0, priority = renderPriority.picker, explain = false, className, label, onError }: {
  slide: Slide;
  index: number;
  total: number;
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  /** The deck this slide belongs to. A collage cover draws the other slides' pictures from it; without it the cover falls back. */
  deck?: DeckContext;
  size?: keyof typeof sizes;
  /** Milliseconds to wait for further edits before redrawing. */
  delay?: number;
  /** Who goes first when several slides are waiting to be drawn; see `renderPriority`. */
  priority?: number;
  /** For thumbnails: print the renderer's message under the picture as well as marking it. */
  explain?: boolean;
  className?: string;
  label?: string;
  /** Reports the renderer's refusal (or its absence) so a parent can explain it next to the canvas. */
  onError?: (error: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  // Which slide the bitmap on screen shows. An error for another slide must not be laid over it.
  const drawnFor = useRef<string | null>(null);
  const report = useRef(onError);
  report.current = onError;
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [width, height] = sizes[size];
  // The deck is read when a drawing starts. A new drawing is started for a collage cover whenever the
  // pictures it shows change (reorder, replace, remove), and for no other reason to do with the deck.
  const deckRef = useRef(deck);
  deckRef.current = deck;
  const pictures = collageKey(slide.layout, deck && previewAllowed ? deck.slides : undefined, index);
  useEffect(() => {
    let live = true;
    // A render that is superseded or unmounted while it waits is dropped from the queue, not drawn.
    const superseded = new AbortController();
    const drawing = !previewAllowed && slide.assetId ? { ...slide, assetId: undefined } : slide;
    const timer = window.setTimeout(() => {
      void queueRender(async () => {
        if (!live) return;
        const around = deckRef.current;
        // Someone who may not download media is shown every slide without its picture, the cover included.
        const canvas = await renderSlide(drawing, index, total, asset, loadMedia,
          around ? { slides: previewAllowed ? around.slides : withoutMedia(around.slides), asset: around.assetFor } : undefined);
        try {
          const target = ref.current;
          if (!live || !target) return;
          target.width = width;
          target.height = height;
          target.getContext("2d")?.drawImage(canvas, 0, 0, width, height);
          drawn.current = true;
          drawnFor.current = slide.id;
          setError("");
          setLoading(false);
          report.current?.("");
        } finally {
          // Rendering creates a temporary full-size bitmap; release it after copying.
          canvas.width = 0;
          canvas.height = 0;
        }
      }, { priority, signal: superseded.signal }).catch((e) => {
        if (!live || isAbort(e)) return;
        setError(message(e));
        setLoading(false);
        report.current?.(message(e));
      });
    }, drawn.current ? delay : 0);
    return () => {
      live = false;
      window.clearTimeout(timer);
      superseded.abort();
    };
  }, [slide, index, total, asset, loadMedia, previewAllowed, width, height, delay, priority, pictures]);
  useEffect(() => {
    const canvas = ref.current;
    return () => {
      // Closing a gallery releases its backing stores immediately.
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    };
  }, []);
  const shown = drawn.current && drawnFor.current === slide.id;
  const stale = !!error && shown;
  return (
    <div className={cn("relative w-full", className)}>
      <canvas
        ref={ref}
        width={width}
        height={height}
        className={cn("block aspect-[4/5] w-full rounded-[inherit]", (loading && !drawn.current) || (error && !shown) ? "invisible" : "", stale && "opacity-40")}
        role="img"
        aria-label={label ?? `Slide ${index + 1}: ${slide.heading || "Untitled slide"}. ${slide.body}`}
      />
      {loading && !drawn.current && (
        <div className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-muted text-xs text-muted-foreground" role="status">
          {size !== "thumb" ? "Rendering slide…" : <span className="sr-only">Rendering slide…</span>}
        </div>
      )}
      {error && size !== "thumb" && (
        <div className={cn("absolute flex items-center justify-center rounded-[inherit] p-5 text-center text-sm text-destructive", stale ? "inset-x-3 bottom-3 rounded-md border bg-background/95 p-3 shadow-sm" : "inset-0 border bg-background")} role="alert">
          {error}
        </div>
      )}
      {error && size === "thumb" && (
        <div className={cn("absolute inset-0 flex items-center justify-center rounded-[inherit]", !stale && "border bg-background")} title={error}>
          <TriangleAlert className="size-5 text-destructive" aria-hidden="true" />
          <span className="sr-only">{error}</span>
        </div>
      )}
      {error && size === "thumb" && explain && <p role="alert" className="mt-1 text-[11px] leading-4 text-destructive">{error}</p>}
    </div>
  );
}
