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
 * A screen of the Generate dialog. The cost and the confirmation are `PartConfirm`, pinned under it.
 */
export function AssistedCreation({ s, className }: { s: StudioController; className?: string }) {
  const { studio, slide, clean, busy, pending } = s;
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
      <p className="text-xs leading-5 text-muted-foreground">New copy for the unprotected slides, or one illustration for slide {s.index + 1}. Check the cost, then confirm below; you see the result before it changes anything. An illustration needs the copy approved first.</p>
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
      {s.hasRunningJob && <p className="text-xs text-muted-foreground">A request of this kind is already running. Wait for it to finish, or cancel it under Results.</p>}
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
  const lines = part ? [...imageEstimateLines(part.image, usd), characterEstimateLine(part.character)].filter(Boolean) : [];
  return (
    <div className="space-y-2 border-t bg-card p-4 sm:px-5">
      {refused && <p role="alert" className="text-sm text-destructive">Nothing was started or set aside. {refused}</p>}
      {unchecked && <p role="alert" className="text-sm text-destructive">The cost could not be checked. {unchecked}</p>}
      {part && (
        <div className="space-y-0.5 text-sm leading-6">
          <p>{part.reservationMicros === undefined
            ? "Your role cannot see costs. Ask an owner to check this request."
            : <><span className="font-medium">{part.kind === "image" ? `One illustration for slide ${s.slides.findIndex((value) => value.id === part.slideId) + 1}` : "New slide copy"}.</span> Set aside from this project&apos;s budget: <strong>{usd(part.reservationMicros)}</strong>. Only what it uses is charged; the rest is released.</>}</p>
          {lines.map((line) => <p key={line} className="text-xs leading-5 text-muted-foreground">{line}</p>)}
          {!s.imageEstimateCurrent && <p role="status" className="text-xs leading-5 text-muted-foreground">You changed the size, quality or character, so this cost is out of date. Check it again above.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" disabled={busy === "generation"} onClick={() => s.setDialog(null)}>Not now</Button>
        {!part && !refused && !unchecked && <p className="min-w-0 flex-1 text-xs text-muted-foreground">Check a cost above to see what is set aside. Nothing is spent by checking.</p>}
        <Button className="ml-auto max-sm:w-full" disabled={!part || !!busy || !clean || !s.imageEstimateCurrent || part.reservationMicros === undefined || s.requestInProgress(part.kind, part.slideId)} onClick={() => void s.queue()}>
          <Sparkles className="size-4" aria-hidden="true" />{busy === "generation" ? "Starting…" : `Generate ${part?.kind === "image" ? "illustration" : part ? "copy" : "it"}${part && part.reservationMicros !== undefined ? ` · sets aside ${usd(part.reservationMicros)}` : ""}`}
        </Button>
      </div>
    </div>
  );
}
