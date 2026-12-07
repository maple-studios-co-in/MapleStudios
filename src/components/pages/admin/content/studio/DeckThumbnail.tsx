"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { contentApi, readAsset, type Asset } from "../api";
import { cn } from "@/lib/utils";
import { SlideCanvas } from "./SlideCanvas";
import { createQueue, isAbort, renderPriority } from "./render-queue";
import { collageKey, isCollageLayout } from "./layout-module";
import type { MediaLoader, Slide, Studio } from "./types";

// `slides` and `assets` are kept for a collage cover, which is drawn from the deck's other pictures.
type Cover = { slide: Slide; total: number; asset?: Asset; media: boolean; slides: Slide[]; assets: Asset[] };
const maxMediaBytes = 6 * 1024 * 1024;
const covers = new Map<string, Promise<Cover | null>>();
const images = new Map<string, Promise<HTMLImageElement>>();
/** Deck lookups for the board: two at a time, and one that is no longer wanted never starts. */
const lookups = createQueue({ concurrency: 2, timeout: 30000, timeoutMessage: "The deck took too long to load." });

// Thumbnails stand down while an item is open: their waiting lookups are dropped and their media
// downloads are aborted, so the board never competes with the editor. They pick up again when it closes.
let holds = 0;
let mediaAbort = typeof AbortController === "undefined" ? undefined : new AbortController();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const paused = () => holds > 0;
/** Call when an item view opens; call the returned function when it closes. */
export function holdDeckThumbnails() {
  let released = false;
  if (++holds === 1) {
    lookups.clearWaiting();
    mediaAbort?.abort();
    images.clear();
    listeners.forEach((listener) => listener());
  }
  return () => {
    if (released) return;
    released = true;
    if (--holds === 0) {
      mediaAbort = typeof AbortController === "undefined" ? undefined : new AbortController();
      listeners.forEach((listener) => listener());
    }
  };
}

function loadCover(projectId: string, itemId: string, revision: number, signal: AbortSignal): Promise<Cover | null> {
  const key = `${projectId}:${itemId}:${revision}`;
  const known = covers.get(key);
  if (known) return known;
  const request = lookups.run(async () => {
    const studio = await contentApi<Studio>(`/projects/${projectId}/items/${itemId}/studio`);
    const slide = studio.deck.slides[0];
    if (!slide) return null;
    const asset = studio.assets?.find((entry) => entry.id === slide.assetId);
    // Media is drawn only for people who may download it, and only when it is a reasonably small image.
    const drawable = (entry?: Asset) => !!entry && studio.capabilities.export && entry.mime.startsWith("image/") && entry.size <= maxMediaBytes;
    // A collage cover needs the other slides' pictures instead of its own, under the same rule for each of them.
    const sources = isCollageLayout(slide.layout) ? collageKey(slide.layout, studio.deck.slides, 0).split(",").filter(Boolean).map((source) => source.split(":")[1]) : [];
    const media = sources.length >= 2 ? sources.every((id) => drawable(studio.assets?.find((entry) => entry.id === id))) : drawable(asset);
    return { slide, total: studio.deck.slides.length, asset, media, slides: studio.deck.slides, assets: studio.assets ?? [] };
  }, { signal });
  covers.set(key, request);
  // Only an answer is remembered. A failed or dropped lookup is tried again the next time the card is shown.
  void request.catch(() => { if (covers.get(key) === request) covers.delete(key); });
  if (covers.size > 200) covers.delete(covers.keys().next().value!);
  return request;
}

function loaderFor(projectId: string): MediaLoader {
  return (asset) => {
    const key = `${projectId}:${asset.id}`;
    const known = images.get(key);
    if (known) return known;
    if (!mediaAbort || paused()) return Promise.reject(Object.assign(new Error("Cancelled."), { name: "AbortError" }));
    const request = readAsset(projectId, asset, mediaAbort.signal).then((blob) => new Promise<HTMLImageElement>((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const image = new window.Image();
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This media could not be decoded.")); };
      image.src = url;
    }));
    images.set(key, request);
    void request.catch(() => { if (images.get(key) === request) images.delete(key); });
    if (images.size > 40) images.delete(images.keys().next().value!);
    return request;
  };
}

/**
 * The first slide of an item's carousel, drawn with the shared renderer once the card scrolls into
 * view. Items without a deck, or decks this account cannot read, show the fallback instead.
 */
export function DeckThumbnail({ projectId, itemId, revision, fallback, className }: {
  projectId: string;
  itemId: string;
  revision: number;
  fallback: ReactNode;
  className?: string;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const held = useSyncExternalStore(subscribe, paused, () => false);
  const [cover, setCover] = useState<Cover | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const node = frame.current;
    if (!node || held) return;
    let live = true;
    // Leaving the page, or an item opening over the board, withdraws a lookup that has not started.
    const unwanted = new AbortController();
    setFailed(false);
    const start = () => {
      if (paused()) return;
      void loadCover(projectId, itemId, revision, unwanted.signal)
        .then((value) => { if (live) setCover(value); })
        .catch((error) => {
          if (!live) return;
          // A lookup shared with another card may have been withdrawn by that card; ask again for this one.
          if (isAbort(error)) { if (!unwanted.signal.aborted) start(); } else setCover(null);
        });
    };
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "undefined") start();
    else {
      observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer?.disconnect();
        start();
      }, { rootMargin: "120px" });
      observer.observe(node);
    }
    return () => { live = false; observer?.disconnect(); unwanted.abort(); };
  }, [projectId, itemId, revision, held]);
  const loadMedia = useMemo(() => loaderFor(projectId), [projectId]);
  const deck = useMemo(() => (cover ? { slides: cover.slides, assetFor: (entry: Slide) => cover.assets.find((asset) => asset.id === entry.assetId) } : undefined), [cover]);
  return (
    <span ref={frame} className={cn("relative block aspect-[4/5] shrink-0 overflow-hidden rounded-md border bg-muted", className)}>
      {cover && !failed ? (
        <SlideCanvas slide={cover.slide} index={0} total={cover.total} asset={cover.asset} loadMedia={loadMedia} previewAllowed={cover.media} deck={deck} size="thumb" priority={renderPriority.board}
          label={`First slide: ${cover.slide.heading || "Untitled slide"}`} onError={(error) => { if (error) setFailed(true); }} />
      ) : (
        <span className="flex size-full items-center justify-center">{fallback}</span>
      )}
    </span>
  );
}
