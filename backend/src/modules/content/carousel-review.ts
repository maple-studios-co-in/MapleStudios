import { z } from "zod";

export const directionSchema = z.enum(["field-guide", "photo-essay", "bold-type"]);
export type Direction = z.infer<typeof directionSchema>;
export const treatments: Record<Direction, string> = {
  "field-guide":
    "Alternate full-bleed action photos and bold, concise, high-contrast instructions. Show the sequence at different distances.",
  "photo-essay":
    "One photographic story. Vary framing across wide, medium and detail views with quiet short captions and restrained intertitles.",
  "bold-type":
    "Lead with short typographic statements. Contrast poster-like title cards and tight detail photographs with alternating brand colours.",
};
export type Source = { id: string; excerpt: string };
export type Fact = { id: string; source: string; text: string };

// The checker can cite only spans the application extracted from permission-checked
// evidence. An example, a competing post or a saved script cannot become proof.
export function evidenceBank(sources: Source[]): Fact[] {
  const bank: Fact[] = [];
  for (const source of sources) {
    if (!source.excerpt) continue;
    for (const line of source.excerpt.split(/(?<=[.!?。])\s+|\n+/u)) {
      const text = line.trim();
      if (text.length < 5 || text.length > 500 || bank.some((f) => f.text === text)) continue;
      bank.push({ id: "F" + (bank.length + 1), source: source.id, text });
      if (bank.length === 32) return bank;
    }
  }
  return bank;
}
const normalized = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function similarity(a: string, b: string) {
  const words = (s: string) =>
    new Set(
      normalized(s)
        .split(" ")
        .filter((w) => w.length > 2),
    );
  const x = words(a),
    y = words(b);
  return [...x].filter((w) => y.has(w)).length / Math.max(1, new Set([...x, ...y]).size);
}
const placeholder =
  /\b(?:aim for \d+ characters|standalone image direction|max \d+ (?:chars|characters)|editableids|one exact layout ID|input_data|placeholder|lorem ipsum|actual first line|one concrete campaign idea|avoid promises of|one paraphrased fact|specific close|reader question|ask a question|as an ai|describe the (?:image|scene)|insert (?:text|copy))\b/i;
const missingDestination =
  /\b(?:watch|view|stream|play|see|check out|open|tap|click|download|visit|scan|listen to|swipe up|head to)\b[^.!?\n]{0,55}\b(?:videos?|reels?|webinar|podcast|bio|link|website|site|app|qr code|file|pdf|e-?book|newsletter|tutorial)\b|\b(?:link in bio|our (?:latest |new )?(?:video|reel|podcast)|swipe up|video below)\b|https?:\/\//i;
export function editorialIssue(s: string) {
  if (/\b(?:click|tap) (?:here|to)\b/i.test(s))
    return "Give a self-contained instruction instead of a click-through.";
  if (placeholder.test(s)) return "Replace template instructions with reader-facing words.";
  if (missingDestination.test(s))
    return "Remove the external call to action. No destination was approved for this carousel.";
  if (/\b(?:guaranteed|guarantees?|always perfect|perfect every time)\b/i.test(s))
    return "Remove the unsupported promise.";
  return "";
}
const quantities = (s: string) =>
  [
    ...s
      .toLowerCase()
      .replace(/(\d+)(?:\s*[-–]\s*|\s+to\s+)(\d+)\s*(seconds?|minutes?|hours?|grams?|ml)\b/g, "$1 $3 to $2 $3")
      .replace(
        /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b(?=\s+(?:seconds?|minutes?|hours?|days?|weeks?|grams?|ml)\b)/g,
        (m) => String("zero one two three four five six seven eight nine ten".split(" ").indexOf(m)),
      )
      .matchAll(
        /\d+(?:[.,:]\d+)*\s*(?:%|°[cf]|(?:seconds?|secs?|s|minutes?|mins?|hours?|days?|weeks?|grams?|mg|g|ml|oz|kg|cups?|tsp|tbsp|l|x)\b)?/gi,
      ),
  ].map((m) =>
    m[0]
      .replace(/\s/g, "")
      .replace(/(seconds?|secs?)$/, "s")
      .replace(/minutes?$/, "min")
      .replace(/grams?$/, "g")
      .replace(/^(\d+)min$/, (_, v) => Number(v) * 60 + "s"),
  );
export function unsupportedNumber(text: string, proof: string) {
  const allowed = new Set(quantities(proof));
  return quantities(text).find((n) => !allowed.has(n));
}
export function pictureIssue(prompts: string[]) {
  for (const [i, p] of prompts.entries()) {
    if (
      placeholder.test(p) ||
      /\.(png|jpe?g|webp)\b|\|.*\|/i.test(p) ||
      /\b(?:caption|headline|label|typography|title)\s*:|\b(?:render|add|include|write|display) (?:a |the )?(?:text|logo|caption|label)\b/i.test(
        p,
      )
    )
      return "Describe only what the camera sees. Omit every caption, label and template instruction.";
    if (prompts.slice(0, i).some((other) => similarity(p, other) > 0.68))
      return "These pictures repeat. Change subject action, camera angle and distance.";
  }
  return "";
}

// A short guide benefits from an explicit source per instruction. Preserve source
// order and prefer the more precise sentence when adjacent timings overlap.
export function guideBeats(bank: Fact[], sequence: { id: string; picture: boolean; role: string }[]) {
  const candidates: Fact[] = [];
  for (const fact of bank) {
    const prev = candidates.at(-1);
    const nums = quantities(fact.text);
    if (
      prev &&
      prev.source === fact.source &&
      nums.some((n) => quantities(prev.text).includes(n)) &&
      similarity(prev.text, fact.text) > 0.12
    ) {
      if (nums.length > quantities(prev.text).length) candidates[candidates.length - 1] = fact;
    } else candidates.push(fact);
  }
  let next = 0;
  return sequence.map((s, i) => {
    const focus = candidates[next];
    if (!s.picture) next++;
    return {
      ...s,
      ...(focus ? { focus } : {}),
      purpose:
        i === 0
          ? "Ask about the specific task"
          : s.picture
            ? "Introduce the next action in a few words"
            : s.role === "closing"
              ? "End with the practical next step"
              : "Teach this source point in plain words",
    };
  });
}
