"use client";
import type { CarouselRequestOptions, ShootOptions, ImageChoice } from "../carousel-brief";
import type { Estimate } from "./types";

export function ArtDirection({
  value,
  owner,
  disabled,
  onChange,
  onQuality,
  estimate,
}: {
  value: CarouselRequestOptions;
  owner: boolean;
  disabled: boolean;
  onChange: (patch: ShootOptions) => void;
  onQuality: (choice: ImageChoice) => void;
  estimate?: Estimate;
}) {
  const active = !!value.finish;
  const models = value.finish === "premium";
  const placed = value.productMode === "place";
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border p-3 text-sm" disabled={disabled}>
      <legend className="px-1 font-semibold">Art direction</legend>
      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="checkbox"
          className="mt-1"
          checked={active}
          onChange={(e) => onChange({ finish: e.target.checked ? "directed" : undefined, takes: undefined })}
        />
        <span>
          <strong>{placed ? "Direct the product shoot" : "Design around the photos"}</strong>
          <span className="mt-1 block text-xs leading-5 text-muted-foreground">
            {placed
              ? "Keep the original product in a reserved frame. Review the finished composition."
              : "Inspect the actual photos before placing headlines and illustrations. Review the whole story."}{" "}
            Uses extra AI calls.
          </span>
        </span>
      </label>
      {active && (
        <>
          {owner && (
            <label className="grid gap-1.5 text-xs font-medium">
              Models for this deck
              <select
                className="w-full min-w-0 rounded-lg border bg-background p-2 text-sm"
                value={value.finish}
                onChange={(e) => onChange({ finish: e.target.value as ShootOptions["finish"] })}
              >
                <option value="directed">Project models</option>
                <option value="premium">Opus 5.5 + Sunburst</option>
              </select>
            </label>
          )}
          {models && (
            <p className="text-xs leading-5 text-muted-foreground">
              Opus writes, designs and reviews. Sunburst generates the photos. Requires an Anthropic project and OpenAI
              image access. Your saved defaults stay unchanged.
            </p>
          )}
          {value.imageSize === "portrait" && value.imageQuality === "high" ? (
            <p className="text-xs font-medium">High quality · Portrait</p>
          ) : (
            <div className="space-y-1 text-xs">
              <p className="text-muted-foreground">
                Photo quality is independent of model choice. Higher quality increases the estimate.
              </p>
              <button
                type="button"
                className="rounded-md border px-3 py-2 font-medium hover:bg-accent"
                onClick={() => onQuality({ imageSize: "portrait", imageQuality: "high" })}
              >
                Use high-quality portrait photos
              </button>
            </div>
          )}
          <label className="grid gap-1.5 text-xs font-medium">
            First photo options
            <select
              className="w-full rounded-lg border bg-background p-2 text-sm"
              value={value.takes ?? 1}
              onChange={(e) =>
                onChange({ takes: e.target.value === "1" ? undefined : (Number(e.target.value) as 2 | 3) })
              }
            >
              <option value="1">Generate one photo</option>
              <option value="2">Choose the best of two</option>
              <option value="3">Choose the best of three</option>
            </select>
          </label>
          {value.takes && (
            <p className="text-xs leading-5 text-muted-foreground">
              The photo editor selects one. All {value.takes} attempts are billed. Only the chosen photo is saved.
            </p>
          )}
          <p role="status" className="break-words rounded-lg bg-muted p-2 text-xs leading-5">
            {estimate?.photoRequests
              ? `${estimate.photoRequests} image requests · ${estimate.model} · ${estimate.imageModel}`
              : "Check the updated cost before generating."}
          </p>
        </>
      )}
    </fieldset>
  );
}
