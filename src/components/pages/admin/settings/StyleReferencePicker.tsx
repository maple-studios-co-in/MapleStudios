"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { sessionFetch } from "@/lib/admin/session-client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { assetUrl, contentApi } from "../content/api";
import { message } from "../business/api";
import { imageLabel, isChosen, mergeImages, referenceLimit, toggleReference, type StoredImage, type StyleReference } from "./style-references";

type Page = { projectId: string; images: StoredImage[]; nextCursor: string | null };

/** A stored image. It is private, so it is fetched with the session and shown from memory. */
function Thumbnail({ reference, alt }: { reference: StyleReference; alt: string }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    setSrc("");
    setFailed(false);
    void (async () => {
      const response = await sessionFetch(assetUrl(reference.projectId, reference.assetId), { signal: controller.signal });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("unavailable");
      url = URL.createObjectURL(await response.blob());
      if (controller.signal.aborted) URL.revokeObjectURL(url);
      else setSrc(url);
    })().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [reference.projectId, reference.assetId]);
  if (failed) return <div className="flex aspect-square items-center justify-center rounded-md border bg-muted p-2 text-center text-xs text-muted-foreground">This image is missing or is not one you can open.</div>;
  if (!src) return <div role="img" className="aspect-square animate-pulse rounded-md border bg-muted" aria-label={`Loading: ${alt}`} />;
  // eslint-disable-next-line @next/next/no-img-element -- a private image held in memory, not a remote URL
  return <img src={src} alt={alt} className="aspect-square w-full rounded-md border object-cover" />;
}

/**
 * Picks a style's reference images (three at most) from the images already stored in Maple, by looking at them.
 * It replaces typing a project ID and an asset ID. What is listed is what the server says this owner could approve.
 */
export function StyleReferencePicker({ references, onChange }: { references: StyleReference[]; onChange: (next: StyleReference[]) => void }) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [images, setImages] = useState<StoredImage[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (from?: string) => {
    setLoading(true);
    setError("");
    try {
      const page = await contentApi<Page>(`/studio/styles/reference-images${from ? `?cursor=${encodeURIComponent(from)}` : ""}`);
      setProjectId(page.projectId);
      setImages((listed) => mergeImages(from ? listed : [], page.images));
      setCursor(page.nextCursor);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }, []);
  // The list is loaded the first time the picker is opened, not with the page: most visits do not touch it.
  useEffect(() => {
    if (open && cursor === undefined && !loading && !error) void load();
  }, [open, cursor, loading, error, load]);
  const full = references.length >= referenceLimit;
  const known = (reference: StyleReference) => (reference.projectId === projectId ? images.find((image) => image.assetId === reference.assetId) : undefined);
  return (
    <div className="space-y-3">
      {references.length > 0 && (
        <ul className="grid grid-cols-3 gap-3 sm:max-w-md">
          {references.map((reference, index) => (
            <li key={`${reference.projectId}:${reference.assetId}`} className="space-y-1">
              <Thumbnail reference={reference} alt={`Reference image ${index + 1}: ${imageLabel(known(reference))}`} />
              <p className="truncate text-xs text-muted-foreground" title={imageLabel(known(reference))}>{imageLabel(known(reference))}</p>
              <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => onChange(references.filter((_, i) => i !== index))}>
                Remove<span className="sr-only"> reference image {index + 1}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="outline" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((value) => !value)}>
        {open ? "Hide stored images" : references.length ? "Change reference images" : "Choose reference images"}
      </Button>
      {open && (
        <div id={panel} className="space-y-3 rounded-lg border p-3">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {full ? `Three are chosen, which is the most a style can have. Remove one to choose another.` : `Choose up to ${referenceLimit}. ${references.length} chosen.`}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}{" "}
              <button type="button" className="underline" onClick={() => void load()}>Try again</button>
            </p>
          )}
          {!error && !loading && cursor === null && images.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No stored images to choose from yet. Add an image to a creative in Maple Studios Marketing (PNG, JPEG or WebP, 4 MB or smaller), then open this again.
            </p>
          )}
          {!error && !loading && !!cursor && images.length === 0 && (
            <p className="text-sm text-muted-foreground">None of the newest stored files can be used as a reference image. Older ones may be.</p>
          )}
          {images.length > 0 && (
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {images.map((image) => {
                const reference = { projectId, assetId: image.assetId }, chosen = isChosen(references, reference), label = imageLabel(image);
                return (
                  <li key={image.assetId}>
                    <button
                      type="button"
                      aria-pressed={chosen}
                      disabled={full && !chosen}
                      title={label}
                      onClick={() => onChange(toggleReference(references, reference))}
                      className={cn(
                        "block w-full rounded-lg border bg-card p-1 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 motion-reduce:transition-none",
                        chosen ? "border-primary ring-1 ring-primary" : "hover:border-ring",
                      )}
                    >
                      <Thumbnail reference={reference} alt={label} />
                      <span className={cn("mt-1 block truncate px-0.5 text-[11px]", chosen ? "font-semibold text-foreground" : "text-muted-foreground")}>{chosen ? "Chosen · " : ""}{image.title.trim() || "Untitled creative"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {loading && <p className="text-sm text-muted-foreground" role="status">Loading stored images…</p>}
          {!loading && cursor && (
            <Button type="button" variant="outline" size="sm" onClick={() => void load(cursor)}>{images.length ? "Show more images" : "Look at older images"}</Button>
          )}
        </div>
      )}
    </div>
  );
}
