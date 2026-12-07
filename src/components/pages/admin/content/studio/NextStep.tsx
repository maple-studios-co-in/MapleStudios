"use client";

import type { ReactNode } from "react";
import { Check, Download, ImageIcon, PenLine, Save, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resultBlock, whileRunning } from "./generate-flow";
import { SlideCanvas } from "./SlideCanvas";
import type { JobKind } from "./types";
import type { StudioController } from "./useCarouselStudio";

const made: Record<JobKind, { ready: string; use: string }> = {
  carousel: { ready: "Your generated carousel is ready.", use: "Use this carousel" },
  storyboard: { ready: "Your generated slide copy is ready.", use: "Use this copy" },
  image: { ready: "Your generated illustration is ready.", use: "Use this illustration" },
};
const sentence = (text: string) => { const words = text.replace(/[_-]+/g, " ").trim(); return words ? words[0].toUpperCase() + words.slice(1) : "Working"; };

function Bar({ tone = "plain", children }: { tone?: "plain" | "accent"; children: ReactNode }) {
  return <section aria-label="Next step" className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2 ${tone === "accent" ? "border-primary/30 bg-accent/60" : "bg-card"}`}>{children}</section>;
}

/**
 * One line above the slides that says what to do next, with one action: watch a run, use its result,
 * start an empty carousel, save, put the text on a boxed picture, then export or send for review.
 * It never offers an action the account or the item's state does not allow.
 */
export function NextStep({ s, starter, boxed, noAi, onWrite, onTextOnImage, onReview }: {
  s: StudioController;
  /** Nothing is saved yet and the starter slides are untouched. */
  starter: boolean;
  /** Unprotected slides whose picture sits in a box and could carry the text instead. */
  boxed: number;
  /** Why generating with AI is not offered to this person here; empty when it is. */
  noAi: string;
  onWrite: () => void;
  onTextOnImage: () => void;
  /** Opens the item's Review step, where the item view offers one. */
  onReview?: () => void;
}) {
  const { studio, busy, pending, readyJob, runningJob } = s;
  if (!studio || pending || s.conflict) return null;
  if (runningJob) {
    const progress = runningJob.progress;
    return (
      <Bar tone="accent">
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <p role="status" className="min-w-0 flex-1 text-sm max-sm:basis-full">
          <span className="font-medium">Generating{runningJob.kind === "carousel" ? " your carousel" : ""}…</span>{" "}
          <span className="text-muted-foreground">{runningJob.cancelRequested ? "Cancelling." : progress ? `${sentence(progress.stage)}${progress.totalImages ? ` · ${progress.completedImages} of ${progress.totalImages} illustrations` : ""}.` : "It will show here when it is ready."} {whileRunning}</span>
        </p>
        <Button type="button" size="sm" variant="outline" onClick={() => s.openGenerate("results")}>See progress</Button>
      </Bar>
    );
  }
  if (readyJob?.result) {
    const words = made[readyJob.kind];
    // A result is made for one saved revision. Unsaved edits are discarded to use it, never saved first.
    const blocked = resultBlock({ canApply: s.canApply, dirty: s.dirty, otherDirty: s.otherDirty, conflict: s.conflict });
    const checks = readyJob.quality?.warnings.length ?? 0;
    const shown = readyJob.kind === "image" ? readyJob.result.filter((value) => value.id === readyJob.slideId) : readyJob.result;
    return (
      <section aria-label="Generated result" className="space-y-2 rounded-xl border border-primary/30 bg-accent/60 p-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="status" className="min-w-0 flex-1 text-sm max-sm:basis-full">
            <span className="font-medium">{words.ready}</span>{" "}
            <span className="text-muted-foreground">{readyJob.kind === "carousel" ? `${readyJob.result.length} slides, shown here. ` : ""}Using it replaces {readyJob.kind === "image" ? "this slide's image" : "your unprotected slides"} and saves.{checks ? ` ${checks === 1 ? "One thing" : `${checks} things`} to check first, under details.` : ""}</span>
          </p>
          {s.canApply && <Button type="button" size="sm" disabled={!!blocked || !!busy} onClick={() => s.applyJob(readyJob)}><Check className="size-4" aria-hidden="true" />{busy === "apply" ? "Using it…" : words.use}</Button>}
          <Button type="button" size="sm" variant="outline" onClick={() => s.openGenerate("results")}>Details</Button>
          <Button type="button" size="sm" variant="ghost" title="It stays under Results" onClick={() => s.dismissResult(readyJob._id)}>Not now</Button>
        </div>
        {blocked && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-amber-500/40 bg-amber-50/70 p-2.5">
            <p role="status" className="min-w-0 flex-1 text-xs leading-5 max-sm:basis-full">{blocked.reason}</p>
            {blocked.action === "discard" && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => { s.discardEdits(); }}>Discard my edits</Button>}
          </div>
        )}
        {readyJob.kind !== "storyboard" && shown.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Generated slides">
            {shown.map((value) => {
              const position = readyJob.result!.findIndex((entry) => entry.id === value.id);
              return (
                <li key={value.id} className="w-20 shrink-0 overflow-hidden rounded-md border bg-card sm:w-24">
                  <SlideCanvas slide={value} index={position} total={readyJob.result!.length} asset={s.allAssets.find((asset) => asset.id === value.assetId)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={{ slides: readyJob.result!, assetFor: (entry) => s.allAssets.find((asset) => asset.id === entry.assetId) }} size="thumb" label={`Generated slide ${position + 1}: ${value.heading || "Untitled"}`} />
                </li>
              );
            })}
          </ul>
        )}
        {readyJob.kind === "storyboard" && <p className="line-clamp-2 text-xs text-muted-foreground">{readyJob.result.map((value) => value.heading).filter(Boolean).join(" · ")}</p>}
      </section>
    );
  }
  if (!s.canEditDeck) return null;
  if (starter) {
    return s.canGenerate ? (
      <Bar tone="accent">
        <p className="min-w-0 flex-1 text-sm max-sm:basis-full"><span className="font-medium">This carousel is empty.</span> <span className="text-muted-foreground">Generate it with AI and check the cost first, or write on the two starter slides below.</span></p>
        <Button type="button" size="sm" onClick={() => s.openGenerate("make")}><Sparkles className="size-4" aria-hidden="true" />Generate with AI</Button>
        <Button type="button" size="sm" variant="outline" disabled={!s.mayEdit} onClick={onWrite}><PenLine className="size-4" aria-hidden="true" />Write it myself</Button>
      </Bar>
    ) : (
      <Bar tone="accent">
        <p className="min-w-0 flex-1 text-sm max-sm:basis-full">
          <span className="font-medium">Start with the two slides below.</span>{" "}
          <span className="text-muted-foreground">Click the text on a slide to write, add a picture under Image, pick a layout under Design, then save. {noAi}</span>
        </p>
        <Button type="button" size="sm" disabled={!s.mayEdit} onClick={onWrite}><PenLine className="size-4" aria-hidden="true" />Start writing</Button>
      </Bar>
    );
  }
  if (s.dirty) {
    return (
      <Bar>
        <p className="min-w-0 flex-1 text-sm max-sm:basis-full"><span className="font-medium">You have unsaved changes.</span> <span className="text-muted-foreground">Save to keep them and to export or generate.{s.resultStake === "ready" ? " A generated result under Results was made for the saved slides; saving makes it unusable." : ""}</span></p>
        <Button type="button" size="sm" variant="outline" disabled={!s.canSave} onClick={s.save}><Save className="size-4" aria-hidden="true" />{busy === "save" ? "Saving…" : "Save carousel"}</Button>
      </Bar>
    );
  }
  if (boxed > 0 && !s.boxedKept) {
    return (
      <Bar>
        <ImageIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm max-sm:basis-full"><span className="font-medium">{boxed === 1 ? "One slide has" : `${boxed} slides have`} a picture in a box between the text.</span> <span className="text-muted-foreground">It can fill the slide with the text on it. You can undo this.</span></p>
        <Button type="button" size="sm" disabled={!s.mayEdit} onClick={onTextOnImage}>Put the text on the image</Button>
        <Button type="button" size="sm" variant="ghost" title="The offer stays in the inspector for each slide" onClick={s.keepBoxed}>Leave as it is</Button>
      </Bar>
    );
  }
  if (!studio.deck.slides.length) return null;
  return (
    <Bar>
      <p className="min-w-0 flex-1 text-sm max-sm:basis-full"><span className="font-medium">Saved.</span> <span className="text-muted-foreground">Next, export the slides{onReview ? " or send this for review" : ""}.</span></p>
      <Button type="button" size="sm" variant="outline" onClick={() => s.setDialog("export")}><Download className="size-4" aria-hidden="true" />Export</Button>
      {onReview && <Button type="button" size="sm" variant="outline" onClick={onReview}><Send className="size-4" aria-hidden="true" />Send for review</Button>}
    </Bar>
  );
}
