import type { Asset, Channel, Item } from "../api";
import type { CarouselRequestOptions, Guidance, ResolvedBrief, SkillUse } from "../carousel-brief";
import type { EstimateCharacter } from "./character-options";
import type { ImageEstimate, ImageRequest } from "./image-options";
import type { CarouselSlide, MediaLoader as CarouselMediaLoader } from "../carousel-renderer";

export type Slide = CarouselSlide;
export type MediaLoader = CarouselMediaLoader<Asset>;
/**
 * The deck a slide belongs to, for the layouts that draw from it: a collage cover is made of the
 * pictures on the deck's other slides, so drawing it needs every slide and a way to find each one's asset.
 */
export type DeckContext = { slides: readonly Slide[]; assetFor: (slide: Slide) => Asset | undefined };
export type CarouselOptions = CarouselRequestOptions;
export type CarouselNotes = { takeaway?: string; assumptions: string[]; proofWanted: { slideId: string; need: string }[]; decisions: string[] };
export type SavedVersion = { revision: number; slides: Slide[]; updatedAt: string; updatedBy: string };
export type Deck = {
  schemaVersion: 1; deckId: string; revision: number; title: string; width: number; height: number;
  slides: Slide[]; storyboardApproved: boolean; versions?: SavedVersion[];
};
export type Studio = { deck: Deck; /** Whose slides these are, for a project other than Maple's own. */ brand?: { name: string; footer: string }; capabilities: { artDirection?:boolean; modelOverride?:boolean; edit: boolean; export: boolean; generate: boolean }; assets?: Asset[] };
export type JobKind = "storyboard" | "image" | "carousel";
export type Job = {
  options?: {productMode?: "place"|"match"; picture?: ImageRequest["picture"]; agentChannel?: Channel; direction?: CarouselOptions["direction"]; slideCount?: number; imageCount?: number };
  steps?: {stage: string; state: "sent" | "complete"}[];
  _id: string; kind: JobKind; slideId?: string;
  state: "queued" | "running" | "generated" | "applied" | "failed" | "uncertain" | "cancelled";
  revision?: number; error?: string; result?: Slide[]; assets?: Asset[];
  reservationMicros?: number; costMicros?: number; cacheHit?: boolean; cancelRequested?: boolean;
  progress?: { stage: string; completedImages: number; totalImages: number };
  resultStyle?: { id: string; revision: number; name: string };
  quality?: { checks: string[]; warnings: string[]; repairs?: string[] };
  notes?: CarouselNotes; brief?: ResolvedBrief; skills?: SkillUse[];
  /** The text for under the post, written with the slides. Using the result fills an empty caption and never replaces one. */
  caption?: string;
  /** The character the run used, where the server records one. */
  character?: EstimateCharacter;
};
export type Estimate = {
  imageModel?:string; photoRequests?:number;
  brief?: ResolvedBrief; ready?: boolean; guidance?: Guidance; repairReserveMicros?: number; skills?: SkillUse[];
  options?: CarouselOptions; contextToken?: string; slideCount?: number; imageCount?: number; stages?: string[];
  reservationMicros?: number; model: string; revision: number; kind: JobKind; slideId?: string;
  /** What the run will generate as images and what is held for them. Carousel and single-image estimates only. */
  image?: ImageEstimate;
  /** The size, quality and character a single-image estimate was made for. */
  imageOptions?: ImageRequest;
  /** The character the run will use, where one was chosen and the server offers characters. */
  character?: EstimateCharacter;
  /** True when the run will open on a cover made of the other slides' pictures, which takes no illustration of its own. */
  collageCover?: boolean;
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
  /**
   * Set when the item was just made from the one-box start: the style chosen there, and, for someone
   * who may generate, the cost check opened straight away. Nothing is set aside or spent by opening it.
   */
  start?: { styleId?: string; generate?: boolean; agentChannel?: Channel };
  /** Called once the studio has acted on `start`, so the item view can forget it. */
  onStartUsed?: () => void;
};

/** The one project where generating with AI is switched on for now. Used only to say why it is not offered elsewhere. */
export const marketingProjectId = "6b0edcdd63642319d8242c9b";
/**
 * A native select drawn like the app's own select: the same height, border and chevron, so the two
 * kinds look alike wherever they sit side by side. The chevron is a small inline picture.
 */
export const selectClass =
  "h-9 w-full appearance-none rounded-md border border-input bg-background bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%2024%2024%27%20fill=%27none%27%20stroke=%27%23737373%27%20stroke-width=%272%27%20stroke-linecap=%27round%27%20stroke-linejoin=%27round%27%3E%3Cpath%20d=%27m6%209%206%206%206-6%27/%3E%3C/svg%3E')] bg-[length:1rem_1rem] bg-[position:right_0.625rem_center] bg-no-repeat pl-3 pr-8 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
/** A native checkbox at the size and colour of the app's own. */
export const checkboxClass = "size-4 shrink-0 accent-primary";
export const usd = (micros: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(micros / 1_000_000);
export const jobKindLabel = (kind: JobKind) => (kind === "carousel" ? "Complete carousel" : kind === "image" ? "One illustration" : "Slide copy");

/**
 * At phone width every control is at least 40px in both directions. Applied to the item view, the
 * studio's dialogs and the Content page. The click-to-edit areas on the canvas keep the size of the
 * text they cover, the editor that sits over text on the canvas keeps that text's size, and a checkbox
 * is reached through its label.
 */
export const touchTargets =
  "max-sm:[&_button:not([data-region]):not([role=checkbox])]:min-h-10 max-sm:[&_button:not([data-region]):not([role=checkbox])]:min-w-10 max-sm:[&_a[href]]:min-h-10 max-sm:[&_select]:min-h-10 max-sm:[&_input:not([type=checkbox]):not(.sr-only):not([data-canvas-editor])]:min-h-10 max-sm:[&_summary]:min-h-10 max-sm:[&_summary]:content-center max-sm:[&_label:has([type=checkbox])]:min-h-10 max-sm:[&_label:has([role=checkbox])]:min-h-10 max-sm:[&_[role=tablist]]:h-auto";
