/**
 * Data for the layout and style pickers. Pure.
 * Layouts come from what `shared/carousel-layout.mjs` exports and styles from the styles API, so a
 * layout or style added elsewhere appears here without a change to the editor.
 */
export type LayoutOption = {
  id: string; name: string; description?: string; media?: "none" | "optional" | "required";
  /** A grouping the shared module may give, for example "typographic" or "full-bleed". */
  kind?: string;
  /** The slide fields the layout draws, when the shared module says so. */
  slots?: string[];
  /** How the layout reads the body, for example "lines" or "two-blocks". */
  body?: string;
  /** What an image does on this layout, for example "fills" (the whole slide) or "boxed". */
  placement?: string;
  /** How much of the branded frame (brand row, footer, page number) the layout draws: "full" or "none". */
  chrome?: string;
  /** Where in a deck the layout belongs, when it belongs somewhere: a cover opens a deck, a closing slide ends it. */
  position?: "first" | "last";
};
/** Style choices a style may set beyond colors, type and footer. They are slide fields of the same name. */
export const optionalStyleTokens = ["panelShape", "accentStyle", "headingCase", "surface"] as const;
export type OptionalStyleToken = (typeof optionalStyleTokens)[number];
export type StyleSample = {
  background: string; textColor: string; accent: string; font: "sans" | "serif"; footer: string; heading: string; body: string; layout?: string;
  spec?: string; button?: string;
} & Partial<Record<OptionalStyleToken, string>>;
export type StyleView = { id: string; name: string; revision: number; description?: string; sample?: StyleSample; layouts: string[] };

/** The names a layout list may be exported under, in order of preference. */
export const layoutExportNames = ["carouselLayouts", "layouts", "layoutCatalog", "layoutList", "LAYOUTS"];
/**
 * What the renderer draws today. Used only while the shared module exports no list of its own;
 * once it does, this is ignored.
 */
export const knownLayouts = ["cover", "split", "editorial", "quote", "steps", "closing"];
export const classicLayout: LayoutOption = { id: "", name: "Classic", description: "Plain heading and body, without the branded frame." };

/**
 * The two layouts the engine contract ties to a place in the deck: the collage cover opens one and the
 * closing keyword ends one. The shared module's list has no field for this yet; an entry that carries
 * `position` is read from the data instead.
 */
const layoutPositions: Record<string, "first" | "last"> = { collage: "first", keyword: "last" };
const hex = /^#[0-9a-f]{6}$/i;
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value);

/** "full-bleed" and "fullBleed" both read as "Full bleed". */
export function layoutLabel(id: string) {
  const words = id.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "Classic";
}

function toOption(id: unknown, details?: unknown): LayoutOption | null {
  if (!validId(id)) return null;
  const info = isRecord(details) ? details : {};
  if (info.hidden === true) return null;
  const media = info.media === "none" || info.media === "optional" || info.media === "required" ? info.media : undefined;
  const description = text(info.description), kind = text(info.kind), body = text(info.body), placement = text(info.placement), chrome = text(info.chrome);
  const slots = Array.isArray(info.slots) ? info.slots.filter((slot): slot is string => typeof slot === "string") : undefined;
  const position = info.position === "first" || info.position === "last" ? info.position : layoutPositions[id];
  return {
    id, name: text(info.name) ?? text(info.label) ?? layoutLabel(id), ...(description ? { description } : {}), ...(media ? { media } : {}),
    ...(kind ? { kind } : {}), ...(slots?.length ? { slots } : {}), ...(body ? { body } : {}), ...(placement ? { placement } : {}), ...(chrome ? { chrome } : {}), ...(position ? { position } : {}),
  };
}

export type LayoutGroup<T> = { id: string; title: string; items: T[]; /** One line under the heading saying what the section's layouts do. */ note?: string };
export const originalGroup = "original";
const fillsImage = (option: LayoutOption) => option.placement === "fills";
const isOriginal = (option: LayoutOption) => !option.id || option.chrome === "full" || option.kind === "original";
/**
 * Which section a layout belongs in, by what it does with an image, from what the shared module says
 * of it: the text sits on the image, the slide is a cover made of the deck's other pictures, there is
 * no image at all, or (anything else) its own kind.
 */
function section(option: LayoutOption): { id: string; title: string; note?: string } {
  if (isOriginal(option)) return { id: originalGroup, title: "Original layouts" };
  if (fillsImage(option)) return { id: "on-image", title: "Text on the image" };
  if (option.placement === "collage") return { id: "collage", title: "Cover from the deck's pictures", note: "Made from the pictures on the deck's other slides, so it needs no image of its own. For the first slide." };
  if (option.media === "none") return { id: "text", title: "Text only" };
  return { id: `kind:${option.kind ?? ""}`, title: option.kind ? layoutLabel(option.kind) : "Other layouts" };
}
/**
 * The picker's sections, in the shared module's order. The layouts the studio started with (the ones
 * that draw the whole branded frame, which the module also marks as original) are listed last, with
 * Classic, under their own heading; no built-in style favours them. Nothing is removed, so a deck that
 * uses one keeps it. With nothing to tell layouts apart there is one untitled section.
 */
export function layoutGroups<T>(entries: T[], optionOf: (entry: T) => LayoutOption, hasImage?: boolean): LayoutGroup<T>[] {
  if (!entries.some((entry) => optionOf(entry).kind || optionOf(entry).chrome)) return entries.length ? [{ id: "", title: "", items: entries }] : [];
  const groups = new Map<string, LayoutGroup<T>>();
  for (const entry of entries) {
    const place = section(optionOf(entry));
    const group = groups.get(place.id) ?? { ...place, items: [] };
    group.items.push(entry);
    groups.set(place.id, group);
  }
  const ordered = [...groups.values()].filter((group) => group.id !== originalGroup);
  // A slide with an image is shown the layouts that put its text on the image first; a slide without
  // one is shown them after the layouts it can use as it is. The module's order decides the rest.
  if (hasImage !== undefined) {
    const rank = (group: LayoutGroup<T>) => ((group.id === "on-image") === hasImage ? 0 : 1);
    ordered.sort((first, second) => rank(first) - rank(second));
  }
  const original = groups.get(originalGroup);
  if (!ordered.length) return original ? [{ ...original, title: "" }] : [];
  if (original) {
    // Classic is listed first in the options; within its section it reads better after the named layouts.
    const named = original.items.filter((entry) => optionOf(entry).id), classic = original.items.filter((entry) => !optionOf(entry).id);
    ordered.push({ ...original, items: [...named, ...classic] });
  }
  return ordered;
}

function exported(module: Record<string, unknown>): LayoutOption[] | null {
  for (const name of layoutExportNames) {
    const value = module[name];
    const entries: [unknown, unknown][] | null = Array.isArray(value)
      ? value.map((entry) => (isRecord(entry) ? [entry.id, entry] : [entry, undefined]))
      : isRecord(value) ? Object.entries(value) : null;
    if (!entries) continue;
    const options = entries.map(([id, details]) => toOption(id, details)).filter((option): option is LayoutOption => !!option);
    if (options.length) return options;
  }
  return null;
}

/** Whether the list came from the shared module or from the interim fallback. */
export const layoutSource = (module: Record<string, unknown>): "module" | "fallback" => (exported(module) ? "module" : "fallback");

/**
 * Every layout the picker offers: Classic, then the shared module's list, then any layout already
 * used in the deck, a result or a style example that the list does not name.
 */
export function layoutOptions(module: Record<string, unknown>, seen: (string | undefined | null)[] = []): LayoutOption[] {
  const listed = exported(module) ?? knownLayouts.map((id) => toOption(id)!);
  const options = new Map<string, LayoutOption>([[classicLayout.id, classicLayout]]);
  for (const option of listed) if (!options.has(option.id)) options.set(option.id, option);
  for (const id of seen) {
    const option = id ? toOption(id) : null;
    if (option && !options.has(option.id)) options.set(option.id, option);
  }
  return [...options.values()];
}

/**
 * True when the slide has an image and its layout does not put the text on it: Classic and the original
 * layouts draw the image in a box between or beside the text, and a text-only layout falls back to that.
 */
export function boxesImage(layout: LayoutOption | undefined, hasImage: boolean) {
  // A collage cover is made of other slides' pictures; its own image is not a boxed picture waiting for text.
  return hasImage && !!layout && !fillsImage(layout) && layout.placement !== "collage";
}
/**
 * The layouts that put the text on the image, best first: the ones the slide's style favours, then the
 * bottom panel (the least likely to cover the picture's subject), then the rest in the module's order.
 * Empty when the shared module names no such layout.
 */
export function textOnImageLayouts(options: LayoutOption[], favoured: string[] = []): string[] {
  // A layout tied to a place in the deck (the closing keyword) is chosen by hand, never by this offer.
  const fills = options.filter((option) => fillsImage(option) && !option.position).map((option) => option.id);
  return [...new Set([...favoured.filter((id) => fills.includes(id)), ...fills.filter((id) => id === "panel-bottom"), ...fills])];
}
/**
 * The layout a style would give a slide, from the layouts the style favours: one that puts the text on
 * the image for a slide that has one, and one that needs no image for a slide that has none. Null when
 * the style favours nothing that suits, so the slide keeps the layout it has.
 */
export function styleLayoutChoices(favoured: string[], options: LayoutOption[], hasImage: boolean, at?: { index: number; total: number }): string[] {
  // A cover is only offered to the first slide and a closing layout only to the last.
  const inPlace = (option: LayoutOption) => !option.position || (!!at && (option.position === "first" ? at.index === 0 : at.index === at.total - 1));
  const known = favoured.map((id) => options.find((option) => option.id === id)).filter((option): option is LayoutOption => !!option && inPlace(option));
  const suited = hasImage ? [...known.filter(fillsImage), ...known.filter((option) => !fillsImage(option) && option.media !== "none")] : known.filter((option) => option.media !== "required");
  return [...new Set(suited.map((option) => option.id))];
}
/** The first of those, or null when the style favours nothing that suits, so the slide keeps the layout it has. */
export function styleLayoutFor(favoured: string[], options: LayoutOption[], hasImage: boolean, at?: { index: number; total: number }): string | null {
  return styleLayoutChoices(favoured, options, hasImage, at)[0] ?? null;
}

export type LayoutPlan = { changes: Record<string, string>; skipped: number };
type PlanSlide = { id: string; layout?: string; type?: string; assetId?: string; locked?: boolean };
/**
 * Which slides get which of a style's layouts. Each slide gets the first layout the style favours that
 * suits it and that its copy fits (`fits` is the renderer's own check); a slide nothing fits is left as
 * it is and counted. Protected slides and videos are not touched unless one is named. A slide whose
 * layout reads its body in a special way (a numbered list, two columns) only moves to a layout that
 * reads it the same way, so a list is never flattened into a paragraph.
 */
export function styleLayoutPlan<T extends PlanSlide>(slides: T[], favoured: string[], options: LayoutOption[], fits: (slide: T, layout: string) => boolean, only?: string): LayoutPlan {
  const plan: LayoutPlan = { changes: {}, skipped: 0 };
  const reading = (id: string | undefined) => options.find((option) => option.id === (id ?? ""))?.body ?? "plain";
  slides.forEach((slide, index) => {
    if (only ? slide.id !== only : slide.locked || slide.type === "video") return;
    const current = slide.layout ?? "";
    const choices = styleLayoutChoices(favoured, options, slide.type !== "video" && !!slide.assetId, { index, total: slides.length })
      .filter((id) => reading(current) === "plain" || reading(id) === reading(current));
    if (choices.includes(current) && fits(slide, current)) return;
    const layout = choices.find((id) => id !== current && fits(slide, id));
    if (layout) plan.changes[slide.id] = layout;
    else plan.skipped++;
  });
  return plan;
}

export type ImageGuidance = { kind: "needs-image" | "cropped" | "unused"; message: string };
/**
 * What to tell someone about the image on the chosen layout, from what the shared module says the
 * layout does with one. Null when there is nothing to say.
 */
export function imageGuidance(layout: LayoutOption | undefined, hasImage: boolean): ImageGuidance | null {
  if (!layout) return null;
  if (layout.media === "required" && !hasImage) return { kind: "needs-image", message: `${layout.name} is built around an image that fills the slide. Until this slide has one, the picture area is a flat field of the accent colour.` };
  if (layout.placement === "fills" && hasImage) return { kind: "cropped", message: "The image fills the slide and may be cropped at the edges to fit it." };
  if (layout.media === "none" && hasImage) return { kind: "unused", message: `${layout.name} has no place for an image, so this slide is drawn with the standard heading, image and body arrangement instead. Remove the image or choose another layout.` };
  return null;
}

/** The slide as it would look in another layout, for a picker thumbnail. Nothing else changes. */
export function withLayout<T extends { layout?: string }>(slide: T, layoutId: string): T {
  const { layout: _current, ...rest } = slide;
  void _current;
  return (layoutId ? { ...rest, layout: layoutId } : rest) as T;
}

/** Active styles only, with a renderable sample where the API sent the style's tokens. */
export function styleViews(styles: unknown): StyleView[] {
  if (!Array.isArray(styles)) return [];
  const views: StyleView[] = [];
  for (const style of styles) {
    if (!isRecord(style) || typeof style.id !== "string" || !style.id || style.active === false) continue;
    const tokens = isRecord(style.tokens) ? style.tokens : null;
    const examples = Array.isArray(style.examples) ? style.examples.filter(isRecord) : [];
    const example = examples.find((entry) => text(entry.heading)) ?? examples[0];
    const name = text(style.name) ?? style.id;
    const background = tokens && typeof tokens.background === "string" && hex.test(tokens.background) ? tokens.background : null;
    const foreground = tokens ? [tokens.foreground, tokens.textColor].find((value): value is string => typeof value === "string" && hex.test(value)) : undefined;
    const sample: StyleSample | undefined = background && foreground ? {
      background, textColor: foreground,
      accent: tokens && typeof tokens.accent === "string" && hex.test(tokens.accent) ? tokens.accent : foreground,
      font: tokens?.font === "serif" ? "serif" : "sans",
      footer: tokens && typeof tokens.footer === "string" ? tokens.footer : "",
      heading: text(example?.heading) ?? name,
      body: text(example?.body) ?? "",
      ...(validId(example?.layout) ? { layout: example.layout } : {}),
      ...(text(example?.spec) ? { spec: text(example?.spec) } : {}), ...(text(example?.button) ? { button: text(example?.button) } : {}),
      ...Object.fromEntries(optionalStyleTokens.flatMap((key) => (text(tokens?.[key]) ? [[key, text(tokens?.[key])]] : []))),
    } : undefined;
    const pack = isRecord(style.pack) ? style.pack : null;
    const description = text(style.description) ?? text(pack?.summary);
    const packLayouts = Array.isArray(pack?.layouts) ? pack.layouts : [];
    views.push({
      id: style.id, name, revision: typeof style.revision === "number" ? style.revision : 1,
      ...(description ? { description } : {}), ...(sample ? { sample } : {}),
      layouts: [...new Set([...examples.map((entry) => entry.layout), ...packLayouts].filter(validId))],
    });
  }
  return views;
}

/**
 * The slide fields a style sets. Copy, media and layout are left alone. An optional choice the style
 * does not make is cleared, so a slide never keeps another style's panel shape or heading case.
 */
export function styleTokens(sample: StyleSample) {
  return {
    background: sample.background, textColor: sample.textColor, accent: sample.accent, font: sample.font, footer: sample.footer,
    ...(Object.fromEntries(optionalStyleTokens.map((key) => [key, sample[key]])) as Record<OptionalStyleToken, string | undefined>),
  };
}

/** Applies a style's look to slides. Protected slides keep their own design unless they are named. */
export function applyStyle<T extends { id: string; locked?: boolean }>(slides: T[], sample: StyleSample, only?: string): T[] {
  const tokens = styleTokens(sample);
  return slides.map((slide) => ((only ? slide.id === only : !slide.locked) ? { ...slide, ...tokens } : slide));
}
