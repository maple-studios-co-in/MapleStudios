/** Shapes the reel workspace reads from the server, and the plain rules it shares with no one: nothing here touches the page. */
import type { Asset } from "../api";
import type { Beat, Claim, Scene } from "../reel-plan";

export const angles = ["wide", "medium", "close-up", "macro", "overhead", "low angle", "over the shoulder", "point of view"] as const;
export const movements = { hold: "Hold still", "push-in": "Move closer", "pull-out": "Move back", "pan-left": "Pan left", "pan-right": "Pan right", "tilt-up": "Tilt up", "tilt-down": "Tilt down" } as const;
export const transitions = { cut: "Cut", dissolve: "Dissolve", slide: "Slide", wipe: "Wipe", dip: "Dip to black" } as const;
export type Movement = keyof typeof movements;
export type Transition = keyof typeof transitions;
export type DirectionId = "field-guide" | "photo-essay" | "bold-type";
export type Detail = { purpose: string; subject: string; action: string; environment: string; angle: (typeof angles)[number]; movement: Movement; lighting: string; transition: Transition; proof: { url: string; text: string }[]; notes: string[]; by: "team" | "person" };
export type Continuity = { product: string; people: string; wardrobe: string; setting: string; lighting: string; grade: string; props: string; camera: string; exclude: string };
export const continuityLabels: Record<keyof Continuity, string> = { product: "Product", people: "People", wardrobe: "Clothing", setting: "Place", lighting: "Light", grade: "Colour", props: "Props", camera: "Camera", exclude: "Never show" };
export type Treatment = { id: DirectionId; concept: string; hook: string; emotion: string; pacing: string; beats: { name: string; purpose: string }[]; closing: string; seconds: number };
export type Direction = { treatments: Treatment[]; chosen?: { id: DirectionId; by: string; at: string }; seconds: number; hooks: string[]; continuity: Continuity; scenes: Record<string, Detail>; locked: string[]; approved?: { storyboardRevision: number; at: string; open: number } };
export type Revision = { id: string; narration?: string; screen?: string; detail?: Partial<Detail>; notes: string[] };
export type Draft = { treatment: Treatment; hooks: string[]; scenes: Scene[]; beats: Beat[]; details: Record<string, Detail>; continuity: Continuity };
export type Change = "picture" | "narration" | "screen";
export type Step =
  | { kind: "directions"; seconds: number }
  | { kind: "draft"; treatmentsRunId: string; direction: DirectionId; hook?: string }
  | { kind: "revise"; sceneIds: string[]; instruction: string; may: Change[] }
  | { kind: "shorten"; seconds: number };
export type TeamRun = {
  id: string; step: Step; state: "queued" | "running" | "ready" | "failed" | "cancelled" | "uncertain"; doing: string; brain: { id: string; label: string; model: string }; createdAt: string; appliedAt?: string; error?: string;
  storyboardRevision: number | null; questions: number; asked: { role: string; state: string; ms?: number }[]; maximumMicros?: number; costMicros?: number;
  result?: { treatments?: Treatment[]; draft?: Draft; revisions?: Revision[]; durations?: Record<string, number>; notes?: string[] };
};
export type Finding = { id: string; sceneId?: string; scene?: number; area: string; level: "must" | "should" | "note"; by: "measured" | "rule" | "model"; text: string; fix?: string; needs: string };
export type Review = { renderId: string; state: "running" | "done" | "failed"; findings: Finding[]; measured?: { width: number; height: number; durationMs: number; audio: boolean; loudness?: number }; looked: { by: string; scenes: number; failed: number } | null; seen?: Record<string, string>; error?: string };
export type Look = { background: string; foreground: string; accent: string; brand: string };
export type Provider = { id: string; name: string; adapter: boolean; route: string; seconds: { min: number; max: number }; perSecondUsd: number | null; priceNote: string; terms: string; can: Record<string, boolean | null>; pages: string[] };
export type Team = {
  brain: { id: string; label: string; model?: string; paid: boolean }; directions: { id: DirectionId; name: string; line: string; pacing: string }[]; hasScript: boolean; scriptChanged: boolean;
  direction: Direction | null; treatments: { runId: string; list: Treatment[]; notes: string[] } | null; runs: TeamRun[]; approved: boolean; openPoints: number; look: Look;
  capabilities: { run: boolean; reason?: string }; reviews: Review[]; local: { voice: boolean; video: boolean }; providers: { readOn: string; list: Provider[] }; emptyContinuity: Continuity;
};
export type Estimate = { token: string; brain: { label: string; model: string; paid: boolean }; roles: string[]; questions: number; maximumMicros?: number; facts: number; changes: number[]; keeps: number[] };

/** What a person is editing, kept whole so one step of undo is one change. */
export type Board = { scenes: Scene[]; beats: Beat[]; details: Record<string, Detail>; continuity: Continuity; locked: string[] };
export const blankDetail = (over: Partial<Detail> = {}): Detail => ({ purpose: "", subject: "", action: "", environment: "", angle: "medium", movement: "push-in", lighting: "", transition: "cut", proof: [], notes: [], by: "person", ...over });
export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
/** How long words take to say at a calm pace. The same figure the server times a draft by. */
export const speechMs = (text: string) => Math.round(((wordCount(text) + (text.match(/\d+/g)?.length ?? 0) * 0.6) / 2.6) * 1000);
export const readMs = (text: string) => (text.trim() ? 700 + wordCount(text) * 320 : 0);
export const neededMs = (s: Pick<Scene, "narration" | "onScreenText">) => Math.max(1500, s.narration.trim() ? speechMs(s.narration) + 350 : 0, readMs(s.onScreenText));
export const totalMs = (scenes: Scene[]) => scenes.reduce((n, s) => n + s.durationMs, 0);
export const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${Math.floor((ms % 1000) / 100)}`;
export const money = (micros: number) => (micros < 10000 && micros > 0 ? "under $0.01" : "$" + (micros / 1e6).toFixed(2));
export const numbers = (list: number[]) => (list.length < 2 ? String(list[0] ?? "") : list.slice(0, -1).join(", ") + " and " + list.at(-1));

// ---- Editing the board. Each returns a new board; a locked scene is never changed or removed by any of them.
const lockedIn = (b: Board, id: string) => b.locked.includes(id);
export function patchScene(b: Board, id: string, patch: Partial<Scene>): Board {
  if (lockedIn(b, id)) return b;
  return { ...b, scenes: b.scenes.map((s) => {
    if (s.id !== id) return s;
    const next = { ...s, ...patch };
    // A check belongs to the words it was made of. New words put the claim back to unchecked.
    if (patch.narration !== undefined && patch.narration !== s.narration && s.claims?.length) next.claims = s.claims.map((c): Claim => (c.status === "cut" ? c : { id: c.id, text: patch.narration!.slice(0, 300) || c.text, status: "unverified", ...(c.sourceUrl ? { sourceUrl: c.sourceUrl } : {}) }));
    return next;
  }) };
}
export const patchDetail = (b: Board, id: string, patch: Partial<Detail>): Board => (lockedIn(b, id) ? b : { ...b, details: { ...b.details, [id]: { ...(b.details[id] ?? blankDetail()), ...patch, by: "person" } } });
export function moveScene(b: Board, from: number, to: number): Board {
  if (from === to || from < 0 || to < 0 || from >= b.scenes.length || to >= b.scenes.length) return b;
  const scenes = [...b.scenes], [one] = scenes.splice(from, 1);
  scenes.splice(to, 0, one);
  return { ...b, scenes };
}
export const removeScene = (b: Board, id: string): Board => (lockedIn(b, id) || b.scenes.length < 2 ? b : { ...b, scenes: b.scenes.filter((s) => s.id !== id) });
export function addScene(b: Board, after: number, id: string): Board {
  if (b.scenes.length >= 20) return b;
  const scenes = [...b.scenes];
  scenes.splice(after + 1, 0, { id, durationMs: 3000, onScreenText: "", narration: "", visualDirection: "" });
  return { ...b, scenes, details: { ...b.details, [id]: blankDetail({ lighting: b.continuity.lighting.slice(0, 200) }) } };
}
export function duplicateScene(b: Board, id: string, newId: string): Board {
  const at = b.scenes.findIndex((s) => s.id === id);
  if (at < 0 || b.scenes.length >= 20) return b;
  const scenes = [...b.scenes];
  scenes.splice(at + 1, 0, { ...structuredClone(scenes[at]), id: newId });
  return { ...b, scenes, details: { ...b.details, [newId]: { ...structuredClone(b.details[id] ?? blankDetail()), by: "person" } } };
}
/** Cuts a scene in two at a time inside it. The words are shared at the nearest word, so nothing said is lost or repeated. */
export function splitScene(b: Board, id: string, atMs: number, newId: string): Board {
  const at = b.scenes.findIndex((s) => s.id === id), s = b.scenes[at];
  if (!s || lockedIn(b, id) || b.scenes.length >= 20) return b;
  const first = Math.round(atMs / 100) * 100;
  if (first < 500 || s.durationMs - first < 500) return b;
  const words = s.narration.trim() ? s.narration.trim().split(/\s+/) : [], cut = Math.min(words.length, Math.max(0, Math.round((words.length * first) / s.durationMs)));
  const scenes = [...b.scenes];
  scenes.splice(at, 1, { ...s, durationMs: first, narration: words.slice(0, cut).join(" "), shots: undefined }, { ...s, id: newId, durationMs: s.durationMs - first, narration: words.slice(cut).join(" "), onScreenText: "", shots: undefined, claims: undefined });
  return { ...b, scenes, details: { ...b.details, [newId]: { ...structuredClone(b.details[id] ?? blankDetail()), transition: "cut", by: "person" } } };
}
export const toggleLock = (b: Board, id: string): Board => ({ ...b, locked: lockedIn(b, id) ? b.locked.filter((x) => x !== id) : [...b.locked, id] });
export const confirmClaim = (b: Board, sceneId: string, claimId: string, day: string): Board => ({ ...b, scenes: b.scenes.map((s) => (s.id === sceneId ? { ...s, claims: s.claims?.map((c) => (c.id === claimId && c.sourceUrl ? { ...c, status: "verified", readOn: day } : c)) } : s)) });
/** What stops a save, in words. */
export function boardProblems(b: Board): string[] {
  const out: string[] = [];
  b.scenes.forEach((s, i) => { if (!Number.isSafeInteger(s.durationMs) || s.durationMs < 500 || s.durationMs > 30000) out.push(`Scene ${i + 1} must last between 0.5 and 30 seconds.`); });
  if (totalMs(b.scenes) > 180000) out.push("Keep the reel within 180 seconds.");
  return out;
}

// ---- Undo.
export type History<T> = { past: T[]; now: T; future: T[]; mark?: string };
export const start = <T,>(now: T): History<T> => ({ past: [], now, future: [] });
/** Adds a change. Typing in one field is one step: changes with the same mark replace each other. */
export const change = <T,>(h: History<T>, next: T, mark?: string): History<T> => (next === h.now ? h : { past: mark && mark === h.mark ? h.past : [...h.past, h.now].slice(-60), now: next, future: [], mark });
export const undo = <T,>(h: History<T>): History<T> => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] } : h);
export const redo = <T,>(h: History<T>): History<T> => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h);

// ---- What comes next. One primary action at a time, worked out from where the reel stands.
export type Stage = "script" | "direction" | "draft" | "save" | "approve-board" | "pictures" | "send-pictures" | "review-pictures" | "video" | "check" | "attach" | "done";
export function nextStage(x: { hasScript: boolean; directed: boolean; dirty: boolean; approved: boolean; missing: number; picturesState: string; hasRender: boolean; renderCurrent: boolean; reviewed: boolean; musts: number; attached: boolean }): Stage {
  if (!x.hasScript) return "script";
  if (!x.directed) return "direction";
  if (x.dirty) return "save";
  if (!x.approved) return "approve-board";
  if (x.missing) return "pictures";
  if (x.picturesState === "requested") return "review-pictures";
  if (x.picturesState !== "approved") return "send-pictures";
  if (!x.hasRender || !x.renderCurrent) return "video";
  if (!x.reviewed) return "check";
  return x.attached ? "done" : "attach";
}
export type Picture = Asset & { outdated: boolean; uploaded: boolean };
