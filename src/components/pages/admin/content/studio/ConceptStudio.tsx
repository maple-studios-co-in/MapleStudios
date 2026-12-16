"use client";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { contentApi, readAsset, uploadAsset, type Asset, type Channel } from "../api";
import { message } from "../../business/api";
import { BrandDirection } from "../BrandDirection";
import type { Direction, CarouselRequestOptions } from "../carousel-brief";
import type { Identity } from "../brand-identity";
import type { StyleSample } from "./picker-data";
import { DirectionPicker } from "./DirectionPicker";

type Pitch = { direction: Direction; hook: string; story: string; art: string };
export type SetOfConcepts = { pitchId: string; concepts: Pitch[]; recommended: Direction; costMicros?: number };
type Quote = { model: string; token: string; maximum?: number };
const labels = { "field-guide": "Field guide", "photo-essay": "Photo essay", "bold-type": "Bold type" };
export function ConceptStudio({
  path,
  channel,
  options,
  identity,
  sample,
  disabled,
  setBusy,
  onChange,
  concepts,
  onResult,
}: {
  path: string;
  channel: Channel;
  options: CarouselRequestOptions;
  identity?: Identity;
  sample?: StyleSample;
  disabled: boolean;
  setBusy: (v: boolean) => void;
  onChange: (v: Partial<CarouselRequestOptions>) => void;
  concepts?: SetOfConcepts;
  onResult: (v: SetOfConcepts | undefined) => void;
}) {
  const [quote, setQuote] = useState<Quote>(),
    [error, setError] = useState(""),
    [working, work] = useState(false);
  async function explore() {
    work(true);
    setBusy(true);
    setError("");
    try {
      if (!quote) setQuote(await contentApi<Quote>(path + "/concepts", "POST", { channel }));
      else {
        const result = await contentApi<SetOfConcepts>(path + "/concepts", "POST", {
          channel,
          confirm: { token: quote.token, eventId: crypto.randomUUID() },
        });
        onChange({ direction: undefined, pitchId: undefined });
        onResult(result);
        setQuote(undefined);
      }
    } catch (e) {
      setError(message(e));
      setQuote(undefined);
    } finally {
      work(false);
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h4 className="text-sm font-semibold">{concepts ? "Choose one concept" : "Explore three concepts"}</h4>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {concepts
              ? "Pick an opening, story and art direction for this script."
              : quote
                ? quote.model +
                  (quote.maximum != null ? " · Up to $" + (Math.ceil(quote.maximum / 10000) / 100).toFixed(2) : "")
                : "Optional paid step. Compare three ideas before spending on images."}
          </p>
        </div>
        {concepts ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => {
              onResult(undefined);
              onChange({ direction: undefined, pitchId: undefined });
            }}
          >
            Use standard directions
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant={quote ? "default" : "outline"}
            disabled={working || disabled}
            onClick={() => void explore()}
          >
            {working ? "Working…" : quote ? "Generate concepts" : "Check concept cost"}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {concepts ? (
        <fieldset className="grid min-w-0 gap-2" disabled={disabled}>
          <legend className="sr-only">Creative concepts</legend>
          {concepts.concepts.map((p) => (
            <label
              key={p.direction}
              className="grid min-w-0 cursor-pointer grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-3 rounded-xl border p-3 has-[:checked]:border-[var(--studio-select)] has-[:checked]:ring-1 has-[:checked]:ring-[var(--studio-select)] has-[:focus-visible]:outline-2 sm:grid-cols-[6rem_minmax(0,1fr)]"
            >
              <BrandDirection
                name={sample?.footer || "Aa"}
                kind={p.direction}
                paper={sample?.background ?? "#faf9f6"}
                ink={sample?.textColor ?? "#1d1a22"}
                accent={sample?.accent ?? "#b64452"}
                font={sample?.font ?? "sans"}
              />
              <span className="min-w-0 space-y-1 break-words text-sm [overflow-wrap:anywhere]">
                <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                  <input
                    type="radio"
                    name="concept"
                    checked={options.pitchId === concepts.pitchId && options.direction === p.direction}
                    onChange={() => onChange({ direction: p.direction, pitchId: concepts.pitchId })}
                  />
                  {labels[p.direction]}
                  {concepts.recommended === p.direction && (
                    <span className="text-[var(--studio-select)]">· Director’s pick</span>
                  )}
                </span>
                <strong className="block text-base leading-tight tracking-tight">{p.hook}</strong>
                <span className="block">{p.story}</span>
                <span className="block text-xs leading-5 text-muted-foreground">{p.art}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <DirectionPicker
          identity={identity}
          value={options.direction}
          disabled={disabled || working}
          pictures={options.imageCount}
          sample={sample}
          onChoose={(direction) => onChange({ direction, pitchId: undefined })}
        />
      )}
    </div>
  );
}

function Photo({ projectId, asset }: { projectId: string; asset: Asset }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let object = "";
    void readAsset(projectId, asset, controller.signal)
      .then((blob) => {
        if (!controller.signal.aborted) {
          object = URL.createObjectURL(blob);
          setUrl(object);
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [asset, projectId]);
  return (
    <span
      className="block aspect-square rounded-md bg-white bg-contain bg-center bg-no-repeat"
      style={url ? { backgroundImage: "url(" + url + ")" } : undefined}
    />
  );
}

// Flatten the browser-oriented image to preserve orientation and strip metadata.
// Keep alpha for the local cutout path.
async function cleanPhoto(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error("Choose a PNG, JPEG or WebP up to 8 MB.");
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    if (
      Math.min(canvas.width, canvas.height) < 64 ||
      Math.max(canvas.width, canvas.height) > 3 * Math.min(canvas.width, canvas.height)
    )
      throw Error("Choose a photo at least 64 px across, up to a 3:1 aspect ratio.");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Could not open the image.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, file.type === "image/png" ? "image/png" : "image/jpeg", 0.94),
    );
    if (!blob || blob.size > 4194304) throw Error("Use a smaller photo. The prepared file must fit within 4 MB.");
    return new File([blob], blob.type === "image/png" ? "product.png" : "product.jpg", { type: blob.type });
  } finally {
    img.close();
  }
}

export function ProductPhoto({
  projectId,
  itemId,
  assets,
  options,
  onChange,
  onUpload,
  setBusy,
  disabled,
}: {
  projectId: string;
  itemId: string;
  assets: Asset[];
  options: CarouselRequestOptions;
  onChange: (v: Partial<CarouselRequestOptions>) => void;
  onUpload: (asset: Asset) => void;
  setBusy: (v: boolean) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState(""),
    [working, work] = useState(false);
  const available = assets.filter(
    (a) => ["image/png", "image/jpeg", "image/webp"].includes(a.mime) && a.size <= 4194304,
  );
  const chosen = available.find((a) => a.id === options.productId);
  const [expanded, setExpanded] = useState(!!options.productId);
  async function upload(file: File) {
    work(true);
    setBusy(true);
    setError("");
    try {
      const prepared = await cleanPhoto(file);
      const photo = await uploadAsset("/projects/" + projectId + "/items/" + itemId, prepared, () => {});
      onUpload(photo);
      onChange({ productId: photo.id, productMode: "match" });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      work(false);
    }
  }
  return (
    <details
      className="rounded-xl border p-3 text-sm"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        Product photo
        {chosen ? (options.productMode === "place" ? " · Original cutout" : " · Reference") : " · Optional"}
      </summary>
      <fieldset className="mt-3 min-w-0 space-y-3" disabled={disabled || working}>
        <p className="text-xs leading-5 text-muted-foreground">
          Choose a photo you can share with this project and its AI providers. Uploading saves a copy to this post.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer rounded-lg border p-2 font-medium has-[:focus-visible]:ring-2">
            {working ? "Uploading…" : "Upload photo"}
            <input
              className="sr-only"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload(file);
              }}
            />
          </label>
          {options.productId && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onChange({ productId: undefined, productMode: undefined })}
            >
              Remove selection
            </Button>
          )}
        </div>
        {expanded && available.length > 0 && (
          <div className="flex gap-2 overflow-x-auto p-1">
            {available
              .slice(-12)
              .concat(chosen && !available.slice(-12).includes(chosen) ? [chosen] : [])
              .map((a, i) => (
                <button
                  type="button"
                  className="w-16 shrink-0 rounded-lg border p-1 aria-pressed:ring-2 aria-pressed:ring-[var(--studio-select)]"
                  aria-pressed={a.id === options.productId}
                  aria-label={"Use product photo " + (i + 1)}
                  key={a.id}
                  onClick={() => onChange({ productId: a.id, productMode: "match" })}
                >
                  <Photo projectId={projectId} asset={a} />
                </button>
              ))}
          </div>
        )}
        {chosen && (
          <div className="space-y-3">
            {(["match", "place"] as const).map((mode) => (
              <label key={mode} className="flex items-start gap-2">
                <input
                  type="radio"
                  name="product-mode"
                  className="mt-1"
                  disabled={mode === "place" && chosen.mime !== "image/png"}
                  checked={options.productMode === mode}
                  onChange={() => onChange({ productMode: mode })}
                />
                <span>
                  <strong>{mode === "match" ? "Use as a reference" : "Place original cutout"}</strong>
                  <span className="block text-xs leading-5 text-muted-foreground">
                    {mode === "match"
                      ? "Send the photo to guide each new scene. Check lettering and product details."
                      : "Transparent PNG only. Generate empty sets, then place your product on each. The critic sees the finished slides."}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </fieldset>
    </details>
  );
}
