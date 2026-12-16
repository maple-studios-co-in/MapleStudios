"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCheck, Search } from "lucide-react";
import { WorkspaceLink } from "./WorkspaceLink";
import { WeekPlanner } from "./WeekPlanner";
import type { PlanSeed } from "./PlanPost";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { dayKey, formatInstant, statuses, type ItemSummary } from "./api";
import { formatOptions } from "./DeliveryControls";
import { CreativeThumb, WorkList, type Row } from "./views";
import { PlatformLogo } from "./PlatformLogo";
import { nextPlannedPost, projectHome } from "./project-home";

const link = "inline-flex min-h-9 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring";
const focus = "rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const subheading = "text-lg font-semibold tracking-tight";
const channel = (row: Row) => row.variant ? <PlatformLogo channel={row.variant.channel} /> : "No platform yet";
const title = (row: Row) => row.item.title || "Untitled";

export function ProjectHome({ focusDay,items, userId, person, onOpen, onPlan, disabled, ideas, decides }: {
  focusDay?:string;items: ItemSummary[]; userId: string; person: (id: string | null) => string;
  onOpen: (row: Row) => void; onPlan?: (seed: PlanSeed) => void; disabled: boolean; ideas: boolean;
  /** This person can approve posts and is not already told above what is waiting. */
  decides?: boolean;
}) {
  const [search,setSearch] = useState("");
  const [now,setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const { drafts, reviews } = projectHome(items, userId);
  const upcoming = nextPlannedPost(items, now);
  const term = search.trim().toLowerCase();
  const matches = term ? items.filter(item => !item.archived && [item.title,item.format,item.campaign].some(v => v?.toLowerCase().includes(term)))
    .flatMap<Row>(item => item.variants.length ? item.variants.map(variant => ({item,variant})) : [{item}]) : [];
  const decks = drafts.filter(row => row.item.format === "carousel").slice(0,3);
  const others = drafts.filter(row => !decks.includes(row)).slice(0, decks.length ? 4 : 8);
  return <div className="space-y-7">
    <section aria-label="Next planned post" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
      {upcoming ? <button type="button" disabled={disabled} className="flex min-w-0 flex-1 basis-60 items-center gap-3 rounded-lg text-left hover:bg-muted" onClick={()=>onOpen(upcoming)}>
        <CreativeThumb row={upcoming} className="w-12 shrink-0"/>
        <span className="min-w-0">
          <span className="block text-xs text-muted-foreground">Next planned · {formatInstant(upcoming.variant.intendedAt!)} IST</span>
          <strong className="block truncate text-sm">{title(upcoming)}</strong>
          <span className="block text-xs text-muted-foreground">{channel(upcoming)} · {person(upcoming.item.ownerId)} · {statuses[upcoming.variant.status]}</span>
        </span>
      </button> : decides && reviews.length ? <p className="text-sm"><strong className="font-medium">{reviews.length === 1 ? "1 post is waiting for your review." : `${reviews.length} posts are waiting for your review.`}</strong> <WorkspaceLink view="review">Review now</WorkspaceLink></p>
        : <p className="text-sm text-muted-foreground">No upcoming posts. Choose a date in the planner to get started.</p>}
      <WorkspaceLink view="calendar" day={upcoming?dayKey(upcoming.variant.intendedAt!):undefined}>Open planner</WorkspaceLink>
    </section>
    <WeekPlanner key={focusDay} focusDay={focusDay} items={items} onOpen={onOpen} disabled={disabled} now={now}
      onPlan={onPlan && ((day,channel)=>onPlan({ day,channel }))}/>
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <div className="relative min-w-0 grow sm:max-w-xs">
        <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"/>
        <Input type="search" className="h-10 rounded-lg pl-9" aria-label="Search active content" placeholder="Search your content" value={search} onChange={e=>setSearch(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {ideas && <WorkspaceLink view="saved">Saved ideas</WorkspaceLink>}
        <WorkspaceLink view="production">Open studio</WorkspaceLink>
      </div>
    </div>
    {term ? <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className={subheading} aria-live="polite">Search results · {matches.length}</h2>
        <button className={link} onClick={()=>setSearch("")}>Clear search</button>
      </div>
      <WorkList rows={matches} onOpen={onOpen} person={person}/>
    </section> : <div className="grid min-w-0 gap-7 lg:grid-cols-[minmax(0,2.15fr)_minmax(290px,1fr)]">
      <section className="min-w-0 space-y-4" aria-label="Continue working">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={subheading}>Continue working</h2>
        </div>
        {decks.length > 0 && <ul className="grid grid-cols-3 gap-2 sm:gap-4">
          {decks.map(row => <li className="min-w-0" key={row.item.id}>
            <button type="button" className={cn(focus,"group block w-full space-y-2")} disabled={disabled} onClick={() => onOpen(row)}>
              <span className="relative block">
                <CreativeThumb named row={row} className="w-full rounded-xl bg-muted group-hover:border-ring"/>
                <span className="absolute top-2 right-2 rounded-full bg-background p-1.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"><ArrowUpRight aria-hidden className="size-4"/></span>
              </span>
              <span className="line-clamp-2 text-sm leading-5 font-semibold wrap-anywhere group-hover:text-primary">{title(row)}</span>
              <span className={cn("block text-xs leading-5",row.variant?.status==="changes_requested"?"font-medium text-primary":"text-muted-foreground")}>
                {row.variant ? statuses[row.variant.status] : "Brief"} · {channel(row)}
              </span>
            </button>
          </li>)}
        </ul>}
        {!!others.length && <ul className="divide-y border-y">
          {others.map(row => <li key={row.item.id}>
            <button type="button" className={cn(focus,"flex w-full items-center gap-3 px-1 py-3 hover:bg-muted")} disabled={disabled} onClick={()=>onOpen(row)}>
              <CreativeThumb row={row} className="w-10"/>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title(row)}</span>
                <span className="text-xs text-muted-foreground">{formatOptions.find(f=>f.value===row.item.format)?.label ?? "Brief"} · {channel(row)} · {person(row.item.ownerId)}</span></span>
              <span className="max-w-28 text-right text-xs text-muted-foreground">{row.variant ? statuses[row.variant.status] : "Brief"}</span>
            </button>
          </li>)}
        </ul>}
        {!drafts.length && <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          {onPlan ? "Pick a date above to plan a post, or use Create post to start without a date." : "No drafts are in progress for this project."}</p>}
      </section>
      <aside className="min-w-0 lg:border-l lg:pl-6" aria-label="In review">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><CheckCheck aria-hidden className="size-4 text-muted-foreground"/>In review
            <span className="text-sm font-normal text-muted-foreground tabular-nums">{reviews.length}</span></h2>
          <WorkspaceLink view="review">Review queue</WorkspaceLink>
        </div>
        <ul className="mt-2 divide-y border-t">
          {reviews.slice(0,5).map(row => <li key={row.item.id+":"+row.variant!.channel}>
            <button type="button" className={cn(focus,"flex w-full items-center gap-3 py-3 hover:bg-muted")} disabled={disabled} onClick={() => onOpen(row)}>
              <CreativeThumb row={row} className="w-10"/>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-medium wrap-anywhere">{title(row)}</span>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">{channel(row)} · {person(row.item.ownerId)}</span>
              </span>
            </button>
          </li>)}
        </ul>
        {!reviews.length && <p className="py-4 text-sm text-muted-foreground">Nothing is waiting for review.</p>}
      </aside>
    </div>}
  </div>;
}
