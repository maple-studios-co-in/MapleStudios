"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Download, FileJson, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { channels, type Channel } from "../api";
import { SlideCanvas } from "./SlideCanvas";
import { StudioAlerts } from "./StudioAlerts";
import { linkText, surface, useEditorTheme } from "./editor-theme";
import { cn } from "@/lib/utils";
import { selectClass, touchTargets } from "./types";
import type { StudioController } from "./useCarouselStudio";
import { PlatformLogo } from "../PlatformLogo";

/**
 * Shows a DOM node owned elsewhere. The item view keeps one design-tool handoff panel alive across
 * its sections; mounting this moves that panel here without remounting it, so a typed link survives.
 */
export function HostedNode({ node, className }: { node: HTMLElement | null; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = host.current;
    if (!node || !target) return;
    target.append(node);
    return () => { if (node.parentNode === target) node.remove(); };
  }, [node]);
  return <div ref={host} className={className} />;
}

function Block({ title, channel, children }: { title: string; channel?: Channel; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border bg-card p-4" aria-label={title}><h4 className="text-sm font-semibold">{channel ? <PlatformLogo channel={channel} className="size-5" /> : title}</h4>{children}</section>;
}

/** One place for everything that leaves the studio: image files, the Figma round trip, design tools and channel attachment. */
export function ExportPanel({ onReview, s, canUpload, uploadsEnabled, handoff, onCloseAutoFocus }: { onReview?: () => void; s: StudioController; canUpload: boolean; uploadsEnabled: boolean; handoff?: HTMLElement | null; onCloseAutoFocus?: (event: Event) => void }) {
  const field = useId();
  const theme = useEditorTheme();
  const content = useRef<HTMLDivElement>(null);
  // The handoff panel is shown here but belongs to the item view's React tree, so the dialog would
  // treat a click in it as a click outside and close. Anything inside the dialog's own DOM is inside.
  const keepOpen = (event: { target: EventTarget | null; detail?: { originalEvent?: Event }; preventDefault: () => void }) => {
    const target = event.detail?.originalEvent?.target ?? event.target;
    if (target instanceof Node && content.current?.contains(target)) event.preventDefault();
  };
  const { studio, slide, slides, clean, busy, pending, channel, attachedAssets } = s;
  if (!studio) return null;
  const attached = s.dialog === "attached";
  const review = attached || s.dialog === "review";
  const mayExport = studio.capabilities.export;
  const existing = s.item.variants.find((v) => v.channel === channel)?.assets ?? [];
  const added = slides.filter((entry) => entry.type !== "video" || !existing.some((asset) => asset.id === entry.assetId)).length;
  const over = existing.length + added - 10;
  const status = s.item.variants.find((v) => v.channel === channel)?.status ?? "", reopens = ["approved", "published"].includes(status);
  return (
    <Dialog open={review || s.dialog === "export"} onOpenChange={(open) => {if(!open && busy!=="attach"){s.setAttachConfirm(false);s.setDialog(null);}}}>
      <DialogContent ref={content} style={surface(theme)} className={`maple-workspace maple-studio flex max-h-[92dvh] flex-col gap-0 bg-background p-0 text-foreground rounded-2xl sm:max-w-2xl ${touchTargets}`} onCloseAutoFocus={onCloseAutoFocus} onPointerDownOutside={keepOpen} onInteractOutside={keepOpen} onFocusOutside={keepOpen}>
        <DialogHeader className="border-b p-4 pr-12 text-left sm:p-5 sm:pr-12">
          <DialogTitle className="flex items-center gap-2"><Download className="size-5 text-[var(--studio-select)]" aria-hidden="true" />{attached ? "Slides ready for review" : review ? "Prepare for review" : mayExport ? "Download slides" : "Design tools"}</DialogTitle>
          <DialogDescription>{slides.length} slides · 1080 × 1350 px{slides.some((entry) => entry.type === "video") && " · Videos download as still images."}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <StudioAlerts s={s} />
          {!attached && !clean && <p className="text-sm text-muted-foreground">{studio.deck.slides.length ? "Save your edits before exporting or attaching slides." : "Save the carousel before exporting or attaching slides."}</p>}
          {!mayExport && <p className="text-sm text-muted-foreground">Your role cannot download this carousel.</p>}
          {!review && mayExport && (
            <section aria-label="Download images" className="space-y-4 rounded-xl border bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor={`${field}-format`}>Image format</Label>
                <select id={`${field}-format`} aria-label="Slide image format" className={cn(selectClass, "w-28")} value={s.format} disabled={!!busy} onChange={(event) => s.setFormat(event.target.value as typeof s.format)}>
                  <option value="image/png">PNG</option>
                  <option value="image/jpeg">JPEG</option>
                </select>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Slides in download order">
                {slides.map((entry, index) => (
                  <div key={entry.id} className={cn("w-16 shrink-0 overflow-hidden rounded-lg border-2", entry === slide ? "border-ring" : "border-transparent")}>
                    <SlideCanvas slide={entry} index={index} total={slides.length} asset={s.assetFor(entry)} loadMedia={s.loadMedia} deck={{ slides, assetFor: s.assetFor }} previewAllowed size="thumb" label={`Slide ${index + 1}`} />
                  </div>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button disabled={!clean || !!busy} onClick={() => s.exportImages("all")}><Download aria-hidden="true" />Download all {slides.length} slides</Button>
                <Button variant="outline" disabled={!clean || !slide || !!busy} onClick={() => s.exportImages("current")}>Download slide {s.index + 1} only</Button>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">{busy === "export" ? "Preparing files…" : "Each slide saves as a separate file. Allow multiple downloads if your browser asks."}</p>
            </section>
          )}
          {/* Attaching is the way on to review, so it comes before the hand-offs to other tools, not under them. */}
          {attached && <div className="flex justify-end">
            <Button disabled={!!busy} onClick={()=>{s.setDialog(null);onReview?.();}}>Continue to review</Button>
          </div>}
          {!attached && mayExport && s.canApply && canUpload && uploadsEnabled && (
            <Block title={review ? channels[channel] : "Prepare for review"} channel={review ? channel : undefined}>
              {existing.length>0 && <p className="text-sm font-medium">This post already has {existing.length} {existing.length===1?"file":"files"}.</p>}
              <p className="text-xs leading-5 text-muted-foreground">The slides are saved as images on this draft, so the reviewer sees exactly what will be posted. {slides.some((entry) => entry.type === "video") && " Videos keep their original sound and picture without slide text."}</p>
              {!review && <div className="flex flex-wrap gap-2">
                <select aria-label="Channel for rendered slides" className={cn(selectClass, "max-w-48")} disabled={!!busy || !!attachedAssets} value={channel} onChange={(event) => { s.setChannel(event.target.value as Channel); s.setAttachConfirm(false); }}>
                  {Object.entries(channels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <Button size="sm" variant="outline" hidden={s.attachConfirm} disabled={!clean || !!busy || !!pending} onClick={() => s.setAttachConfirm(true)}><Upload className="size-4" aria-hidden="true" />Prepare slides</Button>
              </div>}
              
              {s.attachConfirm && (
                <div className="space-y-3 rounded-lg bg-accent p-3">
                  <p className="text-sm text-accent-foreground">{existing.length ? `Replace what is on the post with these ${slides.length} slides? What was sent for review before stays in the history.` : `Save these ${added} slides for review?`} Nothing is posted to {channels[channel]}.{reopens && " This post was approved, so it will need approval again."}{status === "in_review" && " This post is waiting for review. It leaves the queue, and you send it again."}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={!!busy || !clean} onClick={() => s.attachSlides(existing.length > 0)}>{busy === "attach" ? "Saving slides…" : existing.length ? "Replace and save for review" : attachedAssets ? "Try again" : "Save slides for review"}</Button>
                    {existing.length > 0 && over <= 0 && added > 0 && <Button size="sm" variant="outline" disabled={!!busy || !clean} onClick={() => s.attachSlides(false)}>Add after them</Button>}
                    {review && existing.length > 0 && !attachedAssets && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { s.setDialog(null); s.setAttachConfirm(false); onReview?.(); }}>Keep the present files</Button>}
                    <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => {s.setAttachConfirm(false);if(review)s.setDialog(null);}}>Cancel</Button>
                  </div>
                </div>
              )}
            </Block>
          )}
          {!review && <details className="space-y-3 rounded-xl border p-4">
            <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">Design tools and handoff</summary>
            <Block title="Figma handoff">
              <p className="text-xs leading-5 text-muted-foreground">Import the exported JSON with the Maple Content plugin, then return its JSON here. Text, colours, supported layout settings and slide order sync; media is retained. Imported slides are protected from AI edits.</p>
              <a href="/downloads/maple-content-figma.zip" download className={`${linkText} inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring`}>
                <Download className="size-4" aria-hidden="true" />Download the Maple Content Figma plugin
              </a>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" disabled={!mayExport || !clean || !!busy} onClick={s.exportFigma}><FileJson className="size-4" aria-hidden="true" />Export to Figma</Button>
                {s.canEditDeck && (
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor={`${field}-figma`} className="text-xs">Return Figma JSON · up to 100 KB</Label>
                    <Input id={`${field}-figma`} type="file" accept="application/json,.json" disabled={!clean || !!busy || !!pending} className="max-w-xs" onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) s.importFigma(file);
                    }} />
                  </div>
                )}
              </div>
            </Block>
            {/* The handoff panel is a titled card of its own, so it sits here as a peer of the blocks around it rather than inside one. */}
            {handoff && <HostedNode node={handoff} className="min-w-0" />}
          </details>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
