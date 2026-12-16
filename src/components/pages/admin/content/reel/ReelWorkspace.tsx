"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowDown, ArrowUp, Check, Copy, Download, Loader2, Lock, MoreHorizontal, Plus, Redo2, SlidersHorizontal, Trash2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { surface, useWide } from "../studio/editor-theme";
import { DirectionStep } from "./DirectionStep";
import { Inspector, type Tab } from "./Inspector";
import { addScene, duplicateScene, money, moveScene, numbers, removeScene, type Stage as Step } from "./model";
import { Ask, Field, field, iconOnly, outline, quiet, solid, Thumb } from "./parts";
import { Stage, usePlayer, type Player } from "./Stage";
import { Timeline } from "./Timeline";
import { useReelWorkspace, type Workspace, type WorkspaceProps } from "./useReelWorkspace";

const steps = ["Direction", "Storyboard", "Pictures", "Video", "Review"] as const;
const at: Record<Step, number> = { script: 0, direction: 0, draft: 0, save: 1, "approve-board": 1, pictures: 2, "send-pictures": 2, "review-pictures": 2, video: 3, check: 4, attach: 4, done: 5 };

function Scenes({ w, player, wide }: { w: Workspace; player: Player; wide: boolean }) {
  const b = w.board!, [menu, setMenu] = useState<string | null>(null), list = useRef<HTMLOListElement>(null);
  const select = (i: number) => { w.setSelected(i); const span = w.plan.spans[i]; if (span && !player.playing) player.seek(span.from + Math.min(span.joinMs + 500, (span.to - span.from) / 2)); };
  const move = (i: number, to: number) => { w.edits.set(moveScene(b, i, to)); if (to >= 0 && to < b.scenes.length) w.setSelected(to); };
  useEffect(() => { if (!menu) return; const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.("[data-scene-menu]")) setMenu(null); }; document.addEventListener("pointerdown", close); return () => document.removeEventListener("pointerdown", close); }, [menu]);
  return (
    <nav aria-label="Scenes" className={cn("shrink-0 bg-background", wide ? "flex w-56 flex-col border-r lg:w-60" : "border-b")}>
      <ol ref={list} className={cn("min-h-0", wide ? "flex-1 space-y-1 overflow-y-auto p-2" : "flex gap-2 overflow-x-auto p-3")}>
        {b.scenes.map((s, i) => {
          const on = w.selected === i, locked = b.locked.includes(s.id), notes = (b.details[s.id]?.notes.length ?? 0) + (s.claims ?? []).filter((c) => c.status === "unverified").length, picked = w.picked.includes(s.id);
          return (
            <li key={s.id} className={cn("group relative rounded-xl", wide ? "flex items-center" : "w-[84px] shrink-0", on ? "bg-accent" : "hover:bg-muted")}>
              <button type="button" aria-current={on ? "true" : undefined} aria-label={`Scene ${i + 1}: ${s.narration || s.onScreenText || "empty"}${locked ? ", locked" : ""}${notes ? `, ${notes} to look at` : ""}`} onClick={() => select(i)}
                onKeyDown={(e) => { if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); move(i, i + (e.key === "ArrowUp" ? -1 : 1)); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const to = Math.max(0, Math.min(b.scenes.length - 1, i + (e.key === "ArrowUp" ? -1 : 1))); select(to); list.current?.querySelectorAll<HTMLElement>("button[data-scene]")[to]?.focus(); } }} data-scene
                className={cn("flex min-w-0 flex-1 rounded-xl p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", wide ? "gap-3" : "w-full flex-col gap-1")}>
                <Thumb w={w} asset={w.pictures.get(s.id)} n={i + 1} className={wide ? "w-10" : "w-full"} />
                <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-xs font-semibold">{i + 1}{locked && <Lock className="size-3 text-primary" aria-hidden="true" />}{notes > 0 && <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--studio-warn)]" />}<span className="ml-auto font-normal text-muted-foreground tabular-nums">{(s.durationMs / 1000).toFixed(1)}s</span></span>{wide && <span className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground">{s.narration || s.onScreenText || "Empty scene"}</span>}</span>
              </button>
              {wide && w.canEdit && <span data-scene-menu className="absolute top-1.5 right-1.5 bottom-1.5 flex flex-col items-end justify-between opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 has-[input:checked]:opacity-100">
                <span />
                <span className="flex items-center gap-1"><input type="checkbox" aria-label={`Choose scene ${i + 1} for a shared change`} checked={picked} onChange={() => w.setPicked((p) => (picked ? p.filter((x) => x !== s.id) : [...p, s.id]))} className="size-3.5" />
                  <button type="button" aria-label={`More for scene ${i + 1}`} aria-expanded={menu === s.id} className="rounded bg-background p-0.5 text-muted-foreground shadow-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setMenu(menu === s.id ? null : s.id)}><MoreHorizontal className="size-3.5" /></button></span>
              </span>}
              {menu === s.id && <div data-scene-menu role="menu" aria-label={`Scene ${i + 1}`} className="absolute top-full right-1 z-30 w-44 rounded-xl border bg-popover p-1 shadow-lg" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setMenu(null); } }}>
                {([["Move up", ArrowUp, i === 0, () => move(i, i - 1)], ["Move down", ArrowDown, i === b.scenes.length - 1, () => move(i, i + 1)], ["Duplicate", Copy, b.scenes.length >= 20, () => { w.edits.set(duplicateScene(b, s.id, crypto.randomUUID())); w.setSelected(i + 1); }], ["Delete", Trash2, locked || b.scenes.length < 2, () => { w.edits.set(removeScene(b, s.id)); w.setSelected(Math.max(0, i - 1)); }]] as const).map(([l, Icon, off, run]) => <button key={l} type="button" role="menuitem" disabled={off} className={cn(quiet, "w-full justify-start")} onClick={() => { run(); setMenu(null); }}><Icon className="size-4" />{l}</button>)}
              </div>}
            </li>
          );
        })}
      </ol>
      {wide && w.canEdit && <div className="border-t p-2"><button type="button" className={cn(quiet, "w-full")} disabled={b.scenes.length >= 20} onClick={() => { w.edits.set(addScene(b, w.selected, crypto.randomUUID())); w.setSelected(w.selected + 1); }}><Plus className="size-4" />Add a scene</button></div>}
    </nav>
  );
}
/** The one thing to do next. It changes with where the reel stands, so there is never a row of competing buttons. */
function Next({ w, setTab }: { w: Workspace; setTab: (t: Tab) => void }) {
  const working = w.live.render ? "Making the video" : w.live.review ? "Reviewing" : w.live.stills ? "Making pictures" : w.live.clips ? "Making clips" : w.busy ? w.busy : "";
  if (working) return <span role="status" className="inline-flex items-center gap-2 px-2 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" /><span className="max-sm:sr-only">{working}{w.progress ? `, ${w.progress.toLowerCase()}` : ""}</span></span>;
  const go = (label: string, run: () => void, off = false) => <button type="button" className={solid} disabled={off || !w.canEdit} onClick={run}>{label}</button>;
  switch (w.stage) {
    case "save": return go("Save", () => void w.save());
    case "approve-board": return go("Approve storyboard", () => void w.approve());
    case "pictures": return go(`Add ${w.plan.missing.length} picture${w.plan.missing.length === 1 ? "" : "s"}`, () => { w.setSelected(w.plan.missing[0] - 1); setTab("picture"); });
    case "send-pictures": return go("Send pictures for review", () => void w.sendPictures());
    case "review-pictures": return w.wire.capabilities.review ? null : <span className="text-[13px] text-muted-foreground">Waiting for a reviewer</span>;
    case "video": return go(w.render ? "Make the video again" : "Make the video", () => void w.makeVideo(), w.edit?.tools.available === false);
    case "check": return go("Review the video", () => { setTab("checks"); void w.check(); });
    case "attach": return go("Put it on the post", () => void w.attach(), !!w.review?.findings.some((f) => f.level === "must"));
    case "done": return <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--studio-ok)]"><Check className="size-4" />On the post</span>;
    default: return null;
  }
}
/** A reviewer decides on the pictures here, with the strip they were sent as. The person who asked may decide only as an owner, with a reason. */
function PictureReview({ w }: { w: Workspace }) {
  const [notes, setNotes] = useState(""), round = w.wire.reel.stills.rounds.at(-1), mine = round?.requestedBy === w.wire.viewerId;
  if (w.stage !== "review-pictures" || !w.wire.capabilities.review) return null;
  return (
    <div className="flex flex-wrap items-end gap-3 border-b bg-muted/60 px-4 py-3">
      <div className="min-w-60 flex-1"><Field label="These pictures are waiting for a decision" hint={mine ? "You sent them, so give a reason" : "Notes are needed to send them back"}><input className={field} value={notes} maxLength={2000} placeholder={mine ? "Why you are approving your own pictures" : "Notes"} onChange={(e) => setNotes(e.target.value)} /></Field></div>
      <button type="button" className={outline} disabled={!!w.busy || !notes.trim()} onClick={() => void w.decidePictures(false, notes)}>Send back</button>
      <button type="button" className={solid} disabled={!!w.busy || (mine && !notes.trim())} onClick={() => void w.decidePictures(true, notes)}>Approve pictures</button>
    </div>
  );
}
function Confirmation({ w }: { w: Workspace }) {
  const c = w.confirm, no = () => w.setConfirm(null), busy = !!w.busy;
  if (!c) return null;
  if (c.kind === "replace") return <Ask title="Replace the storyboard?" yes="Replace it" onNo={no} busy={busy} onYes={() => void w.applyRun(c.runId, { replace: true })}><p>The new storyboard takes the place of the saved one. Earlier versions, pictures and videos are kept, and you can restore them.</p></Ask>;
  if (c.kind === "team") return <Ask title={c.estimate.maximumMicros === undefined ? "Start this step?" : `This can cost up to ${money(c.estimate.maximumMicros)}`} yes="Start" onNo={no} busy={busy} onYes={() => void w.startStep(c.step, c.estimate)}><p>{c.estimate.maximumMicros === undefined ? "This uses the project’s AI budget. Your project’s owner sets the limit." : "You pay for what is used, never more than this."}</p>{!!c.estimate.changes.length && <p>Changes scene{c.estimate.changes.length === 1 ? "" : "s"} {numbers(c.estimate.changes)}.{c.estimate.keeps.length ? ` Keeps ${numbers(c.estimate.keeps)} as ${c.estimate.keeps.length === 1 ? "it is" : "they are"}.` : ""}</p>}<p>You read the result before anything in the reel changes.</p></Ask>;
  if (c.kind === "pictures") { const e = c.estimate; return <Ask title={`Make ${e.image.count} picture${e.image.count === 1 ? "" : "s"}?`} yes={e.image.count === 1 ? "Make it" : "Make them"} onNo={no} busy={busy} onYes={() => void w.makePictures(c)}><p>For scene{e.stills.length === 1 ? "" : "s"} {numbers(e.stills.map((s) => s.position))}. Every other scene keeps its picture.</p>{e.reservationMicros !== undefined && <p className="text-foreground">At most {money(e.reservationMicros)} is set aside. You pay what the provider reports.</p>}<Field label="Quality"><select className={field} value={c.quality} onChange={(x) => void w.pricePictures(c.sceneIds, x.target.value)}><option value="low">Draft (cheapest)</option><option value="medium">Good</option><option value="high">Best</option></select></Field>{e.reviewNotice && <p>{e.reviewNotice}</p>}</Ask>; }
  const e = c.estimate, stand = e.provider.id === "stand-in";
  return <Ask title={`Make ${e.clips.length} clip${e.clips.length === 1 ? "" : "s"}?`} yes={e.clips.length === 1 ? "Make it" : "Make them"} onNo={no} busy={busy} onYes={() => void w.makeClips(c)}><p>For scene{e.clips.length === 1 ? "" : "s"} {numbers(e.clips.map((x) => x.position))}, {e.totals.seconds} seconds in all, with {e.provider.name}. Other scenes keep their clips.</p><p className="text-foreground">{stand ? "Free. These are stand-ins made on this computer, not generated video." : `About ${money(e.totals.estimateMicros)}, charged to ${e.provider.account}.`}</p><p>One request at a time. If one fails, the clips already made are kept and nothing is sent twice.</p></Ask>;
}
export default function ReelWorkspace({ onClose, ...props }: WorkspaceProps & { onClose: (review?:boolean) => void }) {
  const w = useReelWorkspace(props), player = usePlayer(w), wide = useWide("(min-width: 900px)"), [tab, setTab] = useState<Tab>("words"), [choosing, setChoosing] = useState(false), [sheet, setSheet] = useState(false), [leaving, setLeaving] = useState(false), root = useRef<HTMLDivElement>(null);
  const directed = !!w.team?.direction && !!w.board?.scenes.length, editing = directed && !choosing, close = () => (w.dirty || w.unmade ? setLeaving(true) : onClose());
  // A step that starts writing a storyboard belongs to the direction screen; when it is applied, the editor opens.
  const revision = w.wire.reel.storyboardRevision;
  useEffect(() => { setChoosing(false); }, [revision]);
  useEffect(() => { const before = document.activeElement as HTMLElement | null, flow = document.body.style.overflow; document.body.style.overflow = "hidden"; root.current?.focus(); return () => { document.body.style.overflow = flow; before?.focus?.(); }; }, []);
  useEffect(() => { if (!player.playing) return; const i = w.plan.spans.findLastIndex((s) => player.ms >= s.from); if (i >= 0 && i !== w.selected) w.setSelected(i); }, [player.playing, player.ms, w]);
  useEffect(() => { if (!w.dirty && !w.unmade) return; const warn = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [w.dirty, w.unmade]);
  const keys = (e: React.KeyboardEvent) => {
    // React also bubbles shortcuts from portalled children such as the media picker.
    if (!e.currentTarget.contains(e.target as Node)) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) && !["checkbox", "radio", "range"].includes((e.target as HTMLInputElement).type);
    if (e.key === "Escape" && !w.confirm && !w.busy) { if (sheet) setSheet(false); else if (!typing) close(); return; }
    if (!editing || typing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) w.edits.redo(); else w.edits.undo(); }
    else if (e.key === " " && !/^(BUTTON|A|SUMMARY)$/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); player.setPlaying(!player.playing); }
  };
  const go = (sceneId: string) => { const i = w.board?.scenes.findIndex((s) => s.id === sceneId) ?? -1; if (i >= 0) { w.setSelected(i); player.seek((w.plan.spans[i]?.from ?? 0) + 1); } };
  const download = async () => { if (!w.render?.assetId) return; const blob = await w.loadFile({ id: w.render.assetId, mime: "video/mp4", size: w.render.size! }), url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = "reel.mp4"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
  const here = at[w.stage], inspector = editing && <Inspector w={w} player={player} tab={tab} setTab={setTab} go={go} />;
  return <Dialog.Root open><Dialog.Portal>
    <Dialog.Content ref={root} aria-describedby={undefined} onEscapeKeyDown={e=>e.preventDefault()} onInteractOutside={e=>e.preventDefault()} aria-label={`Reel: ${props.title}`} tabIndex={-1} onKeyDown={keys} style={{ ...surface("light"), fontFamily: '"Geist Sans", ui-sans-serif, system-ui, sans-serif' }} className="maple-workspace maple-studio fixed inset-0 z-[80] flex flex-col bg-background text-foreground outline-none">
      <Dialog.Title className="sr-only">Reel editor · {props.title}</Dialog.Title>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <button type="button" className={iconOnly} aria-label="Close the reel" disabled={!!w.busy} onClick={close}><X /></button>
        {w.stage==="done"&&!w.dirty&&<button type="button" className={quiet} disabled={!!w.busy} onClick={()=>onClose(true)}>Open review →</button>}
        <div className="min-w-0 flex-1 lg:flex-none lg:basis-64"><p className="truncate text-sm font-semibold">{props.title}</p><p className="truncate text-xs text-muted-foreground">{w.dirty ? "Not saved yet" : directed ? `${w.board!.scenes.length} scenes, ${(w.plan.totalMs / 1000).toFixed(1)} s` : "New reel"}</p></div>
        <div className="hidden flex-1 lg:block" />
        <div className="flex items-center gap-1">
          {editing && <><button type="button" className={iconOnly} aria-label="Undo" disabled={!w.history?.past.length} onClick={w.edits.undo}><Undo2 /></button><button type="button" className={iconOnly} aria-label="Redo" disabled={!w.history?.future.length} onClick={w.edits.redo}><Redo2 /></button>{w.render?.assetId && <button type="button" className={cn(iconOnly, "max-sm:hidden")} aria-label="Download the last video" title="Download the last video" onClick={() => void download()}><Download /></button>}<button type="button" className={cn(quiet, "max-md:hidden")} disabled={!!w.busy || w.dirty} onClick={() => setChoosing(true)}>Change direction</button><Next w={w} setTab={(t) => { setTab(t); setSheet(true); }} /></>}
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
      <ol aria-label="Where this reel stands" className="flex w-[4.75rem] shrink-0 flex-col gap-1 overflow-y-auto border-r p-1.5 text-center text-[11px] leading-4 max-sm:w-16 max-sm:text-[10px]">{steps.map((s, i) => <li key={s} aria-current={i === here ? "step" : undefined} className={cn("flex flex-col items-center gap-1 rounded-lg py-2", i === here ? "bg-accent font-semibold text-accent-foreground" : i < here ? "text-foreground" : "text-muted-foreground")}><span aria-hidden={i >= here} className={cn("grid size-5 place-items-center rounded-full border text-[10px] font-semibold", i === here && "border-current")}>{i < here ? <Check className="size-3 text-[var(--studio-ok)]" aria-label="Done" /> : i + 1}</span>{s}</li>)}</ol>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {w.error && <div role="alert" className="flex shrink-0 items-start justify-between gap-3 border-b bg-destructive/5 px-4 py-2.5 text-[13px] text-destructive"><span>{w.error}</span><button type="button" className="shrink-0 rounded font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => w.setError("")}>Dismiss</button></div>}
      {w.notice && !w.error && <p role="status" className="shrink-0 border-b bg-muted/60 px-4 py-2.5 text-[13px]">{w.notice}</p>}
      {w.team?.scriptChanged && editing && <p className="shrink-0 border-b bg-muted/60 px-4 py-2.5 text-[13px]">The saved script changed after this storyboard was made. Check the narration, or change direction to draft it again.</p>}
      {editing && <PictureReview w={w} />}
      {!w.team || !w.board ? <div role="status" className="grid flex-1 place-items-center text-[13px] text-muted-foreground">{w.error ? <button type="button" className={outline} onClick={() => void w.reload()}>Try again</button> : "Opening the reel"}</div>
        : !editing ? <DirectionStep w={w} onKeep={directed ? () => setChoosing(false) : undefined} />
        : wide ? <><div className="flex min-h-0 flex-1"><Scenes w={w} player={player} wide /><div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--studio-stage)]"><Stage player={player} selected={w.selected} /></div><div className="w-[340px] shrink-0 border-l xl:w-[368px]">{inspector}</div></div><Timeline w={w} player={player} /></>
        : <><Scenes w={w} player={player} wide={false} /><div className="flex min-h-0 flex-1 flex-col bg-[var(--studio-stage)]"><Stage player={player} selected={w.selected} /></div><button type="button" className="flex h-14 shrink-0 items-center justify-between border-t px-4 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" onClick={() => setSheet(true)}>Edit scene {w.selected + 1}<SlidersHorizontal className="size-4" /></button>
          {sheet && <div className="absolute inset-x-0 bottom-0 z-40 flex h-[72dvh] flex-col rounded-t-2xl border-t bg-background shadow-2xl"><div className="flex justify-end px-3 pt-2"><button type="button" className={quiet} onClick={() => setSheet(false)}>Done</button></div><div className="min-h-0 flex-1">{inspector}</div></div>}</>}
      </div>
      </div>
      <Confirmation w={w} />
      {leaving && !w.dirty && <Ask title="Leave without making the video?" yes="Leave" no="Stay" busy={!!w.busy} onNo={() => setLeaving(false)} onYes={() => onClose()}><p>The music, caption and clip settings you changed are kept only once you make the video.</p></Ask>}
      {leaving && w.dirty && <Ask title="Leave without saving?" yes="Save and close" no="Stay" busy={!!w.busy} onNo={() => setLeaving(false)} onYes={() => void w.save().then(ok => { if(ok) onClose(); else setLeaving(false); })}><p>Your last changes to the storyboard are not saved.{w.unmade && " The music, caption and clip settings you changed are kept only once you make the video."}</p><button type="button" className={cn(quiet, "px-0 underline underline-offset-2")} onClick={()=>onClose()}>Close and lose them</button></Ask>}
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
