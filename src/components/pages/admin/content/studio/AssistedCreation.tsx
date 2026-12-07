"use client";

import { Check, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CharacterPicker } from "./CharacterPicker";
import { characterEstimateLine } from "./character-options";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { collageInfo } from "./layout-module";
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
  // A cover drawn from the other slides' pictures does not show an image of its own, so none is generated for it.
  const coverFromDeck = !!slide && collageInfo(slide.layout, s.slides, s.index)?.mode === "collage";
  const imageBlocked = !slide ? "" : coverFromDeck ? "This cover is made from the other slides' pictures and shows no image of its own, so no illustration is generated for it." : !clean ? "" : !studio.deck.storyboardApproved ? "Approve the copy first; then an illustration can be costed."
    : slide.locked ? "This slide is protected from AI edits, so no image is generated for it."
    : slide.type !== "image" ? "A video slide takes no generated image."
    : !slide.visualPrompt.trim() ? "Write a visual direction for this slide; then its illustration can be costed."
    : "";
  return (
    <section className={cn("space-y-3", className)} aria-label="Generate part of the carousel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" aria-hidden="true" />Generate part of it</h4>
        <Badge variant={studio.deck.storyboardApproved && !s.dirty ? "secondary" : "outline"}>{studio.deck.storyboardApproved && !s.dirty ? "Copy approved" : "Copy not approved yet"}</Badge>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">New copy for the unprotected slides, or one illustration for this slide. Save, check the cost, then generate; you see the result before it changes anything. An illustration needs the copy approved first.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || s.requestInProgress("storyboard") || s.slides.every((value) => value.locked)} onClick={() => void s.getEstimate("storyboard")}>New copy: check the cost</Button>
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || studio.deck.storyboardApproved} onClick={s.approveStoryboard}><Check className="size-4" aria-hidden="true" />Approve the copy</Button>
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || !studio.deck.storyboardApproved || !slide || coverFromDeck || slide.locked || slide.type !== "image" || !slide.visualPrompt.trim() || s.requestInProgress("image", slide.id)} onClick={() => void s.getEstimate("image")}>Illustration{slide ? ` for slide ${s.index + 1}` : ""}: check the cost</Button>
      </div>
      <div className="space-y-1.5">
        <ImageChoiceFields value={s.imageChoice} disabled={!!busy || !!pending || s.defaultsLoading} onChange={s.setImageChoice} />
        <p className="text-xs leading-4 text-muted-foreground">Used for one illustration. Changing either needs a new cost check.</p>
        {s.characters && !!s.characters.length && (
          <>
            <CharacterPicker projectId={s.projectId} characters={s.characters} value={s.characterId} disabled={!!busy || !!pending || s.defaultsLoading} compact onChoose={s.setCharacter} />
            <p className="text-xs leading-4 text-muted-foreground">A new image does not remember the deck&apos;s character; choose it here to keep the figure in this one.</p>
          </>
        )}
      </div>
      {imageBlocked && <p className="text-xs leading-5 text-muted-foreground">{imageBlocked}</p>}
      {s.confirmRefusal && s.confirmRefusal.kind !== "carousel" && <p role="alert" className="text-xs leading-5 text-destructive">Nothing was started or set aside. {s.confirmRefusal.text}</p>}
      {s.estimateError && s.estimateError.kind !== "carousel" && <p role="alert" className="text-xs leading-5 text-destructive">The cost could not be checked. {s.estimateError.text}</p>}
      {s.hasRunningJob && <p className="text-xs text-muted-foreground">A request of this kind is already running. Wait for it to finish, or cancel it under Results.</p>}
      {!clean && <p className="text-xs text-muted-foreground">Save your edits before checking a cost.</p>}
      {estimate && estimate.kind !== "carousel" && !pending && (
        <div className="space-y-3 rounded-lg bg-accent p-3 text-accent-foreground">
          <p className="text-sm font-medium">{estimate.kind === "image" ? "One illustration" : "New slide copy"} · {estimate.model}</p>
          <p className="text-xs leading-5">{estimate.reservationMicros === undefined
            ? "Your role cannot see costs. Ask an owner to check this request."
            : `Set aside for this: ${usd(estimate.reservationMicros)}. You are charged what it actually uses and the rest is released. It comes out of this project's budget.`}</p>
          {imageEstimateLines(estimate.image, usd).map((line) => <p key={line} className="text-xs leading-5">{line}</p>)}
          {characterEstimateLine(estimate.character) && <p className="text-xs leading-5">{characterEstimateLine(estimate.character)}</p>}
          <Button size="sm" disabled={!!busy || !clean || !s.imageEstimateCurrent || estimate.reservationMicros === undefined || s.requestInProgress(estimate.kind, estimate.slideId)} onClick={() => void s.queue()}>
            Generate {estimate.kind === "image" ? "illustration" : "copy"}{estimate.reservationMicros !== undefined ? ` · sets aside ${usd(estimate.reservationMicros)}` : ""}
          </Button>
        </div>
      )}
    </section>
  );
}
