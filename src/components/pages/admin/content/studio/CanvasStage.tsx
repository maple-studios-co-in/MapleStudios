"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Info, Maximize, Minus, Plus, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import { composition, fitText } from "../carousel-renderer";
import { SlideCanvas } from "./SlideCanvas";
import { editRegions, fitZoom, hasFixedText, regionStyle, slideWidth, stepZoom, zoomLabel, type EditField, type EditRegion } from "./canvas-geometry";
import { footerTextBox } from "./layout-module";
import { fieldLimit, type FitNote, type FitReport } from "./fit-feedback";
import { layoutLabel } from "./picker-data";
import { renderPriority } from "./render-queue";
import type { MediaLoader, Slide } from "./types";

export type CanvasStageHandle = { zoomIn: () => void; zoomOut: () => void; zoomFit: () => void };
const fieldName: Record<EditField, string> = { heading: "heading", body: "body", footer: "footer" };
const limits: Record<EditField, number> = { heading: fieldLimit.heading, body: fieldLimit.body, footer: 60 };
const weights: Record<EditField, number> = { heading: 700, body: 400, footer: 400 };
const minimums: Record<EditField, number> = { heading: 36, body: 24, footer: 16 };
const noteIcon = { error: CircleAlert, warning: TriangleAlert, info: Info } as const;
const noteTone = { error: "text-destructive", warning: "text-amber-700", info: "text-muted-foreground" } as const;

let measure: CanvasRenderingContext2D | null | undefined;
/** The type size the renderer will settle on, so text edited in place is the size it will be drawn. */
function fittedSize(value: string, region: EditRegion, family: string) {
  if (measure === undefined) measure = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measure) return region.size;
  const bounds = region.field === "footer" ? { x: region.x, y: region.y + 8, width: region.width, height: 60, size: region.size } : region;
  try {
    return fitText(measure, value || " ", bounds, minimums[region.field], weights[region.field], family).size;
  } catch {
    return minimums[region.field];
  }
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
}>(function CanvasStage({ slide, index, total, asset, loadMedia, previewAllowed, editable, canType, report, editing, highlight, status, onEditing, onChange }, ref) {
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
  const { regions, inPlace } = useMemo(() => {
    try {
      const plan = composition(drawnLayout as Slide["layout"], hasMedia);
      // The footer's place, or its absence, comes from the shared module once it says.
      return { regions: editRegions(plan, styled, footerTextBox(drawnLayout, hasMedia)), inPlace: hasFixedText(plan) };
    } catch {
      return { regions: [], inPlace: false };
    }
  }, [drawnLayout, hasMedia, styled]);
  const active = editable && editing ? regions.find((region) => region.field === editing) : undefined;
  // An undo can land on a slide whose layout has no such area; the editor then closes instead of lingering unseen.
  useEffect(() => { if (editing && !active) onEditing(null); }, [editing, active, onEditing]);
  // While a field is edited in place the canvas is drawn without it, in the layout the full slide uses.
  const drawKey = JSON.stringify(active ? { ...slide, [active.field]: "", layout: drawnLayout } : slide);
  const drawing = useMemo(() => JSON.parse(drawKey) as Slide, [drawKey]);
  const family = active?.field !== "footer" && slide.font === "serif" ? "Georgia, serif" : "Arial, sans-serif";
  const value = active ? (active.field === "footer" ? slide.footer ?? "Maple Studios" : slide[active.field]) : "";
  const size = active ? fittedSize(value, active, family) : 0;
  const editorStyle = active ? {
    ...regionStyle(active), fontSize: size * zoom, lineHeight: 1.25, fontFamily: family, fontWeight: weights[active.field],
    color: slide.textColor, caretColor: slide.textColor,
  } : undefined;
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
          <SlideCanvas slide={drawing} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} delay={active ? 0 : 90} priority={renderPriority.selected} className="rounded-md"
            label={`Slide ${index + 1}: ${slide.heading || "Untitled slide"}. ${slide.body}`} />
          {editable && regions.map((region) => region.field !== editing && (
            <button
              key={region.field}
              type="button"
              aria-label={`Edit the ${fieldName[region.field]} on the canvas`}
              title={`Click to edit the ${fieldName[region.field]}`}
              style={regionStyle(region)}
              onClick={() => onEditing(region.field)}
              className={cn(
                "absolute cursor-text rounded-sm outline-dashed outline-1 -outline-offset-1 transition-[outline-color] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
                highlight === region.field ? "outline-primary" : "outline-transparent hover:outline-primary/70",
              )}
            />
          ))}
          {active && active.field !== "footer" && (
            <textarea
              ref={focusEnd}
              aria-label={`Slide ${fieldName[active.field]}`}
              value={value}
              readOnly={!canType}
              maxLength={limits[active.field]}
              spellCheck
              style={editorStyle}
              onChange={(event) => onChange({ [active.field]: event.target.value }, active.field)}
              onBlur={() => onEditing(null)}
              className="absolute -translate-y-[0.125em] resize-none overflow-hidden border-0 bg-transparent p-0 outline-2 outline-offset-4 outline-primary"
            />
          )}
          {active && active.field === "footer" && (
            <input
              ref={focusEnd}
              type="text"
              aria-label="Slide footer"
              value={value}
              readOnly={!canType}
              maxLength={limits.footer}
              style={editorStyle}
              onChange={(event) => onChange({ footer: event.target.value }, "footer")}
              onBlur={() => onEditing(null)}
              className="absolute border-0 bg-transparent p-0 outline-2 outline-offset-2 outline-primary"
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="tabular-nums">Slide {index + 1} of {total}{slide.type === "video" ? " · Video poster" : ""} · {status}</span>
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
      {editable && !editing && <p className="hidden text-[11px] text-muted-foreground lg:block">{inPlace ? "Click the heading, body or footer on the slide to edit it in place." : "This layout places its copy to suit its length, so edit the heading and body in the inspector."}</p>}
    </section>
  );
});
