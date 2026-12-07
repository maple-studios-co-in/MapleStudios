/** Choosing a style's reference images from what is stored in Maple. Pure: the picker's own state rules. */
export type StyleReference = { projectId: string; assetId: string };
export type StoredImage = { assetId: string; itemId: string; title: string; mime: string; size: number };
export const referenceLimit = 3;

const same = (a: StyleReference, b: StyleReference) => a.projectId === b.projectId && a.assetId === b.assetId;
export const isChosen = (chosen: StyleReference[], reference: StyleReference) => chosen.some((item) => same(item, reference));

/**
 * The list after an image is clicked: removed if it was chosen, added at the end if there is room.
 * A fourth image is not added, and the list is returned unchanged so the caller can tell.
 */
export function toggleReference(chosen: StyleReference[], reference: StyleReference): StyleReference[] {
  if (isChosen(chosen, reference)) return chosen.filter((item) => !same(item, reference));
  return chosen.length >= referenceLimit ? chosen : [...chosen, reference];
}

/** A page of stored images joined to what is already listed, each image once, in the order received. */
export function mergeImages(listed: StoredImage[], page: StoredImage[]): StoredImage[] {
  const seen = new Set(listed.map((image) => image.assetId));
  return [...listed, ...page.filter((image) => !seen.has(image.assetId) && seen.add(image.assetId))];
}

const megabytes = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const kinds: Record<string, string> = { "image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WebP" };

/** What to call an image: the creative it belongs to, with its type and size; or, for one that is not in the list, a plain fallback. */
export function imageLabel(image: StoredImage | undefined): string {
  if (!image) return "Stored image";
  return `${image.title.trim() || "Untitled creative"} · ${kinds[image.mime] ?? "Image"}, ${megabytes(image.size)}`;
}
