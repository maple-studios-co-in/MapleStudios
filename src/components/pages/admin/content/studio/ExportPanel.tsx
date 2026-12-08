"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Download, FileJson, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { channels, type Channel } from "../api";
import { StudioAlerts } from "./StudioAlerts";
import { linkText, surface, useEditorTheme } from "./editor-theme";
import { cn } from "@/lib/utils";
import { selectClass, touchTargets } from "./types";
import type { StudioController } from "./useCarouselStudio";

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

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border bg-card p-4" aria-label={title}><h4 className="text-sm font-semibold">{title}</h4>{children}</section>;
}

/** One place for everything that leaves the studio: image files, the Figma round trip, design tools and channel attachment. */
export function ExportPanel({ s, canUpload, uploadsEnabled, handoff, onCloseAutoFocus }: { s: StudioController; canUpload: boolean; uploadsEnabled: boolean; handoff?: HTMLElement | null; onCloseAutoFocus?: (event: Event) => void }) {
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
  const mayExport = studio.capabilities.export;
  return (
    <Dialog open={s.dialog === "export"} onOpenChange={(open) => s.setDialog(open ? "export" : null)}>
      <DialogContent ref={content} style={surface(theme)} className={`maple-workspace maple-studio flex max-h-[92dvh] flex-col gap-0 bg-background p-0 text-foreground sm:max-w-3xl ${touchTargets}`} onCloseAutoFocus={onCloseAutoFocus} onPointerDownOutside={keepOpen} onInteractOutside={keepOpen} onFocusOutside={keepOpen}>
        <DialogHeader className="border-b p-4 pr-12 text-left sm:p-5 sm:pr-12">
          <DialogTitle className="flex items-center gap-2"><Download className="size-5 text-primary" aria-hidden="true" />Export and hand off</DialogTitle>
          <DialogDescription>Save first. PNG and JPEG exports match the canvas. Video downloads here are still posters; the original video stays attached.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <StudioAlerts s={s} />
          {!clean && <p className="text-sm text-muted-foreground">{studio.deck.slides.length ? "Save your edits before exporting or attaching slides." : "Save the carousel before exporting or attaching slides."}</p>}
          {!mayExport && <p className="text-sm text-muted-foreground">Your role cannot download this carousel.</p>}
          <Block title="Download images">
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor={`${field}-format`} className="text-xs">Format</Label>
                <select id={`${field}-format`} aria-label="Slide image format" className={cn(selectClass, "w-28")} value={s.format} onChange={(event) => s.setFormat(event.target.value as typeof s.format)}>
                  <option value="image/png">PNG</option>
                  <option value="image/jpeg">JPEG</option>
                </select>
              </div>
              <Button size="sm" variant="outline" disabled={!mayExport || !clean || !slide || !!busy} onClick={() => s.exportImages("current")}><Download className="size-4" aria-hidden="true" />Current slide</Button>
              <Button size="sm" variant="outline" disabled={!mayExport || !clean || !!busy} onClick={() => s.exportImages("all")}>Download each slide</Button>
            </div>
          </Block>
          {/* Attaching is the way on to review, so it comes before the hand-offs to other tools, not under them. */}
          {s.canApply && canUpload && uploadsEnabled && (
            <Block title="Attach slides to a channel">
              <p className="text-xs leading-5 text-muted-foreground">Append rendered JPEG slides and original video assets to the selected channel, preserving existing attachments. Videos retain their original audio and picture; canvas text is not burned into video. Review and submit from the channel section.</p>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Channel for rendered slides" className={cn(selectClass, "max-w-48")} disabled={!!busy || !!attachedAssets} value={channel} onChange={(event) => { s.setChannel(event.target.value as Channel); s.setAttachConfirm(false); }}>
                  {Object.entries(channels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || !mayExport} onClick={() => s.setAttachConfirm(true)}><Upload className="size-4" aria-hidden="true" />Prepare review assets</Button>
              </div>
              {s.attachConfirm && (
                <div className="space-y-3 rounded-lg bg-accent p-3">
                  <p className="text-sm text-accent-foreground">Append {slides.length} slide assets to {channels[channel]}? This uploads rendered images and returns an approved channel to production.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={!!busy || !clean} onClick={s.attachSlides}>{busy === "attach" ? "Preparing assets…" : attachedAssets ? "Retry attaching uploaded assets" : "Render and attach"}</Button>
                    <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => s.setAttachConfirm(false)}>Cancel</Button>
                  </div>
                </div>
              )}
            </Block>
          )}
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
