"use client";

import { useEffect, useRef } from "react";
import { LockKeyhole, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { characterEstimateLine } from "./character-options";
import { confirmation, costDisplay } from "./cost-display";
import { imageEstimateLines } from "./image-options";
import { SlideCanvas } from "./SlideCanvas";
import type { StudioController } from "./useCarouselStudio";

/** A picture targets one slide. A text rewrite covers the unprotected slides together. */
export function AssistedCreation({ s }: { s: StudioController }) {
  const { studio, slide, slides, partKind } = s;
  if (!studio || !slide || !s.canGenerate) return null;
  const deck = { slides, assetFor: s.assetFor };
  const preview = (position: number) => (
    <SlideCanvas slide={slides[position]} index={position} total={slides.length}
      asset={s.assetFor(slides[position])} deck={deck} loadMedia={s.loadMedia}
      previewAllowed={studio.capabilities.export} size="thumb" label={`Current slide ${position + 1}`} />
  );
  if (partKind === "storyboard") {
    const count = slides.filter((value) => !value.locked).length;
    return (
      <section aria-label="Text to rewrite" className="space-y-3">
        <h3 className="text-base font-semibold">{count} of {slides.length} slides selected</h3>
        <ol className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {slides.map((entry, n) => (
            <li key={entry.id}>
              <div className={entry.locked ? "overflow-hidden rounded-lg border opacity-50" : "overflow-hidden rounded-lg border border-ring"}>{preview(n)}</div>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                {entry.locked && <LockKeyhole className="size-3" aria-hidden="true" />}Slide {n + 1}{entry.locked && " · Kept"}
              </p>
            </li>
          ))}
        </ol>
        <p className="text-sm leading-5 text-muted-foreground">Review the new headings, body text and picture descriptions before applying them. Pictures stay in place. Protect any slide you want to skip in the editor.</p>
      </section>
    );
  }
  return null;
}

/** Check the current scope after a save or settings change. Only an explicit confirmation can queue a job. */
export function PartConfirm({ s, onClose, confirmOtherDrafts }: { s: StudioController; onClose?: () => void; confirmOtherDrafts?: boolean }) {
  const { studio, busy, clean, pending, partKind, estimate, slide } = s;
  const picture = partKind === "image";
  const plan = picture ? s.picturePlan : undefined;
  const count = plan?.slideIds.length ?? 1;
  const action = plan?.mode === "edit" || plan?.mode === "mask" ? "Edit" : "Generate";
  const target = count > 1 ? action + " " + count + " pictures" : action === "Edit" ? "Edit slide " + (s.index + 1) : "Generate for slide " + (s.index + 1);
  const allowed = picture ? s.canGeneratePicture && (!plan || plan.slideIds[0] === slide?.id && plan.slideIds.every(id => s.pictureIds.includes(id))) : s.slides.some((entry) => !entry.locked);
  const part = estimate?.kind === partKind && estimate.revision === studio?.deck.revision && s.imageEstimateCurrent && !pending ? estimate : null;
  const price = part?.reservationMicros === undefined ? null : costDisplay(part.reservationMicros);
  const refused = s.confirmRefusal?.kind === partKind ? s.confirmRefusal.text : "";
  const unchecked = s.estimateError?.kind === partKind ? s.estimateError.text : "";
  const running = s.requestInProgress(partKind, slide?.id);
  const ready = s.dialog === "generate" && s.canGenerate && allowed && !!slide && clean && !busy && !pending && !running && !s.defaultsLoading;
  const check = ready && !part && !refused && !unchecked;
  const arrived = useRef(0);
  useEffect(() => { if (part) arrived.current = Date.now(); }, [part]);
  useEffect(() => {
    if (!check) return;
    const timer = window.setTimeout(() => void s.getEstimate(partKind), 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart for changes to the actual request, not unrelated renders
  }, [check, partKind, slide?.id, s.imageChoice, s.characterId, plan]);
  if (!studio || !s.canGenerate) return null;
  const lines = part ? [...imageEstimateLines(part.image, (amount) => costDisplay(amount).exact), characterEstimateLine(part.character)].filter(Boolean) : [];
  return (
    <div className="max-h-[42dvh] shrink-0 space-y-3 overflow-y-auto border-t bg-card p-4 sm:px-5">
      {refused && <p role="alert" className="text-sm text-destructive">Generation didn’t start. {refused}</p>}
      {unchecked && <p role="alert" className="text-sm text-destructive">Couldn’t check the cost. {unchecked}</p>}
      {!allowed && <p className="text-sm">{picture ? "Choose an unprotected slide that can take a picture." : "Unprotect at least one slide to rewrite its text."}</p>}
      {running && <p role="status" className="text-sm">A request is running. Follow it in Results.</p>}
      {!clean && <p role="status" className="text-sm">Save the current deck to check the cost. Saving won’t start generation.</p>}
      {confirmation(part).note && <p className="text-sm text-muted-foreground">{confirmation(part).note}</p>}
      {price && clean && (
        <details>
          <summary className="cursor-pointer rounded text-sm focus-visible:outline-2 focus-visible:outline-ring">Maximum cost <strong>{price.ceiling}</strong> · Cost breakdown</summary>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">The project reserves {price.exact}. You pay only for what’s used.</p>
          {part?.image?.targets?.map(t => <p key={t.slideId} className="text-xs leading-5 text-muted-foreground">
            Slide {s.slides.findIndex(slide => slide.id === t.slideId) + 1} · {t.masked ? "Edit selection" : t.editing ? "Edit original" : "New picture"} · {t.masked ? "Original and mask" : t.references + " input images"}{t.holdMicros !== undefined && " · " + costDisplay(t.holdMicros).exact}
            {!!t.displaced && " · " + t.displaced + " style references omitted"}
          </p>)}
          {lines.map((line) => <p key={line} className="text-xs leading-5 text-muted-foreground">{line}</p>)}
        </details>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" disabled={busy === "generation"} onClick={onClose ?? (() => s.setDialog(null))}>Back to editor</Button>
        {!clean && s.canSave ? <Button onClick={s.save}>Save and check cost</Button>
          : !part ? <Button variant="outline" disabled={!ready || check} onClick={() => void s.getEstimate(partKind)}>{busy === "estimate" || check ? "Checking cost…" : "Check cost"}</Button>
          : <Button className="max-sm:w-full" disabled={!ready || !confirmation(part).allowed} onClick={() => { if (Date.now() - arrived.current >= 700 && (!confirmOtherDrafts || window.confirm("Discard other unapplied picture instructions and start generation?"))) void s.queue(); }}>
            <Sparkles className="size-4" aria-hidden="true" />{busy === "generation" ? "Starting…" : picture ? target : "Rewrite text"}{price && ` · up to ${price.ceiling}`}
          </Button>}
      </div>
    </div>
  );
}
