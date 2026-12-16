/** Turns a storyboard into an edit: which picture is on when, where the words sit, and when each caption and voice line starts. Pure. */
import type { EditCut, EditSound, EditTake, EditTrack, EditView } from "../reel-edit";
import type { Scene } from "../reel-plan";
import type { Detail, Picture, Transition } from "./model";

export const captionY = 1140;
export const captionSize = { width: 1080, height: 420 } as const;
const joinLength: Record<Exclude<Transition, "cut">, number> = { dissolve: 400, slide: 350, wipe: 350, dip: 500 };
const joinLook = { dissolve: "fade", slide: "slide", wipe: "wipe", dip: "dip" } as const;
/** Room after a voice line before the next picture. */
const breath = 250;
export type Span = { sceneId: string; n: number; from: number; to: number; inMs: number; speed: number; picture?: Picture; take?: EditTake; movement: Detail["movement"]; transition: Transition; joinMs: number; words: string; stretched: boolean };
export type Cue = { id: string; sceneId: string; startMs: number; endMs: number; text: string };
export type VoiceLine = { sceneId: string; assetId: string; mime: string; size: number; atMs: number; durationMs: number; standIn: boolean; outdated: boolean };
export type Plan = { spans: Span[]; cues: Cue[]; voice: VoiceLine[]; totalMs: number; missing: number[] };
export type Settings = { captions: boolean; music?: { assetId: string; startMs: number }; musicDb: number; duck: boolean; /** How a scene's clip is used: from where, and how fast. */ clips: Record<string, { inMs: number; speed: number }> };
export const defaultSettings: Settings = { captions: true, musicDb: -14, duck: true, clips: {} };

/** Words a caption should not end on, because they belong to what comes next. */
const leansOn = /^(?:a|an|the|to|of|for|in|on|at|as|and|or|but|with|from|by|is|are|your|our|its|this|that|one|two|three|four|five|six|seven|eight|nine|ten|\d+)$/i;
/** Breaks a line into captions of a few words: never across a full stop, evenly, and not after a word that leans on the next. */
export function phrases(text: string, most = 32): string[] {
  const out: string[] = [];
  for (const part of text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/)) {
    const words = part.split(" ").filter(Boolean), n = words.length;
    if (!n) continue;
    const length = (i: number, j: number) => words.slice(i, j).join(" ").length, ideal = part.length / Math.ceil(part.length / most);
    // The cheapest way to cut the first j words, worked out from left to right.
    const cost = [0, ...Array<number>(n).fill(Infinity)], from = Array<number>(n + 1).fill(0);
    for (let j = 1; j <= n; j++) for (let i = 0; i < j; i++) {
      const len = length(i, j);
      if (len > most && j - i > 1) continue;
      const last = words[j - 1], c = cost[i] + ((len - ideal) / most) ** 2 + (j < n && leansOn.test(last) ? 0.6 : 0) - (j < n && /[,;:]$/.test(last) ? 0.25 : 0) + (len < 8 && n > 2 ? 0.5 : 0) + 0.05;
      if (c < cost[j]) { cost[j] = c; from[j] = i; }
    }
    const cuts: string[] = [];
    for (let j = n; j > 0; j = from[j]) cuts.unshift(words.slice(from[j], j).join(" "));
    out.push(...cuts);
  }
  return out;
}
/** The most even way to set a caption on two lines, or the caption as it is when it fits on one. */
export function twoLines(text: string, fits: (line: string) => boolean): string[] {
  const words = text.split(" ");
  if (fits(text) || words.length < 2) return [text];
  const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  return ways.sort((a, b) => Math.max(a[0].length, a[1].length) + (leansOn.test(a[0].split(" ").at(-1)!) ? 4 : 0) - Math.max(b[0].length, b[1].length) - (leansOn.test(b[0].split(" ").at(-1)!) ? 4 : 0))[0];
}
/** Shares a voice line's time between its captions by how long each takes to say. */
export function timeCaptions(text: string, startMs: number, durationMs: number, sceneId: string): Cue[] {
  const list = phrases(text), weight = list.map((p) => p.length + 3 + (/[.!?]$/.test(p) ? 4 : /[,;:]$/.test(p) ? 2 : 0)), all = weight.reduce((a, b) => a + b, 0) || 1;
  let at = startMs;
  return list.map((p, i) => { const end = i === list.length - 1 ? startMs + durationMs : Math.round(at + (durationMs * weight[i]) / all), cue = { id: `${sceneId}-${i + 1}`, sceneId, startMs: at, endMs: end, text: p }; at = end; return cue; });
}
/** The newest voice line of each scene. A line recorded for other words is kept and marked. */
export function voiceByScene(tracks: EditTrack[], scenes: Scene[]) {
  const found = new Map<string, EditTrack & { outdated: boolean }>();
  for (const t of tracks) if (t.role === "voice" && t.sceneId && t.rights.confirmed) { const s = scenes.find((x) => x.id === t.sceneId); if (s) found.set(s.id, { ...t, outdated: (t.words ?? "").trim() !== s.narration.trim() }); }
  return found;
}
export function plan(input: { scenes: Scene[]; details: Record<string, Detail>; pictures: Map<string, Picture>; takes: EditTake[]; tracks: EditTrack[]; settings: Settings }): Plan {
  const { scenes, details, settings } = input, voices = voiceByScene(input.tracks, scenes), spans: Span[] = [], cues: Cue[] = [], voice: VoiceLine[] = [];
  let at = 0;
  scenes.forEach((s, i) => {
    const d = details[s.id], line = voices.get(s.id), use = line && !line.outdated ? line : undefined, take = input.takes.find((t) => t.sceneId === s.id && t.chosen), clip = settings.clips[s.id] ?? { inMs: 0, speed: 1 };
    const want = Math.max(s.durationMs, use ? use.durationMs + breath : 0);
    // A clip cannot be held past its end. A still can be held as long as the voice needs.
    const length = take ? Math.min(want, Math.floor((take.durationMs - clip.inMs) / clip.speed)) : want;
    const transition = i ? d?.transition ?? "cut" : "cut", before = spans.at(-1), joinMs = transition === "cut" || !before ? 0 : Math.min(joinLength[transition], Math.floor((before.to - before.from) / 2.5), Math.floor(length / 2.5));
    const from = at - joinMs;
    spans.push({ sceneId: s.id, n: i + 1, from, to: from + length, inMs: clip.inMs, speed: clip.speed, ...(input.pictures.get(s.id) ? { picture: input.pictures.get(s.id) } : {}), ...(take ? { take } : {}), movement: d?.movement ?? "push-in", transition: joinMs >= 100 ? transition : "cut", joinMs: joinMs >= 100 ? joinMs : 0, words: s.onScreenText.trim(), stretched: length > s.durationMs });
    at = from + length;
    const says = from + joinMs;
    if (use) voice.push({ sceneId: s.id, assetId: use.assetId, mime: use.mime, size: use.size, atMs: says, durationMs: use.durationMs, standIn: !!use.standIn, outdated: false });
    if (settings.captions && s.narration.trim()) cues.push(...timeCaptions(s.narration, says, Math.min(use?.durationMs ?? length - joinMs, at - says), s.id));
  });
  return { spans, cues, voice, totalMs: at, missing: spans.filter((s) => !s.picture && !s.take).map((s) => s.n) };
}
export const spanAt = (p: Plan, ms: number) => p.spans.findLast((s) => ms >= s.from) ?? p.spans[0];
/** The plan as the saved edit. `overlays` and `captions` name the images the screen drew and uploaded. */
export function toEdit(p: Plan, drawn: { overlays: Map<string, string>; captions: Map<string, string> }, settings: Settings) {
  const cuts = p.spans.map((s, i): EditCut & Record<string, unknown> => {
    const length = s.to - s.from, over = drawn.overlays.get(s.sceneId);
    return {
      id: `c${i + 1}`, sceneId: s.sceneId, source: s.take ? { kind: "take", takeId: s.take.id } : { kind: "image", assetId: s.picture!.id },
      inMs: s.take ? s.inMs : 0, outMs: s.take ? Math.min(s.take.durationMs, Math.round(s.inMs + length * s.speed)) : length, speed: s.take ? s.speed : 1,
      ...(over ? { overlay: { assetId: over, fadeMs: Math.min(220, Math.floor(length / 4)), enter: "rise", text: s.words } } : {}),
      join: s.joinMs ? "dissolve" : "cut", ...(s.joinMs && s.transition !== "cut" ? { joinMs: s.joinMs, look: joinLook[s.transition] } : {}), ...(!s.take && s.movement !== "hold" ? { motion: s.movement } : {}),
    };
  });
  const items = p.cues.filter((c) => drawn.captions.has(c.text)).map((c) => ({ id: c.id, assetId: drawn.captions.get(c.text)!, startMs: c.startMs, endMs: c.endMs, text: c.text, sceneId: c.sceneId }));
  const sound: EditSound = settings.music ? { kind: "asset", ...settings.music } : { kind: "none" };
  return { cuts, sound, ...(items.length ? { captions: { y: captionY, items } } : {}), ...(p.voice.length ? { voice: p.voice.map((v, i) => ({ id: `v${i + 1}`, assetId: v.assetId, atMs: v.atMs, sceneId: v.sceneId })) } : {}), ...(settings.music ? { soundGainDb: settings.musicDb, duck: settings.duck } : {}) };
}
/** The choices a person made in a saved edit, read back, so the workspace opens as it was left. */
export function settingsOf(edit: EditView["edit"]): Settings {
  if (!edit) return defaultSettings;
  return {
    captions: !!edit.captions || !edit.voice?.length, musicDb: edit.soundGainDb ?? defaultSettings.musicDb, duck: edit.duck ?? true, ...(edit.sound.kind === "asset" ? { music: { assetId: edit.sound.assetId, startMs: edit.sound.startMs } } : {}),
    clips: Object.fromEntries(edit.cuts.flatMap((c) => (c.sceneId && c.source.kind === "take" ? [[c.sceneId, { inMs: c.inMs, speed: c.speed }]] : []))),
  };
}
/** Whether a saved edit still is what the storyboard asks for. Image IDs are compared only where they come from the storyboard. */
export function editCurrent(edit: EditView["edit"], p: Plan, settings: Settings): boolean {
  if (!edit) return false;
  const shape = (cuts: { sceneId?: string; source: EditCut["source"]; inMs: number; outMs: number; speed: number; motion?: string; join: string; look?: string; overlay?: { text?: string } }[]) => JSON.stringify(cuts.map((c) => [c.sceneId, c.source, c.inMs, c.outMs, c.speed, c.motion ?? "", c.join, c.look ?? "", c.overlay?.text ?? ""]));
  if (p.missing.length) return false;
  const words = new Map(p.spans.filter((s) => s.words).map((s) => [s.sceneId, "x"])), lines = new Map(p.cues.map((c) => [c.text, "x"])), next = toEdit(p, { overlays: words, captions: lines }, settings);
  const said = (list?: { text: string }[]) => JSON.stringify((list ?? []).map((c) => c.text)), spoken = (list?: { assetId: string }[]) => JSON.stringify((list ?? []).map((v) => v.assetId));
  return shape(edit.cuts) === shape(next.cuts as never) && said(edit.captions?.items) === said(next.captions?.items) && spoken(edit.voice) === spoken(next.voice) && JSON.stringify(edit.sound) === JSON.stringify(next.sound) && (!settings.music || (edit.soundGainDb === next.soundGainDb && edit.duck === next.duck));
}
