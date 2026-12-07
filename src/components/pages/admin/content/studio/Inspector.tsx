"use client";

import { useId, useState } from "react";
import { ImagePlus, LockKeyhole, Sparkles, UnlockKeyhole } from "lucide-react";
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
import { imageGuidance, styleLayoutPlan, type LayoutOption, type StyleView } from "./picker-data";
import { AssistedCreation } from "./AssistedCreation";
import { collageInfo, footerUse } from "./layout-module";
import { selectClass, type DeckContext, type Slide } from "./types";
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
export function Inspector({ s, slide, report, layouts, styleList, canUpload, uploadsEnabled, onHighlight, textOnImage, deck, fits }: {
  s: StudioController;
  slide: Slide;
  report: FitReport;
  layouts: LayoutOption[];
  styleList: StyleView[];
  canUpload: boolean;
  uploadsEnabled: boolean;
  onHighlight: (field: EditField | null) => void;
  /** The layout that would put this slide's text on its image, or null when there is nothing to offer. */
  textOnImage: (value: Slide) => { id: string; fits: boolean; why?: string } | null;
  deck?: DeckContext;
  /** The renderer's own check: whether a slide's copy fits a layout as that layout, without falling back. */
  fits: (value: Slide, layout: string) => boolean;
}) {
  const field = useId();
  const [section, setSection] = useState("content");
  const [look, setLook] = useState<string>();
  // Fields stay enabled, and keep focus, while the studio saves; they are disabled only when editing is not allowed.
  const { studio, mayEdit: editable } = s;
  if (!studio) return null;
  const lookStyle = styleList.find((style) => style.id === look && style.sample);
  // Extra copy fields and the way the body is read come from the chosen layout's own description.
  const layout = layouts.find((option) => option.id === (slide.layout ?? ""));
  const extra = slide as Slide & { spec?: string; button?: string };
  const footer = footerUse(report.drawnLayout ?? slide.layout, !!slide.assetId, s.index);
  const guidance = imageGuidance(layout, !!slide.assetId);
  // Offered, never done unasked: the slide's image sits in a box and a layout exists that carries the text on it.
  const onImage = textOnImage(slide);
  const onImageName = layouts.find((option) => option.id === onImage?.id)?.name;
  // A cover made of the deck's other pictures: the shared module's own sentence about what it is showing.
  const cover = collageInfo(slide.layout, s.slides, s.index);
  // Said beside a button that changes this one slide: protection is from AI edits and bulk changes, not from the person's own choice.
  const protectedNote = slide.locked ? " This slide is protected; a change you make to it yourself still applies." : "";
  /** Gives slides the style's layouts where their copy fits, and says how many were changed and how many were left. */
  function applyStyleLayouts(favoured: string[], name: string, only?: string) {
    const plan = styleLayoutPlan(s.slides, favoured, layouts, fits, only);
    const changed = Object.keys(plan.changes).length;
    if (changed) s.setLayouts((value) => plan.changes[value.id] ?? null, only);
    const left = plan.skipped ? ` ${plan.skipped === 1 ? "One slide was" : `${plan.skipped} slides were`} left as ${plan.skipped === 1 ? "it was" : "they were"}, because ${plan.skipped === 1 ? "its" : "their"} copy does not fit any layout ${name} is made for.` : "";
    s.setNotice(changed ? `${changed === 1 ? "One slide now uses" : `${changed} slides now use`} a ${name} layout. Undo puts ${changed === 1 ? "it" : "them"} back.${left}` : `No slide was changed.${left || ` Every slide ${name} can be used on already has one of its layouts.`}`);
  }
  const bodyHint = layout?.body === "lines" ? "One item per line. Numbers are added for you." : layout?.body === "two-blocks" ? "Two blocks separated by a blank line. The first line of each is its label." : "";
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
            aria-label={slide.locked ? "Allow AI edits to this slide" : "Protect this slide from AI edits"}
            title={slide.locked ? "Protected from AI edits" : "Protect from AI edits"}
            aria-pressed={slide.locked}
            onClick={() => s.change({ locked: !slide.locked })}
          >
            {slide.locked ? <LockKeyhole aria-hidden="true" /> : <UnlockKeyhole aria-hidden="true" />}
          </Button>
        </div>
        {/* One scrolling area for the whole section, so the assisted block can never squeeze the fields above it. */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <fieldset disabled={!editable} className="min-w-0 space-y-4 p-3">
          {guidance && (
            <div role="note" className={cn("space-y-2 rounded-lg border p-3 text-xs leading-5", guidance.kind === "cropped" ? "bg-muted/50 text-muted-foreground" : "border-amber-500/40 bg-amber-50/60")}>
              <p>{guidance.message}</p>
              {guidance.kind === "needs-image" && slide.type === "image" && (
                <div className="flex flex-wrap gap-2">
                  {canUpload && uploadsEnabled && (
                    <>
                      <input id={`${field}-guide-upload`} type="file" className="peer sr-only" disabled={!s.editable || !!s.busy} accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) s.uploadMedia(file);
                      }} />
                      <Button asChild type="button" size="sm" variant="outline" className="cursor-pointer peer-disabled:pointer-events-none peer-disabled:opacity-50"><label htmlFor={`${field}-guide-upload`}><ImagePlus className="size-4" aria-hidden="true" />Upload an image</label></Button>
                    </>
                  )}
                  {s.canGenerate && <Button type="button" size="sm" variant="outline" onClick={() => setSection("image")}><Sparkles className="size-4" aria-hidden="true" />Generate this image</Button>}
                  {section !== "image" && <Button type="button" size="sm" variant="ghost" onClick={() => setSection("image")}>Choose an uploaded image</Button>}
                </div>
              )}
            </div>
          )}
          {onImage && (
            <div role="note" className="space-y-2 rounded-lg border border-primary/30 bg-accent/60 p-3 text-xs leading-5">
              <p><span className="font-medium">The image sits in a box {layout?.placement === "side" ? "beside" : "between"} the text on this layout.</span> It can fill the slide with the text on it instead.</p>
              {onImage.fits ? (
                <>
                  <Button type="button" size="sm" onClick={() => { s.setLayouts(() => onImage.id, slide.id); }}>Put the text on the image</Button>
                  <p className="text-muted-foreground">Switches this slide to {onImageName ?? "a full-image layout"}. Undo puts it back, and the other layouts are under Design.{protectedNote}</p>
                </>
              ) : (
                <p className="text-muted-foreground">Not with this much copy, though: text on an image has less room. {onImage.why} Shorten it, and this offer becomes a button.</p>
              )}
            </div>
          )}
          <TabsContent value="content" className="space-y-4">
            {text("heading", 3)}
            {text("body", 6)}
            {bodyHint && <p className="-mt-2 text-xs leading-4 text-muted-foreground">{bodyHint}</p>}
            {([["spec", "Spec line", 80], ["button", "Button label", 32]] as const).filter(([key]) => layout?.slots?.includes(key)).map(([key, label, limit]) => (
              <div key={key} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <Label htmlFor={`${field}-${key}`}>{label}</Label>
                  <span className={cn("text-xs tabular-nums", fieldLevel(report, key) === "error" ? "text-destructive" : "text-muted-foreground")}>{(extra[key] ?? "").length}/{limit}</span>
                </div>
                <Input id={`${field}-${key}`} value={extra[key] ?? ""} maxLength={limit} aria-invalid={fieldLevel(report, key) === "error" ? true : undefined}
                  aria-describedby={fieldLevel(report, key) ? `${field}-${key}-notes` : undefined} onFocus={() => onHighlight(key)} onBlur={() => onHighlight(null)}
                  onChange={(event) => s.change({ [key]: event.target.value.replace(/[\r\n\t]/g, " ") || undefined } as Partial<Slide>, key)} />
                <FieldNotes report={report} field={key} id={`${field}-${key}-notes`} />
              </div>
            ))}
            {slide.layout && footer !== "none" && (
              <div className="space-y-1.5">
                <Label htmlFor={`${field}-footer`}>{footer === "brand" ? "Brand line" : "Footer"}</Label>
                <Input id={`${field}-footer`} value={slide.footer ?? "Maple Studios"} maxLength={60} onFocus={() => onHighlight("footer")} onBlur={() => onHighlight(null)} onChange={(event) => s.change({ footer: event.target.value }, "footer")} />
                {footer === "brand" && <p className="text-xs leading-4 text-muted-foreground">Drawn once at the bottom of this slide. This layout has no footer rule or page count.</p>}
                <FieldNotes report={report} field="footer" id={`${field}-footer-notes`} />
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
            <FieldNotes report={report} field="other" id={`${field}-other-notes`} />
            {!!slide.sourceIds.length && <p className="break-all text-xs text-muted-foreground">Source references: {slide.sourceIds.join(", ")}</p>}
          </TabsContent>
          <TabsContent value="design" className="space-y-5">
            <LayoutPicker slide={slide} index={s.index} total={s.slides.length} options={layouts} asset={s.assetFor(slide)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={deck} disabled={!editable}
              onChoose={(id) => s.change({ layout: (id || undefined) as Slide["layout"] })} />
            {report.moved && <p className="text-xs leading-4 text-amber-700">The copy is too long for the chosen layout, so the canvas shows this slide in the {layouts.find((option) => option.id === report.drawnLayout)?.name ?? report.drawnLayout} layout.</p>}
            <div className="space-y-2">
              <StylePicker styles={styleList} value={look ?? ""} legend="Style" disabled={!editable} onChoose={(style) => setLook(style.sample ? style.id : undefined)} />
              {s.stylesError && <p role="alert" className="text-xs text-destructive">Styles could not load: {s.stylesError} Reload to try again.</p>}
              {!!styleList.length && !withSamples.length && <p className="text-xs leading-4 text-muted-foreground">Your role is sent style names only, so a style&apos;s colours cannot be applied here. The style you choose when generating still applies.</p>}
              {lookStyle?.sample && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => s.applyStyleLook(lookStyle.sample!, "slide")}>Apply to this slide</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => s.applyStyleLook(lookStyle.sample!, "deck")}>Apply to all slides</Button>
                  <p className="basis-full text-xs leading-4 text-muted-foreground">Sets colours, type style and footer from {lookStyle.name}. The copy, the images and <span className="font-medium text-foreground">each slide&apos;s layout stay as they are</span>. “All slides” leaves protected slides alone.{protectedNote}</p>
                  {(() => {
                    // A style is made with certain layouts in mind. Using them is a second, separate choice.
                    const names = lookStyle.layouts.map((id) => layouts.find((option) => option.id === id)?.name).filter(Boolean);
                    const forThis = styleLayoutPlan(s.slides, lookStyle.layouts, layouts, fits, slide.id);
                    if (!names.length) return null;
                    return (
                      <div className="basis-full space-y-2 rounded-lg border p-2.5">
                        <p className="text-xs leading-4">{lookStyle.name} is made for these layouts: {names.join(", ")}.</p>
                        <div className="flex flex-wrap gap-2">
                          {!!Object.keys(forThis.changes).length && <Button type="button" size="sm" variant="outline" onClick={() => applyStyleLayouts(lookStyle.layouts, lookStyle.name, slide.id)}>Use its layout on this slide</Button>}
                          <Button type="button" size="sm" variant="outline" onClick={() => applyStyleLayouts(lookStyle.layouts, lookStyle.name)}>Use its layouts on all slides</Button>
                        </div>
                        {forThis.skipped > 0 && <p className="text-xs leading-4 text-muted-foreground">None of them fits this slide&apos;s copy as it is.</p>}
                        <p className="text-xs leading-4 text-muted-foreground">A slide gets the first of these its copy fits: one that puts the text on the image where it has one, one that needs no image where it has none. Slides nothing fits, protected slides and videos are left alone. One undo puts them back.{Object.keys(forThis.changes).length ? protectedNote : ""}</p>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Colours and type</p>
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
            {cover && <p role="note" className="rounded-lg border bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">{cover.note}</p>}
            <div className="space-y-1.5">
              <Label htmlFor={`${field}-asset`}>{slide.type === "video" ? "Video on this slide" : "Image on this slide"}</Label>
              <select id={`${field}-asset`} className={selectClass} value={slide.assetId ?? ""} onChange={(event) => s.change({ assetId: event.target.value || undefined })}>
                <option value="">{slide.type === "image" ? "No image · text only" : "Choose a video"}</option>
                {slide.assetId && !s.allAssets.some((a) => a.id === slide.assetId) && <option value={slide.assetId}>{slide.type === "video" ? "Video" : "Image"} unavailable. Reload the saved deck.</option>}
                {s.allAssets.filter((a) => (slide.type === "video" ? a.mime === "video/mp4" : a.mime.startsWith("image/"))).map((asset, n) => (
                  <option value={asset.id} key={asset.id}>{slide.type === "video" ? "Video" : "Image"} {n + 1} · {(asset.mime.split("/")[1] ?? "").toUpperCase()}</option>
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
              <Textarea id={`${field}-prompt`} rows={4} value={slide.visualPrompt} maxLength={3000} placeholder="What the picture should show. Text is added separately." onChange={(event) => s.change({ visualPrompt: event.target.value }, "visualPrompt")} />
            </div>
          </TabsContent>
        </fieldset>
        {section === "image" && s.canGenerate && <AssistedCreation s={s} className="border-t p-3" />}
        </div>
      </Tabs>
    </aside>
  );
}
