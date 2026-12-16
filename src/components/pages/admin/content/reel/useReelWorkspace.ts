"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sessionFetch } from "@/lib/admin/session-client";
import { message } from "../../business/api";
import { requireTeamSuccess } from "../../team/api";
import { assetUrl, contentApi, readAsset, uploadAsset, type Channel } from "../api";
import { clipEstimateQuery, clipRunBody, type ClipsEstimate, type ClipsView } from "../reel-clips";
import { trackMime, trackProblem, type EditView } from "../reel-edit";
import { cleanScenes, type ReelWire } from "../reel-plan";
import { estimateQuery, runBody, type StillsEstimate, type StillsView } from "../reel-stills";
import { captionSize, defaultSettings, editCurrent, plan as makePlan, settingsOf, toEdit, type Settings } from "./assemble";
import { canvasOf, drawCaption, drawWords, frame, framePicture, loadFace, pngOf, type Framing } from "./draw";
import { boardProblems, change, nextStage, redo, start, undo, type Board, type Estimate, type History, type Picture, type Step, type Team } from "./model";

export type WorkspaceProps = { projectId: string; itemId: string; channel: Channel; title: string; canEdit: boolean; initial: ReelWire; onChanged: () => Promise<void> };
/** A question of money or of replacing work, asked before anything happens. */
export type Confirm =
  | { kind: "team"; step: Step; estimate: Estimate }
  | { kind: "pictures"; estimate: StillsEstimate; sceneIds: string[]; quality: string }
  | { kind: "clips"; estimate: ClipsEstimate; sceneIds: string[] }
  | { kind: "replace"; runId: string };
const boardOf = (w: ReelWire, t: Team): Board => ({ scenes: w.reel.scenes, beats: w.reel.beats, details: t.direction?.scenes ?? {}, continuity: t.direction?.continuity ?? t.emptyContinuity, locked: t.direction?.locked ?? [] });
const live = (state: string) => state === "queued" || state === "running";

export function useReelWorkspace({ projectId, itemId, channel, canEdit, initial, onChanged }: WorkspaceProps) {
  const base = `/projects/${projectId}/items/${itemId}`, path = `${base}/reel/${channel}`;
  const [wire, setWire] = useState(initial), [team, setTeam] = useState<Team | null>(null), [stills, setStills] = useState<StillsView | null>(null), [clips, setClips] = useState<ClipsView | null>(null), [edit, setEdit] = useState<EditView | null>(null);
  const [history, setHistory] = useState<History<Board> | null>(null), [settings, setSettings] = useState<Settings>(defaultSettings), [selected, setSelected] = useState(0), [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState(""), [confirm, setConfirm] = useState<Confirm | null>(null), [progress, setProgress] = useState("");
  const board = history?.now ?? null, revision = wire.reel.revision;
  const saved = useMemo(() => (team ? boardOf(wire, team) : null), [wire, team]);
  const dirty = !!board && !!saved && JSON.stringify(board) !== JSON.stringify(saved);
  // Music, captions and clip settings are kept by making the video, not by saving the storyboard.
  const [kept, setKept] = useState(defaultSettings), unmade = JSON.stringify(settings) !== JSON.stringify(kept);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const settled = useRef(false);

  const load = useCallback(async (keep = false) => {
    const [w, t, s, c, e] = await Promise.all([contentApi<ReelWire>(path), contentApi<Team>(`${path}/team`), contentApi<StillsView>(`${path}/generated-stills`), contentApi<ClipsView>(`${path}/clips`).catch(() => null), contentApi<EditView>(`${path}/edit`)]);
    setWire(w); setTeam(t); setStills(s); setClips(c); setEdit(e);
    if (!keep || !dirtyRef.current) setHistory(start(boardOf(w, t)));
    if (!settled.current) { settled.current = true; const now = settingsOf(e.edit); setSettings(now); setKept(now); }
    return { wire: w, team: t, stills: s, clips: c, edit: e };
  }, [path]);
  useEffect(() => { void loadFace(); void load().catch((e) => setError(message(e))); }, [load]);

  // While something runs on the server, the parts that can change are read again. Nothing is asked for when nothing runs.
  const teamLive = !!team?.runs.some((r) => live(r.state)), reviewLive = !!team?.reviews.some((r) => r.state === "running"), stillsLive = !!stills?.runs.some((r) => live(r.state)), clipsLive = !!clips?.runs.some((r) => live(r.state)), renderLive = !!edit?.renders.some((r) => live(r.state));
  useEffect(() => {
    if (!teamLive && !reviewLive && !stillsLive && !clipsLive && !renderLive) return;
    let stopped = false;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void (async () => {
        try {
          if (teamLive || reviewLive) { const t = await contentApi<Team>(`${path}/team`); if (!stopped) setTeam(t); }
          if (stillsLive) { const s = await contentApi<StillsView>(`${path}/generated-stills`); if (!stopped) setStills(s); }
          if (clipsLive) { const c = await contentApi<ClipsView>(`${path}/clips`), e = await contentApi<EditView>(`${path}/edit`); if (!stopped) { setClips(c); setEdit(e); } }
          if (renderLive) { const e = await contentApi<EditView>(`${path}/edit`); if (!stopped) setEdit(e); }
        } catch { /* the next look may succeed */ }
      })();
    }, 2500);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [path, teamLive, reviewLive, stillsLive, clipsLive, renderLive]);

  const act = useCallback(async <T,>(doing: string, work: () => Promise<T>): Promise<T | undefined> => {
    setBusy(doing); setError(""); setNotice("");
    try { return await work(); } catch (e) { setError(message(e)); return undefined; } finally { setBusy(""); setProgress(""); }
  }, []);
  const pictures = useMemo(() => new Map<string, Picture>((stills?.scenes ?? []).flatMap((s) => (s.still && !s.still.outdated ? [[s.sceneId, { id: s.still.assetId, mime: s.still.mime, size: s.still.size, outdated: false, uploaded: !!(s.still as { uploaded?: boolean }).uploaded }] as const] : []))), [stills]);
  const outdated = useMemo(() => new Set((stills?.scenes ?? []).filter((s) => s.still?.outdated).map((s) => s.sceneId)), [stills]);
  const plan = useMemo(() => makePlan({ scenes: board?.scenes ?? [], details: board?.details ?? {}, pictures, takes: edit?.takes ?? [], tracks: edit?.tracks ?? [], settings }), [board, pictures, edit, settings]);
  const direction = team?.direction?.chosen?.id ?? "field-guide", look = team?.look ?? { background: "#ffffff", foreground: "#14171f", accent: "#14171f", brand: "" };
  const render = edit?.renders.find((r) => r.state === "rendered" && r.assetId), current = !!edit?.edit && !!render && render.editRevision === edit.edit.revision && !dirty && editCurrent(edit.edit, plan, settings);
  const review = team?.reviews.find((r) => r.renderId === render?.id), musts = review?.state === "done" ? review.findings.filter((f) => f.level === "must").length : 0;
  const stage = nextStage({ hasScript: !!team?.hasScript, directed: !!team?.direction && !!board?.scenes.length, dirty, approved: !!team?.approved, missing: plan.missing.length, picturesState: wire.reel.stills.status, hasRender: !!render, renderCurrent: current, reviewed: review?.state === "done", musts, attached: !!render && wire.reel.finalMp4.assetId === render.assetId });

  const edits = {
    set: (next: Board, mark?: string) => { if (canEdit) setHistory((h) => (h ? change(h, next, mark) : h)); },
    undo: () => setHistory((h) => (h ? undo(h) : h)), redo: () => setHistory((h) => (h ? redo(h) : h)),
  };
  const changed = async () => { await load(); await onChanged(); };
  const saveBoard = async (b: Board) => {
    const problem = boardProblems(b)[0];
    if (problem) throw Error(problem);
    const details = Object.fromEntries(b.scenes.flatMap((s) => (b.details[s.id] ? [[s.id, b.details[s.id]]] : [])));
    await contentApi(`${path}/team/board`, "PUT", { revision, scenes: cleanScenes(b.scenes), beats: b.beats, details, continuity: b.continuity, locked: b.locked.filter((k) => b.scenes.some((s) => s.id === k)) });
    dirtyRef.current = false;
  };
  const save = () => act("Saving", async () => { if (!board) return false; await saveBoard(board); await changed(); return true; });
  const approve = (yes = true) => act(yes ? "Approving" : "Reopening", async () => { await contentApi(`${path}/team/approve`, "POST", { revision, approve: yes }); await changed(); if (yes) setNotice("Storyboard approved. Now give each scene its picture."); });

  // ---- The team. A free step starts at once; one that costs money is confirmed first.
  const startStep = async (step: Step, estimate: Estimate) => { await contentApi(`${path}/team/runs`, "POST", { step, token: estimate.token, eventId: crypto.randomUUID(), confirmed: true }); setConfirm(null); setTeam(await contentApi<Team>(`${path}/team`)); };
  const ask = (step: Step) => act("Checking the cost", async () => {
    const estimate = await contentApi<Estimate>(`${path}/team/estimate`, "POST", step);
    if (estimate.brain.paid) setConfirm({ kind: "team", step, estimate }); else await startStep(step, estimate);
  });
  const applyRun = (runId: string, options: { replace?: boolean; sceneIds?: string[] } = {}) => act("Applying", async () => {
    await contentApi(`${path}/team/apply`, "POST", { revision, runId, ...options }); setConfirm(null); setSelected(0); setPicked([]); await changed();
  });
  const cancelRun = (runId: string) => act("Stopping", async () => { await contentApi(`${path}/team/cancel`, "POST", { runId }); setTeam(await contentApi<Team>(`${path}/team`)); });

  // ---- Pictures.
  const upload = async (blob: Blob, name: string) => (await uploadAsset(base, new File([blob], name, { type: "image/png" }), () => {})).id;
  const usePictures = (files: File[], sceneIds: string[], focus?: Framing) => act("Adding pictures", async () => {
    for (const [i, file] of files.slice(0, sceneIds.length).entries()) {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw Error("Choose PNG, JPEG or WebP images.");
      setProgress(`Picture ${i + 1} of ${Math.min(files.length, sceneIds.length)}`);
      const assetId = await upload(await framePicture(file, focus), "scene.png");
      await contentApi(`${path}/team/pictures`, "POST", { sceneId: sceneIds[i], assetId });
    }
    setStills(await contentApi<StillsView>(`${path}/generated-stills`));
  });
  const usePicture = (assetId: string, mime: string, size: number, sceneId: string) => act("Adding the picture", async () => {
    const blob = await readAsset(projectId, { id: assetId, mime, size }, new AbortController().signal), id = await upload(await framePicture(blob), "scene.png");
    await contentApi(`${path}/team/pictures`, "POST", { sceneId, assetId: id }); setStills(await contentApi<StillsView>(`${path}/generated-stills`));
  });
  const pricePictures = (sceneIds: string[], quality = "low") => act("Checking the cost", async () => setConfirm({ kind: "pictures", sceneIds, quality, estimate: await contentApi<StillsEstimate>(`${path}/generated-stills/estimate?${estimateQuery({ sceneIds, imageQuality: quality, anchor: true, acknowledgeStrip: true })}`) }));
  const makePictures = (c: Extract<Confirm, { kind: "pictures" }>) => act("Starting", async () => { await contentApi(`${path}/generated-stills/runs`, "POST", runBody(c.estimate, crypto.randomUUID(), !!c.estimate.reviewNotice)); setConfirm(null); setStills(await contentApi<StillsView>(`${path}/generated-stills`)); });
  const stopPictures = (runId: string) => act("Stopping", async () => { await contentApi(`${path}/team/stop-pictures`, "POST", { runId }); setStills(await contentApi<StillsView>(`${path}/generated-stills`)); });
  const sendPictures = () => act("Sending the pictures for review", async () => { const { strip } = await contentApi<{ strip: { assetId: string } }>(`${path}/generated-stills/strip`, "POST", {}); await contentApi(`${path}/stills`, "POST", { revision, assetId: strip.assetId }); await changed(); });
  const decidePictures = (approveThem: boolean, notes: string) => act("Recording your decision", async () => { const round = wire.reel.stills.rounds.at(-1)?.round; await contentApi(`${path}/stills/${approveThem ? "approve" : "return"}`, "POST", { revision, round, ...(notes.trim() ? { notes: notes.trim() } : {}) }); await changed(); });

  // ---- Clips.
  const priceClips = (sceneIds: string[]) => act("Checking the cost", async () => {
    if (!clips?.connection.connected && team?.local.video) await contentApi("/studio/connectors/video", "PUT", { provider: "stand-in", apiKey: "stand-in-clips-need-no-key" });
    setConfirm({ kind: "clips", sceneIds, estimate: await contentApi<ClipsEstimate>(`${path}/clips/estimate?${clipEstimateQuery({ sceneIds, useStills: true, transcript: false })}`) });
  });
  const makeClips = (c: Extract<Confirm, { kind: "clips" }>) => act("Starting", async () => { await contentApi(`${path}/clips/runs`, "POST", clipRunBody(c.estimate, crypto.randomUUID())); setConfirm(null); setClips(await contentApi<ClipsView>(`${path}/clips`)); });
  const stopClips = (runId: string) => act("Stopping", async () => { await contentApi(`${path}/team/stop-clips`, "POST", { runId }); setClips(await contentApi<ClipsView>(`${path}/clips`)); });
  const chooseTake = (sceneId: string, takeId: string | null) => act("Choosing", async () => { await contentApi(`${path}/clips/choose`, "POST", { sceneId, takeId }); setEdit(await contentApi<EditView>(`${path}/edit`)); });

  // ---- Sound.
  const addSound = (file: File, role: "music" | "voice", sceneId?: string) => act("Adding the sound", async () => {
    const problem = trackProblem(file);
    if (problem) throw Error(problem);
    const response = await sessionFetch("/api/v2/content" + base + "/assets", { method: "POST", headers: { "content-type": trackMime(file)! }, body: file });
    await requireTeamSuccess(response);
    const { asset } = (await response.json()) as { asset: { id: string } };
    await contentApi(`${path}/edit/tracks`, "POST", { assetId: asset.id, name: file.name, role, ...(sceneId ? { sceneId } : {}) });
    setEdit(await contentApi<EditView>(`${path}/edit`));
  });
  const confirmRights = (assetId: string) => act("Recording", async () => { await contentApi(`${path}/edit/tracks/rights`, "POST", { assetId, confirmed: true }); setEdit(await contentApi<EditView>(`${path}/edit`)); });
  const standInVoice = (sceneIds: string[]) => act("Reading the narration aloud", async () => { await contentApi(`${path}/team/voice`, "POST", { sceneIds }); setEdit(await contentApi<EditView>(`${path}/edit`)); });

  // ---- The finished video.
  const drawnFor = useRef(new Map<string, string>());
  const makeVideo = () => act("Making the video", async () => {
    if (!edit) return;
    await loadFace();
    const ask: { key: string; paint: () => HTMLCanvasElement }[] = [], style = direction + JSON.stringify(look), seen = new Set<string>();
    const want = (key: string, paint: () => HTMLCanvasElement) => { if (!drawnFor.current.has(key) && !seen.has(key)) { seen.add(key); ask.push({ key, paint }); } };
    for (const s of plan.spans) if (s.words) want(style + "|" + s.words, () => canvasOf(frame.width, frame.height, (ctx) => drawWords(ctx, s.words, direction, look)));
    for (const c of plan.cues) want("caption|" + c.text, () => canvasOf(captionSize.width, captionSize.height, (ctx) => drawCaption(ctx, c.text)));
    let done = 0;
    for (let i = 0; i < ask.length; i += 4) await Promise.all(ask.slice(i, i + 4).map(async (one) => { drawnFor.current.set(one.key, await upload(await pngOf(one.paint()), "words.png")); setProgress(`Words ${++done} of ${ask.length}`); }));
    const overlays = new Map(plan.spans.filter((s) => s.words).map((s) => [s.sceneId, drawnFor.current.get(style + "|" + s.words)!])), captions = new Map(plan.cues.map((c) => [c.text, drawnFor.current.get("caption|" + c.text)!]));
    const body = toEdit(plan, { overlays, captions }, settings), next = await contentApi<{ edit: { revision: number } }>(`${path}/edit`, "PUT", { revision: edit.edit?.revision ?? 0, edit: body });
    setKept(settings);
    await contentApi(`${path}/edit/renders`, "POST", { eventId: crypto.randomUUID(), revision: next.edit.revision });
    setEdit(await contentApi<EditView>(`${path}/edit`));
  });
  const check = () => act("Starting the review", async () => { await contentApi(`${path}/team/reviews`, "POST", { renderId: render!.id }); setTeam(await contentApi<Team>(`${path}/team`)); });
  const fix = () => act("Correcting", async () => {
    const next = await contentApi<{ edit: { revision: number } }>(`${path}/team/fixes`, "POST", { renderId: render!.id });
    await contentApi(`${path}/edit/renders`, "POST", { eventId: crypto.randomUUID(), revision: next.edit.revision }); setEdit(await contentApi<EditView>(`${path}/edit`));
  });
  const attach = () => act("Attaching the video", async () => { await contentApi(`${path}/final`, "POST", { revision, assetId: render!.assetId }); await changed(); setNotice("The video is on the post. Send the post for review when its caption is ready."); });
  // A stored file never changes, so each is fetched once however many places show it: the list, the timeline and the player.
  const held = useRef(new Map<string, Promise<Blob>>());
  const loadFile = useCallback((asset: { id: string; mime: string; size: number }) => {
    const found = held.current.get(asset.id);
    if (found) return found;
    const asked = (async () => {
      const { signal } = new AbortController();
      if (!asset.mime.startsWith("audio/")) return readAsset(projectId, asset, signal);
      const response = await sessionFetch(assetUrl(projectId, asset.id), { signal });
      await requireTeamSuccess(response);
      return new Blob([await response.arrayBuffer()], { type: asset.mime });
    })();
    held.current.set(asset.id, asked);
    asked.catch(() => held.current.delete(asset.id));
    return asked;
  }, [projectId]);
  return {
    projectId, path, wire, team, stills, clips, edit, board, saved, dirty, unmade, history, settings, setSettings, selected, setSelected, picked, setPicked, busy, progress, error, setError, notice, setNotice, confirm, setConfirm, canEdit,
    pictures, outdated, plan, direction, look, render, renderCurrent: current, review, stage, live: { team: teamLive, review: reviewLive, stills: stillsLive, clips: clipsLive, render: renderLive },
    edits, save, approve, ask, startStep, applyRun, cancelRun, usePictures, usePicture, pricePictures, makePictures, stopPictures, sendPictures, decidePictures, priceClips, makeClips, stopClips, chooseTake, addSound, confirmRights, standInVoice, makeVideo, check, fix, attach, loadFile, reload: () => act("Reloading", async () => { await load(); }),
  };
}
export type Workspace = ReturnType<typeof useReelWorkspace>;
