"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { channels, dayKey, statuses, type Channel, type ItemSummary } from "./api";
import { moveDate, planWeek, weeklyRows, platformColors } from "./post-plan";
import { WorkspaceLink } from "./WorkspaceLink";
import type { Row } from "./views";
import { PlatformLogo } from "./PlatformLogo";

const range = new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const weekday = new Intl.DateTimeFormat("en-GB",{weekday:"short",timeZone:"UTC"});
const time = new Intl.DateTimeFormat("en-IN",{hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"});


export function WeekPlanner({ focusDay,items, onOpen, onPlan, disabled, now }: {
  focusDay?:string;items:ItemSummary[]; onOpen:(row:Row)=>void; onPlan?:(day:string,channel?:Channel)=>void; disabled:boolean; now:number;
}) {
  const today = dayKey(new Date(now));
  const [offset, setOffset] = useState(()=>focusDay?Math.round((Date.parse(planWeek(focusDay)[0])-Date.parse(planWeek(today)[0]))/604800000):0);
  const [selected,select] = useState<string|undefined>(focusDay);
  const [filter, setFilter] = useState<Channel|"all">("all");
  const days = planWeek(moveDate(today,offset*7));
  const active = selected && days.includes(selected) ? selected : days.includes(today) ? today : days[0];
  const grouped = weeklyRows(items,days,filter,dayKey);
  return <section aria-label="Weekly plan" className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="mr-auto text-lg font-semibold tracking-tight sm:text-xl" aria-live="polite">
        {range.formatRange(new Date(days[0]),new Date(days[6]))} <span className="text-xs font-normal text-muted-foreground">IST</span>
      </h2>
      <div className="flex items-center gap-1">
        <Button size="icon-sm" variant="ghost" aria-label="Previous week" onClick={()=>setOffset(v=>v-1)}><ChevronLeft/></Button>
        <Button size="sm" variant="outline" onClick={()=>{setOffset(0);select(today);}}>Today</Button>
        <Button size="icon-sm" variant="ghost" aria-label="Next week" onClick={()=>setOffset(v=>v+1)}><ChevronRight/></Button>
      </div>
      <select aria-label="Filter week by platform" className="h-9 rounded-lg border bg-background px-2 text-sm" value={filter} onChange={e=>setFilter(e.target.value as Channel|"all")}>
        <option value="all">All platforms</option>
        {Object.entries(channels).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select>
      <div className="max-sm:ml-auto"><WorkspaceLink view="calendar" day={active} platform={filter}>Full calendar</WorkspaceLink></div>
    </div>
    <div className="grid grid-cols-7 lg:hidden" role="group" aria-label="Choose a day">
      {days.map(date=><button key={date} type="button" aria-pressed={date===active} aria-current={date===today?"date":undefined}
        onClick={()=>select(date)} aria-label={range.format(new Date(date))+", "+grouped.get(date)!.length+" posts"}
        className={cn("flex flex-col items-center gap-1 rounded-lg py-2 text-xs font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-ring",date===active?"bg-primary text-primary-foreground":date===today?"bg-muted":"hover:bg-muted")}>
        {weekday.format(new Date(date))}
        <span className="text-base">{Number(date.slice(-2))}</span>
        <span className="flex h-1 gap-0.5">{grouped.get(date)!.slice(0,3).map((_,i)=><span key={i} className="size-1 rounded-full bg-current"/>)}</span>
      </button>)}
    </div>
    <ol className="grid min-w-0 divide-y overflow-hidden rounded-xl border lg:grid-cols-7 lg:divide-x lg:divide-y-0">
      {days.map(date=>{
        const entries = grouped.get(date)!;
        const label = range.format(new Date(date));
        const current = date === today;
        return <li key={date} className={cn("flex min-w-0 gap-2 p-2 lg:min-h-36 lg:flex-col",date!==active && "max-lg:hidden",current && "lg:bg-muted/60")}>
          <div className="flex shrink-0 items-center gap-1 max-lg:hidden lg:justify-between">
            <time dateTime={date} aria-current={current?"date":undefined} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              {weekday.format(new Date(date))}
              <span className={cn("grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums",current?"bg-primary text-primary-foreground":"text-foreground")}>{Number(date.slice(-2))}</span>
            </time>
            {onPlan && <Button aria-label={"Plan a post for "+label} title={"Plan a post for "+label} size="icon-sm" className="text-muted-foreground max-lg:hidden" variant="ghost" disabled={disabled}
              onClick={()=>onPlan(date,filter==="all"?undefined:filter)}><Plus/></Button>}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            {entries.slice(0,2).map(row=>{
              const variant=row.variant!;
              return <button key={row.item.id+variant.channel} type="button" disabled={disabled} onClick={()=>onOpen(row)}
                className={cn("block w-full rounded-md border-l-2 p-2 text-left text-slate-900 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-ring",platformColors[variant.channel])}>
                <span className="flex flex-wrap justify-between gap-x-1 text-[11px] leading-4 font-medium"><PlatformLogo channel={variant.channel} className="size-3.5"/>
                  <time dateTime={variant.intendedAt!} className="font-normal tabular-nums">{time.format(new Date(variant.intendedAt!))}</time></span>
                <span className="mt-0.5 line-clamp-2 text-[13px] leading-4 font-semibold wrap-anywhere">{row.item.title}</span>
                <span className="mt-1 block text-xs text-slate-700">{statuses[variant.status]}</span>
              </button>;
            })}
            {!entries.length && <span className="block py-2 text-xs leading-6 text-muted-foreground lg:hidden">No posts planned for {label}</span>}
            {entries.length>2 && <details className="text-xs"><summary className="cursor-pointer p-2 font-medium text-primary">+{entries.length-2} more</summary>
              {entries.slice(2).map(row => <button key={row.item.id+row.variant!.channel} disabled={disabled} className="block w-full p-2 text-left wrap-anywhere hover:bg-muted" onClick={()=>onOpen(row)}>
                {time.format(new Date(row.variant!.intendedAt!))} · <PlatformLogo channel={row.variant!.channel}/> · {row.item.title}</button>)}
            </details>}
          </div>
          {onPlan && <Button aria-label={"Plan a post for "+label} size="icon" className="my-auto text-muted-foreground lg:hidden" variant="ghost" disabled={disabled}
            onClick={()=>onPlan(date,filter==="all"?undefined:filter)}><Plus/></Button>}
        </li>;
      })}
    </ol>
    <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
      <p>Planned times in IST. Approve and schedule posts separately.</p>
      <WorkspaceLink view="publishing">Publishing schedule</WorkspaceLink>
    </div>
  </section>;
}
