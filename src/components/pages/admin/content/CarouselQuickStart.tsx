"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { canAccess, type PermissionAccount } from "@/lib/admin/permissions";
import { message } from "../business/api";
import { contentApi, itemCollection, type Item } from "./api";
import { startIntent, startRequest, startTopicLimit, type StartIntent } from "./carousel-start";
import { StylePicker } from "./studio/StylePicker";
import { styleViews, type StyleView } from "./studio/picker-data";
import { marketingProjectId, touchTargets } from "./studio/types";

/**
 * One box to start a carousel: what it is about, and a style where the person may generate. It makes
 * the content item with the existing route and hands it to the item view, which opens the studio.
 * Nothing is generated, set aside or spent here; the cost is shown, and confirmed, in the studio.
 */
export default function CarouselQuickStart({ open, onOpenChange, projectId, account, ownerId, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  account: PermissionAccount;
  /** The person to own the new item, where they may assign content. */
  ownerId?: string;
  onCreated: (item: Item, start: StartIntent) => void;
}) {
  const field = useId();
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
  const chosenStyle = styles.find((style) => style.id === styleId);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className={`maple-studio flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-2xl ${touchTargets}`}>
        <DialogHeader className="border-b p-4 pr-12 text-left sm:p-5 sm:pr-12">
          <DialogTitle className="flex items-center gap-2"><Sparkles className="size-5 text-primary" aria-hidden="true" />Make a carousel</DialogTitle>
          <DialogDescription>Say what it is about. Everything else has a sensible start and can be changed afterwards.</DialogDescription>
        </DialogHeader>
        <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); void create(); }}>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="space-y-2">
            <Label htmlFor={`${field}-topic`}>What is the carousel about?</Label>
            <Textarea ref={topicField} id={`${field}-topic`} autoFocus required rows={4} maxLength={startTopicLimit} value={topic} onChange={(event) => { setTopic(event.target.value); if (error) setError(""); }}
              placeholder="A topic, or a few lines of brief. For example: five checkout fixes a small online store can ship this week." />
            <p className="text-xs leading-5 text-muted-foreground">The first line becomes the title. The more you say about who it is for and the one thing they should take away, the less is assumed. A link is kept as text; the page behind it is not read.</p>
          </div>
          {mayGenerate && styles.length > 0 && (
            <div className="rounded-lg border p-3">
              <StylePicker styles={styles} value={styleId} legend="Style" columns={4} disabled={busy} onChoose={(style) => setStyleId(style.id)} />
            </div>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            {mayGenerate
              ? "Step 1 of 2. The next screen shows what will be made and what it costs. Nothing is generated or spent until you confirm there."
              : `This makes the carousel with two starter slides for you to write on. ${role ? "Generating with AI is switched on for the Maple Studios Marketing project only for now." : "Generating with AI is not part of your role."}`}
          </p>
          </div>
          {/* The way forward is always in view, under whatever is being read or scrolled above it. */}
          <div className="space-y-2 border-t bg-card p-4 sm:px-5">
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={busy}>{busy ? "Creating…" : mayGenerate ? "Next: check the cost" : "Create carousel"}</Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
              {mayGenerate && chosenStyle && <p className="ml-auto text-xs text-muted-foreground max-sm:basis-full">Style: {chosenStyle.name}. You can change it on the next screen.</p>}
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
