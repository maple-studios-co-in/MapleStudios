"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { canAccess, type PermissionAccount } from "@/lib/admin/permissions";
import { message } from "../business/api";
import { contentApi, itemCollection, type Item } from "./api";
import { startIntent, startRequest, startTopicLimit, type StartIntent } from "./carousel-start";
import { surface, useEditorTheme } from "./studio/editor-theme";
import { StylePicker } from "./studio/StylePicker";
import { styleViews, type StyleView } from "./studio/picker-data";
import { marketingProjectId, touchTargets } from "./studio/types";

/**
 * One box to start a carousel: what it is about, and a style where the person may generate. It makes
 * the content item with the existing route and hands it to the item view, which opens the studio.
 * Nothing is generated, set aside or spent here; the cost is shown, and confirmed, in the studio.
 */
export default function CarouselQuickStart({ open, onOpenChange, projectId, account, ownerId, onCreated, onOther }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  account: PermissionAccount;
  /** The person to own the new item, where they may assign content. */
  ownerId?: string;
  onCreated: (item: Item, start: StartIntent) => void;
  /** Leaves this box for the form that makes any other kind of content. */
  onOther?: () => void;
}) {
  const field = useId();
  const theme = useEditorTheme();
  const [topic, setTopic] = useState("");
  const [styles, setStyles] = useState<StyleView[]>([]);
  const [styleId, setStyleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const topicField = useRef<HTMLTextAreaElement>(null);
  // What this person can expect after the item is made. The studio decides for certain once it opens;
  // this only chooses the words and whether a style is asked for, so no control is shown that cannot be used.
  const role = canAccess(account, "generation", "run");
  const mayGenerate = role && projectId === marketingProjectId;
  const seesCosts = canAccess(account, "generation", "costs");
  useEffect(() => {
    if (!open || !mayGenerate) return;
    let live = true;
    void Promise.all([
      contentApi<{ styles: unknown[] }>(`/studio/styles?projectId=${projectId}`),
      contentApi<{ defaults: { styleId?: string } }>(`/projects/${projectId}/creative-defaults`),
    ]).then(([list, saved]) => {
      if (!live) return;
      const active = styleViews(list.styles);
      setStyles(active);
      setStyleId((chosen) => chosen || (active.some((style) => style.id === saved.defaults.styleId) ? saved.defaults.styleId! : active[0]?.id ?? ""));
    }).catch(() => { /* without styles the project's usual style is used and can be changed in the studio */ });
    return () => { live = false; };
  }, [open, mayGenerate, projectId]);
  // A box that is opened again starts without the last attempt's error.
  useEffect(() => { if (open) setError(""); }, [open]);
  async function create() {
    if (busy) return;
    // The button is never greyed out for an empty box: it says what is missing and puts the cursor there.
    if (!topic.trim()) { setError("Type what the carousel is about first. One line is enough."); topicField.current?.focus(); return; }
    setBusy(true);
    setError("");
    try {
      const { item } = await contentApi<{ item: Item }>(itemCollection(projectId), "POST", startRequest(topic, { ownerId }));
      setTopic("");
      onCreated(item, startIntent(mayGenerate, styleId));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const submitLabel = busy ? "Creating…" : mayGenerate ? (seesCosts ? "Check cost" : "Continue") : "Create carousel";
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent style={surface(theme)} className={`maple-studio flex max-h-[94dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-2xl ${touchTargets}`}>
        <DialogHeader className="px-5 pt-5 pr-12 text-left sm:px-7 sm:pt-6">
          <DialogTitle className="flex items-center gap-2 text-xl tracking-tight">
            <Layers className="size-5 text-primary" aria-hidden="true" />New carousel
          </DialogTitle>
          <DialogDescription>Portrait · 1080 × 1350 px{mayGenerate ? " · Step 1 of 2" : ""}</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(event) => { event.preventDefault(); void create(); }}>
          <div className="min-h-0 space-y-5 overflow-y-auto p-5 sm:px-7">
            <div className="space-y-2">
              <Label htmlFor={`${field}-topic`}>What’s your topic?</Label>
              <Textarea ref={topicField} id={`${field}-topic`} autoFocus required rows={3} maxLength={startTopicLimit}
                value={topic} onChange={(event) => { setTopic(event.target.value); if (error) setError(""); }}
                aria-invalid={!!error} aria-describedby={`${field}-topic-help`}
                className="max-h-40 min-h-24 resize-none rounded-xl p-3 text-base md:text-base"
                placeholder="A weekend in the hills. A slow travel guide for first-time hikers." />
              <p id={`${field}-topic-help`} className="text-xs leading-5 text-muted-foreground">The first line becomes the title. Paste key details here, since links aren’t opened.</p>
            </div>
            {mayGenerate && styles.length > 0 && <StylePicker styles={styles} value={styleId} legend="Choose a look" columns={4} disabled={busy} onChoose={(style) => setStyleId(style.id)} />}
          </div>
          <div className="space-y-2 border-t px-5 py-4 sm:px-7">
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs leading-5 text-muted-foreground">
                {mayGenerate && <p>{seesCosts ? "Next, review the cost. You’ll confirm before spending." : "Next, check what will be made. Nothing is generated until you confirm."}</p>}
                {onOther && <button type="button" disabled={busy} onClick={onOther} className="rounded text-[var(--studio-select)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">Create another format</button>}
              </div>
              <Button type="submit" disabled={busy} className="ml-auto max-sm:w-full">{submitLabel}<ArrowRight aria-hidden="true" /></Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
