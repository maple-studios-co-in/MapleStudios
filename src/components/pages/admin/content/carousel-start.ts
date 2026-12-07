/**
 * The one-box start: what a person types about a carousel, turned into the content item to create.
 * Pure. The item is created with the existing route; nothing here talks to a generator.
 */
export const startTopicLimit = 6000;
const titleLimit = 90;

/** A link on its own gets a title that says where it points; a link inside a sentence is left in the sentence. */
function linkTitle(text: string) {
  if (!/^https?:\/\/\S+$/i.test(text)) return null;
  try { return `Carousel from ${new URL(text).hostname.replace(/^www\./, "")}`; } catch { return null; }
}

/** A title from the first line or sentence of what was typed, cut at a word. */
export function titleFromTopic(topic: string): string {
  const text = topic.replace(/\s+/g, " ").trim();
  if (!text) return "Untitled carousel";
  const link = linkTitle(text);
  if (link) return link;
  const firstLine = topic.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).find(Boolean) ?? text;
  const sentence = firstLine.match(/^.{12,}?[.!?](?=\s|$)/)?.[0] ?? firstLine;
  const clean = sentence.replace(/[.!?:;,\s]+$/, "");
  if (clean.length <= titleLimit) return clean;
  const cut = clean.slice(0, titleLimit + 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[,:;\s]+$/, "")}…`;
}

export type StartRequest = { title: string; brief: string; format: "carousel"; channels: string[]; ownerId?: string };
/**
 * The item to create: the title, everything that was typed as the brief (which is what the generator
 * reads), the carousel format and one channel. The person who made it owns it where they may assign.
 */
export function startRequest(topic: string, options: { channel?: string; ownerId?: string } = {}): StartRequest {
  const brief = topic.trim().slice(0, startTopicLimit);
  return { title: titleFromTopic(brief), brief, format: "carousel", channels: [options.channel ?? "instagram"], ...(options.ownerId ? { ownerId: options.ownerId } : {}) };
}
