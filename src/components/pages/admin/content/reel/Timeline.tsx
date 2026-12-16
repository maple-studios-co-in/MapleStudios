"use client";

import { useEffect, useRef, useState } from "react";
import { Captions, Film, Mic, Music } from "lucide-react";
import { cn } from "@/lib/utils";
import { clock, moveScene, patchScene } from "./model";
import { useFile } from "./parts";
import type { Player } from "./Stage";
import type { Span } from "./assemble";
import type { Workspace } from "./useReelWorkspace";

const label = "sticky left-0 z-20 flex w-9 shrink-0 items-center justify-center border-r bg-background text-muted-foreground [&_svg]:size-3.5";
function Block({ w, span, player, scale, index }: { w: Workspace; span: Span; player: Player; scale: number; index: number }) {
  const board = w.board!, scene = board.scenes[index], locked = board.locked.includes(span.sceneId), url = useFile(w, span.picture), drag = useRef<{ x: number; ms: number } | null>(null), on = w.selected === index;
  const set = (ms: number) => w.edits.set(patchScene(board, span.sceneId, { durationMs: Math.max(500, Math.min(30000, Math.round(ms / 100) * 100)) }), "length:" + span.sceneId);
  return (
    <div className={cn("group absolute inset-y-1 overflow-hidden rounded-md border bg-muted", on ? "z-10 border-primary ring-1 ring-primary" : "border-border")} style={{ left: span.from * scale, width: Math.max(18, (span.to - span.from) * scale - 2) }}
      draggable={w.canEdit} onDragStart={(e) => { e.dataTransfer.setData("text/reel-scene", String(index)); e.dataTransfer.effectAllowed = "move"; }} onDragOver={(e) => { if (e.dataTransfer.types.includes("text/reel-scene")) e.preventDefault(); }}
      onDrop={(e) => { const from = Number(e.dataTransfer.getData("text/reel-scene")); if (Number.isInteger(from)) { w.edits.set(moveScene(board, from, index)); w.setSelected(index); } }}>
      <button type="button" className="absolute inset-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`Scene ${span.n}, ${clock(span.to - span.from)}${locked ? ", locked" : ""}`} onClick={() => { w.setSelected(index); player.seek(span.from + Math.min(span.joinMs + 500, (span.to - span.from) / 2)); }}>
        {url && <span aria-hidden="true" className="absolute inset-0 bg-repeat-x opacity-90" style={{ backgroundImage: `url(${url})`, backgroundSize: "auto 100%" }} />}
        <span className="absolute top-1 left-1 rounded bg-background/90 px-1 text-[10px] font-semibold tabular-nums">{span.n}</span>
      </button>
      {w.canEdit && !locked && scene && (
        // Dragging the right edge trims the scene. The arrow keys do the same a tenth of a second at a time.
        <div role="slider" tabIndex={0} aria-label={`Length of scene ${span.n}`} aria-valuemin={0.5} aria-valuemax={30} aria-valuenow={scene.durationMs / 1000} aria-valuetext={`${scene.durationMs / 1000} seconds`}
          className="absolute inset-y-0 right-0 z-10 w-2 cursor-ew-resize bg-foreground/0 outline-none group-hover:bg-foreground/30 focus-visible:bg-primary"
          onKeyDown={(e) => { const step = e.key === "ArrowRight" ? 100 : e.key === "ArrowLeft" ? -100 : 0; if (step) { e.preventDefault(); e.stopPropagation(); set(scene.durationMs + step * (e.shiftKey ? 5 : 1)); } }}
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, ms: scene.durationMs }; w.setSelected(index); }}
          onPointerMove={(e) => { if (drag.current) set(drag.current.ms + (e.clientX - drag.current.x) / scale); }} onPointerUp={() => { drag.current = null; }} />
      )}
    </div>
  );
}
export function Timeline({ w, player }: { w: Workspace; player: Player }) {
  const { plan } = w, row = useRef<HTMLDivElement>(null), box = useRef<HTMLElement>(null), [room, setRoom] = useState(900), width = Math.max(room, plan.totalMs * 0.03), scale = width / Math.max(1, plan.totalMs), music = w.settings.music && w.edit?.tracks?.find((t) => t.assetId === w.settings.music!.assetId);
  useEffect(() => { const el = box.current; if (!el) return; const watch = new ResizeObserver(() => setRoom(Math.max(560, el.clientWidth - 52))); watch.observe(el); return () => watch.disconnect(); }, []);
  if (!w.board?.scenes.length) return null;
  const seconds = Math.ceil(plan.totalMs / 1000), every = seconds > 60 ? 5 : seconds > 25 ? 2 : 1;
  const scrub = (e: React.PointerEvent) => { const edge = row.current!.getBoundingClientRect(); player.seek((e.clientX - edge.left) / scale); };
  return (
    <section ref={box} aria-label="Timeline" className="shrink-0 overflow-x-auto border-t bg-background max-md:hidden">
      <div className="relative w-max min-w-full">
        <div className="flex h-6"><span className={label} aria-hidden="true" /><div ref={row} className="relative cursor-pointer touch-none" style={{ width }} role="slider" tabIndex={0} aria-label="Position in the reel" aria-valuemin={0} aria-valuemax={Math.round(plan.totalMs / 100) / 10} aria-valuenow={Math.round(player.ms / 100) / 10}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); player.setPlaying(false); scrub(e); }} onPointerMove={(e) => { if (e.buttons) scrub(e); }}
          onKeyDown={(e) => { const step = e.key === "ArrowRight" ? 100 : e.key === "ArrowLeft" ? -100 : 0; if (step) { e.preventDefault(); e.stopPropagation(); player.seek(player.ms + step * (e.shiftKey ? 10 : 1)); } }}>
          {Array.from({ length: Math.floor(seconds / every) + 1 }, (_, i) => <span key={i} className="pointer-events-none absolute top-1.5 border-l pl-1 text-[10px] leading-3 text-muted-foreground tabular-nums" style={{ left: i * every * 1000 * scale }}>{i * every}s</span>)}
        </div></div>
        <div className="flex h-14"><span className={label} title="Scenes"><Film aria-label="Scenes" /></span><div className="relative" style={{ width }}>{plan.spans.map((s, i) => <Block key={s.sceneId} w={w} span={s} player={player} scale={scale} index={i} />)}</div></div>
        <div className="flex h-6 border-t"><span className={label} title="Captions"><Captions aria-label="Captions" /></span><div className="relative" style={{ width }}>{plan.cues.map((c) => <span key={c.id} title={c.text} className="absolute inset-y-1 truncate rounded-sm bg-secondary px-1 text-[10px] leading-4 text-secondary-foreground" style={{ left: c.startMs * scale, width: (c.endMs - c.startMs) * scale - 2 }}>{c.text}</span>)}</div></div>
        <div className="flex h-6 border-t"><span className={label} title="Voice"><Mic aria-label="Voice" /></span><div className="relative" style={{ width }}>{plan.voice.map((v) => <span key={v.sceneId} className="absolute inset-y-1 truncate rounded-sm bg-[#d9ece4] px-1 text-[10px] leading-4 text-[#06533d]" style={{ left: v.atMs * scale, width: v.durationMs * scale - 2 }}>{v.standIn ? "Stand-in voice" : "Voice"}</span>)}{!plan.voice.length && <span className="absolute inset-y-1 left-2 text-[10px] leading-4 text-muted-foreground">No voice yet</span>}</div></div>
        <div className="flex h-6 border-t"><span className={label} title="Music"><Music aria-label="Music" /></span><div className="relative" style={{ width }}>{music ? <span className="absolute inset-y-1 truncate rounded-sm bg-[#e4e3f6] px-1 text-[10px] leading-4 text-[#37327f]" style={{ left: 0, width: Math.min(plan.totalMs, music.durationMs) * scale }}>{music.name}</span> : <span className="absolute inset-y-1 left-2 text-[10px] leading-4 text-muted-foreground">No music yet</span>}</div></div>
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-px bg-primary" style={{ left: 36 + player.ms * scale }}><span className="absolute -left-1 top-0 size-2 rounded-full bg-primary" /></span>
      </div>
    </section>
  );
}
