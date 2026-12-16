"use client";

import { BrandDirection } from "./BrandDirection";
import { useState } from "react";
import { Images, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { message } from "../business/api";
import { contentApi } from "./api";
import type { Direction } from "./carousel-brief";
import { visualProblem, type Visual } from "./brand-identity";

type Suggestion = { voice: string; visual: Visual; costMicros?: number };
type Brief = {
  name: string;
  offer: string;
  goal: string;
  audience: string;
  voice: string;
  example: string;
  avoid: string;
};
type Quote = { model: string; provider: string; maximum?: number; token: string };
const names: Record<Direction, string> = {
  "field-guide": "Field guide",
  "photo-essay": "Photo essay",
  "bold-type": "Bold type",
};

// One small flattened raster stays below the API's JSON limit, even on phones.
// Never send input files, filenames, EXIF metadata or image URLs.
async function makeSheet(files: File[]) {
  if (
    !files.length ||
    files.length > 3 ||
    files.some((f) => f.size > 8 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(f.type))
  )
    throw Error("Choose one to three PNG, JPEG or WebP images up to 8 MB each.");
  const tiles: ImageBitmap[] = [];
  try {
    for (const file of files) {
      const source = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = source;
        await image.decode();
        const scale = Math.min(1, 440 / Math.max(image.naturalWidth, image.naturalHeight));
        const bitmap = await createImageBitmap(image, {
          resizeWidth: Math.max(1, Math.round(image.naturalWidth * scale)),
          resizeHeight: Math.max(1, Math.round(image.naturalHeight * scale)),
          resizeQuality: "high",
        });
        tiles.push(bitmap);
      } finally {
        URL.revokeObjectURL(source);
      }
    }
    const canvas = document.createElement("canvas");
    for (const size of [220, 180, 156, 128, 104, 88, 72]) {
      canvas.width = size * tiles.length;
      canvas.height = Math.round(size * 1.15);
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      tiles.forEach((t, i) => {
        const scale = Math.min(size / t.width, canvas.height / t.height);
        const w = t.width * scale,
          h = t.height * scale;
        ctx.drawImage(t, i * size + (size - w) / 2, (canvas.height - h) / 2, w, h);
      });
      const sheet = canvas.toDataURL("image/png").split(",")[1];
      if (sheet && sheet.length <= 76000 && canvas.width * canvas.height <= 160000) return sheet;
    }
    throw Error("Try one smaller reference.");
  } finally {
    tiles.forEach((t) => t.close());
  }
}

export function BrandReferences({
  root,
  revision,
  details,
  visual,
  onChange,
  onReview,
  canAnalyse,
  setBusy,
}: {
  root: string;
  revision: number;
  details: Brief;
  visual?: Visual;
  onChange: (next: Visual | undefined, voice?: string) => void;
  onReview: (v: boolean) => void;
  canAnalyse: boolean;
  setBusy: (v: boolean) => void;
}) {
  const [sheet, setSheet] = useState(""),
    [quote, setQuote] = useState<Quote>(),
    [review, setReview] = useState<Suggestion>();
  const [error, setError] = useState(""),
    [progress, setProgress] = useState("");
  const [useVoice, setUseVoice] = useState(false);
  const shown = review?.visual ?? visual;
  const src = "data:image/png;base64," + sheet;
  const endpoint = root + "/creative-settings/analyse";
  async function request(files?: File[]) {
    setError("");
    setBusy(true);
    setQuote(undefined);
    setReview(undefined);
    setUseVoice(false);
    try {
      if (files) {
        setSheet("");
        setProgress("Preparing a small contact sheet…");
        const sheet = await makeSheet(files);
        setSheet(sheet);
        setProgress("Checking the project budget…");
        setQuote(await contentApi<Quote>(endpoint, "POST", { revision, details, sheet }));
      } else if (quote) {
        setProgress("Reading colour, composition and type…");
        setReview(
          await contentApi<Suggestion>(endpoint, "POST", {
            revision,
            details,
            sheet,
            confirm: { token: quote.token, eventId: crypto.randomUUID() },
          }),
        );
        onReview(true);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }
  function change(patch: Partial<Visual>) {
    if (!shown) return;
    const updated = { ...shown, ...patch };
    if (review) setReview({ ...review, visual: updated });
    else onChange(updated);
  }
  function reset() {
    onReview(false);
    setReview(undefined);
    setSheet("");
    setQuote(undefined);
    setError("");
  }
  return (
    <div className="space-y-4 text-sm">
      {canAnalyse && !review && (
        <div className="rounded-xl border border-dashed bg-muted/20 p-4">
          <label className="flex cursor-pointer items-center gap-3 rounded-lg has-[:focus-visible]:ring-2">
            <Images aria-hidden className="size-5 shrink-0" />
            <span>
              <span className="block font-medium">{sheet ? "Replace references" : "Choose up to three images"}</span>
              <span className="text-xs text-muted-foreground">PNG, JPEG or WebP · 8 MB each</span>
            </span>
            <input
              type="file"
              className="sr-only"
              multiple
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) void request(files);
              }}
            />
          </label>
          <p className="mt-3 text-xs text-muted-foreground">
            Use work you have permission to share. A small preview goes to this project for a quote. Only Analyse sends
            the preview and brief to the AI provider. Images aren’t saved to the brand.
          </p>
        </div>
      )}
      {sheet && (
        <div
          className="h-32 rounded-xl border bg-white bg-contain bg-center bg-no-repeat"
          role="img"
          aria-label="Reference sheet for analysis"
          style={{ backgroundImage: "url(" + src + ")" }}
        />
      )}
      {quote && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="break-all text-xs">
            {quote.model}
            {quote.maximum != null && <p>Up to ${(Math.ceil(quote.maximum / 10000) / 100).toFixed(2)}</p>}
          </div>
          <Button type="button" onClick={() => void request()}>
            Analyse references <ArrowRight />
          </Button>
        </div>
      )}
      {progress && <p role="status">{progress}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {shown && (
        <div className="space-y-4">
          <div>
            <div className="mb-1 flex justify-between gap-2 font-medium">
              <span>{review ? "Suggested identity" : "Brand identity"}</span>
              {review?.costMicros != null && (
                <span className="text-xs text-muted-foreground">Analysis ${(review.costMicros / 1e6).toFixed(3)}</span>
              )}
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{shown.observation}</p>
          </div>
          <div className="overflow-hidden rounded-xl border">
            <div
              className="flex min-h-28 items-end justify-between gap-3 p-5"
              style={{
                background: shown.background,
                color: shown.foreground,
                fontFamily: shown.font === "serif" ? "Georgia,serif" : "inherit",
              }}
            >
              <span className="break-words text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">
                {details.name}
              </span>
              <span aria-hidden className="size-8 shrink-0 rounded-full" style={{ background: shown.accent }} />
            </div>
            <div className="flex flex-wrap justify-between gap-3 p-3">
              {(["background", "foreground", "accent"] as const).map((key, i) => (
                <label key={key} className="flex items-center gap-2 text-xs">
                  <input
                    type="color"
                    className="size-8 cursor-pointer rounded border"
                    value={shown[key]}
                    onChange={(e) => change({ [key]: e.target.value })}
                  />
                  <span>
                    {["Paper", "Text", "Accent"][i]}
                    <span className="block font-mono text-muted-foreground">{shown[key]}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label className="grid gap-1.5 font-medium">
            Photography
            <Textarea
              value={shown.photography}
              maxLength={240}
              onChange={(e) => change({ photography: e.target.value })}
            />
          </label>
          <label className="flex items-center justify-between font-medium">
            Type
            <select
              className="rounded-lg border bg-background px-2 py-1.5"
              value={shown.font}
              onChange={(e) => change({ font: e.target.value as Visual["font"] })}
            >
              <option value="sans">Sans serif</option>
              <option value="serif">Serif</option>
            </select>
          </label>
          <Textarea
            aria-label="Typography notes"
            value={shown.typography}
            maxLength={240}
            onChange={(e) => change({ typography: e.target.value })}
          />
          <fieldset className="min-w-0 space-y-2">
            <legend className="font-semibold">Preferred direction</legend>
            <p className="text-xs text-muted-foreground">The planner starts here. Choose again for each carousel.</p>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(names) as Direction[]).map((key) => (
                <label
                  key={key}
                  className="grid content-start cursor-pointer gap-2 rounded-xl border p-1.5 has-[:checked]:border-foreground has-[:focus-visible]:ring-2"
                >
                  <BrandDirection
                    name={details.name}
                    kind={key}
                    paper={shown.background}
                    ink={shown.foreground}
                    accent={shown.accent}
                    font={shown.font}
                    reference={review && sheet ? src : undefined}
                  />
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                    <input
                      type="radio"
                      name="preferred"
                      value={key}
                      checked={key === shown.preferred}
                      onChange={() => change({ preferred: key })}
                    />
                    {names[key]}
                  </span>
                </label>
              ))}
            </div>
            <label className="grid gap-1.5 pt-1 text-sm font-medium">
              {names[shown.preferred]} direction
              <Textarea
                key={shown.preferred}
                className="min-h-24"
                maxLength={240}
                value={shown.routes[shown.preferred]}
                onChange={(e) => change({ routes: { ...shown.routes, [shown.preferred]: e.target.value } })}
              />
            </label>
          </fieldset>
          {visualProblem(shown) && (
            <p role="alert" className="text-destructive">
              {visualProblem(shown)}
            </p>
          )}
          {review ? (
            <>
              <label className="flex items-start gap-2">
                <input
                  className="mt-1"
                  type="checkbox"
                  checked={useVoice}
                  onChange={(e) => setUseVoice(e.target.checked)}
                />
                <span>
                  Replace my voice notes with this suggestion
                  <span className="mt-1 block text-muted-foreground">{review.voice}</span>
                </span>
              </label>
              <div className="flex flex-wrap justify-between gap-2">
                <Button type="button" variant="outline" onClick={reset}>
                  Discard
                </Button>
                <Button
                  type="button"
                  disabled={!!visualProblem(shown)}
                  onClick={() => {
                    onChange(shown, useVoice ? review.voice : undefined);
                    reset();
                  }}
                >
                  <Check />
                  Use suggestions
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Use suggestions before saving to include these changes.</p>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={() => onChange(undefined)}>
              Remove brand style
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
