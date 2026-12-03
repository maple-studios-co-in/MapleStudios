"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Film, ImageIcon, Layers, Type, CircleUserRound } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { channels, dayKey, formatDate, formatInstant, statuses, type ItemSummary, type VariantSummary } from "./api";

export type Row = { item: ItemSummary; variant?: VariantSummary };
type Props = { rows: Row[]; onOpen: (row: Row) => void; person: (id: string | null) => string };

export const option = (value: string, label: string) => ({ value, label });
export const statusOptions = Object.entries(statuses).map(([key, label]) => option(key, label));
export const channelOptions = Object.entries(channels).map(([key, label]) => option(key, label));

export function Choice({ label, value, onChange, options, disabled, className }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; disabled?: boolean }[];
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent className="maple-studio" position="popper">
          {options.map(({ value, label, disabled }) => (
            <SelectItem key={value} value={value} disabled={disabled}>{label}</SelectItem>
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

export function WorkList({ rows, onOpen, person }: Props) {
  if (!rows.length) return <EmptyRows />;
  return (
    <>
      <ul className="grid gap-2 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)}>
            <button type="button" onClick={() => onOpen(row)} className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-left hover:border-ring focus-visible:outline-2">
              <div className="min-w-0 space-y-1">
                <p className="wrap-anywhere text-sm font-medium">{row.item.title}</p>
                <p className="text-xs text-muted-foreground">{channelText(row)} · {person(row.item.ownerId)}{scheduled(row) ? ` · ${formatDate(scheduled(row)!)}` : " · Unscheduled"}</p>
              </div>
              <StatusBadge row={row} />
            </button>
          </li>
        ))}
      </ul>
      <div className="studio-table hidden rounded-xl border bg-card md:block">
        <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="pl-4">Item</TableHead>
            <TableHead scope="col">Channel</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col">Owner</TableHead>
            <TableHead scope="col">Scheduled</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={rowKey(row)}>
              <TableCell className="pl-4">
                <button type="button" className="max-w-60 cursor-pointer truncate text-left font-medium hover:underline focus-visible:rounded-sm focus-visible:outline-2" onClick={() => onOpen(row)}>
                  {row.item.title}
                </button>
              </TableCell>
              <TableCell>{channelText(row)}</TableCell>
              <TableCell><StatusBadge row={row} /></TableCell>
              <TableCell>{person(row.item.ownerId)}</TableCell>
              <TableCell>{row.variant?.intendedAt ? <time dateTime={row.variant.intendedAt}>{formatDate(row.variant.intendedAt)}</time> : "Unscheduled"}</TableCell>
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
    return <section key={lane.key} aria-label={lane.title} className="studio-board-lane min-w-0 rounded-xl p-3" data-lane={lane.key}>
      <div className="studio-lane-heading mb-4 flex items-center gap-2"><span className={cn("size-2 rounded-full",lane.color)}/><h3 className="text-xs font-semibold">{lane.title}</h3><span className="ml-auto text-xs tabular-nums text-muted-foreground">{grouped.length}</span></div>
      <div className="studio-lane-items space-y-3">{grouped.map(row=>{
        const Icon=row.item.format==="reel"?Film:row.item.format==="carousel"?Layers:row.item.format==="text"?Type:ImageIcon;
        return <button key={rowKey(row)} type="button" onClick={()=>onOpen(row)} className="studio-creative-card flex w-full cursor-pointer flex-col gap-3 rounded-xl border bg-card p-4 text-left focus-visible:outline-2 focus-visible:outline-ring">
          <span className="flex w-full items-center justify-between gap-2"><span className="flex size-8 items-center justify-center rounded-md bg-accent"><Icon className="size-4 text-accent-foreground"/></span><span className="text-[11px] text-muted-foreground">{channelText(row)}</span></span>
          <span className="line-clamp-3 text-sm font-medium leading-5">{row.item.title}</span>
          <span className="flex flex-wrap gap-1"><Badge variant="outline" className="capitalize">{row.item.format||"Draft"}</Badge>{row.variant?.status==="changes_requested"&&<Badge variant="secondary">Changes requested</Badge>}{row.variant?.status==="published"&&<Badge variant="secondary">Published</Badge>}</span>
          <span className="flex w-full items-center gap-1.5 border-t pt-2 text-xs text-muted-foreground"><CircleUserRound className="size-3.5"/><span className="truncate">{person(row.item.ownerId)}</span></span>
        </button>;
      })}{!grouped.length&&<p className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">No creatives here</p>}</div>
    </section>;
  })}</div>;
}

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

export function WorkCalendar({ rows, onOpen, person }: Props) {
  const [today] = useState(() => dayKey(new Date()));
  const [day, setDay] = useState(today);
  const [mode, setMode] = useState<"month" | "week">("month");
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
  const backlog = rows.filter((row) => !scheduled(row) && !row.item.archived);
  const selected = [...(grouped.get(day) ?? [])].sort((a, b) => (scheduled(a) ?? "").localeCompare(scheduled(b) ?? ""));

  function navigate(count: number) {
    setDay((current) => mode === "month" ? shift(current, count, "month") : shift(current, count * 7));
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
          <CardTitle><h2 aria-live="polite">{mode === "month" ? monthLabel.format(new Date(day)) : dateRange.formatRange(new Date(start), new Date(shift(start, 6)))}</h2></CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button aria-label={`Previous ${mode}`} size="icon-sm" variant="outline" onClick={() => navigate(-1)}><ChevronLeft aria-hidden="true" /></Button>
            <Button size="sm" variant="outline" onClick={() => setDay(today)}>Today</Button>
            <Button aria-label={`Next ${mode}`} size="icon-sm" variant="outline" onClick={() => navigate(1)}><ChevronRight aria-hidden="true" /></Button>
            <div className="ml-1 flex gap-1 rounded-md bg-muted p-0.5" aria-label="Calendar range" role="group">
              <Button size="sm" variant={mode === "month" ? "outline" : "ghost"} aria-pressed={mode === "month"} onClick={() => setMode("month")}>Month</Button>
              <Button size="sm" variant={mode === "week" ? "outline" : "ghost"} aria-pressed={mode === "week"} onClick={() => setMode("week")}>Week</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 px-4 sm:px-6">
          <div aria-label="Calendar dates" role="group" className="overflow-hidden rounded-lg border">
            <div className="grid grid-cols-7 border-b bg-muted/50" aria-hidden="true">
              {weekdays.map((weekday) => <span key={weekday} className="p-2 text-center text-xs text-muted-foreground md:text-left">{weekday}</span>)}
            </div>
            <div ref={calendar} className="grid grid-cols-7 gap-px bg-border">
              {visible.map((date) => {
                const events = grouped.get(date) ?? [];
                const selected = date === day;
                return (
                  <div key={date} className={cn("min-w-0 bg-background p-0.5 md:min-h-24 md:p-1", date.slice(0, 7) !== month.slice(0, 7) && "bg-muted/40")}>
                    <Button
                      variant={selected ? "default" : "ghost"}
                      size="icon-sm"
                      className="mx-auto flex size-8 max-w-full md:mx-0"
                      data-date={date}
                      tabIndex={selected ? 0 : -1}
                      aria-label={`${dateLabel.format(new Date(date))}, ${events.length} scheduled`}
                      aria-current={date === today ? "date" : undefined}
                      aria-pressed={selected}
                      onClick={() => setDay(date)}
                      onKeyDown={(event) => handleDayKey(event, date)}
                    >
                      {Number(date.slice(-2))}
                    </Button>
                    <div className="hidden space-y-1 pt-1 md:block">
                      {events.slice(0, 2).map((row) => (
                        <button key={rowKey(row)} type="button" onClick={() => onOpen(row)} className="block w-full cursor-pointer truncate rounded-sm bg-muted px-1 text-left text-xs leading-5 hover:bg-secondary focus-visible:outline-2" aria-label={`${row.item.title}, ${channelText(row)}`}>
                          {row.item.title}
                        </button>
                      ))}
                      {events.length > 2 && <button type="button" onClick={() => setDay(date)} className="w-full cursor-pointer truncate px-1 text-left text-xs underline">+{events.length - 2} more</button>}
                    </div>
                    {events.length > 0 && <div aria-hidden="true" className="mx-auto mb-1 size-1 rounded-full bg-primary md:hidden" />}
                  </div>
                );
              })}
            </div>
          </div>
          <section className="space-y-3" aria-label="Selected date">
            <h3 className="flex items-center gap-2 text-sm font-medium"><CalendarDays size={16} aria-hidden="true" />{dateLabel.format(new Date(day))}</h3>
            {!selected.length ? <p className="text-sm text-muted-foreground">No items scheduled for this date.</p> : (
              <ul className="divide-y rounded-md border">
                {selected.map((row) => (
                  <li key={rowKey(row)}>
                    <button type="button" onClick={() => onOpen(row)} className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2">
                      <span className="min-w-0 wrap-anywhere"><strong>{row.item.title}</strong> · {channelText(row)}</span>
                      <time className="text-muted-foreground" dateTime={row.variant!.intendedAt!}>{formatInstant(row.variant!.intendedAt!)}</time>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardContent>
      </Card>
      <section className="space-y-2" aria-labelledby="content-backlog">
        <h2 id="content-backlog" className="font-medium">Unscheduled backlog</h2>
        {backlog.length ? <WorkList rows={backlog} onOpen={onOpen} person={person} /> : <p className="text-sm text-muted-foreground">No unscheduled items match these filters.</p>}
      </section>
    </div>
  );
}
