"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { Download, Keyboard, Layers, ListChecks, Maximize2, Minimize2, Redo2, RefreshCw, Save, Sparkles, Undo2 } from "lucide-react";
import * as layoutModule from "../../../../../shared/carousel-layout.mjs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { canAccess } from "@/lib/admin/permissions";
import { cn } from "@/lib/utils";
import { useAdmin } from "../AdminShell";
import { deckStatus } from "./carousel-draft";
import { CanvasStage, type CanvasStageHandle } from "./studio/CanvasStage";
import { ExportPanel } from "./studio/ExportPanel";
import { GeneratePanel } from "./studio/GeneratePanel";
import { Inspector } from "./studio/Inspector";
import { NextStep } from "./studio/NextStep";
import { SlideRail } from "./studio/SlideRail";
import { StudioAlerts } from "./studio/StudioAlerts";
import type { EditField } from "./studio/canvas-geometry";
import { fitFeedback } from "./studio/fit-feedback";
import { commandAllowedFrom, commandCanChange, editorCommand, isTypingTarget, shortcuts } from "./studio/keyboard-map";
import { maxSlides, minSlides } from "./studio/slide-ops";
import { boxesImage, layoutOptions, styleViews, textOnImageLayouts } from "./studio/picker-data";
import { marketingProjectId, touchTargets, type Slide, type StudioProps } from "./studio/types";
import { useCarouselStudio } from "./studio/useCarouselStudio";

type Props = StudioProps & {
  /** The item view owns full screen, because it is the sheet around the studio that grows. */
  fullScreen?: boolean;
  onFullScreen?: (value: boolean) => void;
  /** Lets the item view ask the studio to handle Escape before it closes the item. Returns true when handled. */
  escapeRef?: MutableRefObject<(() => boolean) | null>;
  /** The item's design-tool handoff panel, shown inside the Export dialog. */
  handoffNode?: HTMLElement | null;
  /** Opens the item's Review step. */
  onReview?: () => void;
  /** Shown at the start of the studio's header in the item drawer, in place of the title: the designer / uploads switch. */
  lead?: ReactNode;
};
/** A label that shows on hover and on keyboard focus, for a button that is only an icon. */
function Tip({ label, children }: { label: string; children: ReactNode }) {
  return <TooltipProvider delayDuration={200}><Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent className="maple-studio">{label}</TooltipContent></Tooltip></TooltipProvider>;
}
const fitChecks = {
  checkCarouselFit: layoutModule.checkCarouselFit, contrastRatio: layoutModule.contrastRatio,
  // The closing keyword's pill, as the shared module's geometry marks it.
  oneLineHeading: (layout: string | undefined) => { try { return !!(layoutModule.layoutGeometry(layout as never, true) as { pill?: unknown }).pill; } catch { return false; } },
};

/**
 * The carousel workspace: a slide rail, a canvas that is edited in place and an inspector, with
 * generation and export launched from the toolbar. State and rules live in `useCarouselStudio`.
 */
export default function CarouselStudio({ fullScreen = false, onFullScreen, escapeRef, handoffNode, onReview, lead, ...props }: Props) {
  const s = useCarouselStudio(props);
  const { account } = useAdmin();
  const { studio, slides, slide, selected, jobs, busy, pending, dialog } = s;
  const root = useRef<HTMLElement>(null);
  const stage = useRef<CanvasStageHandle>(null);
  const refocus = useRef(false);
  const [editing, setEditing] = useState<EditField | null>(null);
  const [highlight, setHighlight] = useState<EditField | null>(null);
  const [help, setHelp] = useState(false);
  const styleList = useMemo(() => styleViews(s.styles), [s.styles]);
  const usedLayouts = useMemo(() => [
    ...slides.map((value) => value.layout), ...jobs.flatMap((job) => job.result?.map((value) => value.layout) ?? []), ...styleList.flatMap((style) => style.layouts),
  ].filter(Boolean).sort().join(","), [slides, jobs, styleList]);
  const layouts = useMemo(() => layoutOptions(layoutModule as unknown as Record<string, unknown>, usedLayouts.split(",")), [usedLayouts]);
  const report = useMemo(() => (slide ? fitFeedback(slide, fitChecks) : null), [slide]);
  // The deck, for every drawing that may be a cover made of its other slides' pictures.
  const around = useMemo(() => ({ slides, assetFor: s.assetFor }), [slides, s.assetFor]);
  // The layout that would put a slide's text on its image: the first, of those its style favours and
  // then the rest, that its copy fits. Null when the slide has no image or already carries its text there.
  const textOnImage = useCallback((value: Slide) => {
    if (value.type !== "image" || !value.assetId || !boxesImage(layouts.find((option) => option.id === (value.layout ?? "")), true)) return null;
    const candidates = textOnImageLayouts(layouts);
    if (!candidates.length) return null;
    const check = (id: string) => fitFeedback({ ...value, layout: id } as Slide, fitChecks);
    const fitting = candidates.find((id) => { const fit = check(id); return fit.ok && !fit.moved; });
    if (fitting) return { id: fitting, fits: true as const };
    // The copy is too long for every such layout. Say so instead of offering a switch that would not show.
    const first = check(candidates[0]);
    return { id: candidates[0], fits: false as const, why: first.notes.find((note) => note.level !== "info")?.message ?? "The copy is too long for the layouts that put text on the image." };
  }, [layouts]);
  const boxed = useMemo(() => slides.filter((value) => !value.locked && textOnImage(value)?.fits).length, [slides, textOnImage]);
  // Said only to someone who could otherwise expect it: why generating with AI is not offered here.
  const noAi = s.canGenerate || !s.canEditDeck ? ""
    : !canAccess(account, "generation", "run") ? "Generating with AI is not part of your role, so it is not offered here."
    : props.projectId !== marketingProjectId ? "Generating with AI is switched on for the Maple Studios Marketing project only for now."
    : "Generating with AI is not available for this item.";

  // The in-place editor closes only when editing is no longer possible at all. It stays open, and keeps
  // focus, while the studio saves, and follows an undo or redo to the slide it lands on.
  useEffect(() => { if (!s.mayEdit) setEditing(null); }, [s.mayEdit]);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Never pull focus out of a field someone is typing in.
    if (active && isTypingTarget({ tagName: active.tagName, type: active.getAttribute("type") ?? undefined, isContentEditable: active.isContentEditable, role: active.getAttribute("role") })) return;
    root.current?.querySelector<HTMLElement>('[data-rail-current="true"]')?.focus({ preventScroll: true });
  }, [selected, slides]);
  // Remembers the last control used in the workspace, so focus returns to it when a dialog closes.
  const lastFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const area = root.current;
    if (!area) return;
    const remember = (event: FocusEvent) => { if (event.target instanceof HTMLElement && event.target !== area) lastFocus.current = event.target; };
    area.addEventListener("focusin", remember);
    return () => area.removeEventListener("focusin", remember);
  }, [studio]);
  const restoreFocus = useCallback((event: Event) => {
    event.preventDefault();
    const target = lastFocus.current;
    const usable = target && target.isConnected && root.current?.contains(target) && !target.matches(":disabled");
    (usable ? target : root.current)?.focus({ preventScroll: true });
  }, []);
  const escape = useCallback(() => {
    if (editing) { setEditing(null); root.current?.focus({ preventScroll: true }); return true; }
    if (fullScreen) { onFullScreen?.(false); return true; }
    return false;
  }, [editing, fullScreen, onFullScreen]);
  useEffect(() => {
    if (!escapeRef) return;
    escapeRef.current = escape;
    return () => { if (escapeRef.current === escape) escapeRef.current = null; };
  }, [escapeRef, escape]);

  // Shortcuts are heard on the document, so Cmd/Ctrl shortcuts keep working when focus falls back to a
  // container around the studio (for example after the focused thumbnail is removed by undo or delete).
  const keys = useRef<(event: globalThis.KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const area = root.current;
    if (!props.active || dialog || help || event.defaultPrevented || !studio || !area || !target) return;
    const typing = isTypingTarget({ tagName: target.tagName, type: target.getAttribute("type") ?? undefined, isContentEditable: target.isContentEditable, role: target.getAttribute("role") });
    const command = editorCommand(event, { typing });
    if (!command || (command === "escape" && escapeRef)) return;
    if (!commandAllowedFrom(command, area.contains(target) ? "inside" : target.contains(area) ? "around" : "elsewhere")) return;
    if (command === "escape") { if (escape()) event.preventDefault(); return; }
    event.preventDefault();
    let changed = false;
    switch (command) {
      case "undo": changed = s.undoEdit(); break;
      case "redo": changed = s.redoEdit(); break;
      case "save": s.save(); break;
      case "duplicate": changed = s.duplicate(); break;
      case "delete": changed = s.remove(); break;
      case "previous": changed = s.step(-1); break;
      case "next": changed = s.step(1); break;
      case "move-earlier": changed = s.reorder(-1); break;
      case "move-later": changed = s.reorder(1); break;
      case "zoom-in": stage.current?.zoomIn(); break;
      case "zoom-out": stage.current?.zoomOut(); break;
      case "zoom-fit": stage.current?.zoomFit(); break;
    }
    // Focus follows the selected slide only after a command that did something, and never away from
    // a field being typed in. A command that changed nothing must not leave a focus move pending.
    refocus.current = changed && !typing && commandCanChange(command, { editable: s.editable, count: slides.length, index: s.index, canUndo: s.canUndo, canRedo: s.canRedo, maxSlides, minSlides });
  };
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  if (!studio)
    return (
      <div className="space-y-4">
        {s.error ? (
          <>
            <p role="alert" className="text-sm text-destructive">{s.error}</p>
            <Button variant="outline" onClick={s.reload}>Retry loading studio</Button>
          </>
        ) : (
          <div role="status" aria-label="Loading carousel studio" className="grid gap-3 lg:grid-cols-[136px_minmax(0,1fr)_340px]">
            <Skeleton className="h-24 lg:h-[520px]" />
            <Skeleton className="h-[420px] lg:h-[520px]" />
            <Skeleton className="h-48 lg:h-[520px]" />
          </div>
        )}
      </div>
    );
  const deck = deckStatus(studio.deck.slides.length, s.dirty, s.unsavedDeck);
  const status = deck.label;
  // An untouched starter deck: say what can be done with it rather than leaving two blank slides to explain themselves.
  const starter = deck.starter && s.canEditDeck;
  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label="Carousel studio"
      className={cn("flex min-w-0 flex-col gap-3 outline-none", fullScreen ? "lg:h-full lg:min-h-0" : "lg:h-[max(600px,calc(100dvh-10.25rem))]")}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {lead && !fullScreen ? (
          // In the item drawer the header starts with the designer / uploads switch, and the title is kept for assistive technology.
          <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="sr-only">Carousel studio</h3>
            {lead}
            {!s.canEditDeck && <Badge variant="outline" title="Your role can view this carousel.">View only</Badge>}
            <p className="text-xs tabular-nums text-muted-foreground">{slides.length} slides · Revision {studio.deck.revision} · <span className={cn(s.dirty && "font-medium text-amber-700")}>{status}</span></p>
          </div>
        ) : (
          <div className="mr-auto min-w-0">
            <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <Layers className="size-4 shrink-0 text-primary" aria-hidden="true" />Carousel studio
              {!s.canEditDeck && <Badge variant="outline" title="Your role can view this carousel.">View only</Badge>}
            </h3>
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">1080 × 1350 · {slides.length} slides · Revision {studio.deck.revision} · <span className={cn(s.dirty && "font-medium text-amber-700")}>{status}</span></p>
          </div>
        )}
        {s.canEditDeck && (
          <div className="flex items-center gap-0.5" role="group" aria-label="History">
            <Tip label="Undo (Cmd/Ctrl + Z)"><Button type="button" size="icon-sm" variant="ghost" aria-label="Undo" disabled={!s.canUndo} onClick={s.undoEdit}><Undo2 aria-hidden="true" /></Button></Tip>
            <Tip label="Redo (Shift + Cmd/Ctrl + Z)"><Button type="button" size="icon-sm" variant="ghost" aria-label="Redo" disabled={!s.canRedo} onClick={s.redoEdit}><Redo2 aria-hidden="true" /></Button></Tip>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {s.canGenerate && <Button type="button" size="sm" variant="outline" onClick={() => s.openGenerate()}><Sparkles className="size-4" aria-hidden="true" />Generate with AI</Button>}
          <Button type="button" size="sm" variant="outline" onClick={() => s.openGenerate("results")}>
            <ListChecks className="size-4" aria-hidden="true" />Results
            {(s.hasRunningJob || s.hasReadyJob) && <Badge variant="secondary" className="ml-0.5">{s.hasRunningJob ? "Running" : "Ready"}</Badge>}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => s.setDialog("export")}><Download className="size-4" aria-hidden="true" />Export</Button>
        </div>
        <div className="flex items-center gap-1.5">
          <Tip label="Reload the saved deck"><Button type="button" size="icon-sm" variant="ghost" aria-label="Reload the saved deck" disabled={!!busy || !!pending} onClick={s.reload}><RefreshCw aria-hidden="true" /></Button></Tip>
          <Tip label="Keyboard shortcuts"><Button type="button" size="icon-sm" variant="ghost" className="hidden lg:inline-flex" aria-label="Keyboard shortcuts" onClick={() => setHelp(true)}><Keyboard aria-hidden="true" /></Button></Tip>
          {/* Named in words where there is room, because it is the one that changes the whole view. */}
          {onFullScreen && <Tip label={fullScreen ? "Back to the item view (Esc)" : "Hide the item's steps and give the studio the whole window"}><Button type="button" size="sm" variant="outline" aria-label={fullScreen ? "Leave full screen" : "Open the studio full screen"} aria-pressed={fullScreen} onClick={() => onFullScreen(!fullScreen)}>{fullScreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}<span className="max-sm:hidden">{fullScreen ? "Exit full screen" : "Full screen"}</span></Button></Tip>}
          {s.canEditDeck && (
            <Button type="button" size="sm" disabled={!s.canSave} title="Save (Cmd/Ctrl + S)" onClick={s.save}>
              <Save className="size-4" aria-hidden="true" />{busy === "save" ? "Saving…" : "Save carousel"}
            </Button>
          )}
        </div>
      </header>
      {!dialog && <StudioAlerts s={s} />}
      {/* Stays mounted behind a dialog, so focus returns to the button here that opened it. */}
      <NextStep s={s} starter={starter} boxed={boxed} noAi={noAi} onReview={onReview}
        onWrite={() => setEditing("heading")} onTextOnImage={() => { s.setLayouts((value) => { const choice = textOnImage(value); return choice?.fits ? choice.id : null; }); }} />
      {slide && report ? (
        <div className="grid min-h-0 min-w-0 flex-1 gap-3 lg:grid-cols-[136px_minmax(0,1fr)_340px]">
          <SlideRail
            slides={slides} selected={slide.id} editable={s.editable} canEditDeck={s.canEditDeck} previewAllowed={studio.capabilities.export}
            assetFor={s.assetFor} loadMedia={s.loadMedia} onSelect={s.selectSlide} onAdd={s.add} onDuplicate={s.duplicate} onRemove={s.remove} onMove={s.reorder} onDrop={s.moveTo}
          />
          <CanvasStage
            ref={stage} slide={slide} index={s.index} total={slides.length} asset={s.assetFor(slide)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={around}
            editable={s.mayEdit} canType={s.editable} report={report} editing={editing} highlight={highlight} status={status} onEditing={setEditing} onChange={s.change}
          />
          <Inspector s={s} slide={slide} report={report} layouts={layouts} styleList={styleList} canUpload={props.canUpload} uploadsEnabled={props.uploadsEnabled} onHighlight={setHighlight} textOnImage={textOnImage} deck={around}
            fits={(value, layout) => { const fit = fitFeedback({ ...value, layout } as Slide, fitChecks); return fit.ok && !fit.moved; }} />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No carousel has been created for this item.</div>
      )}
      <GeneratePanel s={s} styleList={styleList} layouts={layouts} onCloseAutoFocus={restoreFocus} />
      <ExportPanel s={s} canUpload={props.canUpload} uploadsEnabled={props.uploadsEnabled} handoff={handoffNode} onCloseAutoFocus={restoreFocus} />
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className={cn("maple-studio sm:max-w-md", touchTargets)} onCloseAutoFocus={restoreFocus}>
          <DialogHeader className="text-left">
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>Shortcuts work while the studio has focus. Plain keys are ignored while you type.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {shortcuts.map((entry) => (
              <div key={entry.keys} className="contents">
                <dt><kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-xs">{entry.keys}</kbd></dt>
                <dd className="text-muted-foreground">{entry.action}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </section>
  );
}
