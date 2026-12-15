"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { Copy, LayoutGrid, LockKeyhole, Minus, MoreHorizontal, MousePointerClick, Plus, TriangleAlert, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import * as layoutModule from "../../../../../../shared/carousel-layout.mjs";
import { composition, fitText, slideFooter, wrapText } from "../carousel-renderer";
import { SlideCanvas } from "./SlideCanvas";
import { editRegions, hasFixedText, regionStyle, slideWidth, stepZoom, zoomLabel, type EditField, type EditRegion } from "./canvas-geometry";
import { composedRegions } from "./composed-regions";
import { partNames, stripZoom } from "./editor-shell";
import { warnText } from "./editor-theme";
import { fieldLevel, fieldLimit, type FitReport } from "./fit-feedback";
import { reportFor } from "./fit-checks";
import { collageKey, footerTextBox, withoutMedia } from "./layout-module";
import { Menu, MenuItem, MenuSeparator } from "./Menu";
import { renderPriority } from "./render-queue";
import { maxSlides, minSlides } from "./slide-ops";
import type { DeckContext, MediaLoader, Slide } from "./types";

export type FilmstripHandle = { zoomIn: () => void; zoomOut: () => void; zoomFit: () => void };
/** What the selected slide's layout drew, for the panel: which parts can be edited where they are, and at what size. */
export type DrawnInfo = { slideId: string; fields: EditField[]; sizes: Partial<Record<EditField, number>> };

const limits: Record<EditField, number> = { heading: fieldLimit.heading, body: fieldLimit.body, footer: 60, spec: 80, button: 32 };
const weights: Record<EditField, number> = { heading: 700, body: 400, footer: 400, spec: 400, button: 700 };
const minimums: Record<EditField, number> = { heading: 36, body: 24, footer: 16, spec: 16, button: 16 };
const singleLine: EditField[] = ["footer", "spec", "button"];

let context: CanvasRenderingContext2D | null | undefined;
const measuring = () => {
  if (context === undefined) context = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  return context;
};
/** The type size the renderer will settle on, so text edited in place is the size it will be drawn. */
function fittedSize(value: string, region: EditRegion, family: string) {
  const ctx = measuring();
  if (!ctx) return region.size;
  const bounds = region.field === "footer" ? { x: region.x, y: region.y + 8, width: region.width, height: 60, size: region.size } : region;
  try {
    return fitText(ctx, value || " ", bounds, minimums[region.field], weights[region.field], family).size;
  } catch {
    return minimums[region.field];
  }
}

// The faces the renderer sets the newer layouts in. It does not export them, so they are repeated
// here; see docs/platform/carousel-editor-notes.md. They have to match for typed text to sit where it is drawn.
const STUDIO_SANS = '"Geist Sans", "Helvetica Neue", Arial, sans-serif';
const studioFamily = (kind: string, serif: boolean) => (kind === "ui" ? "Arial, sans-serif" : serif ? "Georgia, serif" : STUDIO_SANS);
const studioWeight = (weight: number, kind: string, serif: boolean) => (kind !== "ui" && serif ? Math.min(weight, 700) : weight);
type Composer = (slide: object, index: number, total: number, hasMedia: boolean, measure: object, deck?: readonly object[]) => { ops: { op: string }[] } | null;

/** The areas of a composed layout, read from the draw list the shared module builds for this exact slide. */
function drawnRegions(slide: Slide, layout: string | undefined, index: number, total: number, hasMedia: boolean, plan: Record<string, { width?: number; leading?: number } | undefined>, deck?: readonly Slide[]): EditRegion[] {
  const shared = layoutModule as unknown as { composeSlide?: Composer; carouselLayouts?: { id?: string; body?: string }[] };
  const compose = shared.composeSlide;
  // A body the layout reads as a list or as two columns is drawn in pieces, so it is edited in the panel.
  const bodyMode = Array.isArray(shared.carouselLayouts) ? shared.carouselLayouts.find((entry) => entry?.id === layout)?.body : undefined;
  const ctx = measuring();
  if (typeof compose !== "function" || !ctx) return [];
  const serif = slide.font === "serif";
  const font = (weight: number, size: number, kind: string) => `${studioWeight(weight, kind, serif)} ${size}px ${studioFamily(kind, serif)}`;
  const measure = {
    wrap(text: string, width: number, size: number, weight: number, kind: string) { ctx.font = font(weight, size, kind); return wrapText(ctx, text, width); },
    width(text: string, size: number, weight: number, kind: string) { ctx.font = font(weight, size, kind); return ctx.measureText(text).width; },
  };
  let composed: ReturnType<Composer> = null;
  // The same deck the renderer is given: a collage cover's copy sits elsewhere when it falls back to a headline.
  try { composed = compose({ ...slide, layout }, index, total, hasMedia, measure, deck); } catch { return []; }
  const extra = slide as Slide & { spec?: string; button?: string };
  return composedRegions(composed?.ops as never, { heading: slide.heading, body: slide.body, spec: extra.spec, button: extra.button, footer: slideFooter(slide) },
    { heading: plan.heading?.width, body: plan.body?.width, spec: plan.spec?.width }, (op) => measure.width(op.text, op.size, op.weight, op.family),
    { skip: bodyMode && bodyMode !== "plain" ? ["body"] : [], leading: { heading: plan.heading?.leading, body: plan.body?.leading } })
    .map((region) => ({ field: region.field, x: region.x, y: region.y, width: region.width, height: region.height, size: region.size,
      drawn: { weight: studioWeight(region.weight, region.family, serif), family: studioFamily(region.family, serif), align: region.align, lineHeight: region.lineHeight, color: region.color } }));
}

type SurfaceProps = {
  slide: Slide;
  index: number;
  total: number;
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  deck: DeckContext;
  zoom: number;
  report: FitReport;
  /** Whether this account may edit the deck now; click-to-edit is offered only then. */
  editable: boolean;
  /** False while something other than a save is running: the in-place editor stays open but takes no input. */
  canType: boolean;
  /** Which bitmap to keep for this slide: the full one, or a smaller one where the slide is drawn small. */
  size: "full" | "mid";
  /** This is the slide the panel and the keyboard act on. */
  current: boolean;
  /** Drawn with the selection outline: the current slide, once a slide or a text on it has been picked. */
  outlined: boolean;
  /** The text part selected on this slide, and the one being typed in. Both null on every other slide. */
  part: EditField | null;
  editing: EditField | null;
  highlight: EditField | null;
  fontsReady: number;
  onSelect: () => void;
  onPart: (field: EditField) => void;
  onEditing: (field: EditField | null) => void;
  onChange: (patch: Partial<Slide>, group: string) => void;
  onDrawn?: (info: DrawnInfo) => void;
};

/** One slide of the filmstrip: the real rendered slide, its text areas to click, and the editor that sits over the text being typed. */
function SlideSurface({ slide, index, total, asset, loadMedia, previewAllowed, deck, zoom, report, editable, canType, size: bitmap, current, outlined, part, editing, highlight, fontsReady, onSelect, onPart, onEditing, onChange, onDrawn }: SurfaceProps) {
  const styled = !!slide.layout;
  const hasMedia = !!slide.assetId && previewAllowed;
  const drawnLayout = styled ? report.drawnLayout ?? slide.layout : undefined;
  const slideKey = JSON.stringify(slide);
  // What the renderer is given: the deck as this person may see it, and which of its pictures a cover shows.
  const around = useMemo(() => (previewAllowed ? deck.slides : withoutMedia(deck.slides)), [deck, previewAllowed]);
  const pictures = collageKey(drawnLayout, around, index);
  const regions = useMemo(() => {
    try {
      const plan = composition(drawnLayout as Slide["layout"], hasMedia);
      // Fixed boxes for the original layouts; for the newer ones, and for an original layout on a rich slide, wherever the copy was actually drawn.
      const value = JSON.parse(slideKey) as Slide, composed = styled && value.surface === "rich";
      const drawn = hasFixedText(plan) && !composed ? [] : drawnRegions(value, drawnLayout, index, total, hasMedia, plan as never, around);
      return !drawn.length && hasFixedText(plan) ? editRegions(plan, styled, footerTextBox(drawnLayout, hasMedia)) : drawn;
    } catch {
      return [] as EditRegion[];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fontsReady only forces a re-measure, and `pictures` stands for the deck
  }, [drawnLayout, hasMedia, styled, slideKey, index, total, fontsReady, pictures]);
  // While a field is being typed in, its area can vanish for a moment (the field is empty, or the copy
  // no longer fits and nothing is drawn). The editor then stays where it last was. That holds only for
  // the same slide in the same layout: after a layout change a field with no area in the new layout has
  // nowhere to be edited, and the editor closes.
  const last = useRef<{ layout: string | undefined; region: EditRegion } | null>(null);
  const found = editable && editing ? regions.find((region) => region.field === editing) : undefined;
  if (found) last.current = { layout: drawnLayout, region: found };
  if (!editing) last.current = null;
  const kept = last.current && last.current.layout === drawnLayout && last.current.region.field === editing ? last.current.region : undefined;
  const active = found ?? (editable && editing ? kept : undefined);
  // An undo can land on a slide whose layout has no such area; the editor then closes instead of lingering unseen.
  useEffect(() => { if (editing && !active) onEditing(null); }, [editing, active, onEditing]);
  // On the original layouts the canvas is drawn without the field being edited, in the layout the full
  // slide uses. On the newer ones the slide is drawn whole and the editor sits over the drawn text,
  // because removing a field would move everything else.
  const blank = active && !active.drawn;
  const drawKey = blank ? JSON.stringify({ ...slide, [active.field]: "", layout: drawnLayout }) : slideKey;
  const drawing = useMemo(() => JSON.parse(drawKey) as Slide, [drawKey]);
  const familyOf = (region: EditRegion) => region.drawn?.family ?? (region.field !== "footer" && slide.font === "serif" ? "Georgia, serif" : "Arial, sans-serif");
  const extra = slide as Slide & { spec?: string; button?: string };
  const textOf = (field: EditField) => (field === "footer" ? slideFooter(slide) : field === "spec" ? extra.spec ?? "" : field === "button" ? extra.button ?? "" : slide[field]);
  const sizeOf = (region: EditRegion) => (region.drawn ? region.size : fittedSize(textOf(region.field), region, familyOf(region)));
  const value = active ? textOf(active.field) : "";
  const size = active ? sizeOf(active) : 0;
  const family = active ? familyOf(active) : "";
  const pad = active?.drawn ? 6 : 0;
  const editorStyle = !active ? undefined : active.drawn ? {
    ...regionStyle({ x: active.x - pad, y: active.y - pad, width: active.width + pad * 2, height: Math.max(active.height, active.drawn.lineHeight) + pad * 2 }),
    padding: pad * zoom, fontSize: size * zoom, lineHeight: `${active.drawn.lineHeight * zoom}px`, fontFamily: family, fontWeight: active.drawn.weight, textAlign: active.drawn.align,
    color: slide.textColor, caretColor: slide.textColor, background: slide.background,
    // A style may draw headings in capitals; the stored text keeps its case.
    ...(active.field === "heading" && slide.headingCase === "upper" ? { textTransform: "uppercase" as const } : {}),
  } : {
    ...regionStyle(active), fontSize: size * zoom, lineHeight: 1.25, fontFamily: family, fontWeight: weights[active.field],
    color: slide.textColor, caretColor: slide.textColor,
  };
  const oneLine = !!active && singleLine.includes(active.field);
  const type = (text: string) => { if (active) onChange({ [active.field]: oneLine ? text.replace(/[\r\n\t]/g, " ") || (active.field === "footer" ? "" : undefined) : text } as Partial<Slide>, active.field); };
  const focusEnd = (node: HTMLTextAreaElement | HTMLInputElement | null) => {
    if (!node || document.activeElement === node) return;
    node.focus({ preventScroll: true });
    node.setSelectionRange(node.value.length, node.value.length);
  };
  // The panel says what the layout drew for the selected slide, so it never offers "edit on the slide" where there is no such area.
  const drawnKey = current ? JSON.stringify({ fields: regions.map((region) => region.field), sizes: Object.fromEntries(regions.map((region) => [region.field, Math.round(sizeOf(region))])) }) : "";
  const report_ = useRef(onDrawn);
  report_.current = onDrawn;
  useEffect(() => { if (drawnKey) report_.current?.({ slideId: slide.id, ...(JSON.parse(drawnKey) as Omit<DrawnInfo, "slideId">) }); }, [drawnKey, slide.id]);
  const chosen = part ? regions.find((region) => region.field === part) ?? (active?.field === part ? active : undefined) : undefined;
  const level = part && part !== "footer" ? fieldLevel(report, part) : null;

  return (
    <div className={cn("relative shrink-0 bg-card", outlined && "z-10 outline-2 outline-[var(--studio-select)]")} style={{ width: Math.round(slideWidth * zoom) }}>
      <SlideCanvas slide={drawing} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} size={bitmap} delay={active ? 0 : 90} priority={current ? renderPriority.selected : renderPriority.rail}
        label={`Slide ${index + 1}: ${slide.heading || "Untitled slide"}. ${slide.body}`} />
      {/* The whole slide selects it; the text areas above this take their own clicks. */}
      <button type="button" data-region="slide" tabIndex={-1} aria-label={`Select slide ${index + 1}`} onClick={onSelect} className="absolute inset-0 cursor-default outline-none" />
      {editable && regions.map((region) => region.field !== editing && (
        <button
          key={region.field}
          type="button"
          data-region={region.field}
          // Only the current slide's text areas are tab stops; the others are reached by selecting their slide first.
          tabIndex={current ? 0 : -1}
          aria-label={`Edit the ${partNames[region.field].toLowerCase()} of slide ${index + 1} on the canvas`}
          title={`Click to edit the ${partNames[region.field].toLowerCase()}`}
          style={regionStyle(region)}
          onClick={() => onPart(region.field)}
          className={cn(
            "absolute cursor-text rounded-sm outline-1 -outline-offset-1 transition-[outline-color] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--studio-select)] motion-reduce:transition-none",
            // The outline keeps the size of the text. At phone width the area that takes a tap is at least 40px each way.
            "max-sm:after:absolute max-sm:after:left-1/2 max-sm:after:top-1/2 max-sm:after:h-full max-sm:after:min-h-10 max-sm:after:w-full max-sm:after:min-w-10 max-sm:after:-translate-x-1/2 max-sm:after:-translate-y-1/2 max-sm:after:content-['']",
            part === region.field ? "outline-solid outline-2 outline-[var(--studio-select)]" : highlight === region.field && current ? "outline-dashed outline-[var(--studio-select)]" : "outline-dashed outline-transparent hover:outline-[var(--studio-select)]",
          )}
        />
      ))}
      {active && !oneLine && (
        <textarea
          ref={focusEnd} data-canvas-editor="" aria-label={`Slide ${partNames[active.field].toLowerCase()}`} value={value} readOnly={!canType} maxLength={limits[active.field]} spellCheck style={editorStyle}
          onChange={(event) => type(event.target.value)} onBlur={() => onEditing(null)}
          className={cn("absolute z-20 resize-none overflow-hidden border-0 outline-2 outline-[var(--studio-select)]", active.drawn ? "rounded-sm outline-offset-0" : "-translate-y-[0.125em] bg-transparent p-0 outline-offset-4")}
        />
      )}
      {active && oneLine && (
        <input
          ref={focusEnd} type="text" data-canvas-editor="" aria-label={`Slide ${partNames[active.field].toLowerCase()}`} value={value} readOnly={!canType} maxLength={limits[active.field]} style={editorStyle}
          onChange={(event) => type(event.target.value)} onBlur={() => onEditing(null)}
          className={cn("absolute z-20 border-0 outline-2 outline-[var(--studio-select)]", active.drawn ? "rounded-sm outline-offset-0" : "bg-transparent p-0 outline-offset-2")}
        />
      )}
      {/* What is selected, and what the layout did with it. Maple's layouts place and size text themselves, so this states it and offers no handles. */}
      {chosen && part && (
        <p aria-hidden="true" style={{ left: regionStyle(chosen).left, top: regionStyle(chosen).top }}
          className="pointer-events-none absolute z-30 -mt-2 flex -translate-y-full items-center gap-1.5 whitespace-nowrap rounded-lg border bg-popover px-2 py-1 text-[11px] font-medium text-popover-foreground shadow-md">
          {partNames[part]}
          <span className="font-normal text-muted-foreground">{Math.round(sizeOf(chosen))} px, sized by the layout</span>
          {level === "error" ? <span className="text-destructive">Does not fit</span> : level === "warning" ? <span className={warnText}>Check fit</span> : null}
        </p>
      )}
    </div>
  );
}

/**
 * The canvas: every slide side by side at reading size, scrolling sideways, each under a small label.
 * Text is edited where it is drawn. Zoom sits bottom left, the overview bottom right, and the bar passed
 * in as `bar` floats bottom centre. At phone width it shows the selected slide alone.
 */
export const Filmstrip = forwardRef<FilmstripHandle, {
  slides: Slide[];
  selected: string;
  deck: DeckContext;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  /** Layout names by id, from the layout data. */
  layoutName: (id: string | undefined) => string;
  editable: boolean;
  canType: boolean;
  canEditDeck: boolean;
  /** Whether a slide or a text is picked; with nothing picked no slide carries the outline. */
  picked: boolean;
  part: EditField | null;
  editing: EditField | null;
  highlight: EditField | null;
  /** One slide at a time, for a phone. */
  single: boolean;
  bar: ReactNode;
  onSelect: (id: string) => void;
  onPart: (id: string, field: EditField) => void;
  onNothing: () => void;
  onEditing: (field: EditField | null) => void;
  onChange: (patch: Partial<Slide>, group: string) => void;
  onDrawn: (info: DrawnInfo) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onAddAfter: (id: string) => void;
  onMove: (id: string, offset: -1 | 1) => void;
  onProtect: (id: string, locked: boolean) => void;
  onLayout: (id: string) => void;
  onOverview: () => void;
}>(function Filmstrip({ slides, selected, deck, loadMedia, previewAllowed, layoutName, editable, canType, canEditDeck, picked, part, editing, highlight, single, bar, onSelect, onPart, onNothing, onEditing, onChange, onDrawn, onDuplicate, onRemove, onAddAfter, onMove, onProtect, onLayout, onOverview }, ref) {
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.4);
  const [manual, setManual] = useState<number | null>(null);
  const zoom = manual ?? fit;
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const update = () => setFit(stripZoom({ width: node.clientWidth, height: node.clientHeight }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useImperativeHandle(ref, () => ({
    zoomIn: () => setManual((current) => stepZoom(current ?? fit, 1)),
    zoomOut: () => setManual((current) => stepZoom(current ?? fit, -1)),
    zoomFit: () => setManual(null),
  }), [fit]);
  // The newer layouts are measured in a web font; areas are worked out again once it has loaded.
  const [fontsReady, setFontsReady] = useState(0);
  useEffect(() => {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    const bump = () => setFontsReady((value) => value + 1);
    void fonts.ready.then(bump);
    fonts.addEventListener?.("loadingdone", bump);
    return () => fonts.removeEventListener?.("loadingdone", bump);
  }, []);
  // Keep the selected slide in view by scrolling the strip only, never the page.
  useEffect(() => {
    const area = stage.current, item = area?.querySelector<HTMLElement>(`[data-strip="${CSS.escape(selected)}"]`);
    if (!area || !item) return;
    const box = area.getBoundingClientRect(), target = item.getBoundingClientRect();
    if (target.left < box.left + 16) area.scrollLeft -= box.left + 16 - target.left;
    else if (target.right > box.right - 16) area.scrollLeft += target.right - (box.right - 16);
  }, [selected, zoom, slides.length]);
  // A slide's fit is worked out again only when that slide changes, not when any slide does.
  const cache = useRef(new Map<string, FitReport>());
  const reports = useMemo(() => {
    const next = new Map<string, FitReport>();
    const list = slides.map((value) => { const key = JSON.stringify(value); const report = cache.current.get(key) ?? reportFor(value); next.set(key, report); return report; });
    cache.current = next;
    return list;
  }, [slides]);
  // A slide drawn small keeps a smaller bitmap; the selected one, and any drawn large, keep the full one.
  const dense = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const smallEnough = slideWidth * zoom * dense <= 648;
  const shown = single ? slides.filter((value) => value.id === selected) : slides;
  const hint = !canEditDeck ? "Your role can look at this carousel, not change it"
    : !editable ? "Editing is paused while the item is busy"
    : single ? "Tap any text to edit it" : "Click any text to edit it. The panel follows what you select";

  return (
    <section aria-label="Canvas" data-focus-zone="strip" className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--studio-stage)]">
      {/* `isolate`: the selected slide, its editor and its label are raised among the slides only. Without it the selected slide was drawn over the bar, zoom and hint that float above the canvas wherever it reached under them (always on a phone, where the slide is as wide as the canvas and scrolls under the bar). */}
      <div ref={stage} className="relative isolate min-h-0 flex-1 overflow-auto [scrollbar-width:thin]" onClick={(event) => { if (event.target === event.currentTarget || (event.target as HTMLElement).dataset.stripGap !== undefined) onNothing(); }}>
        <ol data-strip-gap="" className={cn("mx-auto flex w-max items-start pb-[72px] pt-10", single ? "px-3" : "px-6")}>
          {shown.map((value) => {
            const n = slides.findIndex((entry) => entry.id === value.id);
            const current = value.id === selected;
            const report = reports[n] ?? reportFor(value);
            const trouble = !report.ok ? "Does not fit" : report.moved ? `Drawn as ${layoutName(report.drawnLayout)}` : report.notes.some((note) => note.level === "warning") ? "Check fit" : "";
            return (
              <li key={value.id} data-strip={value.id} className="group/slide relative ml-px first:ml-0">
                <div className={cn("flex h-7 items-center gap-1.5 px-1 text-xs", current && picked ? "text-foreground" : "text-muted-foreground")}>
                  <button type="button" data-strip-label="" data-rail-current={current ? "true" : undefined} aria-current={current && picked ? "true" : undefined} onClick={() => onSelect(value.id)}
                    aria-label={`Slide ${n + 1} of ${slides.length}: ${value.heading || "Untitled slide"}, ${layoutName(value.layout)} layout${value.locked ? ", protected from AI" : ""}${value.type === "video" ? ", video" : ""}${trouble ? `, ${trouble.toLowerCase()}` : ""}`}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:min-h-10">
                    <span className="font-semibold tabular-nums text-foreground">{n + 1}</span>
                    <span className="truncate">{layoutName(value.layout)}</span>
                    {value.type === "video" && <span className="inline-flex shrink-0 items-center gap-1"><Video className="size-3" aria-hidden="true" /><span className={cn(zoom < 0.3 && "sr-only")}>Video poster</span></span>}
                    {value.locked && <LockKeyhole className="size-3 shrink-0" aria-hidden="true" />}
                    {trouble && <span className={cn("inline-flex shrink-0 items-center gap-1", report.ok ? warnText : "text-destructive")} title={trouble}><TriangleAlert className="size-3" aria-hidden="true" /><span className={cn(zoom < 0.3 && "sr-only")}>{trouble}</span></span>}
                  </button>
                  {canEditDeck && (
                    <span className={cn("flex items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover/slide:opacity-100 motion-reduce:transition-none", (current && picked || single) && "opacity-100")}>
                      <button type="button" aria-label={`Duplicate slide ${n + 1}`} title="Duplicate (Cmd/Ctrl + D)" disabled={!canType || slides.length >= maxSlides} onClick={() => onDuplicate(value.id)}
                        className="flex size-6 items-center justify-center rounded-md outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-40 max-sm:size-10"><Copy className="size-3.5" aria-hidden="true" /></button>
                      <Menu align="end" label={`More for slide ${n + 1}`} trigger={
                        <button type="button" aria-label={`More for slide ${n + 1}`} className="flex size-6 items-center justify-center rounded-md outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:size-10"><MoreHorizontal className="size-3.5" aria-hidden="true" /></button>
                      }>
                        {/* Greyed while the studio is busy with anything but a save, as every edit is refused then. */}
                        <MenuItem disabled={!canType} onSelect={() => onLayout(value.id)}>Change layout</MenuItem>
                        <MenuItem disabled={!canType || slides.length >= maxSlides} onSelect={() => onAddAfter(value.id)}>Add a slide after this one</MenuItem>
                        <MenuItem disabled={!canType || slides.length >= maxSlides} hint="Cmd/Ctrl + D" onSelect={() => onDuplicate(value.id)}>Duplicate</MenuItem>
                        <MenuSeparator />
                        <MenuItem disabled={!canType || n === 0} hint="Alt + ←" onSelect={() => onMove(value.id, -1)}>Move earlier</MenuItem>
                        <MenuItem disabled={!canType || n >= slides.length - 1} hint="Alt + →" onSelect={() => onMove(value.id, 1)}>Move later</MenuItem>
                        <MenuSeparator />
                        <MenuItem disabled={!canType} onSelect={() => onProtect(value.id, !value.locked)}>{value.locked ? "Allow AI edits to this slide" : "Protect from AI edits"}</MenuItem>
                        <MenuItem disabled={!canType || slides.length <= minSlides} hint="Delete" className="text-destructive data-[highlighted]:text-destructive" onSelect={() => onRemove(value.id)}>Remove slide</MenuItem>
                      </Menu>
                    </span>
                  )}
                </div>
                <SlideSurface slide={value} index={n} total={slides.length} asset={deck.assetFor(value)} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} zoom={zoom} report={report}
                  editable={editable} canType={canType} size={current || !smallEnough ? "full" : "mid"} current={current} outlined={current && picked} part={current ? part : null} editing={current ? editing : null} highlight={highlight} fontsReady={fontsReady}
                  onSelect={() => onSelect(value.id)} onPart={(field) => onPart(value.id, field)} onEditing={onEditing} onChange={onChange} onDrawn={current ? onDrawn : undefined} />
                {!previewAllowed && value.assetId && <p className="mt-1 px-1 text-[11px] text-muted-foreground">Media preview requires download access.</p>}
              </li>
            );
          })}
        </ol>
      </div>
      <p className="pointer-events-none absolute left-3 top-2 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 truncate rounded-full border bg-popover/95 px-2.5 py-1 text-xs text-popover-foreground shadow-sm max-lg:max-w-[calc(100%-13.5rem)] max-md:max-w-[calc(100%-10.5rem)]">
        <MousePointerClick className={cn("size-3.5 shrink-0", editable ? "text-[var(--studio-select)]" : "text-muted-foreground")} aria-hidden="true" /><span className="truncate">{hint}</span>
      </p>
      {/* Zoom and the overview sit either side of the bar where the canvas is wide. Where it is not, they move to the top right, so the bar has the whole row and none of its actions is cut off. */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 max-lg:bottom-auto max-lg:top-1.5 max-lg:justify-end max-lg:gap-1.5">
        <div className="pointer-events-auto flex h-10 items-center rounded-xl border bg-popover text-popover-foreground shadow-md max-lg:h-8" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom out" title="Zoom out (−)" onClick={() => setManual(stepZoom(zoom, -1))} className="flex size-10 items-center justify-center rounded-l-xl hover:bg-accent focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-lg:size-8 max-sm:size-10"><Minus className="size-4" aria-hidden="true" /></button>
          <button type="button" aria-label={`Zoom ${zoomLabel(zoom)}. Fit the slides to the canvas`} title="Fit (0)" aria-pressed={manual === null} onClick={() => setManual(null)} className="h-10 w-12 text-center text-xs tabular-nums hover:bg-accent focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-lg:h-8 max-sm:h-10"><span aria-live="polite">{zoomLabel(zoom)}</span></button>
          <button type="button" aria-label="Zoom in" title="Zoom in (+)" onClick={() => setManual(stepZoom(zoom, 1))} className="flex size-10 items-center justify-center rounded-r-xl hover:bg-accent focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-lg:size-8 max-sm:size-10"><Plus className="size-4" aria-hidden="true" /></button>
        </div>
        <div className="pointer-events-auto min-w-0 max-lg:hidden">{bar}</div>
        <button type="button" aria-label={`All ${slides.length} slides`} title="See every slide at once" onClick={onOverview}
          className="pointer-events-auto flex h-10 items-center gap-2 rounded-xl border bg-popover px-3 text-xs font-medium tabular-nums text-popover-foreground shadow-md hover:bg-accent focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-lg:h-8 max-lg:px-2.5 max-md:hidden">
          <LayoutGrid className="size-4" aria-hidden="true" />{slides.length}
        </button>
      </div>
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center lg:hidden"><div className="pointer-events-auto min-w-0 max-w-full">{bar}</div></div>
    </section>
  );
});
