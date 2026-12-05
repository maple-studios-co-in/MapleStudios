"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { contentApi, readAsset, type Asset } from "../api";
import { cn } from "@/lib/utils";
import { SlideCanvas } from "./SlideCanvas";
import type { MediaLoader, Slide, Studio } from "./types";

type Cover = { slide: Slide; total: number; asset?: Asset; media: boolean };
const maxMediaBytes = 6 * 1024 * 1024;
const covers = new Map<string, Promise<Cover | null>>();
const images = new Map<string, Promise<HTMLImageElement>>();
const never = typeof AbortController === "undefined" ? undefined : new AbortController();
let line: Promise<unknown> = Promise.resolve();

/** One deck at a time, so a board full of carousels does not open dozens of requests at once. */
function loadCover(projectId: string, itemId: string, revision: number): Promise<Cover | null> {
  const key = `${projectId}:${itemId}:${revision}`;
  const known = covers.get(key);
  if (known) return known;
  const request = line.then(async () => {
    const studio = await contentApi<Studio>(`/projects/${projectId}/items/${itemId}/studio`);
    const slide = studio.deck.slides[0];
    if (!slide) return null;
    const asset = studio.assets?.find((entry) => entry.id === slide.assetId);
    // Media is drawn only for people who may download it, and only when it is a reasonably small image.
    const media = !!asset && studio.capabilities.export && asset.mime.startsWith("image/") && asset.size <= maxMediaBytes;
    return { slide, total: studio.deck.slides.length, asset, media };
  });
  line = request.catch(() => undefined);
  const settled = request.catch(() => null);
  covers.set(key, settled);
  if (covers.size > 200) covers.delete(covers.keys().next().value!);
  return settled;
}

function loaderFor(projectId: string): MediaLoader {
  return (asset) => {
    const key = `${projectId}:${asset.id}`;
    const known = images.get(key);
    if (known) return known;
    const request = readAsset(projectId, asset, never!.signal).then((blob) => new Promise<HTMLImageElement>((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const image = new window.Image();
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This media could not be decoded.")); };
      image.src = url;
    }));
    images.set(key, request);
    void request.catch(() => images.delete(key));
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
  const [cover, setCover] = useState<Cover | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    let live = true;
    setCover(null);
    setFailed(false);
    const start = () => void loadCover(projectId, itemId, revision).then((value) => { if (live) setCover(value); });
    if (typeof IntersectionObserver === "undefined") { start(); return () => { live = false; }; }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      start();
    }, { rootMargin: "120px" });
    observer.observe(node);
    return () => { live = false; observer.disconnect(); };
  }, [projectId, itemId, revision]);
  const loadMedia = useMemo(() => loaderFor(projectId), [projectId]);
  return (
    <span ref={frame} className={cn("relative block aspect-[4/5] shrink-0 overflow-hidden rounded-md border bg-muted", className)}>
      {cover && !failed ? (
        <SlideCanvas slide={cover.slide} index={0} total={cover.total} asset={cover.asset} loadMedia={loadMedia} previewAllowed={cover.media} size="thumb"
          label={`First slide: ${cover.slide.heading || "Untitled slide"}`} onError={(error) => { if (error) setFailed(true); }} />
      ) : (
        <span className="flex size-full items-center justify-center">{fallback}</span>
      )}
    </span>
  );
}
