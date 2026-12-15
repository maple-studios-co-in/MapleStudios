"use client";

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CharacterPicker } from "./CharacterPicker";
import { characterEstimateLine } from "./character-options";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { collageInfo } from "./layout-module";
import { imageEstimateLines } from "./image-options";
import { costDisplay } from "./cost-display";
import type { StudioController } from "./useCarouselStudio";

/**
 * Copy for the unprotected slides (a storyboard) or one illustration for the selected slide.
 * A screen of the Generate dialog. The cost and the confirmation are `PartConfirm`, pinned under it.
 */
export function AssistedCreation({ s, className }: { s: StudioController; className?: string }) {
  const { studio, slide, clean, busy, pending } = s;
  if (!studio || !s.canGenerate) return null;
  // Why one image cannot be estimated for this slide right now, so the greyed button is never a puzzle.
  // A cover drawn from the other slides' pictures does not show an image of its own, so none is generated for it.
  const coverFromDeck = !!slide && collageInfo(slide.layout, s.slides, s.index)?.mode === "collage";
  const imageBlocked = !slide ? "" : coverFromDeck ? "This cover is made from the other slides' pictures and shows no image of its own, so no illustration is generated for it." : !clean ? ""
    : slide.locked ? "This slide is protected from AI edits, so no image is generated for it."
    : slide.type !== "image" ? "A video slide takes no generated image."
    : "";
  // With no visual direction written, the picture is decided from the post and this slide's own words.
  const fromContext = !!slide && !imageBlocked && clean && !slide.visualPrompt.trim();
  return (
    <section className={cn("space-y-3", className)} aria-label="Generate part of the carousel">
      <h4 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" aria-hidden="true" />Generate part of it</h4>
      <p className="text-xs leading-5 text-muted-foreground">New copy for the unprotected slides, or one illustration for slide {s.index + 1}. Check the cost, then confirm below. New copy is shown before it changes anything; an illustration goes onto its slide when it is ready, and the version before it is kept under Results.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || s.requestInProgress("storyboard") || s.slides.every((value) => value.locked)} onClick={() => void s.getEstimate("storyboard")}>New copy: check the cost</Button>
        <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || !slide || coverFromDeck || slide.locked || slide.type !== "image" || s.requestInProgress("image", slide.id)} onClick={() => void s.getEstimate("image")}>Illustration{slide ? ` for slide ${s.index + 1}` : ""}: check the cost</Button>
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
      {fromContext && <p className="text-xs leading-5 text-muted-foreground">This slide has no visual direction, so the picture is decided from the post and the slide&apos;s own words. Write one on the slide to say what it should show.</p>}
      {s.hasRunningJob && <p className="text-xs text-muted-foreground">A request is already running. Wait for it to finish, or cancel it under Results; an illustration is not started beside another request, because using one result makes the other unusable.</p>}
      {!clean && <p className="text-xs text-muted-foreground">Save your edits before checking a cost.</p>}
    </section>
  );
}

/**
 * The cost and the one confirmation for new copy or one illustration, and anything the server refused.
 * Shown pinned under the choices above, so the way forward is never at the end of what scrolls.
 */
export function PartConfirm({ s }: { s: StudioController }) {
  const { studio, clean, busy, pending, estimate } = s;
  if (!studio || !s.canGenerate) return null;
  const part = estimate && estimate.kind !== "carousel" && !pending ? estimate : null;
  const refused = s.confirmRefusal && s.confirmRefusal.kind !== "carousel" ? s.confirmRefusal.text : "";
  const unchecked = s.estimateError && s.estimateError.kind !== "carousel" ? s.estimateError.text : "";
  const price = part?.reservationMicros !== undefined && s.imageEstimateCurrent ? costDisplay(part.reservationMicros) : null;
  const lines = part ? [...imageEstimateLines(part.image, (amount) => costDisplay(amount).exact), characterEstimateLine(part.character)].filter(Boolean) : [];
  return (
    <div className="space-y-2 border-t bg-card p-4 sm:px-5">
      {refused && <p role="alert" className="text-sm text-destructive">Nothing was started or set aside. {refused}</p>}
      {unchecked && <p role="alert" className="text-sm text-destructive">The cost could not be checked. {unchecked}</p>}
      {part && (
        <div className="space-y-0.5 text-sm leading-6">
          <p className="font-medium">{part.kind === "image" ? `One picture for slide ${s.slides.findIndex((value) => value.id === part.slideId) + 1}` : "New slide text"}</p>
          {part.reservationMicros === undefined && <p>Your role cannot see costs. Ask an owner to check this request.</p>}
          {price && (
            <>
              <p>Maximum cost <strong>{price.ceiling}</strong>. You pay only for what’s used.</p>
              <details className="max-h-[18dvh] overflow-y-auto">
                <summary className="cursor-pointer rounded text-sm focus-visible:outline-2 focus-visible:outline-ring">Cost breakdown</summary>
                <p className="text-xs leading-5 text-muted-foreground">The project reserves {price.exact} for this request.</p>
                {lines.map((line) => <p key={line} className="text-xs leading-5 text-muted-foreground">{line}</p>)}
              </details>
            </>
          )}
          {!s.imageEstimateCurrent && <p role="status" className="text-xs leading-5 text-muted-foreground">You changed the size, quality or character, so this cost is out of date. Check it again above.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" disabled={busy === "generation"} onClick={() => s.setDialog(null)}>Not now</Button>
        {!part && !refused && !unchecked && <p className="min-w-0 flex-1 text-xs text-muted-foreground">Check the cost above. You’ll confirm before spending.</p>}
        <Button className="ml-auto max-sm:w-full" disabled={!part || !!busy || !clean || !s.imageEstimateCurrent || part.reservationMicros === undefined || s.requestInProgress(part.kind, part.slideId)} onClick={() => void s.queue()}>
          <Sparkles className="size-4" aria-hidden="true" />{busy === "generation" ? "Starting…" : `Generate ${part?.kind === "image" ? "picture" : part ? "text" : "it"}${price ? ` · up to ${price.ceiling}` : ""}`}
        </Button>
      </div>
    </div>
  );
}
