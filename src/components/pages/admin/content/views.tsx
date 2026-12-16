"use client";

import {Feed,MoveDraft,Workload,type Move,type Ops} from "./PlannerActions";
import {movable} from "./planner-tools";
import { CalendarDays, ChevronLeft, ChevronRight, Film, ImageIcon, Layers, Type, CircleUserRound } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { channels, dayKey, formatDate, formatInstant, statuses, type Channel, type ItemSummary, type VariantSummary } from "./api";
import { platformColors } from "./post-plan";
import { DeckThumbnail } from "./studio/DeckThumbnail";
import { PlatformLogo } from "./PlatformLogo";

export type Row = { item: ItemSummary; variant?: VariantSummary };
type Props = { rows: Row[]; onOpen: (row: Row) => void; person: (id: string | null) => string };

export const option = (value: string, label: string): { value: string; label: string; platform?: Channel } => ({ value, label });
/** A platform in a picker: its mark and name in the list, its mark alone once chosen. */
export const platformOption = (channel: Channel) => ({ ...option(channel, channels[channel]), platform: channel });
export const statusOptions = Object.entries(statuses).map(([key, label]) => option(key, label));
export const channelOptions = (Object.keys(channels) as Channel[]).map(platformOption);

export function Choice({ label, value, onChange, options, disabled, className, labelHidden }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; disabled?: boolean; platform?: Channel }[];
  disabled?: boolean;
  className?: string;
  /** Keeps the label for assistive technology where the surrounding heading already names the control. */
  labelHidden?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0", !labelHidden && "space-y-2", className)}>
      <Label htmlFor={id} className={labelHidden ? "sr-only" : undefined}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full [&_[data-platform-name]]:sr-only">
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent className="maple-studio" position="popper">
          {options.map(({ value, label, disabled, platform }) => (
            <SelectItem key={value} value={value} disabled={disabled}>{platform ? <span className="flex items-center gap-2"><PlatformLogo channel={platform} decorative className="size-4" /><span data-platform-name="">{label}</span></span> : label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function StatusBadge({ row }: { row: Row }) {
  const state = row.variant?.status;
  return (
    <Badge variant={state === "approved" || state === "published" ? "default" : state === "in_review" ? "secondary" : "outline"}>
      {row.item.archived ? "Archived" : state ? statuses[state] : "No channel"}
    </Badge>
  );
}

const rowKey = ({ item, variant }: Row) => `${item.id}:${variant?.channel ?? ""}`;
const scheduled = ({ variant }: Row) => variant?.intendedAt;
const channelText = ({ variant }: Row) => variant ? channels[variant.channel] : "No channel";
const channelMark = ({ variant }: Row) => variant ? <PlatformLogo channel={variant.channel} /> : "No platform yet";
const formatIcon = (format: string) => format === "reel" ? Film : format === "carousel" ? Layers : format === "text" ? Type : ImageIcon;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";

/** The first slide where the item has a carousel deck, otherwise a tile for its format. */
/** `named` writes the post's title where there is no picture yet, for places that show it large. */
export function CreativeThumb({ row, className, named }: { row: Row; className?: string; named?: boolean }) {
  const Icon = formatIcon(row.item.format);
  const icon = <Icon className="size-4 text-accent-foreground" aria-hidden="true" />;
  const tile = named ? <span aria-hidden="true" className="flex size-full flex-col justify-between gap-3 bg-accent p-4 text-left text-accent-foreground"><span className="line-clamp-5 text-base leading-snug font-semibold wrap-anywhere">{row.item.title}</span><span className="flex items-center gap-2 text-xs">{icon}Not designed yet</span></span> : icon;
  if (row.item.format !== "carousel") return <span className={cn("flex aspect-[4/5] shrink-0 items-center justify-center rounded-md bg-accent", className)}>{tile}</span>;
  return <DeckThumbnail projectId={row.item.projectId} itemId={row.item.id} revision={row.item.revision} fallback={tile} className={cn("bg-accent", className)} />;
}

function Owner({ name, className }: { name: string; className?: string }) {
  const unassigned = name === "Unassigned";
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)}>
      {unassigned ? <CircleUserRound className="size-4 shrink-0" aria-hidden="true" /> : <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">{initials(name)}</span>}
      <span className="truncate">{name}</span>
    </span>
  );
}

export function WorkList({ rows, onOpen, person }: Props) {
  if (!rows.length) return <EmptyRows />;
  return (
    <>
      <ul className="grid gap-2 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)}>
            <button type="button" onClick={() => onOpen(row)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg border bg-card p-3 text-left hover:border-ring focus-visible:outline-2 focus-visible:outline-ring">
              <CreativeThumb row={row} className="w-11" />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="wrap-anywhere line-clamp-2 block text-sm font-medium">{row.item.title}</span>
                <span className="block text-xs text-muted-foreground">{channelMark(row)} · {person(row.item.ownerId)}{scheduled(row) ? ` · ${formatDate(scheduled(row)!)}` : " · No date"}</span>
                <StatusBadge row={row} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="studio-table hidden rounded-xl border bg-card md:block">
        <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="pl-4">Creative</TableHead>
            <TableHead scope="col">Platform</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Owner</TableHead>
            <TableHead scope="col">Planned (IST)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={rowKey(row)}>
              <TableCell className="pl-4">
                <button type="button" className="group flex max-w-md cursor-pointer items-center gap-3 text-left focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring" onClick={() => onOpen(row)}>
                  <CreativeThumb row={row} className="w-9" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium group-hover:underline">{row.item.title}</span>
                    <span className={cn("block text-xs text-muted-foreground", row.item.format && "capitalize")}>{row.item.format || "No format yet"}</span>
                  </span>
                </button>
              </TableCell>
              <TableCell>{channelMark(row)}</TableCell>
              <TableCell><StatusBadge row={row} /></TableCell>
              <TableCell><Owner name={person(row.item.ownerId)} className="text-sm text-foreground" /></TableCell>
              <TableCell>{row.variant?.intendedAt ? <time dateTime={row.variant.intendedAt}>{formatDate(row.variant.intendedAt)}</time> : "No date"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        </Table>
      </div>
    </>
  );
}

function EmptyRows() {
  return <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No items match this view.</p>;
}

export function WorkBoard({ rows, onOpen, person }: Props) {
  const lanes = [
    {key:"planned",title:"Planned",states:["unplanned","idea","ready"],color:"bg-slate-400"},
    {key:"making",title:"In production",states:["in_production","changes_requested"],color:"bg-blue-500"},
    {key:"review",title:"In review",states:["in_review"],color:"bg-amber-500"},
    {key:"ready",title:"Approved / published",states:["approved","published"],color:"bg-emerald-500"},
    ...(rows.some(row=>row.item.archived)?[{key:"archived",title:"Archived",states:["archived"],color:"bg-slate-300"}]:[]),
  ];
  return <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">{lanes.map(lane=>{
    const grouped=rows.filter(row=>lane.states.includes(row.item.archived?"archived":row.variant?.status??"unplanned"));
    return <section key={lane.key} aria-label={lane.title} className="min-w-0 rounded-xl border bg-muted/65 p-3" data-lane={lane.key}>
      <div className="studio-lane-heading mb-3 flex items-center gap-2"><span className={cn("size-2 rounded-full",lane.color)}/><h3 className="text-xs font-semibold">{lane.title}</h3><span className="ml-auto text-xs tabular-nums text-muted-foreground">{grouped.length}</span></div>
      <div className="studio-lane-items space-y-3 max-md:max-h-none! max-md:overflow-visible!">{grouped.map(row=>{
        return <button key={rowKey(row)} type="button" onClick={()=>onOpen(row)} aria-label={`${row.item.title}, ${channelText(row)}, ${row.item.archived ? "Archived" : row.variant ? statuses[row.variant.status] : "No channel"}, ${person(row.item.ownerId)}`} className="studio-creative-card flex w-full cursor-pointer flex-col gap-3 rounded-xl border bg-card p-3 text-left focus-visible:outline-2 focus-visible:outline-ring">
          <span className="line-clamp-3 w-full text-sm leading-5 font-semibold wrap-anywhere">{row.item.title}</span>
          <span className="flex w-full items-center gap-2.5">
            <CreativeThumb row={row} className="w-12" />
            <span className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">{row.item.format ? <span className="capitalize">{row.item.format}</span> : "No format yet"} · {channelMark(row)}</span>
          </span>
          <span className="flex w-full flex-wrap items-center justify-between gap-2 border-t pt-2">
            <StatusBadge row={row} />
            {row.variant?.intendedAt && <time className="text-xs tabular-nums text-muted-foreground" dateTime={row.variant.intendedAt}>{formatDate(row.variant.intendedAt)}</time>}
            <Owner name={person(row.item.ownerId)} className="basis-full" />
          </span>
        </button>;
      })}{!grouped.length&&<p className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">No creatives here</p>}</div>
    </section>;
  })}</div>;
}

const timeLabel = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dateRange = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function shift(key: string, count: number, period: "day" | "month" = "day") {
  const date = new Date(`${key}T00:00:00Z`);
  if (period === "month") {
    const oldDay = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + count);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(oldDay, lastDay));
  } else {
    date.setUTCDate(date.getUTCDate() + count);
  }
  return date.toISOString().slice(0, 10);
}

function weekStart(key: string) {
  return shift(key, -((new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7));
}

export function WorkCalendar({ rows, onOpen, person, onPlan, day, setDay, ops }: Props & {ops:Ops;day:string;setDay:(date:string)=>void; onPlan?:(day:string)=>void}) {
  const [today] = useState(() => dayKey(new Date()));

  const [mode, setMode] = useState<"month" | "week">("month");
  const [agenda, showAgenda] = useState(()=> typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  const [panel,view]=useState<"dates"|"people"|"feed">("dates");
  const [move,promptMove]=useState<Move>();
  const [notice,note]=useState("");
  const [over,highlight]=useState("");
  const drag=useRef<Row|null>(null);
  function moveButton(row:Row){
    return ops.canMove&&movable(row)?<Button type="button" size="sm" variant="ghost" aria-label={"Move "+row.item.title} onClick={()=>promptMove({row,day:dayKey(row.variant!.intendedAt!)})}>Move</Button>:null;
  }
  const calendar = useRef<HTMLDivElement>(null);
  const month = `${day.slice(0, 7)}-01`;
  const start = weekStart(mode === "month" ? month : day);
  const last = shift(shift(month, 1, "month"), -1);
  const days = mode === "week" ? 7 : (Date.parse(shift(weekStart(last), 7)) - Date.parse(start)) / 86_400_000;
  const visible = Array.from({ length: days }, (_, index) => shift(start, index));
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const date = scheduled(row);
    if (!date) continue;
    const key = dayKey(date);
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  for (const entries of grouped.values()) entries.sort((a,b)=>(scheduled(a)??"").localeCompare(scheduled(b)??""));
  const periodRows = visible.filter(date => mode==="week"||date.startsWith(month.slice(0,7))).flatMap(date=>grouped.get(date)??[]);
  const inReview=periodRows.filter(r=>r.variant?.status==="in_review").length;
  const approved=periodRows.filter(r=>r.variant?.status==="approved").length;
  const published=periodRows.filter(r=>r.variant?.status==="published").length;
  const agendaDays = visible.filter(date => grouped.has(date) && (mode === "week" || date.slice(0,7) === month.slice(0,7)));
  const backlog = rows.filter((row) => !scheduled(row) && !row.item.archived);
  const selected = grouped.get(day) ?? [];

  function navigate(count: number) {
    setDay(mode === "month" ? shift(day, count, "month") : shift(day, count * 7));
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    let next: string;
    switch (event.key) {
      case "ArrowLeft": next = shift(date, -1); break;
      case "ArrowRight": next = shift(date, 1); break;
      case "ArrowUp": next = shift(date, -7); break;
      case "ArrowDown": next = shift(date, 7); break;
      case "Home": next = weekStart(date); break;
      case "End": next = shift(weekStart(date), 6); break;
      case "PageUp": next = mode === "month" ? shift(date, -1, "month") : shift(date, -7); break;
      case "PageDown": next = mode === "month" ? shift(date, 1, "month") : shift(date, 7); break;
      default: return;
    }
    event.preventDefault();
    setDay(next);
    requestAnimationFrame(() => calendar.current?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus());
  }

  return (
    <div className="space-y-6">
      <Card className="gap-4 py-4">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <CardTitle><h2 className="text-xl font-semibold tracking-tight sm:text-2xl" aria-live="polite">{mode === "month" ? monthLabel.format(new Date(day)) : dateRange.formatRange(new Date(start), new Date(shift(start, 6)))}</h2></CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button aria-label={`Previous ${mode}`} size="icon-sm" variant="outline" onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" /></Button>
            <Button size="sm" variant="outline" onClick={() => setDay(today)}>Today</Button>
            <Button aria-label={`Next ${mode}`} size="icon-sm" variant="outline" onClick={() => navigate(1)}><ChevronRight aria-hidden="true" /></Button>
            <Button variant={agenda&&panel==="dates" ? "secondary" : "outline"} size="sm" aria-pressed={agenda&&panel==="dates"} onClick={()=>{view("dates");showAgenda(true);}}>Agenda</Button>
            <div className="ml-1 flex gap-1 rounded-md bg-muted p-0.5" aria-label="Calendar range" role="group">
              <Button size="sm" variant={panel==="dates" && !agenda && mode === "month" ? "outline" : "ghost"} aria-pressed={panel==="dates" && !agenda && mode === "month"} onClick={() => {view("dates");setMode("month");showAgenda(false);}}>Month</Button>
              <Button size="sm" variant={panel==="dates" && !agenda && mode === "week" ? "outline" : "ghost"} aria-pressed={panel==="dates" && !agenda && mode === "week"} onClick={() => {view("dates");setMode("week");showAgenda(false);}}>Week</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 px-4 sm:px-6">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f3f7f4] p-3 sm:grid-cols-4 sm:gap-4" aria-label="Visible calendar totals">
            {([["Drafts",periodRows.length-inReview-approved-published,"#728079"],["In review",inReview,"#b3782e"],["Approved",approved,"#4a74b2"],["Published",published,"#22735d"]] as const).map(([label,n,color])=>
             <div key={label} className="flex items-center gap-2 px-1 text-xs text-[#485950] sm:px-3 sm:text-sm"><span className="size-2 rounded-full" style={{background:color}}/><span>{label}</span><strong className="ml-auto text-lg tabular-nums text-[#153c30]">{n}</strong></div>)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
           <div role="group" aria-label="Planner tools" className="flex flex-wrap gap-1">
           {([["dates","Posts"],["people","Workload"],["feed","Grid"]] as const).map(([key,title])=><Button key={key} size="sm" variant={panel===key?"secondary":"ghost"} aria-pressed={panel===key} onClick={()=>view(key)}>{key==="feed"&&<PlatformLogo channel="instagram"/>}{title}</Button>)}
           </div>
           <p className="text-xs text-muted-foreground">{periodRows.length} posts · Times in IST. Use Publishing to schedule.</p>
          </div>
          {notice&&<p role="status" className="text-sm">{notice}</p>}
          {move&&<MoveDraft move={move} ops={ops} close={()=>promptMove(undefined)} done={date=>{setDay(date);note("Moved “"+move.row.item.title+"” to "+date+".");promptMove(undefined)}}/>}
          {panel==="people"?<Workload key={start} rows={periodRows} ops={ops} person={person} onOpen={onOpen}/>:panel==="feed"?<Feed rows={periodRows} download={ops.download} onOpen={onOpen}/>:<>
          {ops.canMove&&<p className="text-xs text-muted-foreground">{!agenda&&<span className="max-lg:hidden">Drag drafts between days or select a date to move a post. </span>}Review and published dates stay locked here.</p>}
          {agenda ? <section className="divide-y" aria-label="Planned posts">
            {onPlan && <Button size="sm" variant="outline" onClick={()=>onPlan(day)}>Plan a post</Button>}
            {!agendaDays.length && <p className="py-6 text-sm text-muted-foreground">No posts planned for this {mode}.</p>}
            {agendaDays.map(date => <div key={date} className="grid items-start gap-2 py-4 md:grid-cols-[12rem_minmax(0,1fr)]">
              <h3 className="text-sm font-semibold">{dateLabel.format(new Date(date))}</h3>
              <ul className="divide-y">{grouped.get(date)!.map(row =>
                <li className="flex items-center gap-1" key={rowKey(row)}><button onClick={()=>onOpen(row)} className="flex min-w-0 flex-1 flex-wrap items-center gap-3 rounded-md p-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
                  <time className="text-xs tabular-nums text-muted-foreground" dateTime={scheduled(row)!}>{timeLabel.format(new Date(scheduled(row)!))}</time>
                  <CreativeThumb row={row} className="w-9"/>
                  <span className="min-w-24 flex-1 font-medium wrap-anywhere">{row.item.title}<span className="block text-xs font-normal text-muted-foreground">{channelMark(row)} · {person(row.item.ownerId)}</span></span>
                  <StatusBadge row={row}/>
                </button>{moveButton(row)}</li>)}</ul>
            </div>)}
          </section> : <>
          <div aria-label="Calendar dates" role="group" className="overflow-hidden rounded-lg border">
            <div className="grid grid-cols-7 border-b bg-muted/50" aria-hidden="true">
              {weekdays.map((weekday) => <span key={weekday} className="p-2 text-center text-xs text-muted-foreground md:text-left">{weekday}</span>)}
            </div>
            <div ref={calendar} className="grid grid-cols-7 gap-px bg-border">
              {visible.map((date) => {
                const events = grouped.get(date) ?? [];
                const selected = date === day;
                return (
                  <div key={date}
                    onDragOver={e=>{if(drag.current){e.preventDefault();e.dataTransfer.dropEffect="move";highlight(date);}}}
                    onDrop={e=>{const row=drag.current;drag.current=null;highlight("");if(!row||!ops.canMove)return;e.preventDefault();promptMove({row,day:date});}}
                    className={cn(over===date&&"ring-2 ring-primary ring-inset","min-w-0 bg-background p-0.5 lg:min-h-24 lg:p-1", date.slice(0, 7) !== month.slice(0, 7) && "bg-muted/40")}>
                    <Button
                      variant={selected ? "default" : "ghost"}
                      size="icon-sm"
                      className="mx-auto flex size-8 max-w-full lg:mx-0"
                      data-date={date}
                      tabIndex={selected ? 0 : -1}
                      aria-label={`${dateLabel.format(new Date(date))}, ${events.length} planned`}
                      aria-current={date === today ? "date" : undefined}
                      aria-pressed={selected}
                      onClick={() => setDay(date)}
                      onKeyDown={(event) => handleDayKey(event, date)}
                    >
                      {Number(date.slice(-2))}
                    </Button>
                    <div className="hidden space-y-1 pt-1 lg:block">
                      {events.slice(0, 2).map((row) => (
                        <button key={rowKey(row)} type="button" draggable={ops.canMove&&movable(row)}
                          onDragStart={e=>{if(!ops.canMove||!movable(row)){e.preventDefault();return;}drag.current=row;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","Planned post");}}
                          onDragEnd={()=>{drag.current=null;highlight("")}} onClick={() => onOpen(row)} className={cn("block w-full cursor-pointer rounded-lg border-l-2 px-1.5 py-1.5 text-left text-xs leading-4 text-slate-900 hover:brightness-95 focus-visible:outline-2",platformColors[row.variant!.channel])} title={channelText(row)+" · "+row.item.title} aria-label={`${row.item.title}, ${channelText(row)}`}>
                          <span className="flex items-center justify-between gap-1 text-[10px] font-medium">
                          <span className="text-xs">{channelMark(row)}</span><span>{timeLabel.format(new Date(scheduled(row)!))}</span></span>
                          <span className="my-1 line-clamp-2 font-semibold wrap-anywhere">{row.item.title}</span>
                          <span className="block truncate text-[10px] capitalize">{row.item.format} · {statuses[row.variant!.status]}</span>
                        </button>
                      ))}
                      {events.length > 2 && <button type="button" onClick={() => setDay(date)} className="w-full cursor-pointer truncate px-1 text-left text-xs underline">+{events.length - 2} more</button>}
                    </div>
                    {events.length > 0 && <div aria-hidden="true" className="mx-auto mb-1 flex size-4 items-center justify-center rounded-full bg-accent text-[10px] text-primary lg:hidden">{events.length}</div>}
                  </div>
                );
              })}
            </div>
          </div>
          <section className="space-y-3" aria-label="Selected date">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-medium"><CalendarDays size={16} aria-hidden="true" />{dateLabel.format(new Date(day))}</h3>
              {onPlan && <Button size="sm" variant="outline" onClick={()=>onPlan(day)}>Plan a post</Button>}
            </div>
            {!selected.length ? <p className="text-sm text-muted-foreground">No items planned for this date.</p> : (
              <ul className="divide-y rounded-md border">
                {selected.map((row) => (
                  <li className="flex items-center" key={rowKey(row)}>
                    <button type="button" onClick={() => onOpen(row)} className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2">
                      <span className="min-w-0 wrap-anywhere"><strong>{row.item.title}</strong> · {channelMark(row)}</span>
                      <StatusBadge row={row}/>
                      <time className="text-muted-foreground" dateTime={row.variant!.intendedAt!}>{formatInstant(row.variant!.intendedAt!)}</time>
                    </button>{moveButton(row)}
                  </li>
                ))}
              </ul>
            )}
          </section>
          </>}</>}
        </CardContent>
      </Card>
      <section className="space-y-2" aria-labelledby="content-backlog">
        <h2 id="content-backlog" className="font-medium">Without a planned date</h2>
        {backlog.length ? <WorkList rows={backlog} onOpen={onOpen} person={person} /> : <p className="text-sm text-muted-foreground">No unscheduled items match these filters.</p>}
      </section>
    </div>
  );
}
