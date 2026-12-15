/**
 * Names for the files a person downloads: the creative's own title, so a designer can hand them over as they are. Letters of any
 * script are kept; anything a file system may refuse becomes a hyphen. Pure.
 */
export function fileStem(title: string, fallback = "carousel"): string {
  const stem = title.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return Array.from(stem).slice(0, 60).join("").replace(/-+$/, "") || fallback;
}
/** One slide's file: the title, then its place in the deck with as many digits as the deck needs, so files sort in order. */
export function slideFile(title: string, position: number, total: number, extension: string, poster = false): string {
  return `${fileStem(title)}-${String(position + 1).padStart(Math.max(2, String(total).length), "0")}${poster ? "-poster" : ""}.${extension}`;
}
