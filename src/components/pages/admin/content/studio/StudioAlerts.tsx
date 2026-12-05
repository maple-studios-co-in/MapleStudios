"use client";

import { Button } from "@/components/ui/button";
import type { StudioController } from "./useCarouselStudio";

/** The studio's messages. Shown in the workspace and repeated inside its dialogs, which cover the workspace. */
export function StudioAlerts({ s }: { s: StudioController }) {
  const { error, notice, otherDirty, conflict, pending, busy } = s;
  if (!error && !notice && !otherDirty && !conflict && !pending) return null;
  return (
    <div className="space-y-2">
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">{notice}</p>}
      {otherDirty && <p className="text-xs text-muted-foreground">Save edits in the other sections before saving, generating or attaching slides.</p>}
      {conflict && <p className="text-sm text-muted-foreground">Local edits are preserved. Copy any changes you need, then reload the latest deck.</p>}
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
