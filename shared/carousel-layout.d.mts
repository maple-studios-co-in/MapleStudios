export type Layout = "cover" | "split" | "editorial" | "quote" | "steps" | "closing" | "panel-left" | "panel-right" | "panel-bottom" | "band-top" | "list" | "stat" | "compare" | "testimonial";
export type PanelShape = "curve" | "straight" | "slant";
export type AccentStyle = "benefit" | "button" | "both";
export type LayoutBox = { x: number; y: number; width: number; height: number; size: number };
export type LayoutGeometry = {
  heading: LayoutBox; body: LayoutBox; media?: LayoutBox;
  /** Full-bleed layouts only. */
  bleed?: true; panel?: "side" | "bottom" | "band"; spec?: LayoutBox; button?: LayoutBox;
  flow?: { top: number; bottom: number; gap: number; ruleGap: number; align: "top" | "center" | "bottom" };
  header?: { x: number; right: number; chip: boolean }; footer?: { x: number; right: number; text: LayoutBox; strip: boolean };
  /** Newer typographic layouts only. */
  list?: { numberX: number; gap: number; after: number }; columns?: [LayoutBox, LayoutBox]; divider?: LayoutBox; columnGap?: number; columnsAfter?: number;
  follow?: { ruleGap: number; rule: LayoutBox; bodyGap: number }; mark?: LayoutBox;
};
export type LayoutEntry = { id: Layout; name: string; kind: "typographic" | "full-bleed"; media: "none" | "optional" | "required"; placement: "boxed" | "side" | "fills" | "none"; slots: ("heading" | "body" | "spec" | "button")[]; body: "plain" | "lines" | "two-blocks"; description: string };
export const layoutCatalog: LayoutEntry[];
export const carouselLayouts: LayoutEntry[];
export function footerGeometry(layout: Layout | undefined): { rule: LayoutBox; text: LayoutBox; right: number; baseline: number; countBaseline: number };
export const layoutIds: Layout[];
export const panelShapes: PanelShape[];
export function isBleedLayout(layout: string | undefined): boolean;
export type PathCommand = ["M" | "L", number, number] | ["Q", number, number, number, number] | ["Z"];
export function sidePanelPath(side: "left" | "right", shape?: PanelShape): PathCommand[];
export function arrangeFlow(plan: LayoutGeometry, heights: { heading: number; body: number; spec: number; button: number }): { top: number; rule: number; bottom: number; heading?: number; body?: number; spec?: number; button?: number };
export function layoutGeometry(layout: Layout | undefined, hasMedia: boolean): LayoutGeometry;
export function listItems(body: string): string[];
export function compareColumns(body: string): { label: string; text: string }[];
type FitSlide = { heading: string; body: string; assetId?: string; layout?: Layout; spec?: string; button?: string; footer?: string; headingCase?: "upper" };
export function headingText(slide: { heading: string; headingCase?: "upper" }): string;
export function checkCarouselFit(slide: FitSlide): { layout: Layout | undefined; valid: boolean; issues: string[] };

export function contrastRatio(a:string,b:string):number;
type ColorSlide = { background: string; textColor: string; accent?: string; accentStyle?: AccentStyle };
export function slideColors(slide: ColorSlide): { accent: string; benefit: string; label: string; display: string; buttonFilled: boolean; buttonText: string };
export type TextFamily = "slide" | "ui";
export type SlideMeasure = { wrap(text: string, width: number, size: number, bold: boolean, family: TextFamily): string[]; width(text: string, size: number, bold: boolean, family: TextFamily): number };
export type DrawOp =
  | { op: "fill"; color: string }
  | { op: "rect"; color: string; x: number; y: number; width: number; height: number }
  | { op: "fade"; color: string; x: number; y: number; width: number; height: number }
  | { op: "path"; color: string; commands: PathCommand[] }
  | { op: "pill"; color: string; filled: boolean; x: number; y: number; width: number; height: number }
  | { op: "image"; mode: "cover"; x: number; y: number; width: number; height: number }
  | { op: "logo"; x: number; y: number; size: number }
  | { op: "text"; text: string; x: number; y: number; size: number; bold: boolean; color: string; baseline: "top" | "middle" | "alphabetic"; align: "left" | "right"; family: TextFamily };
export function composeSlide(slide: FitSlide & ColorSlide & { panelShape?: PanelShape }, index: number, total: number, hasMedia: boolean, measure: SlideMeasure): { layout: Layout; ops: DrawOp[] } | null;
