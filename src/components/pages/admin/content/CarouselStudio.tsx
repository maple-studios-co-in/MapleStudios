"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { ChevronLeft, ChevronRight, ChevronUp, GalleryHorizontal, RectangleVertical } from "lucide-react";
import * as layoutModule from "../../../../../shared/carousel-layout.mjs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { canAccess } from "@/lib/admin/permissions";
import { cn } from "@/lib/utils";
import { useAdmin } from "../AdminShell";
import { type Channel } from "./api";
import { deckStatus } from "./carousel-draft";
import { WorkspaceTools } from "./studio/WorkspaceTools";
import { ContextPanel } from "./studio/ContextPanel";
import { ExportPanel } from "./studio/ExportPanel";
import { Filmstrip, type DrawnInfo, type FilmstripHandle } from "./studio/Filmstrip";
import { GeneratePanel } from "./studio/GeneratePanel";
import { LayoutChooser } from "./studio/LayoutChooser";
import { NextStep } from "./studio/NextStep";
import { PromptBar } from "./studio/PromptBar";
import { SlideTools } from "./studio/SlideTools";
import { SlideCanvas } from "./studio/SlideCanvas";
import { StudioAlerts } from "./studio/StudioAlerts";
import { ThumbRow } from "./studio/ThumbRow";
import { TopBar, type EditorFrame } from "./studio/TopBar";
import type { EditField } from "./studio/canvas-geometry";
import { promotesSelection, scopeLabel, shortcutsBlocked, slideParts, stepOut, validSelection, type BarAction, type Selection } from "./studio/editor-shell";
import { footerUse } from "./studio/layout-module";
import { surface, useEditorTheme, useWide } from "./studio/editor-theme";
import { fitsLayout, reportFor } from "./studio/fit-checks";
import { commandAllowedFrom, commandCanChange, editorCommand, isTypingTarget, shortcuts } from "./studio/keyboard-map";
import { maxSlides, minSlides } from "./studio/slide-ops";
import { boxesImage, layoutOptions, styleViews, textOnImageLayouts } from "./studio/picker-data";
import { marketingProjectId, touchTargets, type Slide, type StudioProps } from "./studio/types";
import { useCarouselStudio } from "./studio/useCarouselStudio";
import { PlatformLogo } from "./PlatformLogo";
import CreativeFlow from "./CreativeFlow";

type Props = StudioProps & {
  /** The item around the editor: its title, its steps, its platform, and the way back. */
  frame: EditorFrame;
  /** Lets the item view ask the editor to handle Escape before it closes the item. Returns true when handled. */
  escapeRef?: MutableRefObject<(() => boolean) | null>;
  /** The item's design-tool handoff panel, shown inside the Export dialog. */
  handoffNode?: HTMLElement | null;
};
const nothing: Selection = { level: "carousel", part: null, sub: null };

/**
 * The carousel editor: one top row, a focused slide or a continuous strip edited in place,
 * a bar of actions floating under them, a row of thumbnails, and a panel that follows the selection.
 * It fills the window. State and rules live in `useCarouselStudio`; this arranges them.
 */
export default function CarouselStudio({ frame, escapeRef, handoffNode, ...props }: Props) {
  const s = useCarouselStudio(props);
  const { account } = useAdmin();
  const theme = useEditorTheme();
  const wide = useWide();
  const { studio, slides, slide, selected, jobs, dialog } = s;
  const root = useRef<HTMLElement>(null);
  const strip = useRef<FilmstripHandle>(null);
  // Where focus should follow the selected slide to after a shortcut: the part of the editor the key came from, or nowhere.
  const refocus = useRef<string | false>(false);
  const [picked, setSelection] = useState<Selection>({ level: "slide", part: null, sub: null });
  const [continuous, setContinuous] = useState(false);
  const [editing, setEditing] = useState<EditField | null>(null);
  const [highlight, setHighlight] = useState<EditField | null>(null);
  const [drawn, setDrawn] = useState<DrawnInfo | null>(null);
  const [help, setHelp] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [overview, setOverview] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const [sheet, setSheet] = useState(false);
  const styleList = useMemo(() => styleViews(s.styles), [s.styles]);
  const usedLayouts = useMemo(() => [
    ...slides.map((value) => value.layout), ...jobs.flatMap((job) => job.result?.map((value) => value.layout) ?? []), ...styleList.flatMap((style) => style.layouts),
  ].filter(Boolean).sort().join(","), [slides, jobs, styleList]);
  const layouts = useMemo(() => layoutOptions(layoutModule as unknown as Record<string, unknown>, usedLayouts.split(",")), [usedLayouts]);
  const layoutName = useCallback((id: string | undefined) => layouts.find((option) => option.id === (id ?? ""))?.name ?? id ?? "Classic", [layouts]);
  const report = useMemo(() => (slide ? reportFor(slide) : null), [slide]);
  // A text stays selected only while the slide's layout has it. A layout change, an undo or a used result
  // can take a part away; the panel then shows the slide, never a field the layout does not draw.
  const parts = useMemo(() => (slide && report
    ? slideParts(layouts.find((option) => option.id === (slide.layout ?? ""))?.slots, !!slide.layout, footerUse(report.drawnLayout ?? slide.layout, !!slide.assetId, s.index))
    : []), [slide, report, layouts, s.index]);
  const selection = useMemo(() => validSelection(picked, parts), [picked, parts]);
  useEffect(() => { if (selection !== picked) setSelection(selection); }, [selection, picked]);
  // The deck, for every drawing that may be a cover made of its other slides' pictures.
  const around = useMemo(() => ({ slides, assetFor: s.assetFor }), [slides, s.assetFor]);
  // The layout that would put a slide's text on its image: the first, of those its style favours and
  // then the rest, that its copy fits. Null when the slide has no image or already carries its text there.
  const textOnImage = useCallback((value: Slide) => {
    if (value.type !== "image" || !value.assetId || !boxesImage(layouts.find((option) => option.id === (value.layout ?? "")), true)) return null;
    const candidates = textOnImageLayouts(layouts);
    if (!candidates.length) return null;
    const fitting = candidates.find((id) => fitsLayout(value, id));
    if (fitting) return { id: fitting, fits: true as const };
    // The copy is too long for every such layout. Say so instead of offering a switch that would not show.
    const first = reportFor({ ...value, layout: candidates[0] } as Slide);
    return { id: candidates[0], fits: false as const, why: first.notes.find((note) => note.level !== "info")?.message ?? "The copy is too long for the layouts that put text on the image." };
  }, [layouts]);
  const boxed = useMemo(() => slides.filter((value) => !value.locked && textOnImage(value)?.fits).length, [slides, textOnImage]);
  const textOnImageAll = () => { s.setLayouts((value) => { const choice = textOnImage(value); return choice?.fits ? choice.id : null; }); };
  // Said only to someone who could otherwise expect it: why generating with AI is not offered here.
  const noAi = s.canGenerate || !s.canEditDeck ? ""
    : !canAccess(account, "generation", "run") ? "Generating with AI is not part of your role, so it is not offered here."
    : props.projectId !== marketingProjectId ? "Generating with AI is switched on for the Maple Studios Marketing project only for now."
    : "Generating with AI is not available for this item.";

  // The in-place editor closes only when editing is no longer possible at all. It stays open, and keeps
  // focus, while the studio saves, and follows an undo or redo to the slide it lands on.
  useEffect(() => { if (!s.mayEdit) setEditing(null); }, [s.mayEdit]);
  // A text is selected on one slide. When the selected slide changes under it (the arrow keys, an undo,
  // a thumbnail), the selection falls back to that slide rather than naming a text nobody picked there.
  const selectedFor = useRef(selected);
  useEffect(() => {
    if (selectedFor.current === selected) return;
    selectedFor.current = selected;
    setSelection((current) => (current.level === "element" ? { level: "slide", part: null, sub: null } : current));
    setEditing(null);
  }, [selected]);
  useEffect(() => {
    const zone = refocus.current;
    if (zone === false) return;
    refocus.current = false;
    focusCurrent(zone);
  }, [selected, slides]);
  // The selected slide has a control in the filmstrip and one in the thumbnail row. Focus goes to the one in
  // the part the key came from when that is on screen (the thumbnail row is hidden in a short window), else to the first that is.
  function focusCurrent(zone: string) {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Never pull focus out of a field someone is typing in.
    if (active && isTypingTarget({ tagName: active.tagName, type: active.getAttribute("type") ?? undefined, isContentEditable: active.isContentEditable, role: active.getAttribute("role") })) return;
    const targets = [...(root.current?.querySelectorAll<HTMLElement>('[data-rail-current="true"]') ?? [])].filter((node) => node.offsetParent !== null);
    (targets.find((node) => zone && node.closest(`[data-focus-zone="${zone}"]`)) ?? targets[0])?.focus({ preventScroll: true });
  }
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
  // Escape stops the typing, then steps back out of the selection one level at a time. With nothing selected it is the item view's.
  const escape = useCallback(() => {
    if (editing) { setEditing(null); root.current?.focus({ preventScroll: true }); return true; }
    const out = stepOut(selection);
    if (out) { setSelection(out); return true; }
    return false;
  }, [editing, selection]);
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
    if (shortcutsBlocked({ active: props.active, dialog: !!dialog, help, chooser, overview, preview: preview !== null, sheet, wide }) || event.defaultPrevented || !studio || !area || !target) return;
    const typing = isTypingTarget({ tagName: target.tagName, type: target.getAttribute("type") ?? undefined, isContentEditable: target.isContentEditable, role: target.getAttribute("role") });
    const command = editorCommand(event, { typing });
    if (!command || (command === "escape" && escapeRef)) return;
    if (!commandAllowedFrom(command, area.contains(target) ? "inside" : target.contains(area) ? "around" : "elsewhere")) return;
    if (command === "escape") { if (escape()) event.preventDefault(); return; }
    event.preventDefault();
    // With no slide shown as selected, a key that removes, copies or moves one first shows which slide it means.
    if (promotesSelection(command, selection.level)) { setSelection({ level: "slide", part: null, sub: null }); focusCurrent(target.closest<HTMLElement>("[data-focus-zone]")?.dataset.focusZone ?? ""); return; }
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
      case "zoom-in": strip.current?.zoomIn(); break;
      case "zoom-out": strip.current?.zoomOut(); break;
      case "zoom-fit": strip.current?.zoomFit(); break;
    }
    // Moving between slides with the keys is a choice of slide, so the panel follows it.
    if (changed && (command === "previous" || command === "next")) setSelection((current) => (current.level === "carousel" ? { level: "slide", part: null, sub: null } : current));
    // Focus follows the selected slide only after a command that did something, and never away from
    // a field being typed in. A command that changed nothing must not leave a focus move pending.
    refocus.current = changed && !typing && commandCanChange(command, { editable: s.editable, count: slides.length, index: s.index, canUndo: s.canUndo, canRedo: s.canRedo, maxSlides, minSlides })
      ? target.closest<HTMLElement>("[data-focus-zone]")?.dataset.focusZone ?? "" : false;
  };
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  // The sheet belongs to the narrow layout. When the window grows past it the sheet is gone, and it must not stay "open" unseen.
  useEffect(() => { if (wide) setSheet(false); }, [wide]);
  const look = surface(theme);
  if (!studio)
    return (
      <section style={look} className="flex h-full min-h-0 flex-col bg-background text-foreground">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
          <Button type="button" size="sm" variant="ghost" onClick={frame.onBack}><ChevronLeft aria-hidden="true" />{frame.backLabel ?? "Back to Content"}</Button>
          <p className="truncate text-[13px] font-medium">{frame.title}</p>
        </div>
        {s.error ? (
          <div className="space-y-4 p-6">
            <p role="alert" className="text-sm text-destructive">{s.error}</p>
            <Button variant="outline" onClick={s.reload}>Retry loading the carousel</Button>
          </div>
        ) : (
          <div role="status" aria-label="Loading the carousel editor" className="flex min-h-0 flex-1 gap-3 p-3">
            <Skeleton className="h-full flex-1" />
            <Skeleton className="h-full w-[310px] max-md:hidden" />
          </div>
        )}
      </section>
    );
  const deck = deckStatus(studio.deck.slides.length, s.dirty, s.unsavedDeck);
  // An untouched starter deck: say what can be done with it rather than leaving two blank slides to explain themselves.
  const starter = deck.starter && s.canEditDeck;
  const select = (next: Selection) => { setSelection(next); if (next.level !== "element") setEditing(null); };
  const pickSlide = (id: string) => {
    s.selectSlide(id);
    // Keep the same tool open for a run of edits across several slides.
    const sub = selection.level === "slide" && (selection.sub === "look" || selection.sub === "image") ? selection.sub : null;
    select({ level: "slide", part: null, sub });
  };
  const pickPart = (id: string, field: EditField) => { if (id !== selected) s.selectSlide(id); selectedFor.current = id; setSelection({ level: "element", part: field, sub: null }); setEditing(field); };
  const canEditInPlace = selection.level === "element" && !!selection.part && !!drawn && drawn.slideId === slide?.id && drawn.fields.includes(selection.part);
  const act = (action: BarAction) => {
    if (action === "generate") s.openGenerate("make");
    else if (action === "copy") s.openGenerate("part");
    // The selected slide's cost is checked on the way in, so one confirmation is all that is left.
    else if (action === "illustration") s.openGenerate("part", "image", selection.level === "carousel" ? "all" : "one");
    else if (action === "results") s.openGenerate("results");
    else if (action === "style") { select({ level: "carousel", part: null, sub: "style" }); if (!wide) setSheet(true); }
    else if (action === "layout") setChooser(true);
    else if (action === "duplicate") s.duplicate();
    else if (action === "edit" && selection.part) setEditing(selection.part);
  };
  const panel = slide && report && (
    <ContextPanel s={s} selection={selection} onSelection={select} slide={slide} report={report} layouts={layouts} styleList={styleList} drawn={drawn} canUpload={props.canUpload} uploadsEnabled={props.uploadsEnabled}
      textOnImage={textOnImage} boxed={boxed} onTextOnImageAll={textOnImageAll} fits={fitsLayout} deck={around} owner={account?.role === "owner"} onStage={frame.onStage}
      onChooseLayout={() => { setSheet(false); setChooser(true); }} onEditOnSlide={(field) => { setSheet(false); setEditing(field); }} onHighlight={setHighlight}
      onDone={wide ? undefined : () => setSheet(false)} className={wide ? "w-[288px] shrink-0 border-l lg:w-[316px] xl:w-[348px]" : "h-full"} />
  );
  return (
    <section ref={root} tabIndex={-1} aria-label="Carousel editor" style={look} className={cn("flex h-full min-h-0 min-w-0 flex-col bg-background text-foreground outline-none", touchTargets)}>
      <TopBar s={s} frame={frame} status={deck.label} theme={theme} onHelp={() => setHelp(true)} onPreview={() => setPreview(s.index)} />
      <div className="flex min-h-0 flex-1">
      <CreativeFlow narrow value="design" facts={Object.fromEntries(frame.stages.map((step) => [step.id, step.fact]))} disabled={frame.disabled} onChange={(step) => { if (step !== "design") frame.onStage(step); }} className="w-14 shrink-0 overflow-y-auto border-r bg-card p-1 sm:w-[4.5rem] sm:p-1.5" />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-3 py-1 text-xs">
        <button type="button" disabled={frame.disabled} onClick={frame.onPlan} className="min-w-0 text-left text-[11px] font-medium underline-offset-4 hover:underline sm:text-xs" title={frame.planLabel}>
          {frame.platform && <><PlatformLogo channel={frame.platform.value as Channel} /> · </>}{frame.planLabel}
        </button>
        {s.canApply && studio.capabilities.export && props.canUpload && props.uploadsEnabled && slide ?
          <Button size="sm" type="button" disabled={!!s.busy || !!s.pending || frame.disabled} onClick={()=>{
            if (s.attachedAssets && s.channel!==frame.platform?.value) {
              s.setDialog("export");
              return;
            }
            if (frame.platform) s.setChannel(frame.platform.value as Channel);
            s.setAttachConfirm(true);
            s.setDialog("review");
          }}>Prepare for review</Button> :
          <Button size="sm" type="button" variant="outline" disabled={frame.disabled} onClick={frame.onReview}>Open review</Button>}
      </div>
      {/* Stays mounted behind a dialog, so focus returns to the button here that opened it. */}
      <div className="shrink-0 space-y-2 px-3 py-2 empty:hidden max-md:max-h-[38dvh] max-md:overflow-y-auto">
        {!dialog && <StudioAlerts s={s} show="others" />}
        {frame?.change && <section aria-label="Changes asked for" className="rounded-xl border border-primary/40 bg-accent/60 px-3 py-2 text-sm"><span className="font-medium">{frame.change.by} asked for changes.</span> <span className="wrap-anywhere whitespace-pre-wrap">{frame.change.reason}</span></section>}
        <NextStep s={s} starter={starter} boxed={boxed} noAi={noAi}
          onWrite={() => { const first = slides[0]; if (first) pickPart(first.id, "heading"); }} onTextOnImage={textOnImageAll} />
      </div>
      {slide && report ? (
        <div className="flex min-h-0 flex-1">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row-reverse">
            {/* A passing notice floats over the canvas, so it never changes the canvas's height and with it the size of every slide. */}
            {!dialog && <div className="pointer-events-none absolute inset-x-3 top-11 z-30 flex justify-center [&>*]:pointer-events-auto [&>*]:max-w-xl"><StudioAlerts s={s} show="notice" /></div>}
            <Filmstrip ref={strip} slides={slides} selected={slide.id} deck={around} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} layoutName={layoutName}
              editable={s.mayEdit} canType={s.editable} canEditDeck={s.canEditDeck} picked={selection.level !== "carousel"} part={selection.level === "element" ? selection.part ?? null : null} editing={editing} highlight={highlight} single={!wide || !continuous}
              viewControl={wide && (
                <div role="group" aria-label="Canvas view" className="flex shrink-0 items-center gap-0.5 rounded-xl border bg-background p-1 shadow-xs">
                  {([["Focus", RectangleVertical, false], ["Strip", GalleryHorizontal, true]] as const).map(([label, Icon, stripView]) => (
                    <button key={label} type="button" aria-pressed={continuous === stripView} onClick={() => setContinuous(stripView)}
                      title={stripView ? "See the continuous strip" : "Focus on the current slide"}
                      className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-secondary aria-pressed:text-foreground">
                      <Icon className="size-3.5" aria-hidden="true" />{label}
                    </button>
                  ))}
                </div>
              )}
              bar={<PromptBar s={s} selection={selection} onSelection={select} canEditInPlace={canEditInPlace} onAction={act} />}
              onSelect={pickSlide} onPart={pickPart} onNothing={() => select(nothing)} onEditing={setEditing} onChange={s.change} onDrawn={setDrawn}
              onDuplicate={(id) => { s.duplicate(id); }} onRemove={(id) => { s.remove(id); }} onAddAfter={(id) => { s.add(id); }} onMove={(id, offset) => { s.reorder(offset, id); }}
              onProtect={(id, locked) => { s.changeSlide(id, { locked }); }} onLayout={(id) => { pickSlide(id); setChooser(true); }} onOverview={() => setOverview(true)} />
            <ThumbRow slides={slides} selected={slide.id} deck={around} editable={s.editable} canEditDeck={s.canEditDeck} previewAllowed={studio.capabilities.export} loadMedia={s.loadMedia}
              onSelect={pickSlide} onAdd={() => { s.add(); }} onDrop={s.moveTo} />
            {!wide && (s.canEditDeck && selection.level !== "carousel" ? (
              <SlideTools number={s.index + 1} video={slide.type === "video"} selection={selection} editable={s.mayEdit}
                onSelect={(next) => { select(next.sub === null && selection.level === "element" ? selection : next); setSheet(true); }} onLayout={() => setChooser(true)} />
            ) : (
              <button type="button" onClick={() => setSheet(true)} className="flex h-12 shrink-0 items-center justify-between gap-3 border-t bg-card px-4 text-left text-[13px] outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-select)]">
                <span className="min-w-0"><span className="block truncate font-medium">{scopeLabel(selection, s.index + 1)}</span><span className="block truncate text-xs text-muted-foreground">{s.canEditDeck ? "Style, colours, footer and pictures" : "View details"}</span></span>
                <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            ))}
          </div>
          {wide && panel}
        </div>
      ) : (
        <div className="m-4 rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No carousel has been created for this item.</div>
      )}
      </div>
      </div>
      {!wide && (
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetContent side="bottom" showCloseButton={false} overlayClassName="bg-black/80" style={look} onCloseAutoFocus={restoreFocus} className={cn("maple-workspace maple-studio h-[clamp(min(20rem,85dvh),51dvh,85dvh)] gap-0 rounded-t-2xl border-t bg-background p-0 text-foreground", touchTargets)}>
            {/* Show the whole current slide while the sheet covers the filmstrip. Keep taps outside the sheet available for dismissal. */}
            {slide && (
              <div className="pointer-events-none absolute inset-x-0 bottom-full flex h-[calc(100dvh-100%)] items-center justify-center bg-[var(--studio-stage)] py-3">
                <div className="aspect-[4/5] h-full max-w-[92vw]">
                  <SlideCanvas slide={slide} index={s.index} total={slides.length} asset={s.assetFor(slide)} loadMedia={s.loadMedia}
                    previewAllowed={studio.capabilities.export} deck={around} size="mid" delay={100} label={`Preview of slide ${s.index + 1}`} />
                </div>
              </div>
            )}
            <SheetTitle className="sr-only">{scopeLabel(selection, s.index + 1)}</SheetTitle>
            <SheetDescription className="sr-only">What you can change for the selection. Choose Done or press Escape to close the panel.</SheetDescription>
            <div className="min-h-0 flex-1">{panel}</div>
          </SheetContent>
        </Sheet>
      )}
      <WorkspaceTools s={s} inspect={pickSlide} onCloseAutoFocus={restoreFocus}/>
      <GeneratePanel s={s} styleList={styleList} layouts={layouts} onCloseAutoFocus={restoreFocus} />
      <ExportPanel onReview={frame.onReview} s={s} canUpload={props.canUpload} uploadsEnabled={props.uploadsEnabled} handoff={handoffNode} onCloseAutoFocus={restoreFocus} />
      {slide && (
        <LayoutChooser open={chooser} onOpenChange={setChooser} slide={slide} index={s.index} total={slides.length} options={layouts} asset={s.assetFor(slide)} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={around}
          disabled={!s.mayEdit} fits={fitsLayout} accountId={account?.id} onChoose={(id) => s.change({ layers:undefined, layout: (id || undefined) as Slide["layout"] })} onCloseAutoFocus={restoreFocus} />
      )}
      <Dialog open={overview} onOpenChange={setOverview}>
        <DialogContent style={look} onCloseAutoFocus={restoreFocus} className={cn("maple-workspace maple-studio flex max-h-[92dvh] flex-col gap-0 bg-background p-0 text-foreground sm:max-w-4xl", touchTargets)}>
          <DialogHeader className="border-b p-4 pr-12 text-left">
            <DialogTitle className="text-base">All {slides.length} slides</DialogTitle>
            <DialogDescription>Choose a slide to go to it.{s.canEditDeck ? " Drag one to change the order." : ""}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <ThumbRow variant="grid" slides={slides} selected={selected} deck={around} editable={s.editable} canEditDeck={s.canEditDeck} previewAllowed={studio.capabilities.export} loadMedia={s.loadMedia}
              onSelect={(id) => { pickSlide(id); setOverview(false); }} onDrop={s.moveTo} />
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={preview !== null} onOpenChange={(open) => setPreview(open ? s.index : null)}>
        <DialogContent style={look} onCloseAutoFocus={restoreFocus} className={cn("maple-workspace maple-studio flex max-h-[96dvh] flex-col items-center gap-3 bg-background p-4 text-foreground sm:max-w-xl", touchTargets)}
          onKeyDown={(event) => { if (event.key === "ArrowRight") setPreview((n) => Math.min(slides.length - 1, (n ?? 0) + 1)); else if (event.key === "ArrowLeft") setPreview((n) => Math.max(0, (n ?? 0) - 1)); }}>
          <DialogHeader className="w-full pr-8 text-left">
            <DialogTitle className="text-base">Preview</DialogTitle>
            <DialogDescription>The slides one at a time, as they will be swiped. This draws your current edits, saved or not.</DialogDescription>
          </DialogHeader>
          {preview !== null && slides[preview] && (
            <>
              <div className="w-[min(100%,calc((96dvh-13rem)*0.8))] overflow-hidden rounded-lg border">
                <SlideCanvas slide={slides[preview]} index={preview} total={slides.length} asset={s.assetFor(slides[preview])} loadMedia={s.loadMedia} previewAllowed={studio.capabilities.export} deck={around} />
              </div>
              <div className="flex items-center gap-3">
                <Button type="button" size="icon-sm" variant="outline" aria-label="Previous slide" disabled={preview <= 0} onClick={() => setPreview(preview - 1)}><ChevronLeft aria-hidden="true" /></Button>
                <p className="w-16 text-center text-sm tabular-nums" aria-live="polite">{preview + 1} of {slides.length}</p>
                <Button type="button" size="icon-sm" variant="outline" aria-label="Next slide" disabled={preview >= slides.length - 1} onClick={() => setPreview(preview + 1)}><ChevronRight aria-hidden="true" /></Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent style={look} className={cn("maple-workspace maple-studio bg-background text-foreground sm:max-w-md", touchTargets)} onCloseAutoFocus={restoreFocus}>
          <DialogHeader className="text-left">
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>Shortcuts work while the editor has focus. Plain keys are ignored while you type.</DialogDescription>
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
