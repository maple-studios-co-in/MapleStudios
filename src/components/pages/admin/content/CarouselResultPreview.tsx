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
        className="rounded-sm text-left text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {open ? "Hide" : "Preview"} {label}
      </button>
      <div id={panelId}>
        {open && <div className="mt-3 space-y-3">{children}</div>}
      </div>
    </div>
  );
}
