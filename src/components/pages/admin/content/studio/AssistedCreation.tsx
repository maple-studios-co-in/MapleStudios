"use client";

import { Check, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CharacterPicker } from "./CharacterPicker";
import { characterEstimateLine } from "./character-options";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { imageEstimateLines } from "./image-options";
import { usd } from "./types";
import type { StudioController } from "./useCarouselStudio";

/**
 * Copy for the unprotected slides (a storyboard) or one illustration for the selected slide.
 * Shown beside the slide's image settings and again in the Generate dialog, so it can be found from either.
 */
export function AssistedCreation({ s, className }: { s: StudioController; className?: string }) {
  const { studio, slide, clean, busy, pending, estimate } = s;
  if (!studio || !s.canGenerate) return null;
  // Why one image cannot be estimated for this slide right now, so the greyed button is never a puzzle.
  const imageBlocked = !slide ? "" : !clean ? "" : !studio.deck.storyboardApproved ? "Approve the storyboard to estimate an image."
    : slide.locked ? "This slide is protected from AI edits, so no image is generated for it."
    : slide.type !== "image" ? "A video slide takes no generated image."
    : !slide.visualPrompt.trim() ? "Write a visual direction for this slide to estimate its image."
    : "";
  return (
    <section className={cn("space-y-3", className)} aria-label="Assisted creation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" aria-hidden="true" />Assisted creation</h4>
        <Badge variant={studio.deck.storyboardApproved && !s.dirty ? "secondary" : "outline"}>{studio.deck.storyboardApproved && !s.dirty ? "Storyboard approved" : "Storyboard not approved"}</Badge>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">Save your slides, estimate the request, then start generation. Results stay separate until you apply them. Models and spending caps are managed in Settings.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || s.requestInProgress("storyboard") || s.slides.every((value) => value.locked)} onClick={() => void s.getEstimate("storyboard")}>Estimate storyboard</Button>
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || studio.deck.storyboardApproved} onClick={s.approveStoryboard}><Check className="size-4" aria-hidden="true" />Approve storyboard</Button>
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || !studio.deck.storyboardApproved || !slide || slide.locked || slide.type !== "image" || !slide.visualPrompt.trim() || s.requestInProgress("image", slide.id)} onClick={() => void s.getEstimate("image")}>Estimate this image{slide ? ` (slide ${s.index + 1})` : ""}</Button>
      </div>
      <div className="space-y-1.5">
        <ImageChoiceFields value={s.imageChoice} disabled={!!busy || !!pending || s.defaultsLoading} onChange={s.setImageChoice} />
        <p className="text-xs leading-4 text-muted-foreground">Used for “Estimate this image”. Changing either needs a new estimate.</p>
        {s.characters && !!s.characters.length && (
          <>
            <CharacterPicker projectId={s.projectId} characters={s.characters} value={s.characterId} disabled={!!busy || !!pending || s.defaultsLoading} compact onChoose={s.setCharacter} />
            <p className="text-xs leading-4 text-muted-foreground">A new image does not remember the deck&apos;s character; choose it here to keep the figure in this one.</p>
          </>
        )}
      </div>
      {imageBlocked && <p className="text-xs leading-5 text-muted-foreground">{imageBlocked}</p>}
      {s.estimateError && s.estimateError.kind !== "carousel" && <p role="alert" className="text-xs leading-5 text-destructive">The {s.estimateError.kind === "image" ? "image" : "storyboard"} estimate was refused. {s.estimateError.text}</p>}
      {s.hasRunningJob && <p className="text-xs text-muted-foreground">An active request disables another request of the same kind for that slide. Wait for it to finish or cancel it in Generation history.</p>}
      {!clean && <p className="text-xs text-muted-foreground">Save all edits before requesting a generation estimate.</p>}
      {estimate && estimate.kind !== "carousel" && !pending && (
        <div className="space-y-3 rounded-lg bg-accent p-3 text-accent-foreground">
          <p className="text-sm font-medium">{estimate.kind === "image" ? "Image" : "Storyboard"} · {estimate.model}</p>
          <p className="text-xs leading-5">{estimate.reservationMicros === undefined
            ? "Your role cannot view cost estimates. Ask an owner to review this request."
            : `Conservative reservation: ${usd(estimate.reservationMicros)}. Actual provider charges may differ; this uses the existing project budget.`}</p>
          {imageEstimateLines(estimate.image, usd).map((line) => <p key={line} className="text-xs leading-5">{line}</p>)}
          {characterEstimateLine(estimate.character) && <p className="text-xs leading-5">{characterEstimateLine(estimate.character)}</p>}
          <Button size="sm" disabled={!!busy || !clean || !s.imageEstimateCurrent || estimate.reservationMicros === undefined || s.requestInProgress(estimate.kind, estimate.slideId)} onClick={() => void s.queue()}>
            Generate {estimate.kind === "image" ? "image" : "storyboard"}{estimate.reservationMicros !== undefined ? ` · reserve ${usd(estimate.reservationMicros)}` : ""}
          </Button>
        </div>
      )}
    </section>
  );
}
