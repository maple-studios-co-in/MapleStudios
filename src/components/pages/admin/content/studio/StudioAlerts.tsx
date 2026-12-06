"use client";

import { Button } from "@/components/ui/button";
import type { StudioController } from "./useCarouselStudio";

/** The studio's messages. Shown in the workspace and repeated inside its dialogs, which cover the workspace. */
export function StudioAlerts({ s }: { s: StudioController }) {
  const { error, notice, otherDirty, conflict, pending, busy, locked } = s;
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
