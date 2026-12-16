"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Workspace } from "./useReelWorkspace";

export const field = "w-full rounded-lg border border-input/50 bg-background px-3 py-2 text-[13px] leading-5 outline-none transition-colors placeholder:text-muted-foreground/70 hover:border-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:bg-muted disabled:text-muted-foreground";
export const quiet = "inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-40";
export const outline = cn(quiet, "border bg-background shadow-xs");
export const solid = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-[13px] font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45";
export const iconOnly = "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4";

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="grid gap-1.5 text-[13px] font-medium"><span className="flex items-baseline justify-between gap-2"><span>{label}</span>{hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}</span>{children}</label>;
}
/** A small set of choices where one is on. Arrow keys work because these are radio buttons. */
export function Choice<T extends string>({ label, value, options, onChange, disabled, className }: { label: string; value: T; options: { id: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; disabled?: boolean; className?: string }) {
  const name = useRef("c" + Math.random().toString(36).slice(2));
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-1 rounded-lg bg-muted p-1", className)}>
      {options.map((o) => (
        <label key={o.id} title={o.title} className={cn("relative flex-1 cursor-pointer rounded-md px-2.5 py-1.5 text-center text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50", value === o.id && "bg-background text-foreground shadow-xs", disabled && "cursor-default opacity-50")}>
          <input type="radio" className="sr-only" name={name.current} checked={value === o.id} disabled={disabled} onChange={() => onChange(o.id)} />{o.label}
        </label>
      ))}
    </div>
  );
}
/** A private file shown from memory. It is fetched once for as long as it is on screen. */
export function useFile(w: Pick<Workspace, "loadFile">, asset?: { id: string; mime: string; size: number }) {
  const [url, setUrl] = useState(""), { loadFile } = w, id = asset?.id, mime = asset?.mime, size = asset?.size;
  useEffect(() => {
    setUrl("");
    if (!id || !mime || !size) return;
    let made = "", gone = false;
    void loadFile({ id, mime, size }).then((blob) => { if (!gone) { made = URL.createObjectURL(blob); setUrl(made); } }).catch(() => {});
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [loadFile, id, mime, size]);
  return url;
}
export function Thumb({ w, asset, n, className }: { w: Workspace; asset?: { id: string; mime: string; size: number }; n: number; className?: string }) {
  const url = useFile(w, asset);
  return (
    <span className={cn("relative block aspect-[9/16] shrink-0 overflow-hidden rounded-md border bg-muted", className)} style={url ? undefined : { background: w.look.background }}>
      {url ? <Image unoptimized fill src={url} alt="" className="size-full object-cover" draggable={false} /> : <span aria-hidden="true" className="absolute inset-0 grid place-items-center text-lg font-bold opacity-30" style={{ color: w.look.foreground }}>{n}</span>}
    </span>
  );
}
/** A question that has to be answered before anything happens. Focus moves in, stays in, and goes back. */
export function Ask({ title, children, yes, no = "Not now", onYes, onNo, busy }: { title: string; children: ReactNode; yes: string; no?: string; onYes: () => void; onNo: () => void; busy?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-black/25 p-4" onKeyDown={(e) => {
      if (e.key === "Escape") { e.stopPropagation(); onNo(); }
      if (e.key !== "Tab") return;
      const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input,select,textarea") ?? [])], first = all[0], last = all.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className="max-h-full w-full max-w-md space-y-4 overflow-auto rounded-2xl border bg-background p-6 shadow-xl">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <div className="space-y-3 text-[13px] leading-5 text-muted-foreground">{children}</div>
        <div className="flex justify-end gap-2 pt-1"><button type="button" className={outline} onClick={onNo}>{no}</button><button type="button" data-first className={solid} disabled={busy} onClick={onYes}>{yes}</button></div>
      </div>
    </div>
  );
}
