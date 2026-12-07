import type { Asset, Channel, Item } from "../api";
import type { CarouselRequestOptions, Guidance, ResolvedBrief, SkillUse } from "../carousel-brief";
import type { EstimateCharacter } from "./character-options";
import type { ImageEstimate, ImageRequest } from "./image-options";
import type { CarouselSlide, MediaLoader as CarouselMediaLoader } from "../carousel-renderer";

export type Slide = CarouselSlide;
export type MediaLoader = CarouselMediaLoader<Asset>;
export type CarouselOptions = CarouselRequestOptions;
export type CarouselNotes = { takeaway?: string; assumptions: string[]; proofWanted: { slideId: string; need: string }[]; decisions: string[] };
export type SavedVersion = { revision: number; slides: Slide[]; updatedAt: string; updatedBy: string };
export type Deck = {
  schemaVersion: 1; deckId: string; revision: number; title: string; width: number; height: number;
  slides: Slide[]; storyboardApproved: boolean; versions?: SavedVersion[];
};
export type Studio = { deck: Deck; capabilities: { edit: boolean; export: boolean; generate: boolean }; assets?: Asset[] };
export type JobKind = "storyboard" | "image" | "carousel";
export type Job = {
  _id: string; kind: JobKind; slideId?: string;
  state: "queued" | "running" | "generated" | "applied" | "failed" | "uncertain" | "cancelled";
  revision?: number; error?: string; result?: Slide[]; assets?: Asset[];
  reservationMicros?: number; costMicros?: number; cacheHit?: boolean; cancelRequested?: boolean;
  progress?: { stage: string; completedImages: number; totalImages: number };
  resultStyle?: { id: string; revision: number; name: string };
  quality?: { checks: string[]; warnings: string[]; repairs?: string[] };
  notes?: CarouselNotes; brief?: ResolvedBrief; skills?: SkillUse[];
  /** The character the run used, where the server records one. */
  character?: EstimateCharacter;
};
export type Estimate = {
  brief?: ResolvedBrief; ready?: boolean; guidance?: Guidance; repairReserveMicros?: number; skills?: SkillUse[];
  options?: CarouselOptions; contextToken?: string; slideCount?: number; imageCount?: number; stages?: string[];
  reservationMicros?: number; model: string; revision: number; kind: JobKind; slideId?: string;
  /** What the run will generate as images and what is held for them. Carousel and single-image estimates only. */
  image?: ImageEstimate;
  /** The size, quality and character a single-image estimate was made for. */
  imageOptions?: ImageRequest;
  /** The character the run will use, where one was chosen and the server offers characters. */
  character?: EstimateCharacter;
};
export type GenerationRequest = { options?: CarouselOptions | ImageRequest; contextToken?: string; revision: number; eventId: string; kind: JobKind; slideId?: string };
export type StudioProps = {
  item: Item;
  projectId: string;
  active: boolean;
  canEdit: boolean;
  canUpload: boolean;
  otherDirty: boolean;
  uploadsEnabled: boolean;
  onUpload: (file: File) => Promise<Asset | null>;
  onSaved: (channel?: Channel) => Promise<void>;
  reportDirty: (section: string, dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  /**
   * True while the item around the studio is busy with something else or is out of date. The studio
   * then refuses every edit, save, shortcut and dialog action, wherever it was triggered from.
   */
  locked?: boolean;
};

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
export const usd = (micros: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(micros / 1_000_000);
export const jobKindLabel = (kind: JobKind) => (kind === "carousel" ? "Complete carousel" : kind === "image" ? "Image" : "Storyboard");

/**
 * At phone width every control is at least 40px in both directions. Applied to the item view, the
 * studio's dialogs and the Content page. The click-to-edit areas on the canvas keep the size of the
 * text they cover, the editor that sits over text on the canvas keeps that text's size, and a checkbox
 * is reached through its label.
 */
export const touchTargets =
  "max-sm:[&_button:not([data-region]):not([role=checkbox])]:min-h-10 max-sm:[&_button:not([data-region]):not([role=checkbox])]:min-w-10 max-sm:[&_a[href]]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_input:not([type=checkbox]):not(.sr-only):not([data-canvas-editor])]:min-h-10 max-sm:[&_summary]:min-h-10 max-sm:[&_summary]:content-center max-sm:[&_label:has([type=checkbox])]:min-h-10 max-sm:[&_label:has([role=checkbox])]:min-h-10 max-sm:[&_[role=tablist]]:h-auto";
