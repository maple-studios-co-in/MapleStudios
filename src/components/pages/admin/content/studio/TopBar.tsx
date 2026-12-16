"use client";

import { useRef } from "react";
import { Palette, ScanLine, ArrowLeft, Check, ChevronDown, Download, History, Keyboard, Moon, Play, Redo2, RefreshCw, Save, Send, Sparkles, Sun, Undo2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { primaryAction } from "./editor-shell";
import { setEditorTheme, warnText, type EditorTheme } from "./editor-theme";
import { Menu, MenuChoice, MenuItem, MenuLabel, MenuSeparator } from "./Menu";
import type { StudioController } from "./useCarouselStudio";

/** What the item view tells the editor about the item around it, so the top bar can lead everywhere the item's own tabs did. */
export type EditorFrame = {
  title: string;
  /** The item's steps, in order, each with what the item view says about it ("Needs approval", "3 attached assets"). The editor is the Design step. */
  stages: readonly { id: string; label: string; fact?: string }[];
  /** True while the item is busy or out of date: its steps and platform cannot be changed then, and the controls say so by being greyed. */
  disabled?: boolean;
  onStage: (id: string) => void;
  onActivity: () => void;
  /** Leaves the designer for the item's "upload finished assets" view of the Design step. */
  onUploads?: () => void;
  /** The platform the item is being worked on for. Slides are 1080 × 1350 on every one of them. */
  platform?: { value: string; options: { value: string; label: string }[]; onChange: (value: string) => void };
  /** Closes the item, asking first where there is unsaved work. */
  onBack: () => void;
  backLabel?: string;
  onReview?: () => void;
};

const icon = "flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:pointer-events-none disabled:opacity-35 max-sm:size-10 [&_svg]:size-4";
const quiet = "flex h-9 shrink-0 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-[13px] font-medium outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4";

/**
 * The editor's one top row: the way back and the item's title (a menu that leads to every other step),
 * the saved state, the steps, then undo and redo, preview, platform and the one primary button.
 */
export function TopBar({ s, frame, status, theme, onHelp, onPreview }: {
  s: StudioController;
  frame: EditorFrame;
  /** The deck's state in words: Saved, Unsaved changes, or starter slides. */
  status: string;
  theme: EditorTheme;
  onHelp: () => void;
  onPreview: () => void;
}) {
  const { studio, busy, pending } = s;
  const saving = busy === "save";
  const primary = primaryAction({ canEditDeck: s.canEditDeck, unsaved: s.unsavedDeck, saving });
  // The one button is Save or Export by the deck's state, and that can change while the pointer is on its way
  // (a save or an upload finishes). A click in the moment after it changes is ignored, so it never lands on the other action.
  const changedAt = useRef(0);
  const shown = useRef(primary);
  if (shown.current !== primary) { shown.current = primary; changedAt.current = Date.now(); }
  const settled = () => Date.now() - changedAt.current >= 600;
  const mayExport = !!studio?.capabilities.export;
  const platform = frame.platform?.options.find((option) => option.value === frame.platform?.value)?.label;
  // The deck's own words are long for a top bar when nothing is saved yet.
  const state = !s.canEditDeck ? "View only" : saving ? "Saving…" : status.startsWith("Starter") ? "Nothing saved yet" : status;
  // Both sides ask for the same room, so the steps sit in the middle while there is room; when there is not, the right side keeps its width and the title gives way.
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b bg-background px-1 sm:h-16 sm:gap-3 sm:px-4">
      <div className="flex min-w-0 flex-1 basis-0 items-center gap-1">
        <button type="button" className={icon} aria-label={frame.backLabel ?? "Back to Content"} title={frame.backLabel ?? "Back to Content"} onClick={frame.onBack}><ArrowLeft aria-hidden="true" /></button>
        <span className="shrink-0 text-[13px] text-muted-foreground max-[1370px]:hidden">Content <span aria-hidden="true" className="px-1">/</span></span>
        <Menu label="This item" trigger={
          <button type="button" aria-label={`${frame.title}. Steps and more`} className="flex h-9 min-w-0 items-center gap-1 rounded-lg px-1.5 text-sm font-semibold outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:h-10">
            <span className="truncate">{frame.title}</span><ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        }>
          <MenuLabel>Steps of this item</MenuLabel>
          {frame.stages.map((stage) => <MenuChoice key={stage.id} chosen={stage.id === "design"} disabled={frame.disabled && stage.id !== "design"} hint={stage.fact} onSelect={() => { if (stage.id !== "design") frame.onStage(stage.id); }}>{stage.label}</MenuChoice>)}
          <MenuItem disabled={frame.disabled} onSelect={frame.onActivity}><History aria-hidden="true" />Activity and history</MenuItem>
          {frame.onUploads && <MenuItem disabled={frame.disabled} onSelect={frame.onUploads}><Upload aria-hidden="true" />Upload finished assets instead</MenuItem>}
          {frame.platform && frame.platform.options.length > 1 && (
            <>
              <MenuSeparator />
              <MenuLabel>Platform · slides are 4:5 on each</MenuLabel>
              {frame.platform.options.map((option) => <MenuChoice key={option.value} chosen={option.value === frame.platform!.value} disabled={frame.disabled && option.value !== frame.platform!.value} onSelect={() => { if (option.value !== frame.platform!.value) frame.platform!.onChange(option.value); }}>{option.label}</MenuChoice>)}
            </>
          )}
          <MenuSeparator />
          {s.canGenerate && <MenuItem onSelect={() => s.openGenerate()}><Sparkles aria-hidden="true" />Generate with AI</MenuItem>}
          {s.editable && s.studio?.capabilities.export && <MenuItem onSelect={()=>s.setDialog("direction")}><Palette aria-hidden/>Art direction</MenuItem>}
          <MenuItem onSelect={()=>s.setDialog("checks")}><ScanLine aria-hidden/>Creative review</MenuItem>
          <MenuItem onSelect={onPreview}><Play aria-hidden="true" />Preview the slides</MenuItem>
          {frame.onReview && <MenuItem disabled={frame.disabled} onSelect={frame.onReview}><Send aria-hidden="true" />Open review</MenuItem>}
          <MenuItem disabled={!!busy || !!pending} onSelect={s.reload}><RefreshCw aria-hidden="true" />Reload the saved deck</MenuItem>
          <MenuItem onSelect={onHelp}><Keyboard aria-hidden="true" />Keyboard shortcuts</MenuItem>
        </Menu>
        <p role="status" title={studio ? `1080 × 1350 · ${s.slides.length} slides · Revision ${studio.deck.revision}` : undefined}
          className={cn("flex shrink-0 items-center gap-1 text-xs", s.dirty && !saving ? warnText : "text-muted-foreground")}>
          {state === "Saved" ? <Check className="size-3.5" aria-hidden="true" /> : s.dirty && !saving ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
          <span className={cn(state !== "View only" && "max-sm:sr-only")}>{state}</span>
        </p>
      </div>

      <nav aria-label="Steps of this item" className="shrink-0 max-md:hidden">
        <ol className="flex items-center gap-1 max-xl:hidden">
          {frame.stages.map((stage) => (
            <li key={stage.id}>
              <button type="button" aria-current={stage.id === "design" ? "step" : undefined} disabled={frame.disabled && stage.id !== "design"} title={stage.fact ? `${stage.label}: ${stage.fact}` : undefined} onClick={() => { if (stage.id !== "design") frame.onStage(stage.id); }}
                className={cn("h-9 rounded-lg px-3 text-[13px] font-medium outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-45", stage.id === "design" ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                {stage.label}
              </button>
            </li>
          ))}
        </ol>
        <div className="xl:hidden">
          <Menu align="center" label="Steps of this item" trigger={<button type="button" className={quiet} aria-label="Step: Design. Open another step">Design<ChevronDown className="text-muted-foreground" aria-hidden="true" /></button>}>
            {frame.stages.map((stage) => <MenuChoice key={stage.id} chosen={stage.id === "design"} disabled={frame.disabled && stage.id !== "design"} hint={stage.fact} onSelect={() => { if (stage.id !== "design") frame.onStage(stage.id); }}>{stage.label}</MenuChoice>)}
          </Menu>
        </div>
      </nav>

      <div className="flex min-w-max flex-1 basis-0 items-center justify-end gap-1 max-md:flex-none">
        <button type="button" className={icon} aria-label={theme === "light" ? "Use dark theme" : "Use white theme"}
          title={theme === "light" ? "Use dark theme" : "Use white theme"} onClick={() => setEditorTheme(theme === "light" ? "dark" : "light")}>
          {theme === "light" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
        </button>
        {s.canEditDeck && (
          <div className="flex items-center" role="group" aria-label="History">
            <button type="button" className={icon} aria-label="Undo" title="Undo (Cmd/Ctrl + Z)" disabled={!s.canUndo} onClick={s.undoEdit}><Undo2 aria-hidden="true" /></button>
            <button type="button" className={icon} aria-label="Redo" title="Redo (Shift + Cmd/Ctrl + Z)" disabled={!s.canRedo} onClick={s.redoEdit}><Redo2 aria-hidden="true" /></button>
          </div>
        )}
        <button type="button" className={cn(quiet,"max-lg:hidden")} onClick={()=>s.setDialog("checks")} title="Check copy, design and sources"><ScanLine aria-hidden/>Check deck</button>
        <button type="button" className={cn(quiet, "max-md:hidden")} aria-label="Preview the slides" title="Preview the slides one at a time" onClick={onPreview}><Play aria-hidden="true" /><span className="max-lg:sr-only">Preview</span></button>
        {frame.platform && platform && (
          frame.platform.options.length > 1 ? (
            <Menu align="end" label="Platform" trigger={<button type="button" className={cn(quiet, "max-[899px]:hidden")} aria-label={`Platform: ${platform}, 4:5. Change platform`}>{platform}<span className="font-normal text-muted-foreground"> · 4:5</span><ChevronDown className="text-muted-foreground" aria-hidden="true" /></button>}>
              <MenuLabel>Slides are 1080 × 1350 on every platform</MenuLabel>
              {frame.platform.options.map((option) => <MenuChoice key={option.value} chosen={option.value === frame.platform!.value} disabled={frame.disabled && option.value !== frame.platform!.value} onSelect={() => { if (option.value !== frame.platform!.value) frame.platform!.onChange(option.value); }}>{option.label}</MenuChoice>)}
            </Menu>
          ) : <p className="px-2 text-xs font-medium text-muted-foreground max-[1370px]:hidden">{platform}<span className="font-normal text-muted-foreground"> · 4:5</span></p>
        )}
        <div className="flex shrink-0 items-stretch" role="group" aria-label={primary === "save" ? "Save and export" : "Export"}>
          {primary === "save" ? (
            <button type="button" disabled={!s.canSave} title="Save (Cmd/Ctrl + S)" onClick={() => { if (settled()) s.save(); }}
              className="flex h-9 items-center gap-1.5 rounded-l-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground outline-offset-1 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-50 max-sm:h-10 [&_svg]:size-4">
              <Save aria-hidden="true" />{saving ? "Saving…" : "Save"}
            </button>
          ) : (
            <button type="button" onClick={() => { if (settled()) s.setDialog("export"); }}
              className="flex h-9 items-center gap-1.5 rounded-l-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground outline-offset-1 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:h-10 [&_svg]:size-4">
              <Download aria-hidden="true" /><span className="max-sm:sr-only">{mayExport ? "Download" : "Handoff"}</span>
            </button>
          )}
          <Menu align="end" label="Save and export" trigger={
            <button type="button" aria-label="More ways to save and export" className="flex h-9 w-8 items-center justify-center rounded-r-lg border-l border-primary-foreground/25 bg-primary text-primary-foreground outline-offset-1 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:h-10 max-sm:w-10"><ChevronDown className="size-4" aria-hidden="true" /></button>
          }>
            {s.canEditDeck && <MenuItem disabled={!s.canSave} hint="Cmd/Ctrl + S" onSelect={s.save}><Save aria-hidden="true" />Save carousel</MenuItem>}
            <MenuItem onSelect={() => s.setDialog("export")}><Download aria-hidden="true" />Export and hand off</MenuItem>
            {mayExport && <>
              <MenuSeparator />
              <MenuLabel>{s.clean ? `Download as ${s.format === "image/png" ? "PNG" : "JPEG"}` : "Save first to download"}</MenuLabel>
              <MenuItem disabled={!mayExport || !s.clean || !!busy} onSelect={() => s.exportImages("all")}>All {s.slides.length} slides</MenuItem>
              <MenuItem disabled={!mayExport || !s.clean || !!busy || !s.slide} onSelect={() => s.exportImages("current")}>Slide {s.index + 1} only</MenuItem>
            </>}
          </Menu>
        </div>
      </div>
    </header>
  );
}
