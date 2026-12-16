"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, ExternalLink, ImagePlus, Loader2, Lock, LockOpen, Scissors, Sparkles, Upload, Wand2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {MediaLibrary} from "../MediaLibrary";
import { Dialog } from "radix-ui";
import { activeClipRun } from "../reel-clips";
import { angles, blankDetail, confirmClaim, continuityLabels, movements, neededMs, numbers, patchDetail, patchScene, splitScene, toggleLock, transitions, type Change, type Continuity, type Finding, type Movement, type Transition } from "./model";
import { centred, frame, type Framing } from "./draw";
import { Choice, Field, field, outline, quiet, solid, Thumb } from "./parts";
import type { Player } from "./Stage";
import type { Workspace } from "./useReelWorkspace";

export type Tab = "words" | "picture" | "motion" | "sound" | "checks";
export const tabs: { id: Tab; label: string }[] = [{ id: "words", label: "Words" }, { id: "picture", label: "Picture" }, { id: "motion", label: "Motion" }, { id: "sound", label: "Sound" }, { id: "checks", label: "Checks" }];
const today = () => new Date().toISOString().slice(0, 10);
const Block = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("grid gap-4", className)}>{children}</div>;
const files = (list: FileList | null) => [...(list ?? [])];

function Words({ w, index, off }: { w: Workspace; index: number; off: boolean }) {
  const b = w.board!, s = b.scenes[index], d = b.details[s.id] ?? blankDetail(), need = neededMs(s), short = need > s.durationMs + 50;
  return (
    <Block>
      {d.purpose && <p className="rounded-lg bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground"><span className="font-semibold text-foreground">What this scene does. </span>{d.purpose}</p>}
      <Field label="Narration" hint={`needs about ${(need / 1000).toFixed(1)} s`}><textarea className={cn(field, "min-h-20 resize-y")} maxLength={2000} value={s.narration} disabled={off} placeholder="What the voice says" onChange={(e) => w.edits.set(patchScene(b, s.id, { narration: e.target.value }), "narration:" + s.id)} /></Field>
      {short && <p className="-mt-2 flex items-center justify-between gap-2 text-xs text-[var(--studio-warn)]"><span>The words need more time than this scene has.</span>{!off && <button type="button" className={cn(quiet, "px-2 py-1 text-xs")} onClick={() => w.edits.set(patchScene(b, s.id, { durationMs: Math.ceil(need / 100) * 100 }))}>Make it fit</button>}</p>}
      <Field label="On screen" hint={`${s.onScreenText.trim() ? s.onScreenText.trim().split(/\s+/).length : 0} words`}><textarea className={cn(field, "min-h-14 resize-y")} maxLength={240} value={s.onScreenText} disabled={off} placeholder="Two to six words, or leave empty" onChange={(e) => w.edits.set(patchScene(b, s.id, { onScreenText: e.target.value }), "screen:" + s.id)} /></Field>
      <div className="flex items-end gap-2">
        <Field label="Length"><span className="flex items-center gap-2"><input type="number" inputMode="decimal" min={0.5} max={30} step={0.1} className={cn(field, "w-24 tabular-nums")} value={s.durationMs / 1000} disabled={off} onChange={(e) => { const ms = Math.round(Number(e.target.value) * 1000); if (Number.isFinite(ms)) w.edits.set(patchScene(b, s.id, { durationMs: ms }), "length:" + s.id); }} /><span className="text-[13px] font-normal text-muted-foreground">seconds</span></span></Field>
      </div>
      {!!w.team?.direction?.hooks.length && index === 0 && !off && <div className="grid gap-1.5"><p className="text-[13px] font-medium">Other openings</p>{w.team.direction.hooks.filter((h) => h !== s.narration).map((h) => <button key={h} type="button" className={cn(outline, "justify-start text-left whitespace-normal")} onClick={() => w.edits.set(patchScene(b, s.id, { narration: h }))}>{h}</button>)}</div>}
      {!!s.claims?.length && (
        <div className="grid gap-2 border-t pt-4"><p className="text-[13px] font-medium">Facts to check</p>
          {s.claims.map((c) => <div key={c.id} className="grid gap-1.5 text-xs leading-5">
            {d.proof.map((p) => <blockquote key={p.text} className="border-l-2 pl-2.5 text-muted-foreground">{p.text}</blockquote>)}
            <div className="flex flex-wrap items-center gap-2">
              {c.status === "verified" ? <span className="inline-flex items-center gap-1 font-medium text-[var(--studio-ok)]"><Check className="size-3.5" />Checked {c.readOn}</span> : <button type="button" className={cn(outline, "px-2 py-1 text-xs")} disabled={off || !c.sourceUrl} onClick={() => w.edits.set(confirmClaim(b, s.id, c.id, today()))}><Check className="size-3.5" />I read it and it says this</button>}
              {c.sourceUrl && <a href={c.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 rounded underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">Open the source<ExternalLink className="size-3" /></a>}
            </div></div>)}
        </div>
      )}
      {!!d.notes.length && <div className="grid gap-2 border-t pt-4"><p className="flex items-center gap-1.5 text-[13px] font-medium"><AlertTriangle className="size-3.5 text-[var(--studio-warn)]" />For your eye</p>{d.notes.map((n) => <p key={n} className="text-xs leading-5 text-muted-foreground">{n}</p>)}{!off && <button type="button" className={cn(quiet, "justify-self-start px-2 py-1 text-xs")} onClick={() => w.edits.set({ ...b, details: { ...b.details, [s.id]: { ...d, notes: [] } } })}>Mark as looked at</button>}</div>}
    </Block>
  );
}
/** Fits a picture to the upright frame before it is used: which part is kept, and how close. */
function FramePicture({ file, n, busy, onUse, onCancel }: { file: File; n: number; busy: boolean; onUse: (f: Framing) => void; onCancel: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), [f, setF] = useState(centred), [image, setImage] = useState<ImageBitmap | null>(null), [bad, setBad] = useState("");
  useEffect(() => { let off = false, made: ImageBitmap | undefined; void createImageBitmap(file).then((b) => { made = b; if (off) b.close(); else setImage(b); }).catch(() => setBad("This file could not be opened as a picture.")); return () => { off = true; made?.close(); }; }, [file]);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !image) return;
    const s = Math.max(frame.width / image.width, frame.height / image.height) * f.zoom, w = image.width * s, h = image.height * s;
    ctx.drawImage(image, -(w - frame.width) * f.x, -(h - frame.height) * f.y, w, h);
  }, [image, f]);
  const drag = useRef<{ x: number; y: number; f: Framing } | null>(null), clamp = (v: number) => Math.max(0, Math.min(1, v));
  return (
    <div className="grid gap-3 rounded-xl border p-3"><p className="text-[13px] font-semibold">Frame the picture for scene {n}</p>
      {bad ? <p role="alert" className="text-xs text-destructive">{bad}</p> : <canvas ref={ref} width={frame.width} height={frame.height} aria-label="The part of the picture that is kept" role="img" className="mx-auto aspect-[9/16] w-40 cursor-move touch-none rounded-lg border"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, f }; }} onPointerMove={(e) => { const d = drag.current; if (d) setF({ ...d.f, x: clamp(d.f.x - (e.clientX - d.x) / 160), y: clamp(d.f.y - (e.clientY - d.y) / 280) }); }} onPointerUp={() => { drag.current = null; }} />}
      {([["x", "Left to right", 0, 1], ["y", "Top to bottom", 0, 1], ["zoom", "Closer", 1, 2.5]] as const).map(([k, l, min, max]) => <label key={k} className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-xs">{l}<input type="range" min={min} max={max} step={0.01} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} className="accent-[var(--primary)]" /></label>)}
      <div className="flex justify-end gap-2"><button type="button" className={quiet} onClick={onCancel}>Cancel</button><button type="button" className={solid} disabled={!image || busy} onClick={() => onUse(f)}>Use it</button></div>
    </div>
  );
}
function PictureTab({ w, index, off }: { w: Workspace; index: number; off: boolean }) {
  const b = w.board!, s = b.scenes[index], d = b.details[s.id] ?? blankDetail(), picture = w.pictures.get(s.id), missing = w.plan.missing.map((n) => b.scenes[n - 1].id), run = w.stills?.runs.find((r) => ["queued", "running"].includes(r.state)), ready = !!w.team?.approved && !w.dirty, last = w.stills?.runs[0];
  const set = (patch: Partial<typeof d>, mark: string) => w.edits.set(patchDetail(b, s.id, patch), mark + s.id), scope = w.picked.length > 1 ? w.picked : [s.id], [pending, setPending] = useState<File | null>(null);
  const [library,show]=useState(false);
  const request=useRef({serial:0});
  useEffect(() => { const current=request.current;setPending(null);show(false);return ()=>{current.serial++}; }, [s.id]);
  return (
    <Block>
      {pending && <FramePicture key={pending.name + pending.lastModified} file={pending} n={index + 1} busy={!!w.busy} onCancel={() => setPending(null)} onUse={(f) => void w.usePictures([pending], [s.id], f).then(() => setPending(null))} />}
      <div className="flex gap-3">
        <Thumb w={w} asset={picture} n={index + 1} className="w-20" />
        <div className="grid flex-1 content-start gap-2 text-xs leading-5 text-muted-foreground">
          <p>{picture ? (picture.uploaded ? "Your own picture." : "Made with AI.") : w.outdated.has(s.id) ? "The scene changed after its picture was made." : "No picture yet."}</p>
          {!ready && <p>{w.dirty ? "Save your changes first." : "Approve the storyboard first, then add pictures."}</p>}
          <label className={cn(outline, "cursor-pointer justify-self-start text-xs focus-within:ring-2 focus-within:ring-ring", (!ready || off || !!w.busy) && "pointer-events-none opacity-40")}><Upload className="size-3.5" />Upload<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" multiple={missing.length > 1} disabled={!ready || off || !!w.busy} onChange={(e) => { const chosen = files(e.target.files); e.target.value = ""; if (chosen.length > 1) void w.usePictures(chosen, missing); else if (chosen.length) setPending(chosen[0]); }} /></label>
          {ready&&w.wire.capabilities.upload&&<>
           <Dialog.Root open={library} onOpenChange={value=>{request.current.serial++;show(value)}}>
            <Dialog.Trigger asChild>
              <button type="button" className={outline} disabled={off||!!w.busy}>Choose from library</button>
            </Dialog.Trigger>
            <Dialog.Portal>
             <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/50" />
             <Dialog.Content className="maple-workspace maple-studio fixed left-1/2 top-1/2 z-[91] grid max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl border bg-background p-5 text-foreground shadow-lg">
              <div className="flex items-center justify-between gap-3">
                <Dialog.Title className="text-lg font-semibold">Picture for scene {index+1}</Dialog.Title>
                <Dialog.Close className={quiet}>Close library</Dialog.Close>
              </div>
              <Dialog.Description className="text-sm text-muted-foreground">Choose a project image, then adjust its crop before using it.</Dialog.Description>
             <MediaLibrary projectId={w.projectId} onUse={async file=>{
               const key=++request.current.serial;
               try{
                if(!file.mime.startsWith("image/"))throw Error();
                const blob=await w.loadFile(file);
                if(key===request.current.serial)setPending(new File([blob],"scene-"+s.id,{type:file.mime}));
               }catch{if(key===request.current.serial)w.setError("Choose a project image you can open.")}
               finally{if(key===request.current.serial)show(false)}
             }}/>
             </Dialog.Content>
            </Dialog.Portal>
           </Dialog.Root>
          </>}
          {missing.length > 1 && ready && <p>Choose several at once to fill scenes {numbers(w.plan.missing)} in order.</p>}
        </div>
      </div>
      {run ? <div role="status" className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs"><span className="flex items-center gap-2"><Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />Making {run.stills.length} picture{run.stills.length === 1 ? "" : "s"}, {run.stills.filter((x) => x.state === "stored").length} done</span><button type="button" className={cn(quiet, "px-2 py-1 text-xs")} onClick={() => void w.stopPictures(run.id)}>Stop</button></div>
        : <div className="grid gap-2"><button type="button" className={outline} disabled={!ready || off || !!w.busy} onClick={() => void w.pricePictures(scope)}><ImagePlus className="size-4" />{scope.length > 1 ? `Make ${scope.length} pictures with AI` : picture ? "Make another with AI" : "Make it with AI"}</button>{missing.length > 1 && <button type="button" className={cn(quiet, "text-xs")} disabled={!ready || !!w.busy} onClick={() => void w.pricePictures(missing)}>Make all {missing.length} missing pictures</button>}{last?.error && <p className="text-xs text-destructive">{last.error}</p>}</div>}
      <div className="grid gap-4 border-t pt-4">
        <Field label="We look at"><textarea className={cn(field, "min-h-14 resize-y")} maxLength={240} value={d.subject} disabled={off} onChange={(e) => set({ subject: e.target.value }, "subject:")} /></Field>
        <Field label="What happens"><textarea className={cn(field, "min-h-14 resize-y")} maxLength={240} value={d.action} disabled={off} onChange={(e) => set({ action: e.target.value }, "action:")} /></Field>
        <Field label="Around it"><textarea className={cn(field, "min-h-14 resize-y")} maxLength={240} value={d.environment} disabled={off} onChange={(e) => set({ environment: e.target.value }, "environment:")} /></Field>
        <Field label="Light"><input className={field} maxLength={200} value={d.lighting} disabled={off} onChange={(e) => set({ lighting: e.target.value }, "lighting:")} /></Field>
        <Field label="Camera angle"><select className={field} value={d.angle} disabled={off} onChange={(e) => set({ angle: e.target.value as (typeof angles)[number] }, "angle:")}>{angles.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}</select></Field>
      </div>
      <details className="border-t pt-4 [&[open]>summary]:mb-3"><summary className="cursor-pointer rounded text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">The same in every shot</summary>
        <p className="mb-3 text-xs leading-5 text-muted-foreground">Every picture and clip of this reel is asked for with these words, so the product, the place and the light stay the same.</p>
        <div className="grid gap-3">{(Object.keys(continuityLabels) as (keyof Continuity)[]).map((k) => <Field key={k} label={continuityLabels[k]}><textarea className={cn(field, "min-h-12 resize-y")} maxLength={k === "product" || k === "people" || k === "setting" || k === "exclude" ? 300 : 200} value={b.continuity[k]} disabled={!w.canEdit} onChange={(e) => w.edits.set({ ...b, continuity: { ...b.continuity, [k]: e.target.value } }, "continuity:" + k)} /></Field>)}</div></details>
    </Block>
  );
}
function MotionTab({ w, index, off, player }: { w: Workspace; index: number; off: boolean; player: Player }) {
  const b = w.board!, s = b.scenes[index], d = b.details[s.id] ?? blankDetail(), takes = (w.edit?.takes ?? []).filter((t) => t.sceneId === s.id), chosen = takes.find((t) => t.chosen), clip = w.settings.clips[s.id] ?? { inMs: 0, speed: 1 }, run = w.clips ? activeClipRun(w.clips) : undefined;
  const span = w.plan.spans[index], within = span && player.ms > span.from + 500 && player.ms < span.to - 500 ? player.ms - span.from : 0, scope = w.picked.length > 1 ? w.picked : [s.id], canClip = !!w.clips?.capabilities.generate && (w.clips.connection.connected || !!w.team?.local.video);
  const setClip = (patch: Partial<typeof clip>) => w.setSettings((x) => ({ ...x, clips: { ...x.clips, [s.id]: { ...clip, ...patch } } }));
  return (
    <Block>
      <Field label="Camera movement"><select className={field} value={d.movement} disabled={off} onChange={(e) => w.edits.set(patchDetail(b, s.id, { movement: e.target.value as Movement }))}>{Object.entries(movements).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></Field>
      {index > 0 && <Field label="How it joins the scene before"><select className={field} value={d.transition} disabled={off} onChange={(e) => w.edits.set(patchDetail(b, s.id, { transition: e.target.value as Transition }))}>{Object.entries(transitions).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></Field>}
      <button type="button" className={outline} disabled={off || !within || b.scenes.length >= 20} onClick={() => w.edits.set(splitScene(b, s.id, within, crypto.randomUUID()))}><Scissors className="size-4" />Split at the playhead</button>
      <div className="grid gap-3 border-t pt-4"><p className="text-[13px] font-medium">Moving clip</p>
        <p className="text-xs leading-5 text-muted-foreground">{takes.length ? "Choose which clip this scene uses. Without one, the picture itself moves." : "Without a clip, the picture itself moves. A clip is made from the approved picture."}</p>
        {takes.map((t, i) => <div key={t.id} className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs", t.chosen && "border-primary")}><span>Clip {i + 1}, {(t.durationMs / 1000).toFixed(1)} s{t.standIn ? ", stand-in" : ""}</span><button type="button" className={cn(quiet, "px-2 py-1 text-xs")} disabled={off || !!w.busy} onClick={() => void w.chooseTake(s.id, t.chosen ? null : t.id)}>{t.chosen ? "Stop using" : "Use this"}</button></div>)}
        {chosen && <div className="grid grid-cols-2 gap-3"><Field label="Start at"><input type="number" className={field} min={0} max={Math.max(0, chosen.durationMs / 1000 - 0.5)} step={0.1} value={clip.inMs / 1000} disabled={off} onChange={(e) => setClip({ inMs: Math.max(0, Math.min(chosen.durationMs - 500, Math.round(Number(e.target.value) * 1000))) })} /></Field><Field label="Speed"><select className={field} value={clip.speed} disabled={off} onChange={(e) => setClip({ speed: Number(e.target.value) })}>{[0.5, 1, 1.5, 2].map((v) => <option key={v} value={v}>{v}×</option>)}</select></Field></div>}
        {run ? <div role="status" className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs"><span className="flex items-center gap-2"><Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />Making clips</span><button type="button" className={cn(quiet, "px-2 py-1 text-xs")} onClick={() => void w.stopClips(run.id)}>Stop</button></div>
          : <button type="button" className={outline} disabled={off || !canClip || !w.pictures.has(s.id) || !!w.busy || w.wire.reel.stills.status !== "approved"} onClick={() => void w.priceClips(scope)}><Sparkles className="size-4" />{scope.length > 1 ? `Make ${scope.length} clips` : "Make a clip"}{w.team?.local.video && !w.clips?.connection.connected ? " (stand-in)" : ""}</button>}
        {!canClip && <p className="text-xs leading-5 text-muted-foreground">{w.clips?.capabilities.reason ?? "Connect your own video provider in Settings to make clips."}</p>}
        {canClip && w.wire.reel.stills.status !== "approved" && <p className="text-xs leading-5 text-muted-foreground">Clips start from approved pictures. Have the pictures approved first.</p>}
        {w.clips?.runs[0]?.error && !run && <p className="text-xs text-destructive">{w.clips.runs[0].error}</p>}
      </div>
    </Block>
  );
}
function SoundTab({ w, index }: { w: Workspace; index: number }) {
  const b = w.board!, s = b.scenes[index], tracks = w.edit?.tracks ?? [], own = tracks.filter((t) => t.role === "voice" && t.sceneId === s.id).at(-1), music = tracks.filter((t) => t.role === "music" || (!t.role && !t.sceneId)), off = !w.canEdit || !!w.busy, spoken = b.scenes.filter((x) => x.narration.trim());
  const stale = !!own && (own.words ?? "").trim() !== s.narration.trim(), chosen = w.settings.music?.assetId;
  const rights = (t: { assetId: string; rights: { confirmed: boolean } }) => !t.rights.confirmed && <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" className="mt-1" checked={false} disabled={off} onChange={(e) => { if (e.target.checked) void w.confirmRights(t.assetId); }} />I own this recording, or have a licence to use it here</label>;
  return (
    <Block>
      <div className="grid gap-2.5"><p className="text-[13px] font-medium">Voice for this scene</p>
        {own ? <p className={cn("text-xs leading-5", stale ? "text-[var(--studio-warn)]" : "text-muted-foreground")}>{own.name}, {(own.durationMs / 1000).toFixed(1)} s. {stale ? "It was made for earlier words, so it is not used." : own.standIn ? "A computer’s voice, for timing the draft only." : ""}</p> : <p className="text-xs leading-5 text-muted-foreground">{s.narration.trim() ? "No recording yet." : "This scene has no narration."}</p>}
        {own && rights(own)}
        <label className={cn(outline, "cursor-pointer justify-self-start text-xs focus-within:ring-2 focus-within:ring-ring", (off || w.dirty) && "pointer-events-none opacity-40")}><Upload className="size-3.5" />Upload a recording<input type="file" className="sr-only" accept=".mp3,.m4a,audio/mpeg,audio/mp4" disabled={off || w.dirty} onChange={(e) => { const f = files(e.target.files)[0]; e.target.value = ""; if (f) void w.addSound(f, "voice", s.id); }} /></label>
        {w.team?.local.voice && <button type="button" className={cn(quiet, "justify-self-start text-xs")} disabled={off || w.dirty || !spoken.length} onClick={() => void w.standInVoice(spoken.map((x) => x.id))}><Wand2 className="size-3.5" />Read all scenes with a stand-in voice</button>}
      </div>
      <div className="grid gap-3 border-t pt-4"><p className="text-[13px] font-medium">Music</p>
        {music.map((t) => <div key={t.assetId} className="grid gap-1.5"><label className="flex items-center gap-2 text-[13px]"><input type="radio" name="reel-music" checked={chosen === t.assetId} disabled={off || !t.rights.confirmed} onChange={() => w.setSettings((x) => ({ ...x, music: { assetId: t.assetId, startMs: 0 } }))} /><span className="truncate">{t.name}</span></label>{rights(t)}</div>)}
        {!!music.length && <label className="flex items-center gap-2 text-[13px]"><input type="radio" name="reel-music" checked={!chosen} disabled={off} onChange={() => w.setSettings((x) => ({ ...x, music: undefined }))} />No music</label>}
        <label className={cn(outline, "cursor-pointer justify-self-start text-xs focus-within:ring-2 focus-within:ring-ring", off && "pointer-events-none opacity-40")}><Upload className="size-3.5" />Upload music<input type="file" className="sr-only" accept=".mp3,.m4a,audio/mpeg,audio/mp4" disabled={off} onChange={(e) => { const f = files(e.target.files)[0]; e.target.value = ""; if (f) void w.addSound(f, "music"); }} /></label>
        {chosen && <><Field label="Music level" hint={`${w.settings.musicDb} dB`}><input type="range" min={-30} max={0} step={1} value={w.settings.musicDb} disabled={off} onChange={(e) => w.setSettings((x) => ({ ...x, musicDb: Number(e.target.value) }))} className="accent-[var(--primary)]" /></Field><label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={w.settings.duck} disabled={off} onChange={(e) => w.setSettings((x) => ({ ...x, duck: e.target.checked }))} />Lower the music while someone speaks</label></>}
      </div>
      <label className="flex items-center gap-2 border-t pt-4 text-[13px]"><input type="checkbox" checked={w.settings.captions} disabled={off} onChange={(e) => w.setSettings((x) => ({ ...x, captions: e.target.checked }))} />Show captions</label>
    </Block>
  );
}
const levels = { must: "Fix before it goes out", should: "Worth fixing", note: "For your eye" } as const, says = { measured: "Measured", rule: "Rule", model: "AI opinion" } as const;
function ChecksTab({ w, go }: { w: Workspace; go: (sceneId: string) => void }) {
  const r = w.review;
  if (!w.render) return <p className="text-[13px] leading-6 text-muted-foreground">Make the video first. The review reads the finished file: its pictures, sound, captions and claims.</p>;
  if (!r) return <Block><p className="text-[13px] leading-6 text-muted-foreground">This video has not been reviewed yet.</p><button type="button" className={solid} disabled={!!w.busy || !w.renderCurrent} onClick={() => void w.check()}>Review the video</button></Block>;
  const free = r.findings.filter((f) => f.needs === "free fix").length;
  return (
    <Block>
      {!w.renderCurrent && <p className="rounded-lg bg-muted px-3 py-2 text-xs leading-5">This review is of the last video. You have changed the reel since.</p>}
      {r.state === "running" && <p role="status" className="flex items-center gap-2 text-[13px]"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" />{r.findings.length ? "Looking at each scene" : "Reading the finished file"}</p>}
      {r.state === "failed" && <p role="alert" className="text-[13px] text-destructive">{r.error}</p>}
      {free > 0 && r.state === "done" && w.renderCurrent && <button type="button" className={solid} disabled={!!w.busy} onClick={() => void w.fix()}><Wand2 className="size-4" />Correct {free} for free and make it again</button>}
      {(["must", "should", "note"] as const).map((level) => { const list = r.findings.filter((f) => f.level === level); return !!list.length && (
        <section key={level} className="grid gap-2"><h4 className="text-[13px] font-semibold">{levels[level]} <span className="font-normal text-muted-foreground">{list.length}</span></h4><ul className="grid gap-1.5">{list.map((f: Finding) => <li key={f.id}><button type="button" disabled={!f.sceneId} onClick={() => f.sceneId && go(f.sceneId)} className="grid w-full gap-1 rounded-lg border px-3 py-2 text-left text-xs leading-5 outline-none enabled:hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><span className="flex justify-between gap-2 text-muted-foreground"><span>{f.scene ? `Scene ${f.scene}` : "Whole reel"}</span><span>{says[f.by]}</span></span><span>{f.text}</span></button></li>)}</ul></section>); })}
      {r.state === "done" && !r.findings.length && <p className="text-[13px]">Nothing was found. Watch it once yourself before it goes out.</p>}
      {r.measured && <p className="border-t pt-3 text-xs leading-5 text-muted-foreground">{r.measured.width}×{r.measured.height}, {(r.measured.durationMs / 1000).toFixed(1)} s{r.measured.loudness !== undefined ? `, ${r.measured.loudness.toFixed(0)} LUFS` : ""}. {r.looked ? `${r.looked.scenes} scenes looked at by ${r.looked.by}${r.looked.failed ? `, ${r.looked.failed} not read` : ""}.` : "No model looked at the pictures here, so look at them yourself."}</p>}
    </Block>
  );
}
/** Asking for a change in plain words. What may change is chosen first, and everything else is kept by the server. */
function AskBox({ w, index }: { w: Workspace; index: number }) {
  const [text, setText] = useState(""), [scope, setScope] = useState<"one" | "picked" | "all">("one"), [may, setMay] = useState<Change[]>(["picture"]), b = w.board!, run = w.team?.runs.find((r) => ["queued", "running"].includes(r.state));
  const free = b.scenes.filter((s) => !b.locked.includes(s.id)), ids = (scope === "one" ? [b.scenes[index].id] : scope === "picked" ? w.picked : free.map((s) => s.id)).filter((id) => !b.locked.includes(id)).slice(0, 8), shorten = /\b(?:shorten|cut|trim|make)\b.*?\b(\d{1,2})\s*(?:s\b|sec)/i.exec(text), seconds = shorten ? Number(shorten[1]) : 0;
  const off = !w.canEdit || !w.team?.capabilities.run || !!w.busy || w.dirty, kept = b.scenes.map((s, i) => (ids.includes(s.id) ? 0 : i + 1)).filter(Boolean);
  if (run) return <div role="status" className="flex items-center justify-between gap-2 border-t p-4 text-[13px]"><span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" />{run.doing}</span><button type="button" className={quiet} onClick={() => void w.cancelRun(run.id)}>Stop</button></div>;
  return (
    <form className="grid shrink-0 gap-2.5 border-t bg-background p-4" onSubmit={(e) => { e.preventDefault(); if (text.trim().length < 3) return; void w.ask(seconds >= 6 && seconds <= 90 ? { kind: "shorten", seconds } : { kind: "revise", sceneIds: ids, instruction: text.trim(), may }).then(() => setText("")); }}>
      <label className="grid gap-1.5 text-[13px] font-medium">Ask for a change<textarea className={cn(field, "min-h-14 resize-none")} maxLength={600} value={text} disabled={off} placeholder="For example: make this a close-up of the hands" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} /></label>
      {seconds >= 6 && seconds <= 90 ? <p className="text-xs leading-5 text-muted-foreground">The whole reel becomes {seconds} seconds. Locked scenes keep their time, and pictures stay.</p> : <>
        <Choice label="Which scenes" value={scope} disabled={off} onChange={setScope} options={[{ id: "one", label: `Scene ${index + 1}` }, ...(w.picked.length > 1 ? [{ id: "picked" as const, label: `${w.picked.length} chosen` }] : []), { id: "all", label: "All" }]} />
        <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" disabled={off}><legend className="sr-only">What may change</legend>{([["picture", "Picture"], ["narration", "Narration"], ["screen", "On-screen words"]] as const).map(([id, l]) => <label key={id} className="flex items-center gap-1.5"><input type="checkbox" checked={may.includes(id)} onChange={() => setMay((m) => (m.includes(id) ? (m.length > 1 ? m.filter((x) => x !== id) : m) : [...m, id]))} />{l}</label>)}</fieldset></>}
      <div className="flex items-center justify-between gap-2"><p className="text-xs leading-5 text-muted-foreground">{w.dirty ? "Save your changes first." : !w.team?.capabilities.run ? w.team?.capabilities.reason : seconds ? "" : kept.length ? `Scene${kept.length === 1 ? "" : "s"} ${numbers(kept)} stay${kept.length === 1 ? "s" : ""} as ${kept.length === 1 ? "it is" : "they are"}.` : "Every scene may change."}</p><button type="submit" className={outline} disabled={off || text.trim().length < 3 || (!seconds && !ids.length)}><Sparkles className="size-4" />Ask</button></div>
    </form>
  );
}
/** What the team proposes to change, before and after, scene by scene. Nothing is changed until it is applied. */
export function Proposal({ w }: { w: Workspace }) {
  const run = w.team?.runs.find((r) => r.state === "ready" && !r.appliedAt && r.result && !r.result.draft && !r.result.treatments && r.storyboardRevision === w.wire.reel.storyboardRevision), [left, setLeft] = useState<string[]>([]), [hidden, setHidden] = useState("");
  if (!run || hidden === run.id || !w.board) return null;
  const b = w.board, rows = b.scenes.flatMap((s, i) => { const r = run.result!.revisions?.find((x) => x.id === s.id), ms = run.result!.durations?.[s.id], d = b.details[s.id] ?? blankDetail(); const changes: [string, string, string][] = []; if (r?.narration !== undefined && r.narration !== s.narration) changes.push(["Narration", s.narration, r.narration]); if (r?.screen !== undefined && r.screen !== s.onScreenText) changes.push(["On screen", s.onScreenText, r.screen]); if (r?.detail) { const before = [d.angle, d.subject, d.action, d.environment].join(". "), after = [r.detail.angle ?? d.angle, r.detail.subject ?? d.subject, r.detail.action ?? d.action, r.detail.environment ?? d.environment].join(". "); if (before !== after) changes.push(["Picture", before, after]); } if (ms !== undefined && ms !== s.durationMs) changes.push(["Length", `${s.durationMs / 1000} s`, `${ms / 1000} s`]); return changes.length ? [{ id: s.id, n: i + 1, changes, notes: r?.notes ?? [] }] : []; });
  const keep = rows.filter((r) => !left.includes(r.id)).map((r) => r.id);
  return (
    <section aria-label="Proposed changes" className="absolute inset-0 z-30 flex flex-col bg-background">
      <div className="border-b p-4"><h3 className="text-sm font-semibold">Proposed changes</h3><p className="mt-0.5 text-xs leading-5 text-muted-foreground">{rows.length ? "Read them, untick what you do not want, then apply. Other scenes are not touched." : "The answer changes nothing. Ask in another way."}</p></div>
      <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">{rows.map((r) => <li key={r.id} className="rounded-xl border p-3"><label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={!left.includes(r.id)} onChange={() => setLeft((l) => (l.includes(r.id) ? l.filter((x) => x !== r.id) : [...l, r.id]))} />Scene {r.n}</label>{r.changes.map(([what, before, after]) => <div key={what} className="mt-2 text-xs leading-5"><p className="font-medium">{what}</p><p className="text-muted-foreground line-through decoration-muted-foreground/50">{before || "Nothing"}</p><p>{after || "Nothing"}</p></div>)}{r.notes.map((n) => <p key={n} className="mt-2 text-xs text-[var(--studio-warn)]">{n}</p>)}</li>)}{run.result!.notes?.map((n) => <li key={n} className="text-xs text-muted-foreground">{n}</li>)}</ul>
      <div className="flex justify-end gap-2 border-t p-4"><button type="button" className={quiet} onClick={() => setHidden(run.id)}>Discard</button><button type="button" className={solid} disabled={!keep.length || !!w.busy || w.dirty} onClick={() => void w.applyRun(run.id, { sceneIds: keep }).then(() => setLeft([]))}>Apply {keep.length === rows.length ? "" : keep.length + " of " + rows.length}</button></div>
    </section>
  );
}
export function Inspector({ w, player, tab, setTab, go }: { w: Workspace; player: Player; tab: Tab; setTab: (t: Tab) => void; go: (sceneId: string) => void }) {
  const b = w.board!, index = Math.min(w.selected, b.scenes.length - 1), s = b.scenes[index], locked = b.locked.includes(s.id), off = !w.canEdit || locked, musts = w.review?.findings.filter((f) => f.level === "must").length ?? 0;
  return (
    <aside aria-label="Scene settings" className="relative flex h-full min-h-0 flex-col bg-background">
      <div className="flex items-center justify-between gap-2 px-4 pt-3"><h3 className="text-sm font-semibold">Scene {index + 1}</h3><button type="button" className={cn(quiet, "px-2 py-1 text-xs", locked && "text-primary")} aria-pressed={locked} disabled={!w.canEdit} onClick={() => w.edits.set(toggleLock(b, s.id))}>{locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}{locked ? "Locked" : "Lock"}</button></div>
      <div role="tablist" aria-label="Scene settings" className="flex shrink-0 gap-0.5 border-b px-2 pt-2" onKeyDown={(e) => { const i = tabs.findIndex((t) => t.id === tab), to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1; if (to >= 0 && to < tabs.length) { e.preventDefault(); setTab(tabs[to].id); (e.currentTarget.children[to] as HTMLElement).focus(); } }}>
        {tabs.map((t) => <button key={t.id} type="button" role="tab" id={"reel-tab-" + t.id} aria-selected={tab === t.id} aria-controls="reel-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} className={cn("relative flex-1 rounded-t-md px-1.5 py-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", tab === t.id && "text-foreground after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary")}>{t.label}{t.id === "checks" && musts > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{musts}</span>}</button>)}
      </div>
      <div role="tabpanel" id="reel-panel" aria-labelledby={"reel-tab-" + tab} className="min-h-0 flex-1 overflow-y-auto p-4">
        {locked && tab !== "checks" && <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-xs leading-5">This scene is locked. Nothing changes it, not even the team, until you unlock it.</p>}
        {tab === "words" ? <Words w={w} index={index} off={off} /> : tab === "picture" ? <PictureTab w={w} index={index} off={off} /> : tab === "motion" ? <MotionTab w={w} index={index} off={off} player={player} /> : tab === "sound" ? <SoundTab w={w} index={index} /> : <ChecksTab w={w} go={go} />}
      </div>
      {tab !== "checks" && tab !== "sound" && <AskBox w={w} index={index} />}
      <Proposal w={w} />
    </aside>
  );
}
