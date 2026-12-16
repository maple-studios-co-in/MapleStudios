/**
 * The size and quality of generated illustrations: the choices the estimate route accepts, the
 * project's defaults, and how the hold the estimate returns is put into words. Pure.
 */
import type { ImageChoice, ImageQuality, ImageSize } from "../carousel-brief";

export const imageSizes: { id: ImageSize; label: string; pixels: string }[] = [
  { id: "square", label: "Square", pixels: "1024 × 1024" },
  { id: "portrait", label: "Portrait", pixels: "1024 × 1536" },
];
export const imageQualities: { id: ImageQuality; label: string }[] = [
  { id: "low", label: "Low" }, { id: "medium", label: "Medium" }, { id: "high", label: "High" },
];
/** The most illustrations one run may ask for. The per-run spending cap can refuse fewer; the server says so. */
export const maxIllustrations = 10;
/** What the server uses when a project has saved no default. */
export const fallbackImageChoice: ImageChoice = { imageSize: "square", imageQuality: "low" };

const isSize = (value: unknown): value is ImageSize => imageSizes.some((size) => size.id === value);
const isQuality = (value: unknown): value is ImageQuality => imageQualities.some((quality) => quality.id === value);

/** The project's saved defaults, with the server's fallback for anything missing or unknown. */
export function defaultImageChoice(defaults: unknown): ImageChoice {
  const saved = defaults && typeof defaults === "object" ? (defaults as Record<string, unknown>) : {};
  return { imageSize: isSize(saved.imageSize) ? saved.imageSize : fallbackImageChoice.imageSize, imageQuality: isQuality(saved.imageQuality) ? saved.imageQuality : fallbackImageChoice.imageQuality };
}

/** Illustration counts on offer for a deck of this many slides: none up to one per slide, capped at the route's limit. */
export function illustrationChoices(slideCount: number): number[] {
  const most = Math.max(0, Math.min(maxIllustrations, Math.floor(slideCount) || 0));
  return Array.from({ length: most + 1 }, (_, n) => n);
}
/**
 * How many illustrations a run asks for when nobody chose a number: about half the slides, so pictures and
 * typographic slides alternate. Never more than the deck has room for, and where it can, one free slide is
 * left over, because a style that opens on a cover made from the other pictures gives that cover none of its own.
 */
export function automaticIllustrations(slideCount: number, free: number): number {
  const count = Math.max(0, Math.floor(slideCount) || 0), room = Math.max(0, Math.floor(free) || 0);
  if (!count || !room) return 0;
  return Math.min(Math.max(1, Math.round(count / 2)), maxIllustrations, room > 1 ? room - 1 : room);
}
/** How many slides of the next run can take a new illustration, and why the others cannot. */
export type IllustrationRoom = { free: number; protectedSlides: number; keptImages: number };
/**
 * The server's rule for a complete carousel, applied to the saved deck: a protected slide (locked, or a
 * video) keeps its place and is never illustrated, and where the project reuses existing images first,
 * a slide that already has one keeps it. Every other position, up to the slide count, can take one.
 */
export function illustrationRoom(saved: { locked?: boolean; type?: string; assetId?: string }[], slideCount: number, reuseFirst: boolean): IllustrationRoom {
  let protectedSlides = 0, keptImages = 0;
  const count = Math.max(0, Math.floor(slideCount) || 0);
  for (let position = 0; position < count; position++) {
    const slide = saved[position];
    if (!slide) continue;
    if (slide.locked || slide.type === "video") protectedSlides++;
    else if (reuseFirst && slide.type === "image" && slide.assetId) keptImages++;
  }
  return { free: count - protectedSlides - keptImages, protectedSlides, keptImages };
}
/** The server's own sentence when it refuses a run for asking for more illustrations than there is room for. */
export const isIllustrationRoomRefusal = (message: string | undefined) => !!message && /empty, unprotected slides|room for \d+ new illustration/i.test(message);
/** Why this many illustrations will be refused and what to do about it, or null when there is room. */
export function illustrationRoomMessage(room: IllustrationRoom, slideCount: number, imageCount: number): string | null {
  if (imageCount <= room.free) return null;
  const reasons = [
    room.protectedSlides ? `${room.protectedSlides} ${room.protectedSlides === 1 ? "is" : "are"} protected` : "",
    room.keptImages ? `${room.keptImages} ${room.keptImages === 1 ? "keeps the image it has" : "keep the images they have"}` : "",
  ].filter(Boolean).join(" and ");
  const fixes = [room.protectedSlides ? "unprotect a slide" : "", room.keptImages ? "remove a slide's image" : ""].filter(Boolean).join(" or ");
  const can = room.free <= 0 ? `None of the ${slideCount} slides can take a new illustration` : `Only ${room.free} of the ${slideCount} slides can take a new illustration`;
  const choose = room.free <= 0 ? "Choose no illustrations" : `Choose ${room.free} or fewer`;
  return `${can}${reasons ? `: ${reasons}` : ""}. ${choose}${fixes ? `, or ${fixes} and save first` : ""}.`;
}
/**
 * A refusal that is about the illustrations alone, where the same run without them would be accepted: no room for
 * them, the image connection switched off, or uploads not ready. An automatic count steps back to none on these.
 */
export const illustrationsUnavailable = (message: string | undefined) => isIllustrationRoomRefusal(message) || (!!message && /pictures are not switched on|media recovery must be ready/i.test(message));
export const clampIllustrations = (imageCount: number, slideCount: number) => Math.max(0, Math.min(imageCount, slideCount, maxIllustrations));

/** A change to the size or quality that keeps the other and ignores anything the route would refuse. */
export function withImageChoice(current: ImageChoice, patch: { imageSize?: unknown; imageQuality?: unknown }): ImageChoice {
  return { imageSize: isSize(patch.imageSize) ? patch.imageSize : current.imageSize, imageQuality: isQuality(patch.imageQuality) ? patch.imageQuality : current.imageQuality };
}

export type PictureRequest = { mode: "generate" | "edit" | "add" | "reference" | "mask"; maskIds?: string[]; slideIds: string[]; referenceIds: string[] };
export type ImageRequest = ImageChoice & { characterId?: string; picture?: PictureRequest };
/** The options a single-image request carries, and the same as estimate query parameters. A character is named only when one is chosen. */
export const imageRequest = (choice: ImageChoice, characterId?: string, picture?: PictureRequest): ImageRequest => ({ ...(picture ? { picture } : {}), imageSize: choice.imageSize, imageQuality: choice.imageQuality, ...(characterId ? { characterId } : {}) });
export const imageQuery = (choice: ImageChoice, characterId?: string, picture?: PictureRequest) => {
  const query = new URLSearchParams({ imageSize: choice.imageSize, imageQuality: choice.imageQuality, ...(characterId ? { characterId } : {}) });
  if (picture) {
    query.set("pictureMode", picture.mode);
    query.set("slideIds", picture.slideIds.join(","));
    if (picture.maskIds) query.set("maskIds", picture.maskIds.join(","));
    if (picture.referenceIds.length) query.set("referenceIds", picture.referenceIds.join(","));
  }
  return query.toString();
};

/** True when a single-image estimate on screen was made for a different size, quality or character than is now chosen. */
export function imageEstimateStale(estimated: Partial<ImageRequest> | undefined, current: ImageChoice, characterId?: string, picture?: PictureRequest) {
  return !!estimated && (JSON.stringify(estimated.picture) !== JSON.stringify(picture) || estimated.imageSize !== current.imageSize || estimated.imageQuality !== current.imageQuality || (estimated.characterId ?? "") !== (characterId ?? ""));
}

export type ImageEstimate = {
  targets?: { slideId: string; editing: boolean; masked?: boolean; references: number; displaced: number; holdMicros?: number; layout?: string; boxed?: string }[];
  /** One picture only: the layout its slide moves to so the picture fills it, or `boxed` when the copy is too long for that. */
  layout?: string; boxed?: "copy" | "layout";
  size?: string; quality?: string; pixels?: string; count?: number; continuity?: boolean; references?: number; referencesSkipped?: number;
  /** How many of `references` are the chosen character's. */
  characterReferences?: number;
  /** Style reference images left out to make room for the character's. Present only when some were. */
  referencesDisplaced?: number;
  /** Per image and in total. Present only for people who may see costs. */
  holdMicros?: number; totalHoldMicros?: number;
};
export const describeChoice = (size: string | undefined, quality: string | undefined, pixels?: string) => {
  const known = imageSizes.find((entry) => entry.id === size);
  return [known?.label ?? size, pixels?.replace("x", " × ") ?? known?.pixels, quality ? `${imageQualities.find((entry) => entry.id === quality)?.label.toLowerCase() ?? quality} quality` : ""].filter(Boolean).join(" · ");
};

/**
 * The image part of an estimate as sentences: what will be generated, what is held for it, and what
 * is sent with each request. Returns nothing for a run that generates no image.
 */
export function imageEstimateLines(image: ImageEstimate | undefined, money: (micros: number) => string): string[] {
  if (!image || !image.count) return [];
  const count = image.count, plural = count === 1 ? "" : "s";
  const lines = [`${count} illustration${plural}: ${describeChoice(image.size, image.quality, image.pixels)}.`];
  if (image.continuity) lines.push("Later photos use the first as a visual reference. This is included in the estimate.");
  if (image.holdMicros !== undefined) {
    const total = image.totalHoldMicros ?? image.holdMicros * count;
    lines.push(image.continuity ? `Set aside for all photos including references: ${money(total)}.` : count === 1 ? `Set aside for it: ${money(image.holdMicros)}.` : `Set aside for them: ${money(image.holdMicros)} each, ${money(total)} in total.`);
  }
  if (image.references) {
    const fromCharacter = Math.min(image.characterReferences ?? 0, image.references), fromStyle = image.references - fromCharacter;
    const kinds = [fromCharacter ? `${fromCharacter} of the character` : "", fromStyle ? `${fromStyle} of the style` : ""].filter(Boolean).join(" and ");
    lines.push(fromCharacter
      ? `${image.references} reference image${image.references === 1 ? " is" : "s are"} sent with each one (${kinds})${image.holdMicros !== undefined ? ", and counted in what is set aside" : ""}.`
      : `${image.references} style reference image${image.references === 1 ? " is" : "s are"} sent with each one.`);
  }
  if (image.layout) lines.push("The picture fills the slide and the slide's text moves onto it.");
  if (image.boxed === "copy") lines.push("This slide's copy is too long to sit on a picture, so the picture does not fill the slide. Shorten the copy first if you want the picture to fill the slide.");
  if (image.boxed === "layout") lines.push("This slide's layout arranges its text as a list, columns or a figure and has no place for a picture, so the picture does not fill the slide. Choose a text-on-picture layout first if you want it to fill the slide.");
  if (image.referencesDisplaced) lines.push(`${image.referencesDisplaced} of the style's reference image${image.referencesDisplaced === 1 ? " is" : "s are"} left out to make room for the character's; the style's art direction still travels as text.`);
  if (image.referencesSkipped) lines.push(`${image.referencesSkipped} reference image${image.referencesSkipped === 1 ? " was" : "s were"} left out because ${image.referencesSkipped === 1 ? "it is" : "they are"} not available to you in this project.`);
  return lines;
}
