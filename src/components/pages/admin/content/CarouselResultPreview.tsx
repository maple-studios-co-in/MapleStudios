import { useId, type ReactNode } from "react";

/** Controlled by one selected job ID so history never mounts several full decks. */
export function CarouselResultPreview({
  open,
  onToggle,
  label,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-center gap-1.5 rounded-sm text-left text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {/* A chevron, so the row reads as something that opens. */}
        <svg viewBox="0 0 12 12" aria-hidden="true" className={`size-3 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span>{open ? "Hide" : "Preview"} {label}</span>
      </button>
      <div id={panelId}>
        {open && <div className="mt-3 space-y-3">{children}</div>}
      </div>
    </div>
  );
}
