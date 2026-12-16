"use client";
import { useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { message } from "../business/api";
import { contentApi, type Channel } from "./api";
import type { Evidence } from "./CampaignBrand";
import { moveDate } from "./post-plan";
import { addDrafts, monthDays } from "./month-plan";
import { FormatArt } from "./StudioArtwork";
import { PlatformLogo } from "./PlatformLogo";

export const steps = {
  web: "Searching public sources",
  research: "Checking evidence",
  competition: "Comparing examples",
  strategy: "Balancing the calendar",
  concepts: "Writing post ideas",
};
export type Campaign = {
  period?: "month";
  artDirection?:string;
  goal: string;
  start: string;
  count: number;
  platforms: Channel[];
  web: boolean;
};
type Finding = { source: number; point: string; quote: string };
export type Proposal = {
  eventId: string;
  campaign: Campaign;
  state: "working" | "failed" | "ready";
  step: keyof typeof steps;
  error?: string;
  costMicros?: number;
  saved: (string | null)[];
  evidence?: (Evidence & { kind: "brand" | "web" | "competitor" })[];
  result?: {
    research: { question: string; findings: Finding[]; uncertainty: string };
    competition?: { observations: { source: number; pattern: string; quote: string }[]; opportunity: string };
    strategy: {
      direction: string;
      slots: { day: number; time: string; channel: Channel; format: string; theme: string; purpose: string }[];
    };
    concepts: {
      ideas: { title: string; hook: string; why: string; outline: string[]; cta: string; findings: number[] }[];
    };
  };
};
const day = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    weekday: "short",
  });
const heading = "text-xs text-muted-foreground font-semibold uppercase tracking-wider";
export function CampaignProposal({
  brand,
  accent,
  plan,
  root,
  onChange,
  onOpen,
  onNew,
  busy,
  setBusy,
  onCalendar,
  onDraft,
}: {
  brand: string;
  accent?: string;
  plan: Proposal;
  root: string;
  onChange: (p: Proposal) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  busy: boolean;
  setBusy: (b: boolean) => void;
  onCalendar: () => void;
  onDraft: (date: string) => void;
}) {
  const { campaign, result, saved, evidence = [] } = plan;
  const [index, choose] = useState(0),
    [error, setError] = useState("");
  const [edits, edit] = useState<Record<number, { title: string; hook: string; day: number; time: string }>>({});
  const detail = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [progress, report] = useState("");
  if (!result) return null;
  const { research, competition, strategy, concepts } = result;
  const idea = concepts.ideas[index],
    slot = strategy.slots[index];
  const values = edits[index] ?? { title: idea.title, hook: idea.hook, day: slot.day, time: slot.time };
  function patch(change: Partial<typeof values>) {
    edit({ ...edits, [index]: { ...values, ...change } });
  }
  const source = (i: number, quote: string) => {
    const s = evidence[i];
    return (
      <div className="my-2 text-sm">
        <a
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary underline"
        >
          {s.title}
          <ArrowUpRight size={13} />
        </a>
        <span className="ml-2 text-xs text-muted-foreground">{s.kind === "web" ? "Web result" : "Saved excerpt"}</span>
        <blockquote className="mt-1 border-l-2 pl-3 text-muted-foreground">{quote}</blockquote>
      </div>
    );
  };
  const days = campaign.period ? monthDays(campaign.start) : 7;
  const available = concepts.ideas.map((_, i) => i).filter((i) => !saved[i]);
  const selected = picked.filter((i) => !saved[i]);
  async function add(indices: number[]) {
    if (busy || !indices.length) return;
    setBusy(true);
    setError("");
    report("");
    let firstDate = "",
      total = 0;
    try {
      await addDrafts(
        plan,
        edits,
        indices,
        (post) => contentApi<{ id: string }>(root + "/campaign-plans/" + plan.eventId + "/drafts", "POST", post),
        (next, i) => {
          onChange(next);
          firstDate ||= moveDate(campaign.start, edits[i]?.day ?? strategy.slots[i].day);
          report(++total + " of " + indices.length + " added to the planner.");
        },
      );
      setPicked((old) => old.filter((i) => !indices.includes(i)));
    } catch (e) {
      setError(message(e));
    } finally {
      if (firstDate) onDraft(firstDate);
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <div className="pr-6">
        <DialogTitle className="text-2xl tracking-tight">{strategy.direction}</DialogTitle>
        <DialogDescription className="mt-2">
          {campaign.goal} · {day(campaign.start)} – {day(moveDate(campaign.start, days - 1))}
        </DialogDescription>
      </div>
      {campaign.artDirection&&<p className="rounded-xl bg-accent p-3 text-sm"><strong>Creative direction · </strong>{campaign.artDirection}</p>}
      <details className="rounded-xl border bg-muted/25 px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">
          How we chose these ideas · {research.findings.length} findings · {competition?.observations.length ?? 0}{" "}
          comparisons
        </summary>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className={heading}>Research</h3>
            <p className="my-2 font-semibold">{research.question}</p>
            {research.findings.map((f, i) => (
              <div key={i}>
                {f.point}
                {source(f.source, f.quote)}
              </div>
            ))}
            <p className="text-muted-foreground">{research.uncertainty}</p>
          </div>
          <div>
            <h3 className={heading}>Competitor examples</h3>
            {competition ? (
              <>
                {competition.observations.map((o, i) => (
                  <div className="mt-2" key={i}>
                    {o.pattern}
                    {source(o.source, o.quote)}
                  </div>
                ))}
                <p className="font-medium">An approach to try</p>
                <p>{competition.opportunity}</p>
              </>
            ) : (
              <p className="mt-2">
                No competitor examples supplied. Add excerpts in the brand profile to compare approaches.
              </p>
            )}
          </div>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-accent p-3 text-sm">
        <span className="mr-auto">
          {saved.filter(Boolean).length} of {saved.length} in planner · Drafts only
        </span>
        {saved.some(Boolean) && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onCalendar}>
            View calendar
          </Button>
        )}
        {available.length > 0 && (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setPicked(selected.length === available.length ? [] : available)}
            >
              {selected.length === available.length
                ? "Clear selection"
                : available.length === saved.length
                  ? "Select all"
                  : "Select remaining"}
            </Button>
            <Button size="sm" disabled={busy || !selected.length} onClick={() => void add(selected)}>
              Add selected ({selected.length})
            </Button>
          </>
        )}
      </div>
      {progress && (
        <p role="status" className="text-sm text-primary">
          {progress}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(220px,0.85fr)_minmax(0,1.45fr)]">
        <div className="grid min-w-0 gap-2">
          <div className="grid max-h-[38vh] min-w-0 gap-2 overflow-y-auto pr-1 md:max-h-[53vh]">
            {concepts.ideas.map((post, i) => {
              const s = strategy.slots[i];
              return (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    aria-label={"Include " + (edits[i]?.title ?? post.title)}
                    disabled={busy || !!saved[i]}
                    checked={!!saved[i] || selected.includes(i)}
                    onChange={(e) => setPicked(e.target.checked ? [...selected, i] : selected.filter((v) => v !== i))}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={index === i}
                    onClick={() => {
                      choose(i);
                      if (window.matchMedia("(max-width: 767px)").matches)
                        requestAnimationFrame(() => {
                          detail.current?.focus({ preventScroll: true });
                          detail.current?.scrollIntoView({ block: "start" });
                        });
                      setError("");
                    }}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2 rounded-xl border p-3 text-left focus-visible:outline-2",
                      index === i ? "border-primary bg-accent/40" : "hover:bg-muted",
                    )}
                  >
                    <span className="w-11 shrink-0">
                      <FormatArt format={s.format} />
                    </span>
                    <span className="min-w-0 grow">
                      <span className="block text-xs text-muted-foreground">
                        {day(moveDate(campaign.start, edits[i]?.day ?? s.day))} · <PlatformLogo channel={s.channel} />
                      </span>
                      <span className="mt-1 block text-sm font-semibold wrap-anywhere">
                        {edits[i]?.title || post.title}
                      </span>
                      {saved[i] && (
                        <span className="mt-1 flex items-center gap-1 text-xs font-medium text-emerald-800">
                          <Check size={13} />
                          In planner
                        </span>
                      )}
                    </span>
                    <ChevronRight className="size-4 shrink-0" />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-3 hidden md:block">
            <p className={heading}>Title preview</p>
            <div className="relative mt-2 flex aspect-[1.43] flex-col justify-between overflow-hidden rounded-xl bg-[#fff5e7] p-4 text-[#2d2126]">
              <span
                className="absolute -right-12 -bottom-16 size-44 rounded-full opacity-30"
                style={{ background: accent ?? "#9b2c4b" }}
              />
              <span
                className="absolute -top-3 -right-5 size-20 rounded-full"
                style={{ background: accent ?? "#9b2c4b" }}
              />
              <p className="relative max-w-[72%] text-xs font-semibold uppercase tracking-widest wrap-anywhere">
                {brand}
              </p>
              <p className="relative my-4 text-[1.6rem] leading-tight font-bold tracking-tight wrap-anywhere">
                {values.title}
              </p>
              <p className="relative text-xs">{slot.theme}</p>
            </div>
          </div>
        </div>
        <section ref={detail} tabIndex={-1} className="min-w-0 space-y-4 text-sm wrap-anywhere">
          <p className="font-medium text-primary">
            <PlatformLogo channel={slot.channel} /> · {slot.format} · {slot.theme}
          </p>
          <div>
            <h3 className="font-semibold">Why this post?</h3>
            <p>{idea.why}</p>
            <p className="mt-1 text-muted-foreground">{slot.purpose}</p>
          </div>
          <fieldset className="grid min-w-0 gap-3" disabled={!!saved[index] || busy}>
            <label className="grid gap-1 font-medium">
              Working title
              <Input maxLength={120} value={values.title} onChange={(e) => patch({ title: e.target.value })} />
            </label>
            <label className="grid gap-1 font-medium">
              Opening line
              <Textarea
                className="min-h-16"
                maxLength={240}
                value={values.hook}
                onChange={(e) => patch({ hook: e.target.value })}
              />
            </label>
          </fieldset>
          <div>
            <h3 className="font-semibold">What to make</h3>
            <ol className="my-1 list-decimal space-y-1 pl-5 marker:text-muted-foreground">
              {idea.outline.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
            <p className="mt-2">
              <strong>Close with</strong> “{idea.cta}”
            </p>
          </div>
          {idea.findings.length ? (
            <details>
              <summary className="cursor-pointer font-medium text-primary">
                Check supporting evidence ({idea.findings.length})
              </summary>
              {idea.findings.map((n, i) => (
                <div key={i} className="mt-2">
                  {research.findings[n].point}
                  {source(research.findings[n].source, research.findings[n].quote)}
                </div>
              ))}
            </details>
          ) : (
            <p className="text-muted-foreground">Creative suggestion. Verify any factual claims before review.</p>
          )}

          {saved[index] ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3">
              <p role="status" className="text-emerald-900">
                Saved as a draft
              </p>
              <Button size="sm" onClick={() => onOpen(saved[index]!)}>
                Open draft
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2 border-t pt-3">
              <label className="grid gap-1">
                Day
                <select
                  className="h-10 rounded-lg border bg-background px-2"
                  value={values.day}
                  onChange={(e) => patch({ day: Number(e.target.value) })}
                  disabled={busy}
                >
                  {Array.from({ length: days }, (_, i) => (
                    <option value={i} key={i}>
                      {day(moveDate(campaign.start, i))}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Time (IST)
                <Input
                  type="time"
                  className="h-10 w-32"
                  disabled={busy}
                  required
                  value={values.time}
                  onChange={(e) => patch({ time: e.target.value })}
                />
              </label>
              <Button
                className="h-10"
                disabled={busy || !values.time || !values.title.trim() || !values.hook.trim()}
                onClick={() => void add([index])}
              >
                <Plus />
                Add to planner
              </Button>
              <span className="w-full text-xs text-muted-foreground">
                Saves this idea as a draft for review. No publishing job is created.
              </span>
            </div>
          )}
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span>
          {saved.filter(Boolean).length} of {saved.length} added
          {plan.costMicros != null ? " · Generation $" + (plan.costMicros / 1e6).toFixed(3) : ""}
        </span>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onNew}>
          New campaign
        </Button>
      </div>
    </div>
  );
}
