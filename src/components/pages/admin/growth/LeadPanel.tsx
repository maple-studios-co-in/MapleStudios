"use client";

import { useRef, useState, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const solid = "inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none transition-[background-color,transform] hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-45 sm:min-h-9";
export const quiet = "inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-accent-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 sm:min-h-9";
/** The sections below a lead's details are shared with other screens. Here they take this panel's plainer, more legible type. */
export const plain = cn(
  "[&_.font-sans-luxury]:font-[inherit]! [&_.uppercase]:text-[13px]! [&_.uppercase]:font-medium! [&_.uppercase]:normal-case! [&_.uppercase]:tracking-normal!",
  "[&_label>.uppercase]:text-foreground! [&_label>.italic]:text-xs! [&_label>.italic]:not-italic! [&_label>.italic]:text-muted-foreground!",
  "[&_:is(input,select,textarea):not([type=checkbox])]:min-h-10 [&_:is(input,select,textarea):not([type=checkbox])]:rounded-lg [&_:is(input,select,textarea):not([type=checkbox])]:border-input [&_:is(input,select,textarea):not([type=checkbox])]:bg-background [&_:is(input,select,textarea):not([type=checkbox])]:text-base [&_:is(input,select,textarea):not([type=checkbox])]:sm:text-sm",
  "[&_:is(input,select,textarea):focus-visible]:border-ring [&_:is(input,select,textarea):focus-visible]:ring-2 [&_:is(input,select,textarea):focus-visible]:ring-ring/25 [&_:is(input,select,textarea)::placeholder]:text-muted-foreground [&_button.rounded-full]:min-h-9 [&_button.rounded-full]:rounded-lg",
);

/**
 * A lead, over the list. Focus moves in, Tab stays in, Escape closes, and focus goes back to the lead's own line. Words
 * that have not been saved are never dropped without asking.
 */
export default function LeadPanel({ leadId, title, sub, foot, said, unsaved, first, onEscape, onClose, children }: {
  leadId: string; title: ReactNode; sub?: ReactNode; foot?: ReactNode; said?: string; unsaved: boolean; first?: string;
  /** Something smaller is open and takes the first Escape. */
  onEscape?: () => boolean; onClose: () => void; children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLElement>(null), written = useRef(new Set<HTMLTextAreaElement>());
  // Notes, call summaries and proposals save on their own. One that still holds typed words has not been. The details form answers for itself.
  const loose = () => [...written.current].some((t) => t.isConnected && !t.form && !t.disabled && t.value.trim());
  const close = () => { if (unsaved || loose()) setAsking(true); else onClose(); };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#2b2327]/35" />
        <Dialog.Content aria-describedby={undefined} tabIndex={-1}
          onOpenAutoFocus={(e) => { e.preventDefault(); opener.current = document.activeElement as HTMLElement; ((first && document.getElementById(first)) || (e.currentTarget as HTMLElement)).focus(); }}
          onCloseAutoFocus={(e) => { e.preventDefault(); (document.querySelector<HTMLElement>(`[data-lead="${leadId}"]`) ?? (opener.current?.isConnected && opener.current !== document.body ? opener.current : document.getElementById("leads-title")))?.focus(); }}
          onEscapeKeyDown={(e) => { if (asking) { e.preventDefault(); setAsking(false); } else if (onEscape?.()) e.preventDefault(); }}
          className="maple-workspace maple-studio task-panel fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[min(620px,calc(100vw-24px))] sm:rounded-2xl sm:shadow-[0_24px_64px_-16px_rgba(60,30,42,0.45)]">
          <header className="flex shrink-0 items-start gap-3 px-4 pb-3 pt-4 sm:px-6">
            <div className="min-w-0 flex-1"><Dialog.Title className="break-words text-xl font-semibold leading-tight tracking-[-0.01em]">{title}</Dialog.Title>{sub ? <p className="mt-1 text-sm text-muted-foreground">{sub}</p> : null}</div>
            <Dialog.Close className="-mr-1 -mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-[#f0ecee] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" aria-label="Close" title="Close (Esc)"><X className="size-[18px]" aria-hidden="true" /></Dialog.Close>
          </header>
          <div onInput={(e) => { if (e.target instanceof HTMLTextAreaElement) written.current.add(e.target); }} className={cn("quiet-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 sm:px-6", plain)}>{children}</div>
          <p role="status" className="sr-only">{said}</p>
          <footer className="shrink-0 border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
            {asking ? <Ask text="Leave without saving? What you typed will be lost." yes="Leave" onYes={onClose} no="Keep editing" onNo={() => setAsking(false)} /> : <div className="flex flex-wrap items-center gap-1.5">{foot}</div>}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A question in place of the buttons. The safe answer has the focus. */
export function Ask({ text, yes, no, onYes, onNo }: { text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return <div role="alertdialog" aria-label={text} className="flex flex-wrap items-center justify-end gap-2"><p className="min-w-0 flex-1 text-sm leading-6 max-sm:basis-full">{text}</p><button type="button" autoFocus className={quiet} onClick={onNo}>{no}</button><button type="button" className={cn(solid, "bg-destructive hover:bg-[#a02323]")} onClick={onYes}>{yes}</button></div>;
}
