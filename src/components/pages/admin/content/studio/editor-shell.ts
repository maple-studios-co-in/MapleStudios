/**
 * The rules of the editor's shell, kept pure so they can be tested without a browser: what is
 * selected and how the panel steps back out of it, how large the filmstrip draws, which actions the
 * bottom bar offers for a selection, what the one primary button does, and how the layout chooser
 * filters. Nothing here knows about React.
 */

export type Level = "carousel" | "slide" | "element";
export type TextPart = "heading" | "body" | "footer" | "spec" | "button";
/** What the panel is showing: a level, the text part when the level is a text, and an opened sub-panel. */
export type Selection = { level: Level; part?: TextPart | null; sub?: string | null };

export const partNames: Record<TextPart, string> = { heading: "Heading", body: "Body", footer: "Footer", spec: "Spec line", button: "Button label" };

/** One step back out: a sub-panel closes first, then a text gives way to its slide, then the slide to the carousel. */
export function stepOut(selection: Selection): Selection | null {
  if (selection.sub) return { level: selection.level, part: selection.part ?? null, sub: null };
  if (selection.level === "element") return { level: "slide", part: null, sub: null };
  if (selection.level === "slide") return { level: "carousel", part: null, sub: null };
  return null;
}

export type Crumb = { label: string; to: Selection | null };
/** The panel's breadcrumb. The last crumb is where the person is, so it leads nowhere. */
export function crumbs(selection: Selection, slideNumber: number, subTitle?: string): Crumb[] {
  const list: Crumb[] = [{ label: "Carousel", to: { level: "carousel", part: null, sub: null } }];
  if (selection.level !== "carousel") list.push({ label: `Slide ${slideNumber}`, to: { level: "slide", part: null, sub: null } });
  if (selection.level === "element" && selection.part) list.push({ label: partNames[selection.part], to: { level: "element", part: selection.part, sub: null } });
  if (selection.sub) list.push({ label: subTitle ?? selection.sub, to: null });
  list[list.length - 1] = { ...list[list.length - 1], to: null };
  return list;
}

/** The text parts a slide has in its layout: heading and body always, the extra lines the layout has slots for, and a footer where it draws one. */
export function slideParts(slots: readonly string[] | undefined, styled: boolean, footer: "footer" | "brand" | "none"): TextPart[] {
  return ["heading", "body", ...(["spec", "button"] as const).filter((key) => slots?.includes(key)), ...(styled && footer !== "none" ? ["footer" as const] : [])];
}
/**
 * A text stays selected only while its slide has it. After a layout change, an undo or a result that
 * takes the part away, the selection falls back to the slide, so the panel never offers a field the
 * layout does not draw.
 */
export function validSelection(selection: Selection, parts: readonly TextPart[]): Selection {
  return selection.level === "element" && (!selection.part || !parts.includes(selection.part)) ? { level: "slide", part: null, sub: null } : selection;
}
const slideCommands = ["delete", "duplicate", "move-earlier", "move-later"];
/**
 * With no slide shown as selected, a key that would remove, copy or move one does not act: it first
 * shows which slide it means, and the next press acts on it.
 */
export const promotesSelection = (command: string, level: Level): boolean => level === "carousel" && slideCommands.includes(command);
/** Shortcuts are the editor's only while nothing is open over it. The phone's sheet counts only where it is shown. */
export function shortcutsBlocked(state: { active: boolean; dialog: boolean; help: boolean; chooser: boolean; overview: boolean; preview: boolean; sheet: boolean; wide: boolean }): boolean {
  return !state.active || state.dialog || state.help || state.chooser || state.overview || state.preview || (state.sheet && !state.wide);
}

/** The words on the bottom bar's scope chip. */
export function scopeLabel(selection: Selection, slideNumber: number): string {
  if (selection.level === "element" && selection.part) return `${partNames[selection.part]} · slide ${slideNumber}`;
  if (selection.level === "slide") return `Slide ${slideNumber}`;
  return "All slides";
}

export type BarAction = "generate" | "copy" | "illustration" | "style" | "layout" | "duplicate" | "edit" | "results";
export type BarState = {
  level: Level;
  /** The account may edit this deck at all. */
  canEdit: boolean;
  /** Generating with AI is offered to this account on this project. */
  canGenerate: boolean;
  /** The selected text can be edited where it is drawn. */
  editableInPlace?: boolean;
  /** The selected slide is a picture slide, so it could take an illustration. */
  imageSlide?: boolean;
  /** There is room for one more slide. */
  roomForSlide?: boolean;
};
/**
 * What the bottom bar offers for the selection. Every generating action is left out for someone who
 * may not generate, and every editing action for someone who may only look. Results are for everyone.
 */
export function barActions(state: BarState): BarAction[] {
  const actions: BarAction[] = [];
  if (state.level === "carousel") {
    if (state.canGenerate) actions.push("generate", "copy");
    if (state.canGenerate && state.imageSlide) actions.push("illustration");
    if (state.canEdit) actions.push("style");
  } else if (state.level === "slide") {
    if (state.canGenerate && state.imageSlide) actions.push("illustration");
    if (state.canEdit) { actions.push("layout"); if (state.roomForSlide) actions.push("duplicate"); }
  } else if (state.canEdit && state.editableInPlace) actions.push("edit");
  actions.push("results");
  return actions;
}

/**
 * The one primary button. Maple saves when asked, so it is Save while there are edits to save and
 * Export once they are saved. Someone who may only look gets Export, which then says what their role allows.
 */
export function primaryAction(state: { canEditDeck: boolean; unsaved: boolean; saving: boolean }): "save" | "export" {
  return state.canEditDeck && (state.unsaved || state.saving) ? "save" : "export";
}

const slideHeight = 1350, slideWidth = 1080;
/**
 * How large the filmstrip draws its slides when nobody has zoomed. A wide stage shows several, as tall
 * as it allows under the hint and the label row (68px) and above the floating bar (72px); the
 * filmstrip's own padding is the same two numbers. On a phone the slide fits the width and scrolls.
 * A narrow canvas between the desktop rail and the inspector still needs to fit both dimensions.
 */
export function stripZoom(stage: { width: number; height: number; phone?: boolean }, room = { top: 68, bottom: 72, side: 24 }): number {
  const byHeight = (stage.height - room.top - room.bottom) / slideHeight;
  const byWidth = (stage.width - room.side * 2) / slideWidth;
  const phone = stage.phone ?? stage.width < 640;
  const zoom = phone ? byWidth : Math.min(byWidth, byHeight);
  return Number.isFinite(zoom) ? Math.min(1, Math.max(0.12, zoom)) : 0.4;
}

export type ChooserLayout = { id: string; name: string; description?: string; media?: string };
export type ChooserFilter = { search: string; category: string; withImage: boolean; fitsOnly: boolean };
export const allCategory = "all", favouriteCategory = "favourites";
export type ChooserCategory = { id: string; title: string; count: number; note?: string };

/** The chooser's category list: everything, the person's favourites, then the sections the layout data gives. */
export function chooserCategories<T extends ChooserLayout>(options: T[], groups: { id: string; title: string; items: T[]; note?: string }[], favourites: readonly string[]): ChooserCategory[] {
  return [
    { id: allCategory, title: "All layouts", count: options.length },
    { id: favouriteCategory, title: "Favourites", count: options.filter((option) => favourites.includes(option.id)).length },
    ...groups.filter((group) => group.id && group.title).map((group) => ({ id: group.id, title: group.title, count: group.items.length, ...(group.note ? { note: group.note } : {}) })),
  ];
}

/** The layouts the chooser shows for a search, a category and the two filters, in the order they were given. */
export function filterLayouts<T extends ChooserLayout>(
  options: T[], groups: { id: string; items: T[] }[], filter: ChooserFilter, favourites: readonly string[], fits: (id: string) => boolean,
): T[] {
  const words = filter.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inCategory = filter.category === allCategory ? null
    : filter.category === favouriteCategory ? new Set(favourites)
    : new Set((groups.find((group) => group.id === filter.category)?.items ?? []).map((option) => option.id));
  // In section order, so "All layouts" reads the way the sections do.
  const ordered = groups.length ? groups.flatMap((group) => group.items) : options;
  const seen = new Set<string>();
  return ordered.filter((option) => {
    if (seen.has(option.id)) return false;
    seen.add(option.id);
    if (inCategory && !inCategory.has(option.id)) return false;
    if (filter.withImage && (option.media ?? "optional") === "none") return false;
    if (filter.fitsOnly && !fits(option.id)) return false;
    const text = `${option.name} ${option.description ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * Where a person's favourite layouts are kept. They are theirs, so in a browser more than one person
 * uses they are kept under that person's account; without an account to name they last for the
 * browser session only, as the set-aside results do.
 */
export function favouritesPlace(accountId: string | undefined | null): { key: string; lasting: boolean } {
  const id = typeof accountId === "string" ? accountId.trim() : "";
  return id ? { key: `maple:carousel-layout-favourites:${id}`, lasting: true } : { key: "maple:carousel-layout-favourites", lasting: false };
}
/** Adds or removes a favourite. Kept short, newest last. */
export function toggleFavourite(favourites: readonly string[], id: string): string[] {
  return favourites.includes(id) ? favourites.filter((entry) => entry !== id) : [...favourites, id].slice(-60);
}

export type SampleWords = { heading: string; body: string; spec: string; button: string };
/** Copy of Maple's own for the chooser's "Sample words" view, shaped the way the layout reads its body. */
export function sampleWords(bodyMode: string | undefined): SampleWords {
  const body = bodyMode === "lines" ? "Say what it is for\nKeep one idea per slide\nEnd on one clear ask"
    : bodyMode === "two-blocks" ? "Before\nA long form nobody finishes\n\nAfter\nThree fields and a button"
    : "One clear idea, said plainly, with room around it.";
  return { heading: "A headline worth stopping for", body, spec: "A short supporting line", button: "Read on" };
}

/** What every unprotected slide shares for a field, or null when they differ (or there is none to ask). */
export function sharedValue<T extends { locked?: boolean }, K extends keyof T>(slides: readonly T[], key: K): { value: T[K]; mixed: boolean } | null {
  const open = slides.filter((slide) => !slide.locked);
  if (!open.length) return null;
  const first = open[0][key];
  return { value: first, mixed: open.some((slide) => slide[key] !== first) };
}

/** The look of one slide, as the fields that carry it. Used to give every slide the look of the selected one. */
export const lookKeys = ["background", "textColor", "accent", "font", "panelShape", "accentStyle", "headingCase", "surface"] as const;
export function lookOf<T extends object>(slide: T): Partial<T> {
  return Object.fromEntries(lookKeys.map((key) => [key, (slide as Record<string, unknown>)[key]])) as Partial<T>;
}
/** Gives every unprotected slide but the source the source's look. A choice the source does not make is cleared on the others. */
export function copyLook<T extends { id: string; locked?: boolean }>(slides: T[], fromId: string): T[] {
  const source = slides.find((slide) => slide.id === fromId);
  if (!source) return slides;
  const look = lookOf(source) as Record<string, unknown>;
  return slides.map((slide) => {
    if (slide.id === fromId || slide.locked) return slide;
    const next = { ...slide } as Record<string, unknown>;
    for (const key of lookKeys) { if (look[key] === undefined) delete next[key]; else next[key] = look[key]; }
    return next as T;
  });
}
