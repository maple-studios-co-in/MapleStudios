// Browser-safe and deterministic. No database, Node, HTML, remote fonts or model-supplied markup.
// Positions are percentages of a 4:5 canvas. Font sizes are maxima at 1080px.
import type { PathCommand, DrawOp, Layout, SlideMeasure } from "./carousel-layout.mjs";

export type TextFrame = { x: number; y: number; width: number; size: number };
export type Composition = {
  heading: TextFrame;
  body: TextFrame;
  align: "left" | "center" | "right";
  shade: "top" | "bottom" | "left" | "right" | "none";
  photo: { zoom: number; x: number; y: number; opacity: number };
  // Each stroke is a list of coordinate pairs, not a string interpreted as SVG.
  strokes: number[][][];
  artwork?: {
    x: number;
    y: number;
    width: number;
    height: number;
    paths: { ink: "ink" | "paper" | "accent"; weight: number; commands: PathCommand[] }[];
  };
  headingWeight?: 400 | 700 | 800;
  leading?: number;
  treatment?: "poster" | "folio" | "guide" | "product";
  weight: number;
  captionBand?: boolean;
  masthead?: boolean;
  /** Signs the slide with Maple's mark and name. Ignored on a slide made for a brand. */
  mark?: boolean;
  showBrand: boolean;
};
type Card = {
  layout?: Layout;
  layers?: Composition;
  background: string;
  textColor: string;
  accent?: string;
  brand?: string;
  heading: string;
  body: string;
  headingCase?: "upper";
  type?: string;
  spec?: string;
  button?: string;
  assetId?: string;
};
export function fadeStops(opacity: number, product: boolean): [number, number][];
export function canLayer(s: Card): boolean;
export function startComposition(s: Card): Composition;
export function composeLayers(
  s: Card,
  index: number,
  total: number,
  media: boolean,
  measure: SlideMeasure,
): { layout: Layout; ops: DrawOp[] } | null;
