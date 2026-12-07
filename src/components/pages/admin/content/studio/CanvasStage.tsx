"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Info, Maximize, Minus, Plus, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import * as layoutModule from "../../../../../../shared/carousel-layout.mjs";
import { composition, fitText, wrapText } from "../carousel-renderer";
import { SlideCanvas } from "./SlideCanvas";
import { editRegions, fitZoom, hasFixedText, regionStyle, slideWidth, stepZoom, zoomLabel, type EditField, type EditRegion } from "./canvas-geometry";
import { composedRegions } from "./composed-regions";
import { footerTextBox, collageKey, withoutMedia } from "./layout-module";
import { fieldLimit, type FitNote, type FitReport } from "./fit-feedback";
import { layoutLabel } from "./picker-data";
import { renderPriority } from "./render-queue";
import type { MediaLoader, Slide, DeckContext } from "./types";

export type CanvasStageHandle = { zoomIn: () => void; zoomOut: () => void; zoomFit: () => void };
const fieldName: Record<EditField, string> = { heading: "heading", body: "body", footer: "footer", spec: "spec line", button: "button label" };
const limits: Record<EditField, number> = { heading: fieldLimit.heading, body: fieldLimit.body, footer: 60, spec: 80, button: 32 };
const weights: Record<EditField, number> = { heading: 700, body: 400, footer: 400, spec: 400, button: 700 };
const minimums: Record<EditField, number> = { heading: 36, body: 24, footer: 16, spec: 16, button: 16 };
const singleLine: EditField[] = ["footer", "spec", "button"];
const noteIcon = { error: CircleAlert, warning: TriangleAlert, info: Info } as const;
const noteTone = { error: "text-destructive", warning: "text-amber-700", info: "text-muted-foreground" } as const;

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
  // A body the layout reads as a list or as two columns is drawn in pieces, so it is edited in the inspector.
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
  return composedRegions(composed?.ops as never, { heading: slide.heading, body: slide.body, spec: extra.spec, button: extra.button, footer: slide.footer ?? "Maple Studios" },
    { heading: plan.heading?.width, body: plan.body?.width, spec: plan.spec?.width }, (op) => measure.width(op.text, op.size, op.weight, op.family),
    { skip: bodyMode && bodyMode !== "plain" ? ["body"] : [], leading: { heading: plan.heading?.leading, body: plan.body?.leading } })
    .map((region) => ({ field: region.field, x: region.x, y: region.y, width: region.width, height: region.height, size: region.size,
      drawn: { weight: studioWeight(region.weight, region.family, serif), family: studioFamily(region.family, serif), align: region.align, lineHeight: region.lineHeight, color: region.color } }));
}

/**
 * The large canvas: the real rendered slide at a readable zoom, with the heading, body and footer
 * editable in place and the renderer's fit checks explained underneath.
 */
export const CanvasStage = forwardRef<CanvasStageHandle, {
  slide: Slide;
  index: number;
  total: number;
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  /** The deck, for a cover that is made of its other slides' pictures. */
  deck?: DeckContext;
  /** Whether this account may edit the deck now; click-to-edit is offered only then. */
  editable: boolean;
  /** False while something other than a save is running: the in-place editor stays open but takes no input. */
  canType: boolean;
  report: FitReport;
  editing: EditField | null;
  highlight: EditField | null;
  status: string;
  onEditing: (field: EditField | null) => void;
  onChange: (patch: Partial<Slide>, group: string) => void;
}>(function CanvasStage({ slide, index, total, asset, loadMedia, previewAllowed, deck, editable, canType, report, editing, highlight, status, onEditing, onChange }, ref) {
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.4);
  const [manual, setManual] = useState<number | null>(null);
  const zoom = manual ?? fit;
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const update = () => setFit(fitZoom({ width: node.clientWidth, height: node.clientHeight }, node.clientWidth < 480 ? 20 : 56));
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

  const styled = !!slide.layout;
  const hasMedia = !!slide.assetId && previewAllowed;
  const drawnLayout = styled ? report.drawnLayout ?? slide.layout : undefined;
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
  const slideKey = JSON.stringify(slide);
  // What the renderer is given: the deck as this person may see it, and which of its pictures a cover shows.
  const around = useMemo(() => (deck ? (previewAllowed ? deck.slides : withoutMedia(deck.slides)) : undefined), [deck, previewAllowed]);
  const pictures = collageKey(drawnLayout, around, index);
  const { regions, inPlace } = useMemo(() => {
    try {
      const plan = composition(drawnLayout as Slide["layout"], hasMedia);
      // Fixed boxes for the original layouts; for the newer ones, wherever the copy was actually drawn.
      if (hasFixedText(plan)) return { regions: editRegions(plan, styled, footerTextBox(drawnLayout, hasMedia)), inPlace: true };
      const found = drawnRegions(JSON.parse(slideKey) as Slide, drawnLayout, index, total, hasMedia, plan as never, around);
      return { regions: found, inPlace: found.some((region) => region.field === "heading" || region.field === "body") };
    } catch {
      return { regions: [] as EditRegion[], inPlace: false };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fontsReady only forces a re-measure, and `pictures` stands for the deck
  }, [drawnLayout, hasMedia, styled, slideKey, index, total, fontsReady, pictures]);
  // While a field is being typed in, its area can vanish for a moment (the field is empty, or the copy
  // no longer fits and nothing is drawn). The editor then stays where it last was.
  // That holds only for the same slide in the same layout: after a layout change (an undo, a pick) a
  // field with no area in the new layout has nowhere to be edited, and the editor closes.
  const last = useRef<{ slideId: string; layout: string | undefined; region: EditRegion } | null>(null);
  const found = editable && editing ? regions.find((region) => region.field === editing) : undefined;
  if (found) last.current = { slideId: slide.id, layout: drawnLayout, region: found };
  if (!editing) last.current = null;
  const kept = last.current && last.current.slideId === slide.id && last.current.layout === drawnLayout && last.current.region.field === editing ? last.current.region : undefined;
  const active = found ?? (editable && editing ? kept : undefined);
  // An undo can land on a slide whose layout has no such area; the editor then closes instead of lingering unseen.
  useEffect(() => { if (editing && !active) onEditing(null); }, [editing, active, onEditing]);
  // On the original layouts the canvas is drawn without the field being edited, in the layout the full
  // slide uses. On the newer ones the slide is drawn whole and the editor sits over the drawn text,
  // because removing a field would move everything else.
  const blank = active && !active.drawn;
  const drawKey = blank ? JSON.stringify({ ...slide, [active.field]: "", layout: drawnLayout }) : slideKey;
  const drawing = useMemo(() => JSON.parse(drawKey) as Slide, [drawKey]);
  const family = active?.drawn?.family ?? (active?.field !== "footer" && slide.font === "serif" ? "Georgia, serif" : "Arial, sans-serif");
  const extra = slide as Slide & { spec?: string; button?: string };
  const value = !active ? "" : active.field === "footer" ? slide.footer ?? "Maple Studios" : active.field === "spec" ? extra.spec ?? "" : active.field === "button" ? extra.button ?? "" : slide[active.field];
  const size = !active ? 0 : active.drawn ? active.size : fittedSize(value, active, family);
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
  const summary = !report.ok ? { tone: "error" as const, text: "Does not fit" }
    : report.moved ? { tone: "warning" as const, text: `Drawn as ${layoutLabel(report.drawnLayout ?? "")}` }
    : report.notes.some((note) => note.level === "warning") ? { tone: "warning" as const, text: "Check fit" }
    : { tone: "ok" as const, text: "Fits" };
  const shown: FitNote[] = report.notes.filter((note) => note.level !== "info" || note.field === editing || note.field === highlight);

  return (
    <section aria-label="Canvas" className="flex min-h-0 min-w-0 flex-col gap-2">
      <div ref={stage} className="relative flex h-[min(68dvh,440px)] sm:h-[min(68dvh,560px)] min-w-0 overflow-auto rounded-xl border bg-muted/70 lg:h-auto lg:min-h-0 lg:flex-1">
        <div className="relative m-auto shrink-0 rounded-md shadow-md" style={{ width: Math.round(slideWidth * zoom) }}>
          <SlideCanvas slide={drawing} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} delay={active ? 0 : 90} priority={renderPriority.selected} className="rounded-md"
            label={`Slide ${index + 1}: ${slide.heading || "Untitled slide"}. ${slide.body}`} />
          {editable && regions.map((region) => region.field !== editing && (
            <button
              key={region.field}
              type="button"
              data-region={region.field}
              aria-label={`Edit the ${fieldName[region.field]} on the canvas`}
              title={`Click to edit the ${fieldName[region.field]}`}
              style={regionStyle(region)}
              onClick={() => onEditing(region.field)}
              className={cn(
                "absolute cursor-text rounded-sm outline-dashed outline-1 -outline-offset-1 transition-[outline-color] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
                // The outline keeps the size of the text. At phone width the area that takes a tap is at least 40px each way.
                "max-sm:after:absolute max-sm:after:left-1/2 max-sm:after:top-1/2 max-sm:after:h-full max-sm:after:min-h-10 max-sm:after:w-full max-sm:after:min-w-10 max-sm:after:-translate-x-1/2 max-sm:after:-translate-y-1/2 max-sm:after:content-['']",
                highlight === region.field ? "outline-primary" : "outline-transparent hover:outline-primary/70",
              )}
            />
          ))}
          {active && !oneLine && (
            <textarea
              ref={focusEnd}
              data-canvas-editor=""
              aria-label={`Slide ${fieldName[active.field]}`}
              value={value}
              readOnly={!canType}
              maxLength={limits[active.field]}
              spellCheck
              style={editorStyle}
              onChange={(event) => type(event.target.value)}
              onBlur={() => onEditing(null)}
              className={cn("absolute resize-none overflow-hidden border-0 outline-2 outline-primary", active.drawn ? "rounded-sm outline-offset-0" : "-translate-y-[0.125em] bg-transparent p-0 outline-offset-4")}
            />
          )}
          {active && oneLine && (
            <input
              ref={focusEnd}
              type="text"
              data-canvas-editor=""
              aria-label={`Slide ${fieldName[active.field]}`}
              value={value}
              readOnly={!canType}
              maxLength={limits[active.field]}
              style={editorStyle}
              onChange={(event) => type(event.target.value)}
              onBlur={() => onEditing(null)}
              className={cn("absolute border-0 outline-2 outline-primary", active.drawn ? "rounded-sm outline-offset-0" : "bg-transparent p-0 outline-offset-2")}
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="min-w-0 tabular-nums">Slide {index + 1} of {total}{slide.type === "video" ? " · Video poster" : ""} · {status}
          {/* The hint shares this line, so the slide above keeps the height a line of its own would take. */}
          {editable && !editing && <span className="hidden lg:inline"> · {!inPlace ? "Edit this slide's copy in the inspector"
            : slide.body && !regions.some((region) => region.field === "body") ? "Click the heading to edit it; this layout's body is edited in the inspector"
            : "Click any text on the slide to edit it"}</span>}
        </span>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <span className={cn("mr-2 inline-flex items-center gap-1 font-medium", summary.tone === "error" ? "text-destructive" : summary.tone === "warning" ? "text-amber-700" : "text-emerald-700")}>
            {summary.tone === "ok" ? <CircleCheck className="size-3.5" aria-hidden="true" /> : <TriangleAlert className="size-3.5" aria-hidden="true" />}
            <span>{summary.text}</span>
          </span>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Zoom out" title="Zoom out (−)" onClick={() => setManual(stepZoom(zoom, -1))}><Minus aria-hidden="true" /></Button>
          <span className="w-10 text-center tabular-nums" aria-live="polite">{zoomLabel(zoom)}</span>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Zoom in" title="Zoom in (+)" onClick={() => setManual(stepZoom(zoom, 1))}><Plus aria-hidden="true" /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Fit the slide to the canvas" title="Fit (0)" aria-pressed={manual === null} onClick={() => setManual(null)}><Maximize aria-hidden="true" /></Button>
        </div>
      </div>
      {!previewAllowed && slide.assetId && <p className="text-xs text-muted-foreground">Media preview requires download access.</p>}
      {!!shown.length && (
        <ul className="space-y-1.5 rounded-lg border bg-card p-3 text-xs" aria-label="Fit feedback" aria-live="polite">
          {shown.map((note) => {
            const Icon = noteIcon[note.level];
            return (
              <li key={`${note.field}:${note.message}`} className="flex gap-2">
                <Icon className={cn("mt-0.5 size-3.5 shrink-0", noteTone[note.level])} aria-hidden="true" />
                <span><span className={cn("font-medium", noteTone[note.level])}>{note.message}</span> <span className="text-muted-foreground">{note.why}</span></span>
              </li>
            );
          })}
        </ul>
      )}

    </section>
  );
});
