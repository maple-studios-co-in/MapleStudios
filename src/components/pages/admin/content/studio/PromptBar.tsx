"use client";

import { ChevronDown, Copy, LayoutTemplate, ListChecks, Palette, PenLine, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { barActions, scopeLabel, type BarAction, type Selection } from "./editor-shell";
import { Menu, MenuChoice } from "./Menu";
import { collageInfo } from "./layout-module";
import { maxSlides } from "./slide-ops";
import type { StudioController } from "./useCarouselStudio";

const words: Record<BarAction, { label: string; short: string; icon: LucideIcon; ai?: boolean }> = {
  generate: { label: "Generate with AI", short: "Generate", icon: Sparkles, ai: true },
  copy: { label: "Rewrite text", short: "Rewrite", icon: PenLine, ai: true },
  illustration: { label: "Generate picture", short: "Illustration", icon: Sparkles, ai: true },
  style: { label: "Change style", short: "Style", icon: Palette },
  layout: { label: "Change layout", short: "Layout", icon: LayoutTemplate },
  duplicate: { label: "Duplicate", short: "Duplicate", icon: Copy },
  edit: { label: "Edit on the slide", short: "Edit", icon: PenLine },
  results: { label: "Results & versions", short: "Results", icon: ListChecks },
};

/**
 * The bar that floats at the bottom of the canvas. Its chip says what the actions beside it will act
 * on, and follows the selection. Maple has no free-text "change my slides" generation, so there is no
 * text field here: the bar holds the actions that exist for the scope. Every generating action opens
 * the cost screen first; none is shown to someone who may not generate.
 */
export function PromptBar({ s, selection, onSelection, canEditInPlace, onAction }: {
  s: StudioController;
  selection: Selection;
  onSelection: (next: Selection) => void;
  /** The selected text has an area on the canvas to type in. */
  canEditInPlace: boolean;
  onAction: (action: BarAction) => void;
}) {
  const number = s.index + 1;
  const actions = barActions({
    level: selection.level, canEdit: s.canEditDeck, canGenerate: s.canGenerate, editableInPlace: canEditInPlace,
    imageSlide: s.slide?.type === "image" && !s.slide.locked && collageInfo(s.slide.layout, s.slides, s.index)?.mode !== "collage",
    roomForSlide: s.slides.length < maxSlides,
  });
  // An edit is refused while the studio is busy with anything but a save, so the buttons that edit are greyed then.
  const disabled = (action: BarAction) => action !== "results" && !words[action].ai && !s.editable;
  return (
    <div role="toolbar" aria-label="Actions for the selection" className="mx-auto flex h-11 max-w-full items-center gap-1 rounded-2xl border bg-popover p-1 text-popover-foreground shadow-lg">
      <Menu side="top" label="What the actions act on" trigger={
        <button type="button" aria-label={`Acting on: ${scopeLabel(selection, number)}. Change`} className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-secondary px-2.5 text-[13px] font-medium text-secondary-foreground outline-offset-1 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:h-10">
          <Sparkles className="size-3.5 text-[var(--studio-select)] max-md:hidden" aria-hidden="true" /><span className="max-w-40 truncate max-md:max-w-24">{scopeLabel(selection, number)}</span><ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      }>
        <MenuChoice chosen={selection.level === "carousel"} onSelect={() => onSelection({ level: "carousel", part: null, sub: null })}>All slides</MenuChoice>
        <MenuChoice chosen={selection.level === "slide"} onSelect={() => onSelection({ level: "slide", part: null, sub: null })}>Slide {number}</MenuChoice>
        {selection.level === "element" && selection.part && <MenuChoice chosen onSelect={() => undefined}>{scopeLabel(selection, number)}</MenuChoice>}
      </Menu>
      {/* Where the canvas is narrow only the first action keeps its word; the others are their icon, named for assistive technology and on hover, so they all fit. */}
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:thin]">
        {actions.map((action, n) => {
          const { label, short, icon: Icon, ai } = words[action];
          const badge = action === "results" ? (s.hasRunningJob ? "Running" : s.hasReadyJob ? "Ready" : "") : "";
          return (
            <button key={action} type="button" disabled={disabled(action)} aria-label={badge ? `${label}: ${badge.toLowerCase()}` : label} title={ai ? `${label}. Opens the cost screen; nothing is made or spent until you confirm there` : label} onClick={() => onAction(action)}
              className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:pointer-events-none disabled:opacity-45 max-sm:h-10",
                ai && "[&_svg]:text-[var(--studio-select)]")}>
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="max-lg:hidden">{label}</span>{n === 0 && <span className="lg:hidden">{short}</span>}
              {badge && <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[11px] leading-none text-secondary-foreground max-md:hidden">{badge}</span>}
              {badge && <span aria-hidden="true" className="size-2 rounded-full bg-[var(--studio-select)] md:hidden" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
