"use client";

import { RefreshCw } from "lucide-react";
import { BrandMemory } from "./BrandMemory";
import { CreativeTeam } from "./CreativeTeam";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CarouselResultPreview } from "../CarouselResultPreview";
import { jobCharacterLine } from "./character-options";
import { resultBlock } from "./generate-flow";
import { layoutLabel, type LayoutOption } from "./picker-data";
import { SlideCanvas } from "./SlideCanvas";
import { jobKindLabel, usd, type Job, type Slide } from "./types";
import type { StudioController } from "./useCarouselStudio";

const stateLabel: Record<Job["state"], string> = { queued: "Queued", running: "Running", generated: "Ready to review", applied: "Applied", failed: "Failed", uncertain: "Uncertain", cancelled: "Cancelled" };

/** Progress, the result gallery with Apply, and earlier saved versions. Nothing here changes the deck until Apply or Save; one illustration, or a first carousel, is applied by the studio when it arrives. */
const sentence = (text: string) => { const words = text.replace(/[_-]+/g, " ").trim(); return words ? words[0].toUpperCase() + words.slice(1) : ""; };

/** The newest result that can still be used: made for the deck as it is saved now. Its "use" button is pinned under the list. */
export function usableResult(s: StudioController) {
  return s.jobs.find((job) => job.state === "generated" && !!job.result && (job.revision === undefined || job.revision === s.studio?.deck.revision));
}

export function ResultsPanel({ s, layouts = [], pinnedId }: { s: StudioController; layouts?: LayoutOption[]; /** The result whose button the dialog shows pinned, so its card does not repeat it. */ pinnedId?: string }) {
  const { studio, jobs, busy, pending, slides, allAssets } = s;
  if (!studio) return null;
  // Each gallery is a deck of its own: a collage cover in a result is made of that result's pictures.
  const assetFor = (value: Slide) => allAssets.find((a) => a.id === value.assetId);
  const canvas = (value: Slide, position: number, deck: Slide[]) => (
    <SlideCanvas slide={value} index={position} total={deck.length} asset={assetFor(value)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={{ slides: deck, assetFor }} size="thumb" explain />
  );
  return (
    <div className="space-y-4">
      <section className="space-y-3" aria-label="Generation jobs">
        <div className="flex items-center justify-between gap-3">
          <h4 className="text-sm font-semibold">Results</h4>
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void s.loadJobs()}><RefreshCw className="size-4" aria-hidden="true" />Refresh</Button>
        </div>
        {s.jobsError && <p role="alert" className="text-sm text-destructive">{s.jobsError}</p>}
        {!jobs.length && !s.jobsError && <p className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">Nothing has been generated for this carousel yet. {s.canGenerate ? "Results are kept here after you generate." : "Results appear here when someone generates for this item."}</p>}
        <div className="divide-y">
          {jobs.map((job) => (
            <article key={job._id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{job.options?.picture ? job.options.picture.slideIds.length + (job.options.picture.slideIds.length === 1 ? " picture" : " pictures") : jobKindLabel(job.kind)} <span className="text-xs font-normal text-muted-foreground">{job.cacheHit ? "· Reused result" : ""}</span></p>
                <Badge variant={job.state === "generated" ? "secondary" : "outline"}>{job.cancelRequested ? "Cancellation requested" : stateLabel[job.state] ?? job.state}</Badge>
              </div>
              {/* What can be done with a result comes first in its card, before the notes about it, so it is never under a long read. The newest usable one has its button pinned under the list instead. */}
              {job.state === "generated" && job._id !== pinnedId && (
                <Button size="sm" disabled={!(job.kind === "carousel" ? s.generationClean : s.clean) || !s.canApply || !!busy || !!pending || (job.revision !== undefined && job.revision !== studio.deck.revision)} onClick={() => s.applyJob(job)}>Use this result</Button>
              )}
              {/* Why the button above is greyed, in the same words as the line above the slides: never "save first". */}
              {job.state === "generated" && job._id !== pinnedId && (job.revision === undefined || job.revision === studio.deck.revision) && resultBlock({ canApply: s.canApply, dirty: s.dirty, otherDirty: s.otherDirty, conflict: s.conflict }) && (
                <p className="text-xs leading-5 text-muted-foreground">{resultBlock({ canApply: s.canApply, dirty: s.dirty, otherDirty: s.otherDirty, conflict: s.conflict })!.reason}</p>
              )}
              {["queued", "running"].includes(job.state) && s.canApply && (
                <Button size="sm" variant="outline" disabled={!!busy || job.cancelRequested} onClick={() => s.cancelJob(job)}>Cancel request</Button>
              )}
              {job.options?.agentChannel && (
                <CreativeTeam slides={job.options.slideCount ?? 0} pictures={job.options.imageCount ?? 0} job={job} />
              )}
              {job.state==="applied" && job.options?.agentChannel && job._id===jobs.find(j=>j.state==="applied"&&j.options?.agentChannel)?._id &&
                <BrandMemory projectId={s.projectId} job={job} slides={slides} changed={()=>{s.setConcepts(undefined);s.setGeneration({pitchId:undefined,direction:undefined});}} />}
              {job.progress && job.state !== "applied" && (
                <div className="space-y-1">
                  <p role="status" className="text-xs text-muted-foreground">{sentence(job.progress.stage)} · {job.progress.completedImages} of {job.progress.totalImages} illustrations</p>
                  {["queued", "running"].includes(job.state) && job.progress.totalImages > 0 && (
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Illustrations completed" aria-valuemin={0} aria-valuemax={job.progress.totalImages} aria-valuenow={job.progress.completedImages}>
                      <div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${Math.min(100, (job.progress.completedImages / job.progress.totalImages) * 100)}%` }} />
                    </div>
                  )}
                </div>
              )}
              {job.resultStyle && <p className="text-xs text-muted-foreground">{job.resultStyle.name} · style v{job.resultStyle.revision}</p>}
              {jobCharacterLine(job.character) && <p className="text-xs text-muted-foreground">{jobCharacterLine(job.character)}</p>}
              {!!job.quality?.repairs?.length && <div className="text-xs"><p className="text-muted-foreground">Revisions made during generation</p><ul className="list-disc space-y-1 pl-4">{job.quality.repairs.map((repair, n) => <li key={n}>{repair}</li>)}</ul></div>}
              {!!job.quality?.warnings.length && <div className="text-xs"><p className="text-muted-foreground">{job.state === "applied" ? "Worth checking on the slides" : "Check before you use it"}</p><ul className="list-disc space-y-1 pl-4">{job.quality.warnings.map((warning, n) => <li key={n}>{warning}</li>)}</ul></div>}
              {job.caption && (
                <div className="space-y-1 rounded-md border p-3 text-xs">
                  <p className="text-sm font-medium">Caption</p>
                  <p className="wrap-anywhere whitespace-pre-wrap leading-5">{job.caption}</p>
                  <p className="text-muted-foreground">{job.state === "applied" ? "Edit it in Copy." : "Used with the slides only where the post has no caption yet."}</p>
                </div>
              )}
              {job.notes && (!!job.notes.takeaway || !!job.notes.assumptions.length || !!job.notes.proofWanted.length || !!job.notes.decisions.length) && (
                <div className="space-y-2 rounded-md border p-3 text-xs">
                  <p className="text-sm font-medium">For your review</p>
                  {job.notes.takeaway && <p><span className="text-muted-foreground">Key message ·</span> {job.notes.takeaway}</p>}
                  {!!job.notes.assumptions.length && <div><p className="text-muted-foreground">Assumptions made</p><ul className="list-disc space-y-1 pl-4">{job.notes.assumptions.map((note, n) => <li key={n}>{note}</li>)}</ul></div>}
                  {!!job.notes.proofWanted.length && <div><p className="text-muted-foreground">Proof that would strengthen it</p><ul className="list-disc space-y-1 pl-4">{job.notes.proofWanted.map((note, n) => { const position = job.result?.findIndex((value) => value.id === note.slideId) ?? -1; return <li key={n}>{position >= 0 ? `Slide ${position + 1}: ` : ""}{note.need}</li>; })}</ul></div>}
                  {!job.options?.agentChannel && !!job.notes.decisions.length && <div><p className="text-muted-foreground">Decisions for you</p><ul className="list-disc space-y-1 pl-4">{job.notes.decisions.map((note, n) => <li key={n}>{note}</li>)}</ul></div>}
                </div>
              )}
              {job.costMicros !== undefined && <p className="text-xs text-muted-foreground">Recorded cost: {usd(job.costMicros)}</p>}
              {job.state === "generated" && job.revision !== undefined && job.revision !== studio.deck.revision && <p className="text-xs text-muted-foreground">The saved item changed after this request. This result cannot replace the newer revision.</p>}
              {job.error && <p className="text-xs text-destructive">{job.error}</p>}
              {job.state === "uncertain" && <p className="text-xs text-muted-foreground">The provider outcome is uncertain. Review usage in Settings before starting another paid request.</p>}
              {job.result && job.state === "generated" && (
                <CarouselResultPreview
                  open={s.expandedResultId === job._id}
                  onToggle={() => s.setExpandedResultId((current) => (current === job._id ? null : job._id))}
                  label={`proposed ${job.kind === "carousel" ? "complete carousel" : job.kind === "image" ? "image" : "slide copy"} · ${job.result.length} slides`}
                >
                  {job.kind === "carousel" || job.options?.picture ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {job.result.map((value, position) => job.options?.picture && !job.options.picture.slideIds.includes(value.id) ? null : (
                        <div key={value.id} className="space-y-1.5">
                          <div className="overflow-hidden rounded-md border">{canvas(value, position, job.result!)}</div>
                          <p className="text-xs text-muted-foreground">Slide {position + 1}{value.locked || value.type === "video" ? " · Protected" : ""}{value.layout ? ` · ${layouts.find((option) => option.id === value.layout)?.name ?? layoutLabel(value.layout)}` : ""}</p>
                        </div>
                      ))}
                    </div>
                  ) : job.kind === "image" ? (() => {
                    const proposed = job.result.find((value) => value.id === job.slideId)
                      ?? job.result.find((value) => value.assetId && !slides.some((old) => old.id === value.id && old.assetId === value.assetId));
                    return proposed && allAssets.some((a) => a.id === proposed.assetId)
                      ? <div className="max-w-56 overflow-hidden rounded-md border">{canvas(proposed, job.result.findIndex((value) => value.id === proposed.id), job.result)}</div>
                      : <p className="text-xs text-muted-foreground">The illustration is ready. Use it to see it on the slide.</p>;
                  })() : job.result.map((value, n) => (
                    <div key={value.id} className="border-b pb-3 last:border-0">
                      <p className="text-xs text-muted-foreground">Slide {n + 1}{value.locked ? " · Protected" : ""}</p>
                      <p className="mt-1 text-sm font-medium">{value.heading}</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{value.body}</p>
                    </div>
                  ))}
                </CarouselResultPreview>
              )}
            </article>
          ))}
        </div>
      </section>
      {!!studio.deck.versions?.length && (
        <details className="space-y-3 rounded-xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Saved versions <span className="ml-1 font-normal text-muted-foreground">({studio.deck.versions.length})</span></summary>
          <p className="text-xs leading-5 text-muted-foreground">Preview a saved revision or restore it as an unsaved draft. Current protected slides remain unchanged. Restore never saves automatically.</p>
          <ul className="divide-y">
            {[...studio.deck.versions].reverse().map((version) => (
              <li key={version.revision} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">Revision {version.revision} · {version.slides.length} slides</p>
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(version.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" aria-pressed={s.previewRevision === version.revision} onClick={() => s.setPreviewRevision((current) => (current === version.revision ? null : version.revision))}>{s.previewRevision === version.revision ? "Hide preview" : "Preview"}</Button>
                  {s.canEditDeck && <Button size="sm" variant="outline" disabled={!s.editable || !!busy || !!s.attachedAssets} onClick={() => s.restoreVersion(version)}>Restore as draft</Button>}
                </div>
              </li>
            ))}
          </ul>
          {s.previewVersion && (
            <div className="space-y-3 border-t pt-4">
              <h5 className="text-sm font-medium">Revision {s.previewVersion.revision} preview</h5>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {s.previewVersion.slides.map((value, position) => (
                  <div key={value.id}>
                    <div className="overflow-hidden rounded-md border">{canvas(value, position, s.previewVersion!.slides)}</div>
                    <p className="mt-1 text-xs text-muted-foreground">Slide {position + 1}{value.locked ? " · Protected" : ""}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </details>
      )}
    </div>
  );
}
