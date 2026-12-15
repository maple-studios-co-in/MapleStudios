"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ImageOff } from "lucide-react";
import type { Asset } from "../api";
import type { MediaLoader } from "./types";

/** Reuse the editor's authenticated, cached media. Load only the visible pictures. */
function Picture({ asset, loadMedia }: { asset: Asset; loadMedia: MediaLoader }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let live = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || !live) return;
      observer.disconnect();
      void loadMedia(asset).then((media) => {
        if (!live) return;
        if (!(media instanceof HTMLImageElement)) throw new Error("Image required");
        const { naturalWidth: w, naturalHeight: h } = media;
        const size = Math.min(w, h);
        node.getContext("2d")?.drawImage(media, (w - size) / 2, (h - size) / 2, size, size, 0, 0, node.width, node.height);
        setState("ready");
      }).catch(() => { if (live) setState("failed"); });
    });
    observer.observe(node);
    return () => { live = false; observer.disconnect(); };
  }, [asset, loadMedia]);
  return (
    <>
      <canvas ref={canvas} width={192} height={192} className="block w-full rounded-md" aria-hidden="true" />
      {state !== "ready" && <span className="absolute inset-0 grid place-items-center text-xs text-muted-foreground">
        {state === "failed" ? "No preview" : "Loading…"}
      </span>}
    </>
  );
}

export function PicturePicker({ images, selected, loadMedia, onChange }: {
  images: Asset[];
  selected?: string;
  loadMedia: MediaLoader;
  onChange: (assetId: string | undefined) => void;
}) {
  const tile = "relative rounded-lg border bg-muted p-0.5 hover:border-ring focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-ring aria-pressed:ring-1 aria-pressed:ring-ring";
  return (
    <div role="group" aria-label="Pictures in this project" className="space-y-2">
      <p className="text-sm font-medium">Choose a picture</p>
      {selected && !images.some((image) => image.id === selected) && <p role="status" className="text-xs text-destructive">Picture unavailable. Reload the saved deck or choose another.</p>}
      <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto p-1 [scrollbar-width:thin]">
        <button type="button" className={tile} aria-pressed={!selected} onClick={() => onChange(undefined)}>
          <span className="flex aspect-square flex-col items-center justify-center gap-1 text-xs"><ImageOff className="size-4" aria-hidden="true" />None</span>
        </button>
        {images.map((asset, index) => (
          <button key={asset.id} type="button" aria-label={`Picture ${index + 1}`} className={tile} aria-pressed={selected === asset.id} onClick={() => onChange(asset.id)}>
            <Picture asset={asset} loadMedia={loadMedia} />
            {selected === asset.id && <span className="absolute right-1.5 bottom-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3.5" aria-hidden="true" /></span>}
          </button>
        ))}
      </div>
    </div>
  );
}
