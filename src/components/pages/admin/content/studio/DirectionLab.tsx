"use client";
import { toneDifference } from "../../../../../../shared/carousel-pixels.mjs";
import { describeTone } from "../../../../../../shared/carousel-memory.mjs";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Eye, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { contentApi } from "../api";
import { message } from "../../business/api";
import { activeLooks, routeNames, type Route, type Look } from "../../../../../../shared/carousel-memory.mjs";
import { sampleLook, studyDeck, summary, type Study } from "./art-study";
import { SlideCanvas } from "./SlideCanvas";
import type { StudioController } from "./useCarouselStudio";

type Settings = {
  revision: number;
  profile: { brand: { name: string }; learningEnabled: boolean; planning?: { visual?: { preferred: Route } } };
  guidance: { id: string; text: string; status: string; look?: Look }[];
  capabilities: Record<string, boolean>;
};
type Action = "prefer" | "avoid" | "active" | "suspended";
const format = (n: number) => n.toFixed(1).replace(/\.0$/, "") + "%";
const descriptions = {
  "field-guide": "Clear steps and strong labels",
  "photo-essay": "Serif type and quieter photos",
  "bold-type": "Large, uppercase headlines",
};
export function DirectionLab({ s }: { s: StudioController }) {
  const { slides, projectId, assetFor, loadMedia } = s;
  const [settings, setSettings] = useState<Settings | null>(),
    [studies, setStudies] = useState<Study[]>(),
    [choice, choose] = useState<Route>(),
    [original, compare] = useState(false);
  const [selection, pick] = useState<string[] | null>(null),
    [waiting, wait] = useState(false),
    [notice, note] = useState(""),
    [error, fail] = useState("");
  const base = "/projects/" + projectId + "/creative-settings";
  const deck = useMemo(() => ({ slides, assetFor }), [slides, assetFor]);
  const mismatch =
    !!settings &&
    slides.some(
      (slide) =>
        slide.brand?.trim() && slide.brand.trim().toLowerCase() !== settings.profile.brand.name.trim().toLowerCase(),
    );
  useEffect(() => {
    let live = true;
    void contentApi<Settings>(base)
      .then((r) => {
        if (live) setSettings(r);
      })
      .catch(() => {
        if (live) setSettings(null);
      });
    return () => {
      live = false;
    };
  }, [base]);
  useEffect(() => {
    if (settings === undefined) return;
    const stop = new AbortController();
    setStudies(undefined);
    const looks =
      settings && !mismatch && settings.capabilities["learning.read"]
        ? activeLooks(settings.profile, settings.guidance ?? [])
        : [];
    void studyDeck(deck, loadMedia, looks, stop.signal)
      .then((result) => {
        if (stop.signal.aborted) return;
        setStudies(result);
        const preferred = mismatch ? undefined : settings?.profile.planning?.visual?.preferred;
        const match =
          result.find((study) => study.matched) ??
          result.find((study) => study.route === preferred && !study.avoid) ??
          result.find((study) => !study.avoid);
        choose(match?.route ?? "field-guide");
      })
      .catch(() => {
        if (!stop.signal.aborted) fail("Could not inspect this draft. Close and try again.");
      });
    return () => stop.abort();
  }, [settings, deck, loadMedia, mismatch]);
  const current = studies?.find((t) => t.route === choice);
  const rows = current?.rows ?? [];
  const included = rows.filter((r) => r.before !== r.after && (!selection || selection.includes(r.before.id)));
  const prev = summary(included, "old"),
    next = summary(included, "next");
  const canRead = settings?.capabilities["learning.read"];
  const learning = settings?.profile.learningEnabled;
  const memories =
    settings?.guidance?.filter((r) => r.look?.brand === settings.profile.brand.name && r.status !== "suspended") ?? [];
  const recipe = sampleLook(
    included.map((r) => r.after),
    choice ?? "field-guide",
    included.flatMap((r) => (r.tone ? [r.tone] : [])),
  );
  const preferred =
    learning && canRead && !mismatch
      ? memories.find((r) => r.status === "active" && r.look?.mode === "prefer")?.look
      : undefined;
  const reference = preferred?.mode === "prefer" ? preferred.tone : undefined;
  const firstTone = rows.find((r) => r.tone)?.tone;
  async function remember(action: Action, id?: string) {
    if (!settings || !current || (!recipe && action === "prefer") || waiting) return;
    wait(true);
    note("");
    fail("");
    try {
      const result = await contentApi<Settings>(
        base + "/guidance" + (id ? "/" + id + "/decision" : ""),
        "POST",
        id
          ? { revision: settings.revision, status: action }
          : {
              revision: settings.revision,
              look: action === "prefer" ? recipe : { mode: "avoid", route: current.route },
              reason: "Designer feedback in Art direction.",
            },
      );
      setSettings(result);
      compare(false);
      s.setConcepts(undefined);
      s.setGeneration({ pitchId: undefined, direction: undefined });
      note(
        id
          ? action === "active"
            ? "Approved for future drafts."
            : "Preference suspended."
          : "Submitted for review. Only approved preferences guide drafts.",
      );
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  function apply() {
    if (!current) return;
    const patches = new Map(included.map((row) => [row.before.id, row.after]));
    if (s.applyDirection(slides, patches)) {
      s.setDialog(null);
      s.setNotice(routeNames[current.route] + " applied. Review the draft before saving.");
    } else fail("No changes applied. Check the draft and reopen Art direction.");
  }
  return (
    <div className="min-w-0 space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!current && !error && (
        <p role="status" className="rounded-lg bg-muted p-5 text-sm">
          Checking type against your images on this device…
        </p>
      )}
      {current && (
        <>
          <div role="group" aria-label="Art directions" className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {studies!.map((t) => (
              <button
                key={t.route}
                type="button"
                aria-pressed={choice === t.route}
                onClick={() => {
                  choose(t.route);
                  compare(false);
                  fail("");
                  note("");
                }}
                className={cn(
                  "block rounded-xl border p-2 text-left text-xs sm:p-4 sm:text-sm",
                  choice === t.route && "border-foreground ring-1 ring-foreground",
                )}
              >
                <span className="flex items-center justify-between gap-1 font-semibold">
                  {routeNames[t.route]}
                  {choice === t.route && <Check className="hidden size-4 sm:block" aria-hidden />}
                </span>
                <span className="mt-1 hidden text-xs text-muted-foreground sm:block">{descriptions[t.route]}</span>
                {(t.matched || t.avoid) && (
                  <span className="mt-1 inline-block rounded-md bg-muted px-2 py-1 text-xs">
                    {t.matched ? "Brand preference" : "Marked to avoid"}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm">
              <Button
                size="sm"
                variant="outline"
                onClick={() => pick(null)}
                className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                aria-pressed={selection === null}
              >
                All slides
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                disabled={!s.slide}
                onClick={() => pick([s.slide!.id])}
                aria-pressed={selection?.length === 1 && selection[0] === s.slide?.id}
              >
                This slide
              </Button>
            </div>
            <Button
              variant={original ? "default" : "ghost"}
              size="sm"
              aria-pressed={original}
              onClick={() => compare((v) => !v)}
            >
              <Eye />
              {original ? "Show direction" : "Show original"}
            </Button>
          </div>
          <div
            className="flex snap-x gap-3 overflow-x-auto rounded-xl bg-muted p-3"
            role="group"
            aria-label="Slides to change"
          >
            {rows.map(({ before, after, reason, old, next, tone }, i) => {
              const selected = included.some((r) => r.before === before);
              const slide = original || !selected ? before : after;
              const delta = tone && (reference || firstTone) ? toneDifference(tone, (reference || firstTone)!) : "";
              return (
                <label
                  key={before.id}
                  className={cn(
                    "w-[72%] shrink-0 snap-start cursor-pointer sm:w-[31%]",
                    rows.length <= 3 ? "sm:grow sm:max-w-[32%]" : "lg:w-[24%]",
                  )}
                >
                  <span className="block overflow-hidden rounded-md border bg-background">
                    <SlideCanvas
                      slide={slide}
                      index={i}
                      total={rows.length}
                      loadMedia={loadMedia}
                      asset={assetFor(slide)}
                      deck={deck}
                      previewAllowed
                      size="thumb"
                    />
                  </span>
                  <span className="mt-2 flex min-h-7 items-center gap-1.5 text-sm font-medium">
                    <input
                      aria-label={"Include slide " + (i + 1)}
                      type="checkbox"
                      checked={selected}
                      disabled={before === after}
                      onChange={(e) =>
                        pick([
                          ...included.filter((r) => r.before !== before).map((r) => r.before.id),
                          ...(e.target.checked ? [before.id] : []),
                        ])
                      }
                    />{" "}
                    Slide {i + 1}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {original || (!selected && before !== after) ? "Original" : reason}
                  </span>
                  {tone && <span className="block text-xs text-muted-foreground">Photo · {describeTone(tone)}</span>}
                  {delta && (
                    <span className="block text-xs font-medium">
                      Check crop and colour · {delta} than {reference ? "brand reference" : "first photo"}
                    </span>
                  )}
                  {!original && selected && old && next && before !== after && old.size !== next.size && (
                    <span className="text-xs text-muted-foreground">
                      Title {old.size} → {next.size} px
                    </span>
                  )}
                </label>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-lg space-y-1 text-xs text-muted-foreground">
              {prev !== null && next !== null && (
                <p className="font-medium text-foreground">
                  {format(prev) === format(next)
                    ? format(next) + " of sampled text pixels meet 4.5∶1 contrast"
                    : "Text samples at 4.5∶1 contrast or higher · " + format(prev) + " → " + format(next)}
                </p>
              )}
              <p>
                {included.length
                  ? "Check the crop and headline breaks. Locked slides stay unchanged."
                  : "Select an editable slide to apply a direction."}
              </p>
              {current.avoid && <p>This brand usually avoids this direction.</p>}
            </div>
            <Button
              disabled={!included.length || waiting || !!s.busy || s.conflict || original}
              type="button"
              onClick={apply}
            >
              Apply to {included.length} {included.length === 1 ? "slide" : "slides"} <ChevronRight />
            </Button>
          </div>
        </>
      )}
      <details className="rounded-xl border p-3 text-sm">
        <summary className="cursor-pointer font-medium">
          <Palette className="mr-2 inline size-4" aria-hidden />
          Brand memory{settings ? " · " + settings.profile.brand.name : ""}
        </summary>
        <div className="mt-3 space-y-3">
          {!settings ? (
            <p>Brand settings unavailable. Local comparisons still work.</p>
          ) : !learning ? (
            <p>Learning is off in creative settings.</p>
          ) : mismatch ? (
            <p>The deck and project use different brand names. Check the project before proposing a look.</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Approval replaces conflicting choices. The preferred palette and typeface guide future drafts in this
                project.
              </p>
              {settings.capabilities["learning.propose"] && current && recipe && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={waiting || !included.length}
                    onClick={() => void remember("prefer")}
                  >
                    Propose {routeNames[current.route]}
                  </Button>
                  <Button type="button" variant="outline" disabled={waiting} onClick={() => void remember("avoid")}>
                    Propose avoiding this direction
                  </Button>
                </div>
              )}
              {canRead &&
                memories.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 border-t pt-2">
                    <span className="min-w-48 flex-1 text-xs">
                      {r.status === "active" ? "Approved" : "Proposed"} · {r.text}
                    </span>
                    {settings.capabilities["learning.activate"] && (
                      <>
                        {r.status === "proposed" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={waiting}
                            onClick={() => void remember("active", r.id)}
                          >
                            Approve
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={waiting}
                          onClick={() => void remember("suspended", r.id)}
                        >
                          {r.status === "proposed" ? "Dismiss" : "Suspend"}
                        </Button>
                      </>
                    )}
                  </div>
                ))}
            </>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
      </details>
    </div>
  );
}
