"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { drawWords, frame, inkOn, loadFace } from "./draw";
import { Choice, outline, quiet, solid } from "./parts";
import type { DirectionId, Look, Treatment } from "./model";
import type { Workspace } from "./useReelWorkspace";

/** How long each direction's preview holds one beat, and how it moves. Real words from the proposal, in the brand's colours; no invented pictures. */
const rhythm: Record<DirectionId, number> = { "field-guide": 1500, "photo-essay": 2300, "bold-type": 950 };
function Preview({ treatment, look, playing }: { treatment: Treatment; look: Look; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const lines = [treatment.hook, ...treatment.beats.slice(1, -1).map((b) => b.name).filter((n) => !/^(?:hook|intro(?:duction)?|detail|conclusion|closing(?: action)?|opening|outro|body|middle|explanation|instruction|caution|pause)$/i.test(n.trim())), treatment.closing], hold = rhythm[treatment.id], began = performance.now();
    let timer = 0, stopped = false;
    const paint = (ms: number) => {
      const i = Math.floor(ms / hold) % lines.length, k = (ms % hold) / hold, odd = i % 2;
      ctx.clearRect(0, 0, frame.width, frame.height);
      const ground = treatment.id === "photo-essay" ? look.foreground : odd ? look.accent : look.background;
      ctx.fillStyle = ground; ctx.fillRect(0, 0, frame.width, frame.height);
      // Shapes stand where a subject would: a wide field, a close circle, a low band. They change with every beat, as the shots will.
      ctx.save(); ctx.globalAlpha = treatment.id === "photo-essay" ? 0.35 : 0.16; ctx.fillStyle = treatment.id === "photo-essay" ? look.accent : inkOn(ground, look);
      const zoom = 1 + (treatment.id === "bold-type" ? 0.22 : 0.1) * k;
      ctx.translate(frame.width / 2, 1240); ctx.scale(zoom, zoom); ctx.beginPath();
      if (i % 3 === 0) ctx.arc(0, 0, 430, 0, 7); else if (i % 3 === 1) ctx.roundRect(-300, -430, 600, 900, 120); else ctx.ellipse(0, 260, 640, 300, 0, 0, 7);
      ctx.fill(); ctx.restore();
      ctx.save(); ctx.globalAlpha = Math.min(1, k * 6, (1 - k) * (treatment.id === "photo-essay" ? 4 : 12)); drawWords(ctx, lines[i].slice(0, 90), treatment.id, look); ctx.restore();
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || !playing;
    const tick = () => { if (stopped) return; paint(performance.now() - began); timer = requestAnimationFrame(tick); };
    void loadFace().then(() => { if (stopped) return; if (still) paint(hold * 0.4); else tick(); });
    return () => { stopped = true; cancelAnimationFrame(timer); };
  }, [treatment, look, playing]);
  return <canvas ref={ref} width={frame.width} height={frame.height} role="img" aria-label={`Moving preview of the words and rhythm: ${treatment.hook}`} className="aspect-[9/16] w-full rounded-xl border" />;
}
export function DirectionStep({ w, onKeep }: { w: Workspace; onKeep?: () => void }) {
  const [back, setBack] = useState(""), { team } = w, proposals = team?.treatments, run = team?.runs.find((r) => r.state === "queued" || r.state === "running"), [seconds, setSeconds] = useState(String(team?.direction?.seconds ?? 20)), [choice, setChoice] = useState<DirectionId | null>(null);
  if (!team) return null;
  const failed = team.runs[0] && ["failed", "uncertain"].includes(team.runs[0].state) ? team.runs[0] : null, ready = team.runs.find((r) => r.state === "ready" && r.step.kind === "draft" && !r.appliedAt && r.result?.draft), chosen = proposals?.list.find((t) => t.id === choice);
  const reading = !run && !!ready && back !== ready.id && !proposalNewer(ready.createdAt, proposals?.runId, team.runs);
  const blocked = !w.canEdit || !team.capabilities.run || !!w.busy;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 className="text-2xl font-semibold tracking-tight">{reading ? "Read the storyboard" : proposals ? "Choose a direction" : "Start with a direction"}</h2>
            <p className="mt-1.5 max-w-[60ch] text-sm leading-6 text-muted-foreground">{reading ? "Nothing is saved yet. Use it as it is and shape it in the editor, or go back and choose another direction." : proposals ? `${["", "One way", "Two ways", "Three ways"][proposals.list.length] ?? "Ways"} to film the same approved script. The previews use the real words and your brand’s colours; pictures come later.` : "The reel team reads your approved script and proposes three ways to film it. You choose one before anything is written or drawn."}</p></div>
          {onKeep && <button type="button" className={quiet} onClick={onKeep}>Keep the current storyboard</button>}
        </div>
        {!team.hasScript && <p role="status" className="mt-6 rounded-xl border bg-muted p-4 text-sm">This channel has no saved script yet. Write and save it in the Script step, then come back.</p>}
        {team.hasScript && !team.capabilities.run && <p role="status" className="mt-6 rounded-xl border bg-muted p-4 text-sm">{team.capabilities.reason}</p>}
        {failed && !run && <p role="alert" className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{failed.error}</p>}
        {run ? (
          <div role="status" className="mt-10 grid place-items-center gap-4 rounded-2xl border bg-muted/50 px-6 py-16 text-center">
            <Loader2 className="size-6 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
            <div><p className="font-semibold">{run.doing}</p><p className="mt-1 text-[13px] text-muted-foreground">{run.brain.label}. {run.asked.filter((a) => a.state === "answered" || a.state === "reused").length} answers so far. You can leave this page.</p></div>
            <button type="button" className={outline} disabled={!!w.busy} onClick={() => void w.cancelRun(run.id)}>Stop</button>
          </div>
        ) : reading ? (
          <DraftReady w={w} runId={ready!.id} draft={ready!.result!.draft!} onBack={() => setBack(ready!.id)} />
        ) : (
          <>
            {proposals && (
              <div className="mt-8 grid gap-5 sm:grid-cols-3" role="radiogroup" aria-label="Direction">
                {proposals.list.map((t) => {
                  const on = choice === t.id, info = team.directions.find((d) => d.id === t.id)!;
                  return (
                    <label key={t.id} className={cn("group flex cursor-pointer flex-col gap-4 rounded-2xl border p-4 transition-shadow has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", on ? "border-primary ring-1 ring-primary" : "hover:shadow-md")}>
                      <input type="radio" name="reel-direction" className="sr-only" checked={on} onChange={() => setChoice(t.id)} />
                      <div className="mx-auto w-full max-w-[210px]"><Preview treatment={t} look={team.look} playing /></div>
                      <div><p className="flex items-center justify-between gap-2 text-base font-semibold">{info.name}{on && <Check className="size-4 text-primary" aria-label="Chosen" />}</p><p className="text-xs text-muted-foreground">{info.line}</p></div>
                      <p className="text-[13px] leading-5">{t.concept}</p>
                      <dl className="mt-auto space-y-1.5 border-t pt-3 text-xs leading-5 text-muted-foreground"><div><dt className="inline font-medium text-foreground">Opens with </dt><dd className="inline">“{t.hook}”</dd></div><div><dt className="inline font-medium text-foreground">Ends with </dt><dd className="inline">“{t.closing}”</dd></div><div><dt className="inline font-medium text-foreground">Feels </dt><dd className="inline">{t.emotion}</dd></div></dl>
                    </label>
                  );
                })}
              </div>
            )}
            {proposals?.notes.map((n) => <p key={n} className="mt-3 text-xs text-muted-foreground">{n}</p>)}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {proposals && <button type="button" className={solid} disabled={blocked || !chosen} onClick={() => chosen && void w.ask({ kind: "draft", treatmentsRunId: proposals.runId, direction: chosen.id })}>{chosen ? `Write the ${team.directions.find((d) => d.id === chosen.id)!.name.toLowerCase()} storyboard` : "Choose one to continue"}<ArrowRight className="size-4" /></button>}
              <Choice label="Length" value={seconds} disabled={blocked} className="max-w-xs" options={["15", "20", "30", "45"].map((s) => ({ id: s, label: s + " sec" }))} onChange={setSeconds} />
              <button type="button" className={proposals ? outline : solid} disabled={blocked || !team.hasScript} onClick={() => void w.ask({ kind: "directions", seconds: Number(seconds) })}>{proposals ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />}{proposals ? "Three new directions" : "Show me three directions"}</button>
              <p className="text-xs text-muted-foreground">{team.brain.paid ? "You see the most it can cost before anything is sent." : `Free: ${team.brain.label.toLowerCase()}.`}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
/** Whether newer directions were proposed after a draft, in which case the draft is history. */
const proposalNewer = (draftAt: string, proposalId: string | undefined, runs: { id: string; createdAt: string }[]) => { const p = runs.find((r) => r.id === proposalId); return !!p && p.createdAt > draftAt; };
function DraftReady({ w, runId, draft, onBack }: { w: Workspace; runId: string; onBack: () => void; draft: NonNullable<NonNullable<NonNullable<Workspace["team"]>["runs"][number]["result"]>["draft"]> }) {
  const replaces = !!w.wire.reel.scenes.length, notes = draft.scenes.reduce((n, s) => n + (draft.details[s.id]?.notes.length ?? 0), 0);
  return (
    <div className="mt-8 rounded-2xl border p-5">
      <ol className="divide-y">{draft.scenes.map((s, i) => <li key={s.id} className="grid gap-1 py-3 text-[13px] sm:grid-cols-[2rem_1fr_1fr] sm:gap-4"><span className="font-semibold text-muted-foreground">{i + 1}</span><span><span className="font-medium">{s.narration || "No narration"}</span>{s.onScreenText && <span className="block text-muted-foreground">On screen: {s.onScreenText}</span>}</span><span className="text-muted-foreground">{s.visualDirection}</span></li>)}</ol>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4"><button type="button" className={solid} disabled={!!w.busy} onClick={() => (replaces ? w.setConfirm({ kind: "replace", runId }) : void w.applyRun(runId))}>Use this storyboard</button><button type="button" className={outline} onClick={onBack}>Choose another direction</button><p className="text-xs text-muted-foreground">{notes ? `${notes} point${notes === 1 ? "" : "s"} marked for your eye. ` : ""}Everything stays editable.</p></div>
    </div>
  );
}
