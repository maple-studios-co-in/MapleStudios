"use client";

import { useId, useState } from "react";
import { Check, ImagePlus, LockKeyhole, Sparkles, UnlockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { EditField } from "./canvas-geometry";
import { fieldLevel, notesFor, type FitField, type FitReport } from "./fit-feedback";
import { LayoutPicker } from "./LayoutPicker";
import { StylePicker } from "./StylePicker";
import type { LayoutOption, StyleView } from "./picker-data";
import { selectClass, usd, type Slide } from "./types";
import type { StudioController } from "./useCarouselStudio";

const tone = { error: "text-destructive", warning: "text-amber-700", info: "text-muted-foreground" } as const;

function FieldNotes({ report, field, id }: { report: FitReport; field: FitField; id: string }) {
  const notes = notesFor(report, field);
  if (!notes.length) return null;
  return (
    <ul id={id} className="space-y-1 text-xs leading-4">
      {notes.map((note) => <li key={note.message}><span className={cn("font-medium", tone[note.level])}>{note.message}</span> <span className="text-muted-foreground">{note.why}</span></li>)}
    </ul>
  );
}

/** The inspector for the selected slide: Content, Design and Image. It edits the same slide the canvas does. */
export function Inspector({ s, slide, report, layouts, styleList, canUpload, uploadsEnabled, onHighlight }: {
  s: StudioController;
  slide: Slide;
  report: FitReport;
  layouts: LayoutOption[];
  styleList: StyleView[];
  canUpload: boolean;
  uploadsEnabled: boolean;
  onHighlight: (field: EditField | null) => void;
}) {
  const field = useId();
  const [section, setSection] = useState("content");
  const [look, setLook] = useState<string>();
  const { studio, editable, clean, busy, pending, estimate } = s;
  if (!studio) return null;
  const lookStyle = styleList.find((style) => style.id === look && style.sample);
  const withSamples = styleList.filter((style) => style.sample);
  const text = (key: "heading" | "body", rows: number) => {
    const level = fieldLevel(report, key);
    return (
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor={`${field}-${key}`} className="capitalize">{key}</Label>
          <span className={cn("text-xs tabular-nums", level === "error" ? "text-destructive" : level === "warning" ? "text-amber-700" : "text-muted-foreground")}>{report.counts[key].length}/{report.counts[key].limit}</span>
        </div>
        <Textarea
          id={`${field}-${key}`}
          value={slide[key]}
          maxLength={report.counts[key].limit}
          rows={rows}
          aria-invalid={level === "error" ? true : undefined}
          aria-describedby={level ? `${field}-${key}-notes` : undefined}
          onFocus={() => onHighlight(key)}
          onBlur={() => onHighlight(null)}
          onChange={(event) => s.change({ [key]: event.target.value }, key)}
        />
        <FieldNotes report={report} field={key} id={`${field}-${key}-notes`} />
      </div>
    );
  };
  return (
    <aside aria-label="Slide inspector" className="flex min-h-0 min-w-0 flex-col rounded-xl border bg-card">
      <Tabs value={section} onValueChange={setSection} className="min-h-0 flex-1 gap-0">
        <div className="flex items-center justify-between gap-2 border-b p-2">
          <TabsList aria-label="Inspector sections">
            <TabsTrigger value="content">Content</TabsTrigger>
            <TabsTrigger value="design">Design</TabsTrigger>
            <TabsTrigger value="image">Image</TabsTrigger>
          </TabsList>
          <Button
            type="button" size="icon-sm" variant="ghost" disabled={!editable}
            aria-label={slide.locked ? "Allow AI changes to this slide" : "Protect this slide from AI changes"}
            title={slide.locked ? "Protected from AI changes" : "Protect from AI changes"}
            aria-pressed={slide.locked}
            onClick={() => s.change({ locked: !slide.locked })}
          >
            {slide.locked ? <LockKeyhole aria-hidden="true" /> : <UnlockKeyhole aria-hidden="true" />}
          </Button>
        </div>
        <fieldset disabled={!editable} className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3">
          <TabsContent value="content" className="space-y-4">
            {text("heading", 3)}
            {text("body", 6)}
            {slide.layout && (
              <div className="space-y-1.5">
                <Label htmlFor={`${field}-footer`}>Footer</Label>
                <Input id={`${field}-footer`} value={slide.footer ?? "Maple Studios"} maxLength={60} onFocus={() => onHighlight("footer")} onBlur={() => onHighlight(null)} onChange={(event) => s.change({ footer: event.target.value }, "footer")} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`${field}-type`}>Media type</Label>
              <select id={`${field}-type`} className={selectClass} value={slide.type} onChange={(event) => s.change({ type: event.target.value as Slide["type"], assetId: undefined })}>
                <option value="image">Image / text</option>
                <option value="video">Video</option>
              </select>
            </div>
            <Label className="items-start text-xs leading-5">
              <Checkbox checked={slide.locked} onCheckedChange={(value) => s.change({ locked: value === true })} />
              Protect from AI edits. You can still edit this slide manually.
            </Label>
            {!!slide.sourceIds.length && <p className="break-all text-xs text-muted-foreground">Source references: {slide.sourceIds.join(", ")}</p>}
          </TabsContent>
          <TabsContent value="design" className="space-y-5">
            <LayoutPicker slide={slide} index={s.index} total={s.slides.length} options={layouts} asset={s.assetFor(slide)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} disabled={!editable}
              onChoose={(id) => s.change({ layout: (id || undefined) as Slide["layout"] })} />
            {report.moved && <p className="text-xs leading-4 text-amber-700">The copy is too long for the chosen layout, so the canvas shows this slide in the {report.drawnLayout} layout.</p>}
            <div className="space-y-2">
              <StylePicker styles={styleList} value={look ?? ""} legend="Style" disabled={!editable} onChoose={(style) => setLook(style.sample ? style.id : undefined)} />
              {s.stylesError && <p role="alert" className="text-xs text-destructive">Styles could not load: {s.stylesError} Reload to try again.</p>}
              {!!styleList.length && !withSamples.length && <p className="text-xs leading-4 text-muted-foreground">Your role is sent style names only, so a style&apos;s colors cannot be applied here. The style you choose when generating still applies.</p>}
              {lookStyle?.sample && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => s.applyStyleLook(lookStyle.sample!, "slide")}>Apply to this slide</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => s.applyStyleLook(lookStyle.sample!, "deck")}>Apply to all slides</Button>
                  <p className="basis-full text-xs leading-4 text-muted-foreground">Sets colors, type style and footer from {lookStyle.name}. Copy, layout and images stay. “All slides” leaves protected slides as they are.</p>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Colors and type</p>
              <div className="grid grid-cols-3 gap-2">
                {([["background", "Background"], ["textColor", "Text"], ...(slide.layout ? [["accent", "Accent"] as const] : [])] as const).map(([key, label]) => (
                  <div key={key} className="space-y-1">
                    <Label htmlFor={`${field}-${key}`} className="text-xs">{label}</Label>
                    <Input id={`${field}-${key}`} type="color" value={key === "accent" ? slide.accent ?? "#B75B77" : slide[key]} onChange={(event) => s.change({ [key]: event.target.value }, key)} className="h-9 cursor-pointer p-1" />
                  </div>
                ))}
              </div>
              <FieldNotes report={report} field="colors" id={`${field}-colors-notes`} />
              <div className="space-y-1">
                <Label htmlFor={`${field}-font`} className="text-xs">Type style</Label>
                <select id={`${field}-font`} className={selectClass} value={slide.font ?? "sans"} onChange={(event) => s.change({ font: event.target.value as Slide["font"] })}>
                  <option value="sans">Sans serif</option>
                  <option value="serif">Serif</option>
                </select>
              </div>
            </div>
          </TabsContent>
          <TabsContent value="image" className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor={`${field}-asset`}>Attached media</Label>
              <select id={`${field}-asset`} className={selectClass} value={slide.assetId ?? ""} onChange={(event) => s.change({ assetId: event.target.value || undefined })}>
                <option value="">{slide.type === "image" ? "Text only" : "Choose a video"}</option>
                {slide.assetId && !s.allAssets.some((a) => a.id === slide.assetId) && <option value={slide.assetId}>Media unavailable — reload</option>}
                {s.allAssets.filter((a) => (slide.type === "video" ? a.mime === "video/mp4" : a.mime.startsWith("image/"))).map((asset, n) => (
                  <option value={asset.id} key={asset.id}>Asset {n + 1} · {asset.mime.split("/")[1]} · {asset.id.slice(-6)}</option>
                ))}
              </select>
            </div>
            {canUpload && uploadsEnabled && (
              <div className="space-y-1.5">
                <Label htmlFor={`${field}-upload`} className="flex items-center gap-2"><ImagePlus className="size-4" aria-hidden="true" />Upload {slide.type === "video" ? "video" : "image"}</Label>
                <Input id={`${field}-upload`} type="file" accept={slide.type === "video" ? "video/mp4" : "image/png,image/jpeg,image/webp"} onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) s.uploadMedia(file);
                }} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`${field}-prompt`}>Visual direction</Label>
              <Textarea id={`${field}-prompt`} rows={4} value={slide.visualPrompt} maxLength={3000} placeholder="Describe the illustration. Text is added separately." onChange={(event) => s.change({ visualPrompt: event.target.value }, "visualPrompt")} />
            </div>
          </TabsContent>
        </fieldset>
        {section === "image" && s.canGenerate && (
          <section className="space-y-3 border-t p-3" aria-label="Assisted creation">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" aria-hidden="true" />Assisted creation</h4>
              <Badge variant={studio.deck.storyboardApproved && !s.dirty ? "secondary" : "outline"}>{studio.deck.storyboardApproved && !s.dirty ? "Storyboard approved" : "Storyboard not approved"}</Badge>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">Save your slides, estimate the request, then start generation. Results stay separate until you apply them. Models and spending caps are managed in Settings.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || s.requestInProgress("storyboard") || s.slides.every((value) => value.locked)} onClick={() => void s.getEstimate("storyboard")}>Estimate storyboard</Button>
              <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || studio.deck.storyboardApproved} onClick={s.approveStoryboard}><Check className="size-4" aria-hidden="true" />Approve storyboard</Button>
              <Button size="sm" variant="outline" disabled={!clean || !!busy || !!pending || !studio.deck.storyboardApproved || slide.locked || slide.type !== "image" || !slide.visualPrompt.trim() || s.requestInProgress("image", slide.id)} onClick={() => void s.getEstimate("image")}>Estimate this image</Button>
            </div>
            {s.hasRunningJob && <p className="text-xs text-muted-foreground">An active request disables another request of the same kind for that slide. Wait for it to finish or cancel it in Generation history.</p>}
            {!clean && <p className="text-xs text-muted-foreground">Save all edits before requesting a generation estimate.</p>}
            {estimate && estimate.kind !== "carousel" && !pending && (
              <div className="space-y-3 rounded-lg bg-accent p-3 text-accent-foreground">
                <p className="text-sm font-medium">{estimate.kind === "image" ? "Image" : "Storyboard"} · {estimate.model}</p>
                <p className="text-xs leading-5">{estimate.reservationMicros === undefined
                  ? "Your role cannot view cost estimates. Ask an owner to review this request."
                  : `Conservative reservation: ${usd(estimate.reservationMicros)}. Actual provider charges may differ; this uses the existing project budget.`}</p>
                <Button size="sm" disabled={!!busy || !clean || estimate.reservationMicros === undefined || s.requestInProgress(estimate.kind, estimate.slideId)} onClick={() => void s.queue()}>
                  Generate {estimate.kind === "image" ? "image" : "storyboard"}{estimate.reservationMicros !== undefined ? ` · reserve ${usd(estimate.reservationMicros)}` : ""}
                </Button>
              </div>
            )}
          </section>
        )}
      </Tabs>
    </aside>
  );
}
