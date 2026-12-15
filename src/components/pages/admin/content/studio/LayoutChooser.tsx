"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Check, Heart, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Asset } from "../api";
import { allCategory, chooserCategories, favouriteCategory, favouritesPlace, filterLayouts, sampleWords, toggleFavourite, type ChooserFilter } from "./editor-shell";
import { surface, useEditorTheme, warnText } from "./editor-theme";
import { layoutGroups, originalGroup, withLayout, type LayoutOption } from "./picker-data";
import { SlideCanvas } from "./SlideCanvas";
import { checkboxClass, touchTargets, type DeckContext, type MediaLoader, type Slide } from "./types";

// A person's marked layouts: a preference, not part of the carousel, and there is no field for it on the
// server. Kept under their account in this browser, or for the session where no account is known.
const store = (place: { lasting: boolean }) => (place.lasting ? window.localStorage : window.sessionStorage);
function readFavourites(place: { key: string; lasting: boolean }): string[] {
  try { const saved = JSON.parse(store(place).getItem(place.key) ?? "[]"); return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string").slice(-60) : []; } catch { return []; }
}

/**
 * The layout chooser: a large dialog with a search field, two filters and the categories on the left,
 * and every layout drawn on the right, with this slide's own words or with sample words. Categories and
 * counts come from what the shared layout data says about each layout, so a new layout appears by itself.
 */
export function LayoutChooser({ open, onOpenChange, slide, index, total, options, asset, loadMedia, previewAllowed, deck, disabled, fits, accountId, onChoose, onCloseAutoFocus }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slide: Slide;
  index: number;
  total: number;
  options: LayoutOption[];
  asset?: Asset;
  loadMedia: MediaLoader;
  previewAllowed: boolean;
  deck?: DeckContext;
  disabled: boolean;
  /** Whether this slide's copy fits a layout as that layout. */
  fits: (value: Slide, layout: string) => boolean;
  /** Whose favourites these are. */
  accountId?: string;
  onChoose: (layoutId: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const field = useId();
  const theme = useEditorTheme();
  const [filter, setFilter] = useState<ChooserFilter>({ search: "", category: allCategory, withImage: false, fitsOnly: false });
  const [words, setWords] = useState<"yours" | "sample">("yours");
  const [favourites, setFavourites] = useState<string[]>([]);
  const place = favouritesPlace(accountId);
  useEffect(() => { if (open) setFavourites(readFavourites(place)); // eslint-disable-next-line react-hooks/exhaustive-deps -- `place` is its key
  }, [open, place.key]);
  // Each opening starts from everything, on the words the slide has (or sample words where it has none).
  useEffect(() => { if (open) { setFilter({ search: "", category: allCategory, withImage: false, fitsOnly: false }); setWords(slide.heading.trim() || slide.body.trim() ? "yours" : "sample"); } // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per opening
  }, [open]);
  const current = slide.layout ?? "";
  const hasImage = slide.type === "image" && !!slide.assetId;
  const key = JSON.stringify(slide);
  const groups = useMemo(() => layoutGroups(options, (option) => option, hasImage), [options, hasImage]);
  const categories = chooserCategories(options, groups, favourites);
  const fitting = useMemo(() => {
    const base = JSON.parse(key) as Slide;
    return new Set(options.filter((option) => !option.id || fits(base, option.id)).map((option) => option.id));
  }, [key, options, fits]);
  const shown = filterLayouts(options, groups, filter, favourites, (id) => fitting.has(id));
  const previews = useMemo(() => {
    const base = JSON.parse(key) as Slide & { layout?: string };
    return new Map(options.map((option) => [option.id, withLayout(words === "sample" ? { ...base, ...sampleWords(option.body) } : base, option.id) as Slide]));
  }, [key, options, words]);
  const favour = (id: string) => setFavourites((list) => {
    const next = toggleFavourite(list, id);
    try { store(place).setItem(place.key, JSON.stringify(next)); } catch { /* the mark simply lasts for this visit */ }
    return next;
  });
  const category = categories.find((entry) => entry.id === filter.category);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent style={surface(theme)} onCloseAutoFocus={onCloseAutoFocus}
        className={cn("maple-workspace maple-studio flex h-[min(92dvh,760px)] max-h-[92dvh] w-[min(1120px,calc(100vw-1.5rem))] max-w-none flex-col gap-0 overflow-hidden bg-background p-0 text-foreground sm:max-w-none", touchTargets)}>
        <DialogHeader className="flex-row items-center justify-between gap-3 border-b p-4 pr-12 text-left">
          <div className="min-w-0">
            <DialogTitle className="text-base">Layout for slide {index + 1}</DialogTitle>
            <DialogDescription className="sr-only">Choose how this slide is laid out. The copy, the image and the colours stay as they are.</DialogDescription>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 rounded-xl border bg-card p-0.5" role="group" aria-label="Words shown in the layouts">
            {([["yours", "Your words"], ["sample", "Sample words"]] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={words === id} onClick={() => setWords(id)} className={cn("h-7 rounded-lg px-2.5 text-[13px] font-medium outline-offset-1 focus-visible:outline-2 focus-visible:outline-[var(--studio-select)]", words === id ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground")}>{label}</button>
            ))}
          </div>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          <div className="flex shrink-0 flex-col gap-3 border-b p-3 md:w-56 md:overflow-y-auto md:border-b-0 md:border-r">
            <label className="relative block">
              <span className="sr-only">Search layouts</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input type="search" value={filter.search} placeholder="Search layouts" onChange={(event) => setFilter((old) => ({ ...old, search: event.target.value }))}
                className="h-9 w-full rounded-lg border border-input bg-card pl-8 pr-2 text-[13px] outline-offset-1 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)]" />
            </label>
            <fieldset className="flex flex-wrap gap-x-4 gap-y-1 md:block md:space-y-1">
              <legend className="mb-1 text-xs font-medium text-muted-foreground max-md:sr-only">Filters</legend>
              <label htmlFor={`${field}-image`} className="flex min-h-7 items-center gap-2 text-[13px]"><input id={`${field}-image`} type="checkbox" className={checkboxClass} checked={filter.withImage} onChange={(event) => setFilter((old) => ({ ...old, withImage: event.target.checked }))} />Has an image area</label>
              <label htmlFor={`${field}-fits`} className="flex min-h-7 items-center gap-2 text-[13px]"><input id={`${field}-fits`} type="checkbox" className={checkboxClass} checked={filter.fitsOnly} onChange={(event) => setFilter((old) => ({ ...old, fitsOnly: event.target.checked }))} />Fits this slide&apos;s copy</label>
            </fieldset>
            <ul aria-label="Categories" className="flex gap-1 overflow-x-auto md:block md:space-y-0.5 md:overflow-visible">
              {categories.map((entry) => (
                <li key={entry.id} className="shrink-0">
                  <button type="button" aria-pressed={filter.category === entry.id} onClick={() => setFilter((old) => ({ ...old, category: entry.id }))}
                    className={cn("flex min-h-8 w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1 text-left text-[13px] leading-4 outline-offset-1 max-md:whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--studio-select)]", filter.category === entry.id ? "bg-secondary font-medium text-secondary-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground")}>
                    <span className="flex items-center gap-1.5">{entry.id === favouriteCategory && <Heart className="size-3.5" aria-hidden="true" />}{entry.title}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{entry.count}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-[11px] leading-4 text-muted-foreground max-md:hidden">{place.lasting ? "Favourites are remembered for you in this browser." : "Favourites last until you close this browser."}</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <p className="mb-3 flex flex-wrap items-baseline gap-x-2 text-[13px]" role="status">
              <span className="font-medium">{category?.title ?? "Layouts"}</span><span className="tabular-nums text-muted-foreground">{shown.length} {shown.length === 1 ? "layout" : "layouts"}</span>
              {category?.note && <span className="basis-full text-xs text-muted-foreground">{category.note}</span>}
              {filter.category === originalGroup && hasImage && <span className="basis-full text-xs text-muted-foreground">On these the image does not fill the slide.</span>}
            </p>
            {!shown.length && <p className="rounded-lg border border-dashed p-6 text-center text-[13px] text-muted-foreground">{filter.category === favouriteCategory && !favourites.length ? "No favourites yet. Mark a layout with the heart to keep it here." : "No layout matches. Clear the search or a filter."}</p>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {shown.map((option) => {
                const chosen = option.id === current;
                const hint = option.media === "required" && !slide.assetId ? "Needs an image" : option.media === "none" && slide.assetId ? "Has no image area" : !fitting.has(option.id) && words === "yours" ? "Copy does not fit" : "";
                const liked = favourites.includes(option.id);
                return (
                  <li key={option.id || "classic"} className="relative min-w-0">
                    <button type="button" disabled={disabled} aria-pressed={chosen} title={[option.description, hint && `${hint}.`].filter(Boolean).join(" ") || undefined} onClick={() => { onChoose(option.id); onOpenChange(false); }}
                      className={cn("block w-full rounded-xl border bg-card p-1.5 text-left outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] disabled:opacity-60 motion-reduce:transition-none", chosen ? "border-[var(--studio-select)] ring-1 ring-[var(--studio-select)]" : "hover:border-ring")}>
                      <span className="pointer-events-none relative block overflow-hidden rounded-lg border bg-muted">
                        <SlideCanvas slide={previews.get(option.id) ?? slide} index={index} total={total} asset={asset} loadMedia={loadMedia} previewAllowed={previewAllowed} deck={deck} size="thumb" delay={300} label={`${option.name} layout preview`} />
                        {chosen && <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-[var(--studio-select)] text-white"><Check className="size-3.5" aria-hidden="true" /></span>}
                      </span>
                      <span className="mt-1.5 block pr-7 text-[13px] leading-[1.25]"><span className={cn(chosen ? "font-semibold" : "font-medium")}>{option.name}</span></span>
                      <span className={cn("block min-h-4 text-[11px] leading-4", hint ? warnText : "text-muted-foreground")}>{hint}</span>
                    </button>
                    <button type="button" data-region="favourite" aria-pressed={liked} aria-label={liked ? `Remove ${option.name} from favourites` : `Add ${option.name} to favourites`} onClick={() => favour(option.id)}
                      className="absolute bottom-3.5 right-1.5 flex size-7 items-center justify-center rounded-md text-muted-foreground outline-offset-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select)] max-sm:size-10 max-sm:bottom-1 max-sm:right-0">
                      <Heart className={cn("size-4", liked && "fill-[var(--studio-select)] text-[var(--studio-select)]")} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
