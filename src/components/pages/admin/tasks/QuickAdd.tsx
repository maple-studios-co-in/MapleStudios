"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { message } from "../business/api";

/** Type a title, press Enter, type the next. Everything else can be set on the task afterwards. */
export default function QuickAdd({ onAdd, label = "Add a task", className, openAtStart }: { onAdd: (title: string) => Promise<unknown>; label?: string; className?: string; openAtStart?: boolean }) {
  const [open, setOpen] = useState(!!openAtStart), [title, setTitle] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const box = useRef<HTMLInputElement>(null);
  async function add() {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError("");
    try { await onAdd(title.trim()); setTitle(""); } catch (e) { setError(message(e)); } finally { setBusy(false); requestAnimationFrame(() => box.current?.focus()); }
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={cn("flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-[#ebe6e9] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", className)}><Plus className="size-4" aria-hidden="true" />{label}</button>;
  return (
    <div className={className}>
      <input ref={box} autoFocus value={title} maxLength={200} aria-label={label} aria-busy={busy} readOnly={busy} placeholder="What needs doing?" onChange={(e) => setTitle(e.target.value)} onBlur={() => { if (!title.trim() && !busy) setOpen(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } if (e.key === "Escape") { e.stopPropagation(); setTitle(""); setOpen(false); } }}
        className="h-11 w-full rounded-xl border border-ring bg-white px-3 text-sm shadow-[0_1px_2px_rgba(60,30,42,0.08)] outline-none ring-2 ring-ring/20 placeholder:text-muted-foreground" />
      {error ? <p role="alert" className="mt-1.5 px-1 text-xs text-destructive">{error}</p> : <p className="mt-1.5 px-1 text-xs text-muted-foreground">Enter to add, Esc to close</p>}
    </div>
  );
}
