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
};
/** Style choices a style may set beyond colors, type and footer. They are slide fields of the same name. */
export const optionalStyleTokens = ["panelShape", "accentStyle", "headingCase"] as const;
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
  const description = text(info.description), kind = text(info.kind), body = text(info.body), placement = text(info.placement);
  const slots = Array.isArray(info.slots) ? info.slots.filter((slot): slot is string => typeof slot === "string") : undefined;
  return {
    id, name: text(info.name) ?? text(info.label) ?? layoutLabel(id), ...(description ? { description } : {}), ...(media ? { media } : {}),
    ...(kind ? { kind } : {}), ...(slots?.length ? { slots } : {}), ...(body ? { body } : {}), ...(placement ? { placement } : {}),
  };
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
