export type Layout = "cover" | "split" | "editorial" | "quote" | "steps" | "closing";
export type LayoutBox = { x: number; y: number; width: number; height: number; size: number };
export type LayoutGeometry = { heading: LayoutBox; body: LayoutBox; media?: LayoutBox };
export function layoutGeometry(layout: Layout | undefined, hasMedia: boolean): LayoutGeometry;
export function checkCarouselFit(slide: { heading: string; body: string; assetId?: string; layout?: Layout }): { layout: Layout | undefined; valid: boolean; issues: string[] };

export function contrastRatio(a:string,b:string):number;
