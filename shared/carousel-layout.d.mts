export type Layout = "cover" | "split" | "editorial" | "quote" | "steps" | "closing" | "panel-left" | "panel-right" | "panel-corner" | "panel-bottom" | "band-top" | "overlay-left" | "overlay-right" | "headline" | "list" | "stat" | "compare" | "testimonial" | "cta" | "collage" | "keyword";
export type PanelShape = "curve" | "straight" | "slant" | "arch";
export type AccentStyle = "benefit" | "button" | "both";
/** `leading` (line spacing) and `min` (smallest type size) are set on the copy boxes of full-bleed layouts; elsewhere they are 1.25 and 36 (heading) or 24 (body). */
export type LayoutBox = { x: number; y: number; width: number; height: number; size: number; leading?: number; min?: number };
export type LayoutGeometry = {
  heading: LayoutBox; body: LayoutBox; media?: LayoutBox;
  /** Full-bleed layouts only. They draw no header, rule or footer. */
  bleed?: true; panel?: "side" | "corner" | "bottom" | "band" | "scrim"; side?: "left" | "right"; spec?: LayoutBox; button?: LayoutBox;
  flow?: { top: number; bottom: number; align: "top" | "center" | "bottom"; gaps: { body: number; spec: number; button: number } };
  /** Newer typographic layouts only. They draw no header or footer; `poster` is their vertical area and whether they carry the one brand line. */
  poster?: { top: number; bottom: number; brand?: "first" | "always" }; lead?: { rule: LayoutBox; gap: number }; centre?: true; bodyGap?: number; buttonGap?: number;
  list?: { numberX: number; gap: number; after: number }; columns?: [LayoutBox, LayoutBox]; divider?: LayoutBox; columnGap?: number; columnsAfter?: number;
  follow?: { ruleGap: number; rule: LayoutBox }; mark?: LayoutBox;
  /** The collage cover: its copy is stacked up from `flow.bottom`, and the pictures take the area above it. */
  collage?: true;
  /** The closing keyword: the heading is one line inside a very large pill (see PILL), over the slide's image. */
  pill?: true;
};
/** `kind` is "original" only in `carouselLayouts`, the list pickers show; `layoutCatalog` gives the six original layouts as "typographic". */
export type LayoutEntry = { id: Layout; name: string; kind: "typographic" | "full-bleed" | "original"; media: "none" | "optional" | "required"; placement: "boxed" | "side" | "fills" | "collage" | "none"; chrome: "full" | "none"; slots: ("heading" | "body" | "spec" | "button")[]; body: "plain" | "lines" | "two-blocks"; description: string };
export const layoutCatalog: LayoutEntry[];
export const carouselLayouts: LayoutEntry[];
export function footerGeometry(layout: Layout | undefined, hasMedia?: boolean): { rule: LayoutBox; text: LayoutBox; right: number; baseline: number; countBaseline: number } | null;
export const layoutIds: Layout[];
/** The name a slide's header shows, and whether Maple's own mark is drawn beside it. A slide without `brand` is Maple's. */
export function slideBrand(slide: { brand?: string }): { name: string; mark: boolean };
/** The footer line as it is drawn: the slide's own, or the brand it was made for. */
export function slideFooter(slide: { footer?: string; brand?: string }): string;
export const panelShapes: PanelShape[];
export function isBleedLayout(layout: string | undefined): boolean;
/** Layouts whose own image covers the whole slide: the full-bleed panels and the closing keyword. */
export function fillsSlide(layout: string | undefined): boolean;
export const COLLAGE: { x: number; top: number; width: number; gap: number; after: number; short: number; lead: number; max: number };
export const PILL: { height: number; padX: number; size: number; min: number; gap: number; wash: number; lift: number };
type DeckSlide = { type?: "image" | "video"; assetId?: string } | undefined;
/** The pictures a collage cover is made of: `slide` is the position in the deck of the slide each comes from. */
export type CollageSource = { slide: number; assetId: string };
export function collageSources(slides: readonly DeckSlide[] | undefined, index: number): CollageSource[];
/** How a collage cover is drawn for this deck, with a plain-language note an editor can show beside it. */
export function collageState(slides: readonly DeckSlide[] | undefined, index: number): { mode: "collage" | "single" | "plain"; sources: CollageSource[]; note: string };
export type Radii = [number, number, number, number];
export function roundedRectPath(x: number, y: number, width: number, height: number, radii: Radii): PathCommand[];
export function collageTiles(count: number, height: number, shape?: PanelShape): { x: number; y: number; width: number; height: number; radii: Radii }[];
export type PathCommand = ["M" | "L", number, number] | ["Q", number, number, number, number] | ["C", number, number, number, number, number, number] | ["Z"];
export function sidePanelPath(side: "left" | "right", shape?: PanelShape): PathCommand[];
export function cornerPanelPath(): PathCommand[];
export function panelPath(slide: { layout?: Layout; panelShape?: PanelShape }): PathCommand[] | null;
export function pathContains(commands: PathCommand[], x: number, y: number): boolean;
export const BUTTON: { height: number; size: number; min: number; padX: number; radius: number; arrow: number; arrowGap: number };
export function arrangeFlow(plan: LayoutGeometry, heights: { heading: number; body: number; spec: number; button: number }): { top: number; bottom: number; heading?: number; body?: number; spec?: number; button?: number };
export function layoutGeometry(layout: Layout | undefined, hasMedia: boolean): LayoutGeometry;
export function listItems(body: string): string[];
export function compareColumns(body: string): { label: string; text: string }[];
type FitSlide = { layers?: import("./carousel-layers.mjs").Composition; heading: string; body: string; assetId?: string; type?: "image" | "video"; layout?: Layout; spec?: string; button?: string; footer?: string; brand?: string; headingCase?: "upper" };
export function headingText(slide: { heading: string; headingCase?: "upper" }): string;
export function checkCarouselFit(slide: FitSlide): { layout: Layout | undefined; valid: boolean; issues: string[] };
/** Whether a slide's spec line and button label fit the space its own layout gives them. */
export function extrasFit(slide: FitSlide): { spec: boolean; button: boolean };

export function contrastRatio(a:string,b:string):number;
type ColorSlide = { background: string; textColor: string; accent?: string; accentStyle?: AccentStyle; surface?: "soft" | "rich" };
export function slideColors(slide: ColorSlide): { accent: string; benefit: string; label: string; display: string; buttonFilled: boolean; buttonText: string };
/** The deeper tone at the bottom of a soft panel (`surface: "soft"`), or null when the slide's panels are flat or no tone keeps its text readable. */
export function panelShade(slide: ColorSlide): string | null;
export const SHADE: { tint: number; lift: number; stops: [number, number][] };
/** The layers of the rich finish at full strength, and how far `richLevel` lets them go for a slide's own colours (0 is flat, 1 is full). */
export const RICH: { shade: number; glow: number; disc: number; ring: number; track: number; backdrop: number; fade: number; lead: number; side: { solid: number; fade: number } };
export function richLevel(slide: ColorSlide, behind?: boolean): number;
/** The deck picture a rich slide with none of its own shows faintly behind its colour, or null. */
export function richBackdrop(slide: ColorSlide & { assetId?: string }, deck: readonly DeckSlide[] | undefined, index: number): CollageSource | null;
/** The deep version of a light palette, for copy set on photographs. A dark palette comes back unchanged. */
export function deepTone(palette: { background: string; textColor: string; accent?: string }): { background: string; textColor: string; accent: string };
/** The starting sizes and room of a rich slide's type, by kind of layout, and a layout's plan with them applied. */
export const RICH_TYPE: Record<string, { heading: { size: number; height?: number }; body?: { size: number; height?: number }; columns?: { size: number } }>;
export function richPlan(plan: LayoutGeometry, layout: Layout): LayoutGeometry;
export function readsOverPicture(color: string, background: string, opacity: number): boolean;
export function richReach(slide: ColorSlide, edge: number, from: number, length: number): number;
export function richBenefit(slide: ColorSlide, color: string, at: number): string;
export function easedStops(top?: number): [number, number][];
export function circlePath(x: number, y: number, r: number): PathCommand[];
export type TextFamily = "slide" | "display" | "ui";
export type TextWeight = 400 | 700 | 800;
export type SlideMeasure = { wrap(text: string, width: number, size: number, weight: TextWeight, family: TextFamily): string[]; width(text: string, size: number, weight: TextWeight, family: TextFamily): number };
/** The slide field a row of drawn text belongs to. "chrome" is text Maple adds itself (list numerals, the quotation mark). */
export type TextRole = "heading" | "body" | "spec" | "button" | "footer" | "chrome";
export type DrawOp =
  | { op: "fill"; color: string }
  | { op: "rect"; color: string; x: number; y: number; width: number; height: number }
  /** A gradient of one colour: opaque at the `solid` edge, following `stops` ([distance from that edge 0..1, opacity]). */
  | { op: "fade"; color: string; x: number; y: number; width: number; height: number; solid: "bottom" | "top" | "left" | "right"; stops: [number, number][] }
  /** With `fade`, the outline is filled with a gradient of the colour instead: opaque at the bottom of the band from `y` to `y + height`, following `stops` upward. */
  | { op: "path"; color: string; commands: PathCommand[]; fade?: { y: number; height: number; stops: [number, number][] } }
  /** A round light of one colour centred on `x`,`y`: `stops` run from the centre to `r`. It is clipped by the slide. */
  | { op: "glow"; color: string; x: number; y: number; r: number; stops: [number, number][] }
  /** A quiet ornament: the outline filled at `opacity`, or stroked `weight` wide when a weight is given. */
  | { op: "shape"; color: string; opacity: number; weight?: number; commands: PathCommand[] }
  | { op: "pill"; color: string; filled: boolean; radius: number; x: number; y: number; width: number; height: number }
  /** A right-pointing arrow: a line `width` long centred on `y`, with a chevron head. */
  | { op: "arrow"; color: string; x: number; y: number; width: number; weight: number }
  | { op: "image"; mode: "cover"; x: number; y: number; width: number; height: number }
  /** One picture of a collage: the image of the deck's slide at position `slide`, scaled to cover the tile and clipped to `commands`. `color` shows until, or instead of, the picture. */
  | { op: "tile"; slide: number; color: string; x: number; y: number; width: number; height: number; radii: Radii; commands: PathCommand[]; /** A faint picture behind a rich slide: one that cannot be drawn is left out without a word. */ behind?: true }
  | { op: "logo"; x: number; y: number; size: number }
  | { op: "text"; text: string; x: number; y: number; size: number; weight: TextWeight; color: string; baseline: "top" | "middle" | "alphabetic"; align: "left" | "right" | "center"; family: TextFamily; role: TextRole; part: number };
/** `deck` is every slide of the deck, in order. Only the collage cover reads it; without it that cover is drawn as if the deck had no other pictures. */
export function composeSlide(slide: FitSlide & ColorSlide & { panelShape?: PanelShape }, index: number, total: number, hasMedia: boolean, measure: SlideMeasure, deck?: readonly DeckSlide[]): { layout: Layout; ops: DrawOp[] } | null;
