"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Popover } from "radix-ui";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { dueChoices } from "./task-logic";

export type Option = { value: string; label: string; icon?: ReactNode; hint?: string; disabled?: boolean };
const panel = "maple-workspace maple-studio z-[60] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-[0_12px_32px_-8px_rgba(60,30,42,0.22)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95";

/** Click a value, choose another, done. Type to narrow a long list; arrow keys and Enter work throughout. */
export function Picker({ label, value, options, onPick, children, className, disabled, align = "start", many, id: buttonId, problem }: {
  label: string; value: string | string[]; options: Option[]; onPick: (value: string) => void; children: ReactNode; className?: string; disabled?: boolean; align?: "start" | "end"; many?: boolean; id?: string; problem?: string;
}) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [active, setActive] = useState(0);
  const id = useId(), list = useRef<HTMLDivElement>(null);
  const searchable = options.length > 7;
  const shown = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const chosen = (v: string) => (Array.isArray(value) ? value.includes(v) : value === v);
  function change(next: boolean) {
    setOpen(next);
    if (next) { setQuery(""); setActive(Math.max(0, options.findIndex((o) => chosen(o.value)))); }
  }
  function pick(option?: Option) {
    if (!option || option.disabled) return;
    if (!many) setOpen(false);
    if (many || !chosen(option.value)) onPick(option.value);
  }
  function keys(e: KeyboardEvent) {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step && shown.length) {
      e.preventDefault();
      const next = (active + step + shown.length) % shown.length;
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" || (e.key === " " && !searchable)) { e.preventDefault(); pick(shown[active]); }
    // The panel behind also listens for Escape; this press belongs to the list.
    else if (e.key === "Escape") e.stopPropagation();
  }
  return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Trigger asChild><button type="button" id={buttonId} disabled={disabled} aria-label={label} aria-describedby={problem} className={className} onClick={(e) => e.stopPropagation()}>{children}</button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align={align} sideOffset={6} collisionPadding={12} className={cn(panel, "w-60")} onKeyDown={keys} onClick={(e) => e.stopPropagation()}
          onOpenAutoFocus={(e) => { if (!searchable) { e.preventDefault(); list.current?.focus(); } }}>
          {searchable ? <label className="flex items-center gap-2 border-b border-border px-3"><Search className="size-4 text-muted-foreground" aria-hidden="true" /><input value={query} aria-label={`Search: ${label}`} aria-controls={id} aria-activedescendant={shown[active] ? `${id}-${active}` : undefined} placeholder="Type to find" onChange={(e) => { setQuery(e.target.value); setActive(0); }} className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" /></label> : null}
          <div ref={list} id={id} role="listbox" tabIndex={-1} aria-label={label} aria-multiselectable={many || undefined} aria-activedescendant={shown[active] ? `${id}-${active}` : undefined} className="quiet-scroll max-h-72 overflow-y-auto p-1 outline-none">
            {shown.map((o, i) => (
              <div key={o.value} id={`${id}-${i}`} role="option" aria-selected={chosen(o.value)} aria-disabled={o.disabled || undefined} onMouseMove={() => setActive(i)} onClick={() => pick(o)}
                className={cn("flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm", i === active && !o.disabled && "bg-muted", o.disabled && "cursor-not-allowed text-muted-foreground")}>
                {o.icon}<span className="min-w-0 flex-1 truncate">{o.label}</span>{o.hint ? <span className="text-xs text-muted-foreground">{o.hint}</span> : null}{chosen(o.value) ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
              </div>
            ))}
            {!shown.length ? <p className="px-2.5 py-3 text-sm text-muted-foreground">Nothing matches.</p> : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function DuePicker({ value, today, onPick, children, className, disabled, align = "start" }: { value: string; today: string; onPick: (date: string) => void; children: ReactNode; className?: string; disabled?: boolean; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const choose = (date: string) => { setOpen(false); if (date !== value) onPick(date); };
  const row = "flex min-h-9 w-full items-center justify-between gap-3 rounded-lg px-2.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild><button type="button" disabled={disabled} aria-label="Due date" className={className} onClick={(e) => e.stopPropagation()}>{children}</button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align={align} sideOffset={6} collisionPadding={12} className={cn(panel, "w-60 p-1")} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}>
          {dueChoices(today).map((c) => <button key={c.date} type="button" className={row} onClick={() => choose(c.date)}><span>{c.label}</span><span className="text-xs text-muted-foreground">{c.hint}</span></button>)}
          <label className="mt-1 block border-t border-border px-2.5 py-2 text-xs text-muted-foreground">Another date
            {/* A date half typed is a valid year such as 0002, so only a plausible one is taken. */}
            <input type="date" defaultValue={value} onChange={(e) => { if (/^20\d\d-/.test(e.target.value)) onPick(e.target.value); }} className="mt-1.5 h-9 w-full rounded-lg border border-input bg-background px-2 text-sm text-foreground" />
          </label>
          {value ? <button type="button" className={cn(row, "text-muted-foreground")} onClick={() => choose("")}>Remove date</button> : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
