"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftRight, ChevronRight, CircleCheck, Copy, Eye, EyeOff, ImagePlus, LayoutTemplate, PenLine, SlidersHorizontal, Sparkles, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { LayerPanel } from "./LayerPanel";
import { CharacterPicker } from "./CharacterPicker";
import type { EditField } from "./canvas-geometry";
import { crumbs, partNames, sharedValue, slideParts, stepOut, type Selection } from "./editor-shell";
import { okText, warnBox, warnText } from "./editor-theme";
import type { DrawnInfo } from "./Filmstrip";
import { fieldLevel, notesFor, type FitField, type FitReport } from "./fit-feedback";
import { ImageChoiceFields } from "./ImageChoiceFields";
import { collageInfo, footerUse } from "./layout-module";
import { imageGuidance, styleLayoutPlan, type LayoutOption, type StyleView } from "./picker-data";
import { PicturePicker } from "./PicturePicker";
import { SlideTools } from "./SlideTools";
import { SlideCanvas } from "./SlideCanvas";
import { StylePicker } from "./StylePicker";
import { maxSlides } from "./slide-ops";
import { selectClass, type DeckContext, type Slide } from "./types";
import { deepTone, slideFooter } from "../carousel-renderer";
import type { StudioController } from "./useCarouselStudio";

const tone = { error: "text-destructive", warning: warnText, info: "text-muted-foreground" } as const;
const subTitles: Record<string, string> = { style: "Style", colours: "Colours and type", footer: "Footer line", pictures: "Pictures", image: "Picture", look: "Look" };
const limits: Record<"spec" | "button" | "footer", number> = { spec: 80, button: 32, footer: 60 };

function FieldNotes({ report, field, id }: { report: FitReport; field: FitField; id?: string }) {
  const notes = notesFor(report, field);
  if (!notes.length) return null;
  return (
    <ul id={id} className="space-y-1 text-xs leading-4">
      {notes.map((note) => <li key={note.message}><span className={cn("font-medium", tone[note.level])}>{note.message}</span> <span className="text-muted-foreground">{note.why}</span></li>)}
    </ul>
  );
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="space-y-2 border-b px-4 py-3.5 last:border-b-0"><h4 className="text-sm font-semibold tracking-tight text-foreground">{title}</h4>{children}</section>;
}
/** A label on the left and the current value with a chevron on the right; opens a sub-panel, a dialog or another step. */
function Row({ label, value, icon, onClick, href, disabled }: { label: string; value?: ReactNode; icon?: ReactNode; onClick?: () => void; href?: string; disabled?: boolean }) {
  const className = "flex min-h-10 w-full items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-left text-[13px] outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:pointer-events-none disabled:opacity-50";
  const inner = (
    <>
      <span className="flex shrink-0 items-center gap-2 font-medium [&_svg]:size-4">{icon}{label}</span>
      <span className="flex min-w-0 items-center gap-1 text-muted-foreground"><span className="truncate">{value}</span><ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /></span>
    </>
  );
  return href
    ? <Link href={href} target="_blank" rel="noopener noreferrer" className={className}>{inner}</Link>
    : <button type="button" className={className} disabled={disabled} onClick={onClick}>{inner}</button>;
}

/**
 * The panel beside the canvas. It follows the selection: the whole carousel, one slide, or one text on
 * a slide, with a breadcrumb that steps back out. Everything the old inspector's three tabs held is
 * here, placed at the level it acts on. It edits the same slides the canvas does.
 */
export function ContextPanel({ s, selection, onSelection: select, slide, report, layouts, styleList, drawn, canUpload, uploadsEnabled, textOnImage, boxed, onTextOnImageAll, fits, deck, owner, onStage, onChooseLayout, onEditOnSlide, onHighlight, onDone, className }: {
  s: StudioController;
  selection: Selection;
  onSelection: (next: Selection) => void;
  slide: Slide;
  report: FitReport;
  layouts: LayoutOption[];
  styleList: StyleView[];
  /** What the selected slide's layout drew, from the canvas. */
  drawn: DrawnInfo | null;
  canUpload: boolean;
  uploadsEnabled: boolean;
  /** The layout that would put a slide's text on its image, or null when there is nothing to offer. */
  textOnImage: (value: Slide) => { id: string; fits: boolean; why?: string } | null;
  /** Unprotected slides whose picture sits in a box and could carry the text instead. */
  boxed: number;
  onTextOnImageAll: () => void;
  /** The renderer's own check: whether a slide's copy fits a layout as that layout, without falling back. */
  fits: (value: Slide, layout: string) => boolean;
  deck: DeckContext;
  /** Only an owner is sent to the project's Creative settings. */
  owner: boolean;
  onStage: (id: string) => void;
  onChooseLayout: () => void;
  onEditOnSlide: (field: EditField) => void;
  onHighlight: (field: EditField | null) => void;
  onDone?: () => void;
  className?: string;
}) {
  const field = useId();
  const [look, setLook] = useState<string>();
  // Moving through the panel's levels replaces the control that was just used, so focus would be lost.
  // It goes to the breadcrumb's last crumb, which names where the person now is.
  const here = useRef<HTMLSpanElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const onSelection = (next: Selection) => { moved.current = true; select(next); };
  const place = `${selection.level}:${selection.part ?? ""}:${selection.sub ?? ""}`;
  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [place, slide.id]);
  useEffect(() => {
    if (moved.current) {
      moved.current = false;
      (here.current ?? scroll.current)?.focus({ preventScroll: true });
    }
  }, [place]);
  const { studio, mayEdit: editable } = s;
  if (!studio) return null;
  const { level, sub } = selection;
  const part = level === "element" ? selection.part ?? null : null;
  const open = (id: string) => onSelection({ level, part, sub: id });
  const trail = crumbs(selection, s.index + 1, sub ? subTitles[sub] : undefined);
  const out = stepOut(selection);
  const lookStyle = styleList.find((style) => style.id === look && style.sample);
  const withSamples = styleList.filter((style) => style.sample);
  const layout = layouts.find((option) => option.id === (slide.layout ?? ""));
  const extra = slide as Slide & { spec?: string; button?: string };
  const footer = footerUse(report.drawnLayout ?? slide.layout, !!slide.assetId, s.index);
  const guidance = imageGuidance(layout, !!slide.assetId);
  const onImage = textOnImage(slide);
  const onImageName = layouts.find((option) => option.id === onImage?.id)?.name;
  const cover = collageInfo(slide.layout, s.slides, s.index);
  // Said beside a button that changes this one slide: protection is from AI edits and bulk changes, not from the person's own choice.
  const protectedNote = slide.locked ? " This slide is protected; a change you make to it yourself still applies." : "";
  const bodyHint = layout?.body === "lines" ? "One item per line. Numbers are added for you." : layout?.body === "two-blocks" ? "Two blocks separated by a blank line. The first line of each is its label." : "";
  const parts: EditField[] = slideParts(layout?.slots, !!slide.layout, footer);
  const partLabel = (key: EditField) => (key === "footer" && footer === "brand" ? "Brand line" : partNames[key]);
  const textOf = (key: EditField) => (key === "footer" ? slideFooter(slide) : key === "spec" ? extra.spec ?? "" : key === "button" ? extra.button ?? "" : slide[key]);
  const images = s.allAssets.filter((asset) => (slide.type === "video" ? asset.mime === "video/mp4" : asset.mime.startsWith("image/")));
  const imageName = !slide.assetId ? "None" : (() => { const n = images.findIndex((asset) => asset.id === slide.assetId); return n < 0 ? "Unavailable" : `${slide.type === "video" ? "Video" : "Image"} ${n + 1}`; })();

  const textLimit = (key: EditField) => key === "heading" || key === "body" ? report.counts[key].limit : limits[key];
  const changeText = (key: EditField, text: string) => {
    const line = text.replace(/[\r\n\t]/g, " ");
    const next = key === "heading" || key === "body" ? text : key === "footer" ? line : line || undefined;
    s.change({ [key]: next } as Partial<Slide>, key);
  };

  /** Gives slides the style's layouts where their copy fits, and says how many were changed and how many were left. */
  function applyStyleLayouts(favoured: string[], name: string, only?: string) {
    const plan = styleLayoutPlan(s.slides, favoured, layouts, fits, only);
    const changed = Object.keys(plan.changes).length;
    if (changed) s.setLayouts((value) => plan.changes[value.id] ?? null, only);
    const left = plan.skipped ? ` ${plan.skipped === 1 ? "One slide was" : `${plan.skipped} slides were`} left as ${plan.skipped === 1 ? "it was" : "they were"}, because ${plan.skipped === 1 ? "its" : "their"} copy does not fit any layout ${name} is made for.` : "";
    s.setNotice(changed ? `${changed === 1 ? "One slide now uses" : `${changed} slides now use`} a ${name} layout. Undo puts ${changed === 1 ? "it" : "them"} back.${left}` : `No slide was changed.${left || ` Every slide ${name} can be used on already has one of its layouts.`}`);
  }

  const upload = (id: string, label: string) => canUpload && uploadsEnabled && (
    <>
      <input id={id} type="file" className="peer sr-only" disabled={!s.editable || !!s.busy} accept={slide.type === "video" ? "video/mp4" : "image/png,image/jpeg,image/webp"} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) s.uploadMedia(file);
      }} />
      <Button asChild type="button" size="sm" variant="outline" className="cursor-pointer peer-disabled:pointer-events-none peer-disabled:opacity-50 peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--studio-select)]"><label htmlFor={id}><ImagePlus className="size-4" aria-hidden="true" />{label}</label></Button>
    </>
  );
  const colours = (get: (key: "background" | "textColor" | "accent") => string, set: (key: "background" | "textColor" | "accent", value: string) => void, withAccent: boolean, prefix: string) => (
    <div className="grid grid-cols-3 gap-2">
      {([["background", "Background"], ["textColor", "Text"], ...(withAccent ? [["accent", "Accent"] as const] : [])] as const).map(([key, label]) => (
        <div key={key} className="space-y-1">
          <Label htmlFor={`${field}-${prefix}-${key}`} className="text-xs text-muted-foreground">{label}</Label>
          <Input id={`${field}-${prefix}-${key}`} type="color" value={get(key)} onChange={(event) => set(key, event.target.value)} className="h-9 cursor-pointer p-1" />
        </div>
      ))}
    </div>
  );
  const typeStyle = (value: string, set: (value: Slide["font"]) => void, prefix: string) => (
    <div className="space-y-1">
      <Label htmlFor={`${field}-${prefix}-font`} className="text-xs text-muted-foreground">Type style</Label>
      <select id={`${field}-${prefix}-font`} className={selectClass} value={value} onChange={(event) => set(event.target.value as Slide["font"])}>
        <option value="sans">Sans serif</option>
        <option value="serif">Serif</option>
      </select>
    </div>
  );
  /** How a slide's colour is finished, and the one-press dark version of a light palette for copy on photographs. */
  const finish = (value: Slide["surface"], set: (value: Slide["surface"]) => void, palette: { background: string; textColor: string; accent?: string }, deepen: (value: ReturnType<typeof deepTone>) => void, prefix: string) => {
    const deep = deepTone(palette), changes = deep.background.toUpperCase() !== palette.background.toUpperCase();
    const mixed = prefix === "deck" && sharedValue(s.slides, "surface")?.mixed;
    const choices = [
      { name: "Flat", surface: undefined },
      { name: "Soft", surface: "soft" },
      { name: "Rich", surface: "rich" },
    ] as const;
    return (
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-xs text-muted-foreground">Finish{mixed ? " · Mixed" : ""}</legend>
        <div className="grid grid-cols-3 gap-2">
          {choices.map((choice) => {
            const active = !mixed && value === choice.surface;
            return (
              <button type="button" key={choice.name} aria-pressed={active} onClick={() => set(choice.surface)}
                className={cn("rounded-lg border p-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  active ? "border-ring bg-accent ring-1 ring-ring" : "hover:border-ring")}>
                <span aria-hidden="true" className="relative mb-1.5 flex h-12 items-end overflow-hidden rounded p-1.5 text-xl font-bold"
                  style={{ backgroundColor: palette.background, color: palette.textColor,
                    backgroundImage: choice.surface ? `linear-gradient(125deg, transparent 15%, color-mix(in srgb, ${palette.accent ?? palette.textColor} ${choice.surface === "rich" ? 55 : 24}%, transparent))` : undefined }}>
                  Aa
                  {choice.surface === "rich" && <span className="absolute -top-3 -right-2 size-10 rounded-full border-[7px] opacity-45" style={{ borderColor: palette.accent ?? palette.textColor }} />}
                </span>
                {choice.name}
              </button>
            );
          })}
        </div>
        {changes && <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 text-[13px] font-medium hover:border-ring focus-visible:outline-2 focus-visible:outline-ring" onClick={() => deepen(deep)}>
          Use deep colours
          <span className="flex items-center gap-2 rounded-md px-2 py-1 font-bold" aria-hidden="true" style={{ background: deep.background, color: deep.textColor }}>Aa<span className="size-3 rounded-full" style={{ background: deep.accent }} /></span>
        </button>}
      </fieldset>
    );
  };
  const styleSection = (scope: "deck" | "slide") => (
    <div className="space-y-3 px-4 py-3.5">
      <StylePicker styles={styleList} value={look ?? ""} legend={scope === "deck" ? "Style for the carousel" : `Style for slide ${s.index + 1}`} columns={2} disabled={!editable} onChoose={(style) => setLook(style.sample ? style.id : undefined)} />
      {s.stylesError && <p role="alert" className="text-xs text-destructive">Styles could not load: {s.stylesError} Reload to try again.</p>}
      {!!styleList.length && !withSamples.length && <p className="text-xs leading-4 text-muted-foreground">Your role is sent style names only, so a style&apos;s colours cannot be applied here. The style you choose when generating still applies.</p>}
      {lookStyle?.sample && (() => {
        // A style is made with certain layouts in mind. Using them is a second, separate choice.
        const names = lookStyle.layouts.map((id) => layouts.find((option) => option.id === id)?.name).filter(Boolean);
        const forThis = styleLayoutPlan(s.slides, lookStyle.layouts, layouts, fits, slide.id);
        const mine = !!Object.keys(forThis.changes).length;
        return (
          // Pinned under the list and kept small, so the styles above it can still be browsed in a short window.
          <div className="sticky bottom-0 space-y-2 rounded-lg border bg-card p-2.5 shadow-lg">
            <p className="truncate text-[13px] font-medium">{lookStyle.name}</p>
            <div className="flex flex-wrap gap-1.5">
              {scope === "slide"
                ? <Button type="button" size="sm" disabled={!editable} onClick={() => s.applyStyleLook(lookStyle.sample!, "slide")}>Use on this slide</Button>
                : <Button type="button" size="sm" disabled={!editable} onClick={() => s.applyStyleLook(lookStyle.sample!, "deck")}>Use on all slides</Button>}
              {!!names.length && (scope === "slide"
                ? mine && <Button type="button" size="sm" variant="outline" disabled={!editable} title={`Made for: ${names.join(", ")}`} onClick={() => applyStyleLayouts(lookStyle.layouts, lookStyle.name, slide.id)}>Use its layout</Button>
                : <Button type="button" size="sm" variant="outline" disabled={!editable} title={`Made for: ${names.join(", ")}`} onClick={() => applyStyleLayouts(lookStyle.layouts, lookStyle.name)}>Use its layouts</Button>)}
            </div>
            <p className="text-xs leading-4 text-muted-foreground">
              The first sets colours, type and footer; <span className="font-medium text-foreground">{scope === "slide" ? "the slide keeps its layout" : "each slide keeps its layout"}</span>.
              {!!names.length && (scope === "slide"
                ? (mine ? " The second gives it one of the style's layouts." : forThis.skipped > 0 ? " None of the style's layouts fits this slide's copy." : "")
                : ` The second gives slides the style's ${names.length === 1 ? "layout" : `${names.length} layouts`} where their copy fits.`)}
              {scope === "deck" ? " Protected slides are left alone." : protectedNote}
            </p>
          </div>
        );
      })()}
    </div>
  );

  let body: ReactNode;
  if (sub === "style") body = styleSection(level === "carousel" ? "deck" : "slide");
  else if (level === "carousel" && sub === "colours") {
    const shared = { background: sharedValue(s.slides, "background"), textColor: sharedValue(s.slides, "textColor"), accent: sharedValue(s.slides, "accent"), font: sharedValue(s.slides, "font") };
    const mixed = Object.values(shared).some((entry) => entry?.mixed) || sharedValue(s.slides, "surface")?.mixed;
    body = (
      <fieldset disabled={!editable} className="min-w-0 space-y-3 px-4 py-3.5">
        <p className="text-xs leading-4 text-muted-foreground">Changes every slide that is not protected. {mixed ? "The slides differ now; a field shows the first slide's value until you change it." : "One undo puts a change back."}</p>
        {colours((key) => (shared[key]?.value as string | undefined) ?? (key === "accent" ? "#B75B77" : key === "background" ? "#FBF0F3" : "#48232E"), (key, value) => s.changeAll({ [key]: value }, key), true, "deck")}
        {typeStyle((shared.font?.value as string | undefined) ?? "sans", (value) => s.changeAll({ font: value }), "deck")}
        {finish(sharedValue(s.slides, "surface")?.value as Slide["surface"], (value) => s.changeAll({ surface: value }), s.slides.find((entry) => !entry.locked) ?? slide, (value) => s.changeAll(value), "deck")}
      </fieldset>
    );
  } else if (level === "carousel" && sub === "footer") {
    const shared = sharedValue(s.slides, "footer");
    const value = (shared?.value as string | undefined) ?? slideFooter(slide);
    body = (
      <fieldset disabled={!editable} className="min-w-0 space-y-3 px-4 py-3.5">
        <div className="space-y-1.5">
          <Label htmlFor={`${field}-deck-footer`}>Footer line on every slide</Label>
          <Input id={`${field}-deck-footer`} value={value} maxLength={limits.footer} onChange={(event) => s.changeAll({ footer: event.target.value }, "footer")} />
        </div>
        <p className="text-xs leading-4 text-muted-foreground">Drawn at the bottom of the layouts that have a footer; some full-image layouts draw it once as a brand line, and some draw none. {shared?.mixed ? "The slides differ now. Typing here sets them all." : ""} Protected slides are left alone.</p>
        <Button type="button" size="sm" variant="outline" disabled={!editable || (!shared?.mixed && value === "")} onClick={() => s.changeAll({ footer: "" })}><EyeOff className="size-4" aria-hidden="true" />Hide it on every slide</Button>
      </fieldset>
    );
  } else if (level === "carousel" && sub === "pictures") {
    const withPicture = s.slides.filter((value) => value.assetId).length;
    body = (
      <div className="space-y-4 px-4 py-3.5">
        <p className="text-xs leading-4 text-muted-foreground">{withPicture} of {s.slides.length} slides have a picture. A slide&apos;s own picture is chosen on that slide.</p>
        {boxed > 0 && (
          <div role="note" className="space-y-2 rounded-lg border border-primary/40 bg-accent/60 p-3 text-xs leading-5">
            <p><span className="font-medium">{boxed === 1 ? "One slide has" : `${boxed} slides have`} a picture that does not fill the slide.</span> It can with the text on it.</p>
            <Button type="button" size="sm" disabled={!editable} onClick={onTextOnImageAll}>Put the text on the image</Button>
            <p className="text-muted-foreground">Protected slides are left alone. One undo puts them back.</p>
          </div>
        )}
        {s.canGenerate && (
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-[13px] font-medium">For generated illustrations</legend>
            <ImageChoiceFields value={s.imageChoice} disabled={!!s.busy || !!s.pending || s.defaultsLoading} onChange={s.setImageChoice} />
            {s.characters && <CharacterPicker projectId={s.projectId} characters={s.characters} value={s.characterId} disabled={!!s.busy || !!s.pending || s.defaultsLoading} compact onChoose={s.setCharacter} />}
            <p className="text-xs leading-4 text-muted-foreground">Used the next time you generate. What they cost is shown before anything is made.</p>
          </fieldset>
        )}
      </div>
    );
  } else if (level !== "carousel" && sub === "image") {
    body = (
      <fieldset disabled={!editable} className="min-w-0 space-y-4 px-4 py-3.5">
        {cover && <p role="note" className="rounded-lg border bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">{cover.note}</p>}
        {studio.capabilities.export && canUpload && uploadsEnabled && slide.type === "image" && !slide.locked && (
          <Button type="button" variant="outline" className="w-full" onClick={()=>s.setDialog("media")}>Browse project images</Button>
        )}
        {studio.capabilities.export && slide.type === "image" && images.length > 0 ? (
          <PicturePicker images={images} selected={slide.assetId} loadMedia={s.loadMedia} onChange={(assetId) => s.change({ assetId })} />
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor={`${field}-asset`}>{slide.type === "video" ? "Video on this slide" : "Image on this slide"}</Label>
            <select id={`${field}-asset`} className={selectClass} value={slide.assetId ?? ""} onChange={(event) => s.change({ assetId: event.target.value || undefined })}>
              <option value="">{slide.type === "image" ? "No image · text only" : "Choose a video"}</option>
              {slide.assetId && !s.allAssets.some((asset) => asset.id === slide.assetId) && <option value={slide.assetId}>{slide.type === "video" ? "Video" : "Image"} unavailable. Reload the saved deck.</option>}
              {images.map((asset, n) => <option value={asset.id} key={asset.id}>{slide.type === "video" ? "Video" : "Image"} {n + 1} · {(asset.mime.split("/")[1] ?? "").toUpperCase()}</option>)}
            </select>
          </div>
        )}
        <div className="flex flex-wrap gap-2">{upload(`${field}-upload`, slide.type === "video" ? "Upload a video" : "Upload an image")}</div>
        <div className="space-y-1.5">
          <Label htmlFor={`${field}-prompt`}>Picture description</Label>
          <Textarea id={`${field}-prompt`} rows={4} value={slide.visualPrompt} maxLength={3000} placeholder="Leave blank to use the brief and slide text." onChange={(event) => s.change({ visualPrompt: event.target.value }, "visualPrompt")} />
        </div>
        {s.canGenerate && s.canGeneratePicture && (
          <div className="space-y-1.5">
            <Button type="button" size="sm" variant="outline" onClick={() => s.openGenerate("part", "image")}><Sparkles className="size-4" aria-hidden="true" />Generate picture</Button>
            <p className="text-xs leading-4 text-muted-foreground">Save your edits to check the cost. If you confirm, the new picture goes on this slide.</p>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`${field}-type`}>Media type</Label>
          <select id={`${field}-type`} className={selectClass} value={slide.type} onChange={(event) => s.change({ type: event.target.value as Slide["type"], assetId: undefined })}>
            <option value="image">Image / text</option>
            <option value="video">Video</option>
          </select>
        </div>
      </fieldset>
    );
  } else if (level === "carousel") {
    const footerShared = sharedValue(s.slides, "footer");
    body = (
      <>
        {/* Someone who may only look is shown no control that changes the deck: this level then holds what they can open. */}
        {s.canEditDeck && (
          <Group title="All slides">
            <Row label="Style" value={lookStyle?.name ?? "Choose"} onClick={() => open("style")} />
            <Row label="Colours, type & finish" onClick={() => open("colours")} />
            <Row label="Footer line" value={footerShared?.mixed ? "Mixed" : (footerShared?.value as string | undefined) === "" ? "Hidden" : (footerShared?.value as string | undefined) ?? slideFooter(slide)} onClick={() => open("footer")} />
            <Row label="Pictures" value={boxed > 0 ? `${boxed} not filling` : `${s.slides.filter((value) => value.assetId).length} of ${s.slides.length}`} onClick={() => open("pictures")} />
          </Group>
        )}
        <Group title="Project">
          <Row label="Brief" onClick={() => onStage("brief")} />
          <Row label="Script and caption" onClick={() => onStage("script")} />
          {owner && s.canEditDeck && <Row label="Creative settings" href={`/admin/content/settings?project=${encodeURIComponent(s.projectId)}`} />}
        </Group>
        <p className="px-4 py-3 text-xs tabular-nums text-muted-foreground">1080 × 1350 · {s.slides.length} of {maxSlides} slides · Revision {studio.deck.revision}</p>
      </>
    );
  } else if (level === "slide" && sub === "look" && s.canEditDeck) {
    body = (
      <Group title="Colours and type">
        <fieldset disabled={!editable} className="min-w-0 space-y-3">
          <LayerPanel key={slide.id} slide={slide} change={s.change} />
          {colours((key) => (key === "accent" ? slide.accent ?? "#B75B77" : slide[key]), (key, value) => s.change({ [key]: value }, key), !!slide.layout, "slide")}
          <FieldNotes report={report} field="colors" />
          {typeStyle(slide.font ?? "sans", (value) => s.change({ font: value }), "slide")}
          {!!slide.layout && !slide.layers && finish(slide.surface, (value) => s.change({ surface: value }), slide, (value) => s.change(value), "slide")}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => s.change({ background: slide.textColor, textColor: slide.background })}><ArrowLeftRight className="size-4" aria-hidden="true" />Swap background and text</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => open("style")}>Use a style</Button>
          </div>
        </fieldset>
        <button type="button" disabled={!editable} onClick={() => { if (s.copyLookFrom(slide.id)) s.setNotice(`Every unprotected slide now has the colours and type of slide ${s.index + 1}. Undo puts them back.`); }}
            className="flex min-h-9 w-full items-center justify-center gap-2 rounded-lg text-xs font-medium text-muted-foreground outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-50 max-sm:min-h-10">
            <Copy className="size-3.5" aria-hidden="true" />Copy look to unprotected slides
        </button>
      </Group>
    );
  } else if (level === "element" && part) {
    const multi = part === "heading" || part === "body";
    const fieldLevelNow = part === "footer" ? null : fieldLevel(report, part);
    const value = textOf(part);
    const limit = textLimit(part);
    const inPlace = !!drawn && drawn.slideId === slide.id && drawn.fields.includes(part);
    const size = drawn && drawn.slideId === slide.id ? drawn.sizes[part] : undefined;
    const hidden = part === "footer" && slide.footer === "";
    const set = (text: string) => changeText(part, text);
    body = (
      <>
        <fieldset disabled={!editable} className="min-w-0 space-y-2 border-b px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor={`${field}-text`}>{partLabel(part)}</Label>
            <span className={cn("text-xs tabular-nums", fieldLevelNow === "error" ? "text-destructive" : fieldLevelNow === "warning" ? warnText : "text-muted-foreground")}>{Array.from(value).length}/{limit}</span>
          </div>
          {multi ? (
            <Textarea id={`${field}-text`} value={value} maxLength={limit} rows={part === "heading" ? 3 : 7} aria-invalid={fieldLevelNow === "error" ? true : undefined} aria-describedby={`${field}-text-notes`}
              onFocus={() => onHighlight(part)} onBlur={() => onHighlight(null)} onChange={(event) => set(event.target.value)} />
          ) : (
            <Input id={`${field}-text`} value={value} maxLength={limit} aria-invalid={fieldLevelNow === "error" ? true : undefined} aria-describedby={`${field}-text-notes`}
              onFocus={() => onHighlight(part)} onBlur={() => onHighlight(null)} onChange={(event) => set(event.target.value)} />
          )}
          <div id={`${field}-text-notes`} className="space-y-1.5">
            {part === "body" && bodyHint && <p className="text-xs leading-4 text-muted-foreground">{bodyHint}</p>}
            {part === "footer" && footer === "brand" && <p className="text-xs leading-4 text-muted-foreground">Drawn once at the bottom of this slide. This layout has no footer rule or page count.</p>}
            <FieldNotes report={report} field={part} />
          </div>
          {!s.canEditDeck ? null : inPlace
            ? <Button type="button" size="sm" variant="outline" className="w-full" disabled={!editable} onClick={() => onEditOnSlide(part)}><PenLine className="size-4" aria-hidden="true" />Edit on the slide</Button>
            : <p className="text-xs leading-4 text-muted-foreground">{hidden ? "Hidden on this slide, so there is nothing to click on the canvas." : part === "body" && bodyHint ? "This layout draws the body in pieces, so it is edited here." : "This layout draws no area for it on the canvas, so it is edited here."}</p>}
        </fieldset>
        <Group title="Size and place">
          <p className="text-xs leading-5 text-muted-foreground">{size ? <><span className="font-medium text-foreground tabular-nums">{size} px.</span> </> : null}The layout places this text and sizes it to fit; shorter text is set larger, up to the layout&apos;s limit. To move it, change the layout.</p>
          {s.canEditDeck && <Button type="button" size="sm" variant="outline" disabled={!editable} onClick={onChooseLayout}><LayoutTemplate className="size-4" aria-hidden="true" />Change layout</Button>}
        </Group>
        {part === "heading" && s.canEditDeck && (
          <Group title="Style">
            <Label className="items-start text-xs leading-5">
              <Checkbox disabled={!editable} checked={slide.headingCase === "upper"} onCheckedChange={(checked) => s.change({ headingCase: checked === true ? "upper" : undefined })} />
              Draw the heading in capitals. What you typed keeps its case.
            </Label>
          </Group>
        )}
        {part === "footer" && s.canEditDeck && (
          <Group title="Show or hide">
            <Label className="items-start text-xs leading-5">
              <Checkbox disabled={!editable} checked={!hidden} onCheckedChange={(checked) => s.change({ footer: checked === true ? undefined : "" })} />
              Show the {footer === "brand" ? "brand line" : "footer"} on this slide.
            </Label>
          </Group>
        )}
      </>
    );
  } else {
    body = (
      <>
        <section aria-label="Slide text" className="space-y-3.5 border-b p-4">
          {parts.map((key) => {
            const text = textOf(key);
            const mark = key === "footer" ? null : fieldLevel(report, key);
            const hidden = key === "footer" && slide.footer === "";
            const id = `${field}-quick-${key}`;
            const props = {
              id, value: text, maxLength: textLimit(key), disabled: !editable,
              "aria-invalid": mark === "error", "aria-describedby": id + "-notes",
              placeholder: hidden ? "Hidden" : key === "heading" ? "Add a heading" : "Optional",
              onFocus: () => onHighlight(key), onBlur: () => onHighlight(null),
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => changeText(key, event.target.value),
            };
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <Label htmlFor={id} className="mr-auto text-[13px] font-medium">{partLabel(key)}</Label>
                  <span className={cn("text-xs tabular-nums", mark ? tone[mark] : "text-muted-foreground")}>{Array.from(text).length}/{props.maxLength}</span>
                  {key === "footer" && s.canEditDeck && (
                    <button type="button" disabled={!editable} aria-pressed={!hidden} aria-label={hidden ? "Show the footer on this slide" : "Hide the footer on this slide"} onClick={() => s.change({ footer: hidden ? undefined : "" })}
                      className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                      {hidden ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                    </button>
                  )}
                  <button type="button" aria-label={`${partLabel(key)} options`} title={`${partLabel(key)} options`} onClick={() => onSelection({ level: "element", part: key, sub: null })}
                    className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                    <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                {key === "heading" || key === "body"
                  ? <Textarea {...props} className={cn("max-h-48 resize-y rounded-lg border-input/60 px-3 py-2 text-base leading-5 shadow-none md:text-sm", key === "heading" ? "min-h-16 font-medium" : "min-h-20")} />
                  : <Input {...props} className="h-10 rounded-lg border-input/60 shadow-none" />}
                <div id={id + "-notes"} className="space-y-1 text-xs text-muted-foreground">
                  {key === "body" && bodyHint && <p>{bodyHint}</p>}
                  <FieldNotes report={report} field={key} />
                </div>
              </div>
            );
          })}
          <FieldNotes report={report} field="other" />
          {report.ok && !report.moved && !report.notes.some((note) => note.level !== "info") && <p className={cn("flex items-center gap-1.5 text-xs", okText)}><CircleCheck className="size-3.5" aria-hidden="true" />Text fits this layout</p>}
        </section>
        {!s.canEditDeck && <Group title="Media"><p className="text-sm">{cover?.mode === "collage" ? "Pictures from the deck" : imageName}</p></Group>}
        <Group title="Layout">
          <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-3 rounded-lg border bg-card p-2.5">
            <span className="block overflow-hidden rounded-md border"><SlideCanvas slide={slide} index={s.index} total={s.slides.length} asset={s.assetFor(slide)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={deck} size="thumb" delay={400} label={`Slide ${s.index + 1} in the ${layout?.name ?? "current"} layout`} /></span>
            <div className="min-w-0 space-y-1">
              <p className="text-[13px] font-medium">{layout?.name ?? slide.layout ?? "Classic"}</p>
              {layout?.description && <p className="text-xs leading-4 text-muted-foreground">{layout.description}</p>}
              {s.canEditDeck && <button type="button" disabled={!editable} onClick={onChooseLayout} className="flex min-h-6 items-center gap-0.5 rounded text-xs font-medium text-[var(--studio-select)] outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-50 max-sm:min-h-10">Change layout<ChevronRight className="size-3.5" aria-hidden="true" /></button>}
            </div>
          </div>
          {cover && <p role="note" className="rounded-lg border bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">{cover.note}</p>}
          {report.moved && <p className={cn("flex gap-1.5 text-xs leading-4", warnText)}><TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />The copy is too long for the chosen layout, so the canvas shows this slide in the {layouts.find((option) => option.id === report.drawnLayout)?.name ?? report.drawnLayout} layout.</p>}
          {guidance && (
            <div role="note" className={cn("space-y-2 rounded-lg border p-3 text-xs leading-5", guidance.kind === "cropped" ? "bg-muted/50 text-muted-foreground" : warnBox)}>
              <p>{guidance.message}</p>
              {guidance.kind === "needs-image" && slide.type === "image" && s.canEditDeck && (
                <div className="flex flex-wrap gap-2">
                  {upload(`${field}-guide-upload`, "Upload an image")}
                  {s.canGenerate && s.canGeneratePicture && <Button type="button" size="sm" variant="outline" onClick={() => s.openGenerate("part", "image")}><Sparkles className="size-4" aria-hidden="true" />Generate this image</Button>}
                  <Button type="button" size="sm" variant="ghost" onClick={() => open("image")}>Choose an uploaded image</Button>
                </div>
              )}
            </div>
          )}
          {onImage && s.canEditDeck && (
            <div role="note" className="space-y-2 rounded-lg border border-primary/40 bg-accent/60 p-3 text-xs leading-5">
              <p><span className="font-medium">The image does not fill the slide on this layout.</span> It can fill the slide with the text on it instead.</p>
              {onImage.fits ? (
                <>
                  <Button type="button" size="sm" disabled={!editable} onClick={() => { s.setLayouts(() => onImage.id, slide.id); }}>Put the text on the image</Button>
                  <p className="text-muted-foreground">Switches this slide to {onImageName ?? "a full-image layout"}. Undo puts it back.{protectedNote}</p>
                </>
              ) : (
                <p className="text-muted-foreground">Not with this much copy, though: text on an image has less room. {onImage.why} Shorten it, and this offer becomes a button.</p>
              )}
            </div>
          )}
        </Group>
        {(s.canEditDeck || slide.locked || !!slide.sourceIds.length) && (
          <Group title="AI edits">
            {s.canEditDeck ? (
              <Label className="items-start text-xs leading-5">
                <Checkbox disabled={!editable} checked={slide.locked} onCheckedChange={(value) => s.change({ locked: value === true })} />
                Protect this slide from AI edits. You can still edit it yourself.
              </Label>
            ) : slide.locked && <p className="text-xs leading-5 text-muted-foreground">This slide is protected from AI edits.</p>}
            {!!slide.sourceIds.length && <p className="break-all text-xs text-muted-foreground">Source references: {slide.sourceIds.join(", ")}</p>}
          </Group>
        )}
      </>
    );
  }

  return (
    <aside aria-label="Selection panel" className={cn("flex min-h-0 min-w-0 flex-col bg-background", className)}>
      <div className="flex shrink-0 items-center gap-3 border-b px-4 py-2 md:py-3" role="group" aria-label="Editing scope">
        <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {(["slide", "carousel"] as const).map((scope) => (
            <button key={scope} type="button" aria-pressed={scope === "carousel" ? level === scope : level !== "carousel"}
              onClick={() => select({ level: scope, part: null, sub: null })}
              className="h-8 rounded-lg text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm">
              {scope === "slide" ? `Slide ${s.index + 1}` : "All slides"}
            </button>
          ))}
        </div>
        {onDone && <button type="button" onClick={onDone} className="rounded text-sm font-medium text-[var(--studio-select)] focus-visible:outline-2 focus-visible:outline-ring">Done</button>}
      </div>
      {s.canEditDeck && level !== "carousel" && (
        <SlideTools number={s.index + 1} video={slide.type === "video"} selection={selection} editable={editable} onSelect={select} onLayout={onChooseLayout} />
      )}
      {(level === "element" || sub === "style" || (level === "carousel" && sub)) && (
        <div className="flex h-11 shrink-0 items-center gap-1 border-b pl-4 pr-2">
          <nav aria-label="What is selected" className="flex min-w-0 flex-1 items-center gap-1 text-[13px]">
            {trail.map((crumb, n) => (
              <Fragment key={`${n}:${crumb.label}`}>
                {n > 0 && <ChevronRight className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
                {crumb.to
                  ? <button type="button" onClick={() => onSelection(crumb.to!)} className="shrink-0 rounded px-0.5 text-muted-foreground outline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:min-h-10">{crumb.label}</button>
                  : <span ref={here} tabIndex={-1} aria-current="page" className="truncate rounded px-0.5 font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)]">{crumb.label}</span>}
              </Fragment>
            ))}
          </nav>
          {out && <button type="button" aria-label={`Close ${trail[trail.length - 1].label}`} title="Step back out (Esc)" onClick={() => onSelection(out)} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:size-10"><X className="size-4" aria-hidden="true" /></button>}
        </div>
      )}
      <div ref={scroll} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [scrollbar-width:thin]">{body}</div>
    </aside>
  );
}
