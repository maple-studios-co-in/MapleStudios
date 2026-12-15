"use client";
import { useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { message } from "../business/api";
import { channels, contentApi, type Channel } from "./api";
import type { Evidence } from "./CampaignBrand";
import { moveDate } from "./post-plan";
import { FormatArt } from "./StudioArtwork";

export const steps = {
  web: "Searching public sources",
  research: "Checking evidence",
  competition: "Comparing examples",
  strategy: "Planning the week",
  concepts: "Writing post ideas",
};
export type Campaign = { goal: string; start: string; count: number; platforms: Channel[]; web: boolean };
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
  onDraft: (date: string) => void;
}) {
  const { campaign, result, saved, evidence = [] } = plan;
  const [index, choose] = useState(0),
    [error, setError] = useState("");
  const [edits, edit] = useState<Record<number, { title: string; hook: string; day: number; time: string }>>({});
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
        <span className="ml-2 text-xs text-muted-foreground">
          {s.kind === "web" ? "Web result" : "Saved excerpt"}
        </span>
        <blockquote className="mt-1 border-l-2 pl-3 text-muted-foreground">{quote}</blockquote>
      </div>
    );
  };
  async function add() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { id } = await contentApi<{ id: string }>(
        root + "/campaign-plans/" + plan.eventId + "/drafts",
        "POST",
        { index, ...values },
      );
      onChange({ ...plan, saved: saved.map((s, i) => (i === index ? id : s)) });
      onDraft(moveDate(campaign.start, values.day));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <div className="pr-6">
        <DialogTitle className="text-2xl tracking-tight">{strategy.direction}</DialogTitle>
        <DialogDescription className="mt-2">
          {campaign.goal} · {day(campaign.start)} – {day(moveDate(campaign.start, 6))}
        </DialogDescription>
      </div>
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
      <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(220px,0.85fr)_minmax(0,1.45fr)]">
        <div className="grid min-w-0 gap-2">
          {concepts.ideas.map((post, i) => {
            const s = strategy.slots[i];
            return (
              <button
                type="button"
                key={i}
                disabled={busy}
                aria-pressed={index === i}
                onClick={() => {
                  choose(i);
                  setError("");
                }}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-xl border p-3 text-left focus-visible:outline-2",
                  index === i ? "border-primary bg-accent/40" : "hover:bg-muted",
                )}
              >
                <span className="w-11 shrink-0">
                  <FormatArt format={s.format} />
                </span>
                <span className="min-w-0 grow">
                  <span className="block text-xs text-muted-foreground">
                    {day(moveDate(campaign.start, edits[i]?.day ?? s.day))} · {channels[s.channel]}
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
            );
          })}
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
        <section className="min-w-0 space-y-4 text-sm wrap-anywhere">
          <p className="font-medium text-primary">
            {channels[slot.channel]} · {slot.format} · {slot.theme}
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
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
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
                  {Array.from({ length: 7 }, (_, i) => (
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
                onClick={() => void add()}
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
          Plan another week
        </Button>
      </div>
    </div>
  );
}
