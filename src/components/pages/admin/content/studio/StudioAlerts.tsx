"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StudioController } from "./useCarouselStudio";

/**
 * The studio's messages. Shown in the workspace and repeated inside its dialogs, which cover the workspace.
 * In the workspace the passing notice ("Carousel saved") is shown apart from the rest, floating over the
 * canvas with a way to close it: in the flow it changed the canvas's height, so every slide was drawn
 * at a new size on save and again on the next edit.
 */
export function StudioAlerts({ s, show = "all" }: { s: StudioController; show?: "all" | "notice" | "others" }) {
  const { error, otherDirty, conflict, pending, busy, locked } = s;
  const notice = show === "others" ? "" : s.notice;
  if (show === "notice") {
    return notice ? (
      <div role="status" className="flex items-start gap-2 rounded-xl border bg-popover p-2.5 pl-3 text-sm text-popover-foreground shadow-lg">
        <p className="min-w-0 flex-1 leading-5">{notice}</p>
        <button type="button" aria-label="Close this message" onClick={() => s.setNotice("")} className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-offset-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-[var(--studio-select,var(--ring))] max-sm:size-10"><X className="size-4" aria-hidden="true" /></button>
      </div>
    ) : null;
  }
  if (!error && !notice && !otherDirty && !conflict && !pending && !locked) return null;
  return (
    <div className="space-y-2">
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">{notice}</p>}
      {otherDirty && <p className="text-xs text-muted-foreground">Save edits in the other sections before saving, generating or attaching slides.</p>}
      {locked && <p role="status" className="text-xs text-muted-foreground">This item is busy with another action or needs reloading, so the carousel cannot be changed, saved, exported or attached until that is resolved.</p>}
      {conflict && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">Local edits are preserved. Copy any changes you need, then reload the latest deck.</p>
          {/* Offered here as well as in the toolbar, because a dialog covers the toolbar. */}
          <Button size="sm" variant="outline" disabled={!!busy || !!pending} onClick={() => { s.setDialog(null); s.reload(); }}>Reload the saved deck</Button>
        </div>
      )}
      {pending && (
        <div className="space-y-3 rounded-lg border p-3">
          <p className="text-sm">{busy === "generation" ? "Submitting your request…" : "The request could not be confirmed. Check jobs or retry the same request; its request ID is retained to prevent a duplicate job."}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void s.loadJobs()}>Check jobs</Button>
            <Button size="sm" disabled={!!busy} onClick={() => void s.queue()}>Retry same request</Button>
          </div>
        </div>
      )}
    </div>
  );
}
