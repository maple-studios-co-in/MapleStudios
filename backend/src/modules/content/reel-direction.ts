import { z } from "zod";
import { realPersonPhrase } from "./studio-characters.js";
import { reelScenesSchema, reelBeatsSchema, type ReelScene, type ReelClipPlan } from "./reel-schema.js";

/**
 * What the reel production team works with: the three directions, what a scene is besides its words, the things that must
 * stay the same from shot to shot, and the plain rules every draft is held to.
 *
 * Everything here is pure. No model is called and nothing is stored. A model proposes; these rules decide what may be
 * kept, and a person decides what is used.
 */
export const directionIds = ["field-guide", "photo-essay", "bold-type"] as const;
export type DirectionId = (typeof directionIds)[number];
/** The same three IDs a carousel uses, read as film instead of as slides. */
export const directions: Record<DirectionId, { name: string; line: string; brief: string; pacing: string; motion: Movement[]; transition: Transition }> = {
  "field-guide": {
    name: "Field guide",
    line: "Practical demonstrations and bold instructions.",
    brief: "A hands-on demonstration. Alternate action shots with one short instruction each. Show the steps in the order a person does them.",
    pacing: "Brisk and even. One action per scene, with a clear pause on the step that matters most.",
    motion: ["push-in", "hold", "pan-right"],
    transition: "cut",
  },
  "photo-essay": {
    name: "Cinematic story",
    line: "Atmospheric footage and a deliberate pace.",
    brief: "One quiet story in natural light. Let pictures carry it, with few words. Move from a wide view to small details and back.",
    pacing: "Slow and deliberate. Longer shots, gentle movement, soft joins.",
    motion: ["push-in", "pull-out", "tilt-down"],
    transition: "dissolve",
  },
  "bold-type": {
    name: "Kinetic type",
    line: "Energetic text, motion and product pictures.",
    brief: "Words lead. Each scene lands one short phrase set large over a tight detail of the product.",
    pacing: "Fast. Short scenes with a strong change of framing at every cut.",
    motion: ["push-in", "pull-out", "pan-left"],
    transition: "slide",
  },
};
export const angles = ["wide", "medium", "close-up", "macro", "overhead", "low angle", "over the shoulder", "point of view"] as const;
export const movements = ["hold", "push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down"] as const;
export type Movement = (typeof movements)[number];
export const transitions = ["cut", "dissolve", "slide", "wipe", "dip"] as const;
export type Transition = (typeof transitions)[number];

const key = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const line = (max: number) => z.string().trim().max(max);
const said = (max: number) => z.string().trim().min(1).max(max);
export const beatPlan = z.object({ name: said(60), purpose: said(200) }).strict();
export const treatmentSchema = z
  .object({
    id: z.enum(directionIds),
    concept: said(400),
    hook: said(140),
    emotion: said(240),
    pacing: said(240),
    beats: z.array(beatPlan).min(3).max(7),
    closing: said(160),
    seconds: z.number().int().min(6).max(90),
  })
  .strict();
export type Treatment = z.infer<typeof treatmentSchema>;

/** What a scene is, besides its words and its length. The storyboard's own `visualDirection` is written from this. */
export const sceneDetailSchema = z
  .object({
    purpose: line(200),
    subject: line(240),
    action: line(240),
    environment: line(240),
    angle: z.enum(angles),
    movement: z.enum(movements),
    lighting: line(200),
    transition: z.enum(transitions),
    /** The exact source sentences the factual words of this scene rest on, and the page each was cut from. */
    proof: z.array(z.object({ url: z.string().max(2048), text: z.string().max(400) }).strict()).max(6),
    /** What a person should look at. A draft keeps its open points instead of hiding them. */
    notes: z.array(line(300)).max(8),
    /** Who wrote it last: the team, or a person. */
    by: z.enum(["team", "person"]),
  })
  .strict();
export type SceneDetail = z.infer<typeof sceneDetailSchema>;

/** What stays the same in every shot. Each later picture and clip is asked for with these words. */
export const continuitySchema = z
  .object({
    product: line(300),
    people: line(300),
    wardrobe: line(200),
    setting: line(300),
    lighting: line(200),
    grade: line(200),
    props: line(200),
    camera: line(200),
    exclude: line(300),
  })
  .strict();
export type Continuity = z.infer<typeof continuitySchema>;
export const emptyContinuity: Continuity = { product: "", people: "", wardrobe: "", setting: "", lighting: "", grade: "", props: "", camera: "", exclude: "" };

export const blankDetail = (over: Partial<SceneDetail> = {}): SceneDetail => ({
  purpose: "", subject: "", action: "", environment: "", angle: "medium", movement: "push-in", lighting: "", transition: "cut", proof: [], notes: [], by: "person", ...over,
});
/** The team's record of one reel. It sits on the reel beside its storyboard and is carried with it. */
export type ReelDirection = {
  treatments: Treatment[];
  chosen?: { id: DirectionId; by: string; at: string };
  seconds: number;
  hooks: string[];
  continuity: Continuity;
  scenes: Record<string, SceneDetail>;
  locked: string[];
  /** A person's go-ahead for this exact storyboard. Pictures are not made before it, and a later change needs a new one. */
  approved?: { storyboardRevision: number; by: string; at: string; /** Claims and notes still open when it was given. */ open: number };
  updatedAt: string;
};
export const directionSaveSchema = z
  .object({
    scenes: reelScenesSchema,
    beats: reelBeatsSchema.optional(),
    details: z.record(key, sceneDetailSchema),
    continuity: continuitySchema,
    locked: z.array(key).max(20),
  })
  .strict();

/** The picture of a scene in one paragraph, as the still and the clip read it. */
export function pictureOf(d: SceneDetail): string {
  const end = (s: string) => s.trim().replace(/[.\s]+$/, "");
  const low = (s: string) => end(s).replace(/^(?:A|An|The|One|Two|Is|Are|Has|His|Her|Their|Hands?|Coffee|Water|Steam|[A-Z][a-z]+(?:s|ing))\b/, (w) => w.toLowerCase());
  const shot = `${d.angle[0]!.toUpperCase()}${d.angle.slice(1)} ${/close-up|macro|point of view|shoulder/.test(d.angle) ? "view" : "shot"}`;
  return [
    [shot, low(d.subject)].filter(Boolean).join(" of ") + (d.action.trim() ? ", " + low(d.action) : "") + ".",
    d.environment && "Setting: " + end(d.environment) + ".",
    d.lighting && "Light: " + end(d.lighting) + ".",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}
const movementWords: Record<Movement, string> = {
  hold: "The camera holds still.",
  "push-in": "The camera moves slowly towards the subject.",
  "pull-out": "The camera moves slowly back from the subject.",
  "pan-left": "The camera pans slowly to the left.",
  "pan-right": "The camera pans slowly to the right.",
  "tilt-up": "The camera tilts slowly upwards.",
  "tilt-down": "The camera tilts slowly downwards.",
};
/** What moves in a scene, as a clip's movement line. */
export const motionOf = (d: SceneDetail) => [d.action.trim().replace(/[.\s]+$/, "") + (d.action.trim() ? "." : ""), movementWords[d.movement]].filter(Boolean).join(" ").slice(0, 600);
const labels: [keyof Continuity, string][] = [
  ["product", "Product"], ["people", "People"], ["wardrobe", "Clothing"], ["setting", "Place"], ["lighting", "Light"],
  ["grade", "Colour"], ["props", "Props"], ["camera", "Camera"], ["exclude", "Never show"],
];
/** The continuity sheet as one line each, for the house-style notes every still and clip already travels with. */
export const continuityText = (c: Continuity, max = 1200) =>
  labels.flatMap(([k, label]) => (c[k].trim() ? [`${label}, the same in every shot: ${c[k].trim().replace(/[.\s]+$/, "")}.`] : [])).join(" ").replace("Never show, the same in every shot:", "Never show:").slice(0, max);
/** The clip plan the team's scenes ask for. A plan a person changed for a scene is kept. */
export function clipPlanOf(scenes: ReelScene[], details: Record<string, SceneDetail>, continuity: Continuity, old?: ReelClipPlan): ReelClipPlan {
  const look = continuityText(continuity, 800);
  return {
    ...(look ? { look } : {}),
    ...(old?.resolution ? { resolution: old.resolution } : {}),
    scenes: scenes.flatMap((s) => {
      const kept = old?.scenes.find((row) => row.sceneId === s.id), detail = details[s.id];
      if (kept && kept.kind !== "silent") return [kept];
      return detail ? [{ sceneId: s.id, kind: "silent" as const, seconds: Math.min(15, Math.max(3, Math.ceil(s.durationMs / 1000))), motion: motionOf(detail) }] : kept ? [kept] : [];
    }),
  };
}

// ---- Evidence. Only whole sentences Maple cut from a saved source can be cited, so a script can never become its own proof.
export type Fact = { id: string; url: string; text: string };
export function factsFrom(sources: { url: string; excerpt: string }[]): Fact[] {
  const facts: Fact[] = [];
  for (const s of sources)
    for (const part of s.excerpt.split(/(?<=[.!?])\s+|\n+/u)) {
      const text = part.trim();
      if (text.length < 8 || text.length > 400 || facts.some((f) => f.text === text) || facts.length >= 24) continue;
      facts.push({ id: "F" + (facts.length + 1), url: s.url, text });
    }
  return facts;
}
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const small = new Set("the and for with from that this your you are our its into onto over then than when what why how can will just not one a an in on of to is it be as at by or".split(" "));
/** A word without its ending, so "plunge", "plunging" and "plunges" count as one. */
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, "") : w);
const keywords = (s: string) => new Set(plain(s).split(" ").filter((w) => w.length > 2 && !small.has(w)).map(stem));
/** How much of what a line says is found in a text: 1 when every word that carries meaning is there. */
export function covered(line: string, text: string) {
  const x = keywords(line), y = keywords(text);
  return x.size ? [...x].filter((w) => y.has(w)).length / x.size : 1;
}
export function similarity(a: string, b: string) {
  const x = keywords(a), y = keywords(b), all = new Set([...x, ...y]).size;
  return all ? [...x].filter((w) => y.has(w)).length / all : 0;
}
const numbers = "zero one two three four five six seven eight nine ten".split(" ");
/** Every quantity in a text, in one form: "one minute", "1 min" and "60 seconds" are the same thing. */
export function quantities(text: string): string[] {
  const t = text.toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b(?=[\s-]+(?:seconds?|minutes?|hours?|days?|weeks?|grams?|cups?|percent|times?)\b)/g, (m) => String(numbers.indexOf(m)))
    .replace(/(\d+)\s*(?:[-–]|to)\s*(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|grams?|ml|%)/g, "$1 $3 $2 $3");
  return [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(%|percent|seconds?|secs?|minutes?|mins?|hours?|days?|weeks?|grams?|g|ml|cups?|times?|x)?(?![a-z])/g)].map((m) => {
    const n = Number(m[1]!.replace(",", ".")), unit = m[2] ?? "";
    if (/^sec/.test(unit)) return n + "s";
    if (/^min/.test(unit)) return n * 60 + "s";
    if (/^(%|percent)/.test(unit)) return n + "%";
    if (/^g/.test(unit)) return n + "g";
    return n + unit.replace(/s$/, "");
  });
}
export const unsupportedQuantity = (text: string, proof: string) => {
  const allowed = new Set(quantities(proof));
  // "60 seconds" is said as "60" on screen; a bare number passes when the same number is in the proof with a unit.
  return quantities(text).find((q) => !allowed.has(q) && !(/^\d+(\.\d+)?$/.test(q) && [...allowed].some((a) => a.replace(/[^\d.]/g, "") === q)));
};
/**
 * Whether a figure is tied to something the source does not tie it to. "Steep for one minute" uses a figure the source
 * has, but the source gives that minute to the plunge. A line passes when one of its own words stands among the few words
 * that carry meaning on either side of the same figure in a source sentence.
 */
export function misplacedFigure(text: string, facts: { text: string }[]): boolean {
  const units = /^(?:second|sec|minute|min|hour|day|week|gram|cup|percent|time|one|two|three|four|five|six|seven|eight|nine|ten|\d+)s?$/i;
  const meaning = [...keywords(text)].filter((w) => !units.test(w) && !/^(?:minut|second|try|next|take|wait|need|giv|allow|spend|about|only|just|full|whole|set|timer|count|last)$/.test(w));
  if (!quantities(text).length || !meaning.length) return false;
  return quantities(text).some((q) => {
    const holders = facts.filter((f) => quantities(f.text).includes(q));
    return holders.length > 0 && !holders.some((f) => {
      const words = plain(f.text).split(" "), near = new Set<string>();
      words.forEach((w, i) => {
        if (!units.test(w) || !quantities(words.slice(i, i + 5).join(" ")).includes(q)) return;
        for (const step of [-1, 1]) for (let j = i + step, n = 0; j >= 0 && j < words.length && n < 4; j += step) if (words[j]!.length > 2 && !small.has(words[j]!) && !units.test(words[j]!)) { near.add(stem(words[j]!)); n++; }
      });
      return meaning.some((m) => near.has(m));
    });
  });
}
const promises = /\b(?:guarantee[ds]?|always perfect|perfect (?:every time|cup|coffee|result)|best in|number one|#1|clinically|scientifically proven|proven to|cures?|miracle)\b/i;
const elsewhere = /\b(?:link in (?:the )?bio|swipe up|watch (?:to|until|till|this|our|the)|our (?:latest |new )?(?:video|podcast|website)|click (?:here|the link)|download (?:our|the) app|https?:\/\/)/i;
const scaffolding = /\b(?:scene \d|on[- ]screen text|narrat(?:ion|or)|voice ?over|lorem ipsum|placeholder|input_data|as an ai|insert (?:text|copy)|call to action|\[[^\]]+\])/i;
/** What is wrong with words a viewer would hear or read, or nothing. */
export function wordProblem(text: string): string {
  if (scaffolding.test(text)) return "Write only words for the viewer, with no production notes or labels.";
  if (promises.test(text)) return "Remove the promise or superlative that no source supports.";
  if (elsewhere.test(text)) return "Remove the mention of a link or other media. The action must be possible from this video alone.";
  return "";
}
/** What is wrong with a description of a picture, or nothing. `wording` also asks for better phrasing, which is never a reason to lose the work. */
export function shotProblem(text: string, wording = true): string {
  if (/\b(?:logo|caption|subtitle|headline|text overlay|lettering|split[- ]screen|collage|montage)\b/i.test(text)) return "Describe only what the camera sees, as one picture, with no text, logos or split screens.";
  if (wording && /\b(?:is|are) (?:visible|shown|seen|present|on screen)\b|\b(?:on[- ]screen|the viewer|the audience)\b/i.test(text)) return "Say what physically happens in front of the camera, not that something is visible.";
  const person = realPersonPhrase(text);
  if (person) return `Remove “${person.slice(0, 60)}”. No real person or existing character may be named or described.`;
  return "";
}

// ---- Time. How long words take to say, and how scenes share a reel.
/** A calm reading pace, in words a second. The real recording decides; this is what a draft is timed by. */
export const wordsPerSecond = 2.6;
export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
/** Figures take longer to say than one short word. */
export const speechMs = (text: string) => Math.round(((wordCount(text) + (text.match(/\d+/g)?.length ?? 0) * 0.6) / wordsPerSecond) * 1000);
export const readMs = (text: string) => (text.trim() ? 700 + wordCount(text) * 320 : 0);
/** The shortest a scene can be and still let its words be heard and read. */
export const neededMs = (s: Pick<ReelScene, "narration" | "onScreenText">) => Math.max(1500, s.narration.trim() ? speechMs(s.narration) + 350 : 0, readMs(s.onScreenText));
/**
 * Shares a target length between scenes. No scene goes under what its words need, so a target that is too short for the
 * words is not met, and the caller says so. Lengths are whole tenths of a second.
 */
export function shareTime<T extends Pick<ReelScene, "narration" | "onScreenText">>(scenes: T[], targetMs: number, weight: (s: T) => number = () => 1): number[] {
  const need = scenes.map((s) => Math.ceil(neededMs(s) / 100) * 100), least = need.reduce((a, b) => a + b, 0);
  const spare = Math.max(0, targetMs - least), weights = scenes.map(weight), all = weights.reduce((a, b) => a + b, 0) || 1;
  const out = need.map((n, i) => Math.min(30000, n + Math.floor((spare * weights[i]!) / all / 100) * 100));
  // What rounding left over goes to the last scene, where the closing action is read.
  const left = targetMs - out.reduce((a, b) => a + b, 0);
  if (left > 0 && out.length) out[out.length - 1] = Math.min(30000, out[out.length - 1]! + Math.round(left / 100) * 100);
  return out;
}

// ---- Locks. A locked scene is finished work: its words, its length and its picture stay exactly as they are.
export const sameScene = (a: ReelScene, b: ReelScene) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
/** The first locked scene a new storyboard would change or drop, by its number in the old one. Moving a locked scene is allowed. */
export function brokenLock(old: ReelScene[], next: ReelScene[], locked: string[] = []): number | null {
  for (const [i, scene] of old.entries()) {
    if (!locked.includes(scene.id)) continue;
    const now = next.find((s) => s.id === scene.id);
    if (!now || !sameScene(scene, now)) return i + 1;
  }
  return null;
}

const marker = "Same in every shot (kept by the reel team).";
/** Puts the continuity sheet into the house-style notes without touching what a person wrote there. */
export function withContinuity(notes: string, c: Continuity) {
  const own = notes.split(marker)[0]!.trim(), text = continuityText(c);
  return [own, text && `${marker} ${text}`].filter(Boolean).join("\n\n").slice(0, 4000);
}
/** Scenes as they are saved: a scene the team described has its picture written from that description, so the two never differ. */
export const withPictures = (scenes: ReelScene[], details: Record<string, SceneDetail>) =>
  scenes.map((s) => (details[s.id]?.subject.trim() ? { ...s, visualDirection: pictureOf(details[s.id]!) } : s));
