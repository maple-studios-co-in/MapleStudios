"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Frame, Pause, Play, SkipBack } from "lucide-react";
import { cn } from "@/lib/utils";
import { captionSize, captionY, type Plan } from "./assemble";
import { canvasOf, drawCaption, drawMoment, drawWords, frame, loadFace, safe, type Media, type Shown } from "./draw";
import { clock, type DirectionId, type Look } from "./model";
import { iconOnly } from "./parts";
import type { Workspace } from "./useReelWorkspace";

/** The reel as it stands now, played in the browser from its own pictures, words, captions and voice. Nothing is rendered or sent. */
export function usePlayer(w: Workspace) {
  const { plan, loadFile, settings, edit, direction, look } = w, [ms, setMs] = useState(0), [playing, setPlaying] = useState(false), [ready, setReady] = useState(0);
  const files = useRef(new Map<string, { shown?: Shown; video?: HTMLVideoElement; audio?: HTMLAudioElement; url?: string }>()), at = useRef(0);
  const total = plan.totalMs;
  // Every picture, clip and sound of the plan is fetched once and kept while the workspace is open.
  useEffect(() => {
    const wanted = [...plan.spans.flatMap((s) => (s.take ? [{ id: s.take.assetId, mime: s.take.mime, size: s.take.size }] : s.picture ? [s.picture] : [])), ...plan.voice.map((v) => ({ id: v.assetId, mime: v.mime, size: v.size }))];
    const track = settings.music && edit?.tracks?.find((t) => t.assetId === settings.music!.assetId);
    if (track) wanted.push({ id: track.assetId, mime: track.mime, size: track.size });
    for (const f of wanted) {
      if (files.current.has(f.id)) continue;
      const entry: { shown?: Shown; video?: HTMLVideoElement; audio?: HTMLAudioElement; url?: string } = {};
      files.current.set(f.id, entry);
      void loadFile(f).then(async (blob) => {
        entry.url = URL.createObjectURL(blob);
        if (f.mime.startsWith("image/")) { const image = await createImageBitmap(blob); entry.shown = { image, width: image.width, height: image.height }; }
        else if (f.mime.startsWith("video/")) { const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = entry.url; await new Promise((r) => { v.onloadeddata = r; v.onerror = r; }); entry.video = v; v.onseeked = () => setReady((n) => n + 1); }
        else entry.audio = new Audio(entry.url);
        setReady((n) => n + 1);
      }).catch(() => { files.current.delete(f.id); });
    }
  }, [plan, loadFile, settings.music, edit?.tracks]);
  useEffect(() => { const held = files.current; return () => { for (const f of held.values()) { f.audio?.pause(); f.video?.pause(); if (f.url) URL.revokeObjectURL(f.url); } held.clear(); }; }, []);
  const seek = useCallback((to: number) => { const next = Math.max(0, Math.min(total, to)); at.current = next; setMs(next); }, [total]);
  useEffect(() => { if (at.current > total) seek(total); }, [total, seek]);
  const silence = useCallback(() => { for (const f of files.current.values()) { f.audio?.pause(); f.video?.pause(); } }, []);
  useEffect(() => {
    if (!playing) { silence(); return; }
    const from = at.current >= total - 60 ? 0 : at.current, began = performance.now();
    let timer = 0;
    const music = settings.music && files.current.get(settings.music.assetId)?.audio;
    if (music) { music.currentTime = (settings.music!.startMs + from) / 1000; void music.play().catch(() => {}); }
    const tick = () => {
      const now = from + performance.now() - began;
      if (now >= total) { at.current = total; setMs(total); setPlaying(false); return; }
      at.current = now; setMs(now);
      const speaking = plan.voice.find((v) => now >= v.atMs && now < v.atMs + v.durationMs);
      for (const v of plan.voice) { const a = files.current.get(v.assetId)?.audio; if (!a) continue; if (v === speaking) { if (a.paused) { a.currentTime = (now - v.atMs) / 1000; void a.play().catch(() => {}); } } else if (!a.paused) a.pause(); }
      if (music) music.volume = Math.min(1, 10 ** (settings.musicDb / 20) * (settings.duck && speaking ? 0.35 : 1));
      for (const s of plan.spans) { const v = s.take && files.current.get(s.take.assetId)?.video; if (!v) continue; if (now >= s.from && now < s.to) { if (v.paused) { v.currentTime = (s.inMs + (now - s.from) * s.speed) / 1000; v.playbackRate = s.speed; void v.play().catch(() => {}); } } else if (!v.paused) v.pause(); }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(timer); silence(); };
  }, [playing, plan, total, settings, silence]);
  return { ms, seek, playing, setPlaying, total, files, ready, direction, look, plan };
}
export type Player = ReturnType<typeof usePlayer>;

export function Stage({ player, selected }: { player: Player; selected: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [margins, setMargins] = useState(false), words = useRef(new Map<string, HTMLCanvasElement>()), { ms, plan, files, playing, direction, look, ready } = player;
  const [face, setFace] = useState(false);
  useEffect(() => { void loadFace().then(() => setFace(true)); }, []);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !face) return;
    const kept = (key: string, width: number, height: number, paint: (c: CanvasRenderingContext2D) => void) => {
      let c = words.current.get(key);
      if (!c) { try { c = canvasOf(width, height, paint); } catch { c = canvasOf(width, height, () => {}); } if (words.current.size > 80) words.current.clear(); words.current.set(key, c); }
      return c;
    };
    const media: Media = {
      picture: (s) => {
        const f = files.current.get(s.take?.assetId ?? s.picture?.id ?? "");
        if (f?.video) { if (!playing) { const t = (s.inMs + (ms - s.from) * s.speed) / 1000; if (Math.abs(f.video.currentTime - t) > 0.05) f.video.currentTime = Math.max(0, t); } return { image: f.video, width: f.video.videoWidth || 9, height: f.video.videoHeight || 16 }; }
        return f?.shown;
      },
      words: (s) => (s.words ? kept(`w|${direction}|${JSON.stringify(look)}|${s.words}`, frame.width, frame.height, (c) => drawWords(c, s.words, direction as DirectionId, look as Look)) : undefined),
      caption: (text) => kept("c|" + text, captionSize.width, captionSize.height, (c) => drawCaption(c, text)),
    };
    drawMoment(ctx, plan as Plan, ms, media, look, captionY);
    if (margins) { ctx.save(); ctx.fillStyle = "rgba(151,47,76,0.22)"; ctx.fillRect(0, 0, frame.width, safe.top); ctx.fillRect(0, frame.height - safe.bottom, frame.width, safe.bottom); ctx.fillRect(frame.width - safe.right, safe.top, safe.right, frame.height - safe.top - safe.bottom); ctx.restore(); }
  }, [ms, plan, ready, files, playing, direction, look, margins, face]);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 px-4 py-4">
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <canvas ref={ref} width={frame.width} height={frame.height} role="img" aria-label={`Preview at ${clock(ms)}, scene ${selected + 1}`} className="aspect-[9/16] h-full max-h-full max-w-full rounded-2xl bg-white object-contain shadow-[0_10px_40px_-12px_rgba(20,23,31,0.35)]" />
      </div>
      <div className="flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-2 py-1 shadow-xs">
        <button type="button" className={iconOnly} aria-label="Back to the start" onClick={() => player.seek(0)}><SkipBack /></button>
        <button type="button" className="inline-flex size-9 items-center justify-center rounded-full bg-foreground text-background outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-40" disabled={!plan.spans.length} aria-label={playing ? "Pause" : "Play"} onClick={() => player.setPlaying(!playing)}>{playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}</button>
        <span className="min-w-28 text-center font-mono text-xs tabular-nums text-muted-foreground">{clock(ms)} / {clock(player.total)}</span>
        <button type="button" className={cn(iconOnly, margins && "bg-muted text-foreground")} aria-pressed={margins} aria-label="Show where the app’s own buttons sit" title="Show where the app’s own buttons sit" onClick={() => setMargins(!margins)}><Frame /></button>
      </div>
    </div>
  );
}
