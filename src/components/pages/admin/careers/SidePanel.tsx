"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const iconButton = "inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-[#f0ecee] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
export const solid = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none transition-[background-color,transform] hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-50";
export const quiet = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-accent-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** Opens beside the list it came from, which stays usable. The same frame as a task. */
export default function SidePanel({ label, top, children, foot, onClose, className }: { label: string; top: ReactNode; children: ReactNode; foot?: ReactNode; onClose: () => void; className?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return (
    <div ref={panel} role="dialog" aria-label={label} tabIndex={-1} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
      className={cn("task-panel fixed inset-0 z-40 flex flex-col bg-background outline-none sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[min(600px,calc(100vw-24px))] sm:rounded-2xl sm:border sm:border-border sm:shadow-[0_24px_64px_-16px_rgba(60,30,42,0.35)]", className)}>
      <header className="flex shrink-0 items-center gap-1 px-4 pt-3 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">{top}</div>
        <button type="button" className={iconButton} aria-label="Close" title="Close (Esc)" onClick={onClose}><X className="size-[18px]" aria-hidden="true" /></button>
      </header>
      {children}
      {foot ? <div className="shrink-0 border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">{foot}</div> : null}
    </div>
  );
}
