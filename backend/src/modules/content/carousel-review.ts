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
const clockTimes =
  /(?<![\d.:])(?:(?:[01]?\d|2[0-3])[:.][0-5]\d\s*(?:[ap]\.?m\b\.?|o['’]clock\b)?|(?:1[0-2]|[1-9])\s*(?:[ap]\.?m\b\.?|o['’]clock\b))(?!\s*(?:%|[\d:]|(?:seconds?|secs?|minutes?|mins?|hours?|grams?|kg|g|ml|l|x|times|million|billion|crore|lakh|points?)\b))/gi;
const clock = (time: string) => {
  const [, hour, minute = "00"] = time.match(/(\d+)(?:[:.](\d\d))?/)!;
  return (Number(hour) % 12) + ":" + minute;
};
const small = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
/** What a post calls its own points. A number on one of these says how the post is laid out, not how the world is. */
const pointWords = "answer check clue cue detail example fix habit idea lesson mistake part place point question reason rule sign step stop thing tip way word".split(" ");
const plainWords = "basic clear common easy honest key little more other practical quick real short simple small useful".split(" ");
/** Words after which a number is a measurement, a share or an amount, whoever wrote it. */
const measure =
  /^(?:percent|per|pc|in|of|out|to|and|or|x|times|fold|million|billion|thousand|hundred|lakhs?|crores?|rupees?|rs|inr|usd|dollars?|euros?|pounds?|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|grams?|mg|g|ml|oz|kg|cups?|tsp|tbsp|l|km|m|cm|mm|points?|stars?)$/;
const singular = (word: string) => (word.length > 3 ? word.replace(/(?:ies)$/, "y").replace(/([^s])s$/, "$1") : word);
/** Plain whole numbers with the words they count, such as "10 checks" or "three quiet shops". */
const counts = (text: string) =>
  [
    ...text
      .toLowerCase()
      .matchAll(
        new RegExp("(?<![\\p{L}\\p{N}.,:/%₹$€£])(?<!(?:rs|inr|usd)\\.?\\s?)(?<![₹$€£]\\s)(\\d{1,3}|" + small.join("|") + ")(?![\\p{L}\\p{N}%]|[.,:/]\\d)((?:[ -][\\p{L}'’]+){1,3})", "gu"),
      ),
  ].flatMap((m) => {
    const words = m[2]!.trim().split(/[ -]/);
    return measure.test(words[0]!) ? [] : [{ found: m[1]!, n: small.includes(m[1]!) ? small.indexOf(m[1]!) + 1 : Number(m[1]), words: words.map(singular), index: m.index }];
  });
/**
 * The copy without the numbers that only set its scene or name its own parts: a time of day and a count that the saved script gives
 * ("9:40 pm", "ten checks"), and the label of a step ("Step 2"). Nobody can look these up, so they need no source. A percentage, an
 * amount of money, a share, a duration and any other measurement stay, and need a fact even when the script states them: the script
 * may have been written by a model too, so it is never proof.
 */
export function withoutScenery(text: string, script: string) {
  const times = new Set((script.match(clockTimes) ?? []).map(clock)), told = counts(script), points = pointWords.join("|");
  const kept = text
    .replace(clockTimes, (time) => (times.has(clock(time)) ? " " : time))
    .replace(new RegExp("\\b(" + points + ")s? (?:[1-9]|1\\d|20)(?![\\d%.,:]?\\d|%)(?= ?[.:)–—-]|$)", "gim"), "$1")
    .replace(/(^|\n|[.!?] )(?:[1-9]|1\d|20)[.)] /g, "$1");
  let out = "", from = 0;
  for (const count of counts(kept)) {
    // The same number of the same thing. The thing is the first word of one of the two, so "18 customers came" is not "18 bookings came".
    const same = told.some((t) => t.n === count.n && (count.words.includes(t.words[0]!) || t.words.includes(count.words[0]!)));
    // "6 checks" of a script's ten: how many of its own points a deck shows is for the deck to say.
    const [first, second] = count.words, noun = plainWords.includes(first!) ? second : first;
    const own = count.n <= 20 && !!noun && pointWords.includes(noun) && told.some((t) => t.words.includes(noun));
    if (!same && !own) continue;
    out += kept.slice(from, count.index);
    from = count.index + count.found.length;
  }
  return out + kept.slice(from);
}
/** The first number in the copy that no fact gives. `script` is the saved script: see withoutScenery for what it may settle. */
export function unsupportedNumber(text: string, proof: string, script = "") {
  const allowed = new Set(quantities(proof));
  return quantities(withoutScenery(text, script)).find((n) => !allowed.has(n));
}
/**
 * The saved script's own first line, when it is short enough to be a headline: "10:15 am. One question in mind." Numbering and labels
 * such as "Slide 1:" are left off. Empty when the script starts with a paragraph or a note about the draft, which are not headlines.
 */
export function openingLine(script: string) {
  const lines = script.split("\n").map((l) => l.replace(/^[\s#>*_-]+|[\s*_]+$/g, "")).filter(Boolean);
  const numbered = lines.some((l) => /^2\s+\p{L}/u.test(l));
  for (const line of lines.slice(0, 4)) {
    if (/^(?:(?:slide|card|page)\s*)?\d{1,2}\s*[.):–—-]*$/i.test(line) || /^(?:cover|hook|opening|headline|heading|title)\s*:?$/i.test(line)) continue;
    const text = line
      .replace(/^(?:slide|card|page)\s*\d{1,2}\s*[.):–—-]*\s*/i, "")
      .replace(/^1[.)]\s+/, "")
      .replace(numbered ? /^1\s+(?=\p{L})/u : /^$/, "")
      .replace(/^(?:cover|hook|opening|headline|heading|title)\s*[:–—-]\s*/i, "")
      .replace(/^["“](.*)["”]$/, "$1")
      .trim();
    if (/^(?:carousel|reel|post|instagram|linkedin|caption)\b.*(?:draft|script|:)/i.test(text)) return "";
    return text.length >= 3 && text.length <= 60 ? text : "";
  }
  return "";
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
