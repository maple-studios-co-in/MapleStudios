"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronRight, LoaderCircle, Palette, Sparkles } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { message } from "../business/api";
import { cn } from "@/lib/utils";
import { channels, contentApi, dayKey, type Channel } from "./api";
import { CampaignBrand, type Settings } from "./CampaignBrand";
import { CampaignProposal, steps, type Campaign, type Proposal } from "./CampaignProposal";
import {directions} from "./planner-tools";
import { nextMonth } from "./month-plan";
import { workspaceTheme } from "./workspace-theme";
import { ProjectStrip } from "./MediaLibrary";
import { PlatformLogo } from "./PlatformLogo";

type Quote = { token: string; maximum?: number; model: string; stages: (keyof typeof steps)[] };
type Page = "brand" | "brief" | "results";
export function CampaignStudio({
  projectId,
  showMedia,
  plannerDay,
  experiment,
  enabled,
  canCreate,
  onOpen,
  onCalendar,
  onDraft,
  disabled,
  create,
  review,
}: {
  projectId: string;
  showMedia?: boolean;
  plannerDay?: string;
  experiment?:{goal:string;channel:Channel};
  enabled: boolean;
  canCreate: boolean;
  onOpen: (id: string) => void;
  onCalendar: (date: string) => void;
  onDraft: (date: string) => void;
  disabled: boolean;
  /** Where someone who cannot plan a campaign starts instead. */
  create?: ReactNode;
  /** Posts this person can decide on, and where they are. */
  review?: { count: number; href: string };
}) {
  const root = "/projects/" + projectId,
    path = root + "/campaign-plans";
  const [settings, configure] = useState<Settings>(),
    [page, show] = useState<Page>(),
    [busy, setBusy] = useState(false);
  const [plan, update] = useState<Proposal>(),
    [error, fail] = useState(""),
    [status, note] = useState("");
  const [quote, estimate] = useState<Quote>(),
    [attempt, reset] = useState(0);
  const [goal, setGoal] = useState(""),
    [start, date] = useState(() => dayKey(new Date())),
    [count, size] = useState(3);
  const today = dayKey(new Date());
  const [art,describe]=useState("");
  const [monthly, setMonthly] = useState(false);
  function changePeriod(month: boolean) {
    setMonthly(month);
    const first = (plannerDay ?? today).slice(0, 7) + "-01";
    date(month ? (first >= today ? first : nextMonth(today)) : plannerDay && plannerDay >= today ? plannerDay : today);
    size(month ? 12 : Math.max(3, platforms.length));
  }
  const [platforms, pick] = useState<Channel[]>(["instagram"]),
    [web, search] = useState(false);
  const event = useRef(""),
    wizard = useRef(false),
    panel = useRef<HTMLDivElement>(null);
  const run = !!settings?.generationAvailable && settings.capabilities["generation.run"] && canCreate;
  const edit = settings?.capabilities["generation.update"];
  const profile = settings?.profile,
    ready = !!profile?.planning && !!profile.brand.voice.trim();
  // Planning a campaign needs the brand set up. Without it, only someone who can set it up is asked for a goal.
  const plans = run && (ready || !!edit);
  const eventId = plan?.eventId;
  const working = plan?.state === "working";
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    contentApi<Settings>(root + "/creative-settings")
      .then(async (s) => {
        if (!live) return;
        configure(s);
        if (s.generationAvailable && s.capabilities["generation.run"] && canCreate) {
          const result = await contentApi<{ plan: Proposal | null }>(path);
          if (live) update(result.plan ?? undefined);
        }
      })
      .catch((e) => {
        if (live) note(message(e));
      });
    return () => {
      live = false;
    };
  }, [root, enabled, canCreate, path, attempt]);
  useEffect(() => {
    if (!working || !eventId) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const response = await contentApi<{ plan: Proposal | null }>(path + "?eventId=" + encodeURIComponent(eventId!));
        if (!live) return;
        if (!response.plan) {
          update(undefined);
          note("The brand profile changed.");
          fail("The profile changed. Reload to see its latest settings.");
          return;
        }
        update(response.plan);
        if (response.plan.state === "working") timer = setTimeout(check, 2000);
      } catch (e) {
        if (live) {
          fail(message(e));
          note("Couldn’t check the plan. Refresh to check its status.");
        }
      }
    }
    timer = setTimeout(check, 1000);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, eventId, working, attempt]);
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [page, plan?.state, quote]);
  function open(target: Page) {
    if (!experiment && target === "brief" && !goal.trim()) setGoal(profile?.planning?.goal ?? "");
    fail("");
    estimate(undefined);
    wizard.current = target === "brief";
    show(target === "brief" && !ready ? "brand" : target);
  }
  const campaign: Campaign = {
    ...(art.trim()?{artDirection:art.trim()}:{}),
    ...(monthly ? { period: "month" as const } : {}),
    goal: goal.trim() || profile?.planning?.goal || "",
    start,
    count,
    platforms,
    web,
  };
  async function submit() {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      if (!quote) {
        const q = await contentApi<Quote>(path + "/estimate", "POST", campaign);
        event.current = crypto.randomUUID();
        estimate(q);
      } else {
        const { eventId } = await contentApi<{ eventId: string }>(path, "POST", {
          campaign,
          token: quote.token,
          eventId: event.current,
        });
        update({ eventId, campaign, state: "working", step: quote.stages[0], saved: [] });
        show("results");
        estimate(undefined);
      }
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      {plannerDay ? (
        <div className="flex flex-wrap items-center gap-2">
          {plan && (
            <Button variant="outline" disabled={busy} onClick={() => open("results")}>
              {working ? "View progress" : plan.state === "ready" ? "Review plan" : "Last request"}
            </Button>
          )}
          {run && (ready || edit) && !working && (
            <Button
              variant="outline"
              disabled={busy || disabled}
              onClick={() => {
                changePeriod(true);
                if(experiment){pick([experiment.channel]);setGoal(experiment.goal);}
                open("brief");
              }}
            >
              <Sparkles />
              {experiment?"Plan this experiment":"Plan month"}
            </Button>
          )}
          {status && (
            <p role="alert" className="text-sm">
              {status}
            </p>
          )}
        </div>
      ) : (
        <section
          aria-label="Campaign planning"
          className="grid min-w-0 gap-5 rounded-2xl bg-[#eaf2eb] p-4 text-[#142f27] sm:p-6 md:has-[.project-photos]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:p-7"
        >
          <div className="my-auto min-w-0 space-y-4 py-1 md:pr-3">
            {profile && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
                {edit ? (
                  <button
                    disabled={busy || working}
                    className="inline-flex min-h-8 max-w-full wrap-anywhere items-center gap-1.5 rounded-md text-[#215547] hover:underline"
                    onClick={() => open("brand")}
                  >
                    <Palette size={16} />
                    {ready ? profile.brand.name + " · Brand profile" : "Set up brand"}
                    <ChevronRight size={14} />
                  </button>
                ) : (
                  <span>{profile.brand.name}</span>
                )}
                {plan && (
                  <button
                    className="inline-flex min-h-8 items-center gap-1 font-semibold underline underline-offset-4"
                    onClick={() => open("results")}
                  >
                    {working ? "View progress" : plan.state === "ready" ? "Review latest plan" : "Check last plan"}
                  </button>
                )}
              </div>
            )}
            <h2 className="text-[clamp(1.4rem,2.3vw,2rem)] leading-tight font-semibold tracking-[-.036em]">
              {plans
                ? "What’s the goal for your next campaign?"
                : canCreate
                  ? "What will you make today?"
                  : review?.count
                    ? review.count === 1 ? "1 post is waiting for your review" : `${review.count} posts are waiting for your review`
                    : "Your week in content"}
            </h2>
            {plans ? (
              <form
                className="flex max-w-2xl flex-wrap items-center gap-2 rounded-xl border border-[#cddfd4] bg-white p-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy && !disabled) open(working ? "results" : "brief");
                }}
              >
                <Textarea
                  aria-label="Campaign goal"
                  rows={2}
                  className="min-h-12 min-w-0 flex-1 max-sm:basis-full resize-none border-transparent bg-transparent text-sm leading-5 shadow-none sm:py-1"
                  maxLength={240}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={profile?.planning?.goal || "What would you like your audience to do?"}
                />
                <Button
                  className="h-11 rounded-lg bg-[#154f40] text-white hover:bg-[#123e34] max-sm:w-full"
                  disabled={busy || disabled}
                >
                  <Sparkles />
                  {working ? "View progress" : ready ? "Plan campaign" : "Set up & plan"}
                </Button>
              </form>
            ) : (
              <>
                <p className="max-w-md">
                  {canCreate
                    ? "Start a carousel, reel or story, or pick a date in the planner."
                    : review?.count ? "Check the slides and caption, then approve it or send it back with changes."
                    : "Open a post to check the draft and review status."}
                </p>
                {!canCreate && !!review?.count && <Button asChild className="h-10 rounded-lg"><Link href={review.href}>Review now</Link></Button>}
                {/* Shown once it is known that the goal box is not coming, so it never flashes past an owner. */}
                {canCreate && (settings || !enabled || status) && create}
              </>
            )}
            {run && ready && (
              <p className="line-clamp-2 max-w-lg text-sm text-[#436359] wrap-anywhere">
                {profile!.planning!.audience} · {profile!.planning!.themes.slice(0, 2).join(" / ")}
              </p>
            )}
            {status && (
              <p role="alert" className="text-sm">
                {status}{" "}
                <button
                  className="underline"
                  onClick={() => {
                    note("");
                    fail("");
                    reset((v) => v + 1);
                  }}
                >
                  Refresh
                </button>
              </p>
            )}
          </div>
          {showMedia && !disabled && <ProjectStrip projectId={projectId} onOpen={onOpen} />}
        </section>
      )}
      <Dialog
        open={!!page}
        onOpenChange={(v) => {
          if (!v && !busy) {
            if (page === "brand" && !confirm("Discard unsaved brand changes?")) return;
            show(undefined);
          }
        }}
      >
        <DialogContent
          ref={panel}
          style={workspaceTheme}
          className={cn(
            "maple-studio max-h-[91dvh] overflow-y-auto rounded-2xl p-5 sm:p-7",
            page === "results" && plan?.result ? "sm:max-w-4xl" : "sm:max-w-xl",
          )}
        >
          {page === "brand" && settings && (
            <CampaignBrand
              settings={settings}
              root={root}
              onCancel={() => show(undefined)}
              onSave={(s) => {
                configure(s);
                if (!goal.trim()) setGoal(s.profile.planning?.goal ?? "");
                update(undefined);
                show(wizard.current && run ? "brief" : undefined);
              }}
              busy={busy}
              setBusy={setBusy}
            />
          )}
          {page === "brief" && profile?.planning && (
            <>
              <div className="pr-6">
                <DialogTitle className="text-2xl tracking-tight">
                  {quote ? "Review the request" : monthly ? "Plan a month" : "Plan a week"}
                </DialogTitle>
                <DialogDescription className="mt-1 wrap-anywhere">
                  {profile.brand.name} · {profile.planning.audience}
                </DialogDescription>
              </div>
              {quote ? (
                <div className="space-y-4 text-sm">
                  <p className="text-lg font-medium">{campaign.goal}</p>
                  {campaign.artDirection&&<p>{campaign.artDirection}</p>}
                  <p>
                    {count} {count === 1 ? "idea" : "ideas"} {monthly ? "for " + new Date(start).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : "for the week from " + new Date(start).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })} · <span className="inline-flex gap-1.5">{platforms.map((p) => <PlatformLogo key={p} channel={p} />)}</span>
                  </p>
                  <p>
                    {profile.planning.sources.length} saved sources · {profile.planning.competitors.length} competitor
                    examples · Web search {web ? "on" : "off"}
                  </p>
                  <p className="rounded-lg bg-muted p-4">
                    {quote.maximum != null
                      ? "Costs at most $" + (Math.ceil(quote.maximum / 10000) / 100).toFixed(2) + ", usually less."
                      : "This uses the project’s AI budget. Your project’s owner sets the limit."}{" "}
                    If it stops halfway, the part already done is still charged.
                  </p>
                  <p>
                    Starting a plan replaces your previous suggestions. Saved drafts stay in the planner. Nothing will
                    publish.
                  </p>
                  <div className="flex justify-between gap-2">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        estimate(undefined);
                        fail("");
                      }}
                    >
                      Back
                    </Button>
                    <Button disabled={busy} onClick={() => void submit()}>
                      {busy ? "Starting…" : "Generate plan"}
                    </Button>
                  </div>
                </div>
              ) : (
                <form
                  className="space-y-4 text-sm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                  }}
                >
                  <label className="grid gap-1.5 font-medium">
                    Campaign goal
                    <Textarea
                      required
                      maxLength={240}
                      value={goal}
                      placeholder={profile.planning.goal}
                      onChange={(e) => setGoal(e.target.value)}
                    />
                  </label>
                  <fieldset className="space-y-2">
                    <legend className="font-medium">Creative direction</legend>
                    <p className="text-xs text-muted-foreground">Use the brand defaults or give every carousel and Reel a shared visual style.</p>
                    <div className="grid grid-cols-3 gap-2">{directions.map(d=><button key={d.name} type="button" aria-pressed={art===d.text} className="rounded-lg border p-2 text-left text-xs aria-pressed:border-primary aria-pressed:bg-accent" onClick={()=>describe(art===d.text?"":d.text)}><span className="mb-2 flex h-6 overflow-hidden rounded">{d.colors.map(c=><span key={c} className="flex-1" style={{backgroundColor:c}}/>)}</span>{d.name}</button>)}</div>
                    <Textarea aria-label="Shared visual direction" className="min-h-16" maxLength={320} placeholder="Optional lighting, composition and colour notes" value={art} onChange={e=>describe(e.target.value)}/>
                  </fieldset>
                  <div className="flex rounded-xl bg-muted p-1" role="group" aria-label="Campaign duration">
                    {[false, true].map((m) => (
                      <Button
                        className="flex-1"
                        key={String(m)}
                        type="button"
                        aria-pressed={monthly === m}
                        variant={monthly === m ? "outline" : "ghost"}
                        onClick={() => changePeriod(m)}
                      >
                        {m ? "Calendar month" : "Seven days"}
                      </Button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid min-w-0 gap-1 font-medium">
                      {monthly ? "Month · IST" : "Start date · IST"}
                      <Input
                        type={monthly ? "month" : "date"}
                        min={monthly ? (today.endsWith("-01") ? today : nextMonth(today)).slice(0, 7) : today}
                        max={monthly ? "2099-12" : "2099-12-25"}
                        required
                        value={monthly ? start.slice(0, 7) : start}
                        onChange={(e) => date(e.target.value + (monthly && e.target.value ? "-01" : ""))}
                      />
                    </label>
                    <label className="grid gap-1 font-medium">
                      Posts
                      <select
                        className="h-9 rounded-lg border bg-background px-3"
                        value={count}
                        onChange={(e) => size(+e.target.value)}
                      >
                        {Array.from({ length: monthly ? 12 : 5 }, (_, i) => i + 1).map((n) => (
                          <option key={n} disabled={platforms.length > n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <fieldset>
                    <legend className="mb-2 font-medium">Platforms</legend>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(channels) as Channel[]).map((p) => (
                        <button
                          type="button"
                          key={p}
                          aria-pressed={platforms.includes(p)}
                          className="min-h-10 rounded-lg border px-3 aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
                          onClick={() => {
                            const next = platforms.includes(p) ? platforms.filter((v) => v !== p) : [...platforms, p];
                            pick(next);
                            size(Math.max(count, next.length));
                          }}
                        >
                          <PlatformLogo channel={p} className="size-4.5" />
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <p>
                    Using {profile.planning.sources.length} brand sources and {profile.planning.competitors.length}{" "}
                    competitor examples.{" "}
                    {edit && (
                      <button type="button" className="text-primary underline" onClick={() => show("brand")}>
                        Edit brand
                      </button>
                    )}
                  </p>
                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={web}
                      onChange={(e) => search(e.target.checked)}
                    />
                    Include web research using the brand, goal and themes
                  </label>
                  {!web && !profile.planning.sources.length && (
                    <p className="text-muted-foreground">
                      Without sources, ideas will focus on questions and opinions.
                    </p>
                  )}
                  <Button className="w-full" disabled={busy || !platforms.length || !goal.trim()}>
                    {busy ? "Preparing…" : "Check before planning"}
                    <ArrowRight />
                  </Button>
                </form>
              )}
            </>
          )}
          {page === "results" && plan?.result && (
            <CampaignProposal
              brand={profile?.brand.name ?? ""}
              accent={profile?.planning?.accent}
              key={plan.eventId}
              plan={plan}
              root={root}
              onNew={() => open("brief")}
              onChange={update}
              onOpen={(id) => {
                show(undefined);
                onOpen(id);
              }}
              busy={busy}
              setBusy={setBusy}
              onCalendar={() => {
                show(undefined);
                onCalendar(plan.campaign.start);
              }}
              onDraft={onDraft}
            />
          )}
          {page === "results" && !plan?.result && (
            <>
              <DialogTitle className="flex items-center gap-2 pr-6" aria-live="polite">
                {working && <LoaderCircle className="size-5 motion-safe:animate-spin" />}
                {working ? steps[plan!.step] : "Plan unavailable"}
              </DialogTitle>
              <DialogDescription>
                {plan?.error || "You can close this and come back from Home. Only ideas you select will be added."}
              </DialogDescription>
              {!working && <Button onClick={() => open("brief")}>Review brief</Button>}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
