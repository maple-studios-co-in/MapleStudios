"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ExternalLink, GripVertical, Plus, X } from "lucide-react";
import type { Career } from "@/lib/admin/cms/types";
import { isRoleSlug, questionsFault, type RoleQuestion } from "@/lib/careers";
import { cn } from "@/lib/utils";
import { Picker } from "../tasks/Picker";
import { Property } from "../tasks/fields";
import { slugify } from "../cms/ui";
import RoleQuestions, { tidyQuestions } from "./RoleQuestions";
import SidePanel, { quiet, solid } from "./SidePanel";

export type RoleDraft = Pick<Career, "role" | "slug" | "department" | "location" | "type" | "applyEmail" | "description" | "requirements" | "published"> & { responsibilities: string[]; benefits: string[]; qualification: string; questions: RoleQuestion[] };
const types: Career["type"][] = ["Full-time", "Part-time", "Contract", "Internship", "Freelance"];
export const draftOf = (r?: Career): RoleDraft => ({ role: r?.role ?? "", slug: r?.slug ?? "", department: r?.department ?? "", location: r?.location ?? "", type: r?.type ?? "Full-time", applyEmail: r?.applyEmail ?? "", description: r?.description ?? "", responsibilities: r?.responsibilities ?? [], requirements: r?.requirements ?? [], benefits: r?.benefits ?? [], qualification: r?.qualification ?? "", questions: tidyQuestions(r?.questions ?? []), published: r?.published ?? false });
const bare = "w-full rounded-lg bg-transparent px-2 outline-none transition-colors placeholder:text-[#9b9096] hover:bg-[#f6f3f4] focus:bg-white focus:ring-2 focus:ring-ring read-only:hover:bg-transparent";

/**
 * A role is written as the page a visitor reads. Nothing changes on the website until it is saved, because an open role
 * is live; opening or closing it is its own, separate step.
 */
export default function RolePanel({ item, can, save, remove, onClose }: {
  item?: Career; can: { edit: boolean; publish: boolean; remove: boolean }; save: (patch: Partial<RoleDraft>) => Promise<void>; remove?: () => Promise<void>; onClose: () => void;
}) {
  const [start, setStart] = useState(() => draftOf(item)), [draft, setDraft] = useState(start);
  const [ownSlug, setOwnSlug] = useState(!!item), [busy, setBusy] = useState(false), [error, setError] = useState(""), [asking, setAsking] = useState<"leave" | "delete">();
  const set = (patch: Partial<RoleDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const tidy = (d: RoleDraft): RoleDraft => ({ ...d, role: d.role.trim(), slug: d.slug.trim(), description: d.description.trim(), qualification: d.qualification.trim(), responsibilities: d.responsibilities.map((s) => s.trim()).filter(Boolean), requirements: d.requirements.map((s) => s.trim()).filter(Boolean), benefits: d.benefits.map((s) => s.trim()).filter(Boolean), questions: tidyQuestions(d.questions) });
  const changes = Object.fromEntries(Object.entries(tidy(draft)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(start[k as keyof RoleDraft]))) as Partial<RoleDraft>;
  const dirty = Object.keys(changes).length > 0;
  const close = () => (dirty && can.edit ? setAsking("leave") : onClose());

  async function run(patch: Partial<RoleDraft>) {
    const next = { ...tidy(draft), ...patch };
    if (!next.role) return setError("Give the role a title.");
    if (!isRoleSlug(next.slug)) return setError("The page address needs lowercase words joined by hyphens, such as ui-ux-designer.");
    if (next.published && !next.description) return setError("Describe the role before opening it.");
    const fault = questionsFault(next.questions);
    if (fault) return setError(fault);
    setBusy(true);
    setError("");
    try {
      await save(item ? { ...changes, ...patch } : next);
      setStart(next);
      setDraft(next);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); } finally { setBusy(false); }
  }
  return (
    <SidePanel label={item ? `Role: ${item.role}` : "New role"} onClose={close}
      top={<><span className={cn("size-2 rounded-full", start.published ? "bg-[#2d8058]" : "bg-[#b9afb5]")} aria-hidden="true" />{item ? (start.published ? "Open on the website" : "Closed, not on the website") : "New role"}{item && start.published ? <a href={`/careers/${start.slug}`} target="_blank" className="inline-flex items-center gap-1 text-accent-foreground underline-offset-4 hover:underline">View page<ExternalLink className="size-3.5" aria-hidden="true" /></a> : null}</>}
      foot={asking ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm"><p className="mr-auto">{asking === "leave" ? "Leave without saving your changes?" : "Delete this role? People who applied stay in Applicants."}</p><button type="button" className={quiet} onClick={() => setAsking(undefined)}>{asking === "leave" ? "Keep editing" : "Keep role"}</button><button type="button" disabled={busy} className="min-h-9 rounded-lg bg-destructive px-3 text-sm font-medium text-white disabled:opacity-50" onClick={() => { if (asking === "leave") return onClose(); setBusy(true); remove?.().catch((e) => { setError(e instanceof Error ? e.message : "Could not delete."); setAsking(undefined); setBusy(false); }); }}>{asking === "leave" ? "Leave" : "Delete role"}</button></div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {error ? <p role="alert" className="w-full text-sm text-destructive">{error}</p> : null}
          {item && remove && can.remove ? <button type="button" disabled={busy} className={cn(quiet, "text-muted-foreground")} onClick={() => setAsking("delete")}>Delete</button> : null}
          <span className="mr-auto" />
          {can.publish && item && start.published ? <button type="button" disabled={busy} className={quiet} onClick={() => void run({ published: false })}>Close role</button> : null}
          {can.edit ? <button type="button" disabled={busy || (!dirty && !!item)} className={start.published ? solid : quiet} onClick={() => void run({})}>{busy ? "Saving…" : item ? (start.published ? "Save to website" : "Save") : "Save as draft"}</button> : null}
          {can.publish && !start.published ? <button type="button" disabled={busy} className={solid} onClick={() => void run({ published: true })}>Open on website</button> : null}
        </div>
      )}>
      <fieldset disabled={busy || !can.edit} className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-8 sm:px-5">
        <legend className="sr-only">Role details</legend>
        <textarea rows={1} value={draft.role} maxLength={200} aria-label="Role title" placeholder="Role title" onChange={(e) => { const role = e.target.value.replace(/\n/g, " "); set({ role, ...(ownSlug ? {} : { slug: slugify(role) }) }); }} className={cn(bare, "-mx-2 mt-2 field-sizing-content w-[calc(100%+16px)] resize-none py-1.5 text-[24px] font-semibold leading-[1.25] tracking-[-0.018em]")} />
        <label className="mt-1 flex items-center text-sm text-muted-foreground"><span className="shrink-0">maplestudios.ai/careers/</span><input value={draft.slug} maxLength={120} aria-label="Page address" placeholder="page-address" onChange={(e) => { setOwnSlug(true); set({ slug: e.target.value.toLowerCase().replace(/\s+/g, "-") }); }} className={cn(bare, "min-h-8 px-1 text-foreground")} /></label>
        {item && start.published && changes.slug !== undefined ? <p className="mt-1 text-sm text-[#8f5a0c]">Links you have already shared will stop working.</p> : null}
        <dl className="mt-5 space-y-0.5">
          <Property label="Type"><Picker label={`Type: ${draft.type}`} value={draft.type} options={types.map((t) => ({ value: t, label: t }))} onPick={(v) => set({ type: v as Career["type"] })} className="inline-flex min-h-9 items-center rounded-lg px-2 text-sm outline-none hover:bg-[#f0ecee] focus-visible:ring-2 focus-visible:ring-ring">{draft.type}</Picker></Property>
          <Property label="Location"><input value={draft.location} maxLength={200} aria-label="Location" placeholder="City, and whether it is on-site or remote" onChange={(e) => set({ location: e.target.value })} className={cn(bare, "min-h-9 text-sm")} /></Property>
          <Property label="Team"><input value={draft.department} maxLength={120} aria-label="Team" placeholder="Design" onChange={(e) => set({ department: e.target.value })} className={cn(bare, "min-h-9 text-sm")} /></Property>
          <Property label="Qualification"><input value={draft.qualification} maxLength={200} aria-label="Qualification" placeholder="Bachelor's degree (optional)" onChange={(e) => set({ qualification: e.target.value })} className={cn(bare, "min-h-9 text-sm")} /></Property>
          <Property label="Questions to"><input type="email" value={draft.applyEmail} maxLength={200} aria-label="Email for questions" placeholder="An email shown to visitors (optional)" onChange={(e) => set({ applyEmail: e.target.value })} className={cn(bare, "min-h-9 text-sm")} /></Property>
        </dl>
        <section className="mt-7"><h3 className="text-sm font-semibold">The role</h3><p className="mt-0.5 text-sm text-muted-foreground">The first paragraph is also shown on the careers page.</p>
          <textarea value={draft.description} rows={4} maxLength={6000} aria-label="Description" placeholder="What this person will do, for whom, and the working hours" onChange={(e) => set({ description: e.target.value })} className={cn(bare, "-mx-2 mt-2 field-sizing-content min-h-24 w-[calc(100%+16px)] resize-none py-2 text-[15px] leading-7")} /></section>
        <Lines title="What they will do" items={draft.responsibilities} onChange={(responsibilities) => set({ responsibilities })} />
        <Lines title="What we are looking for" items={draft.requirements} onChange={(requirements) => set({ requirements })} />
        <Lines title="What they will get" items={draft.benefits} onChange={(benefits) => set({ benefits })} />
        <RoleQuestions items={draft.questions} onChange={(questions) => set({ questions })} />
      </fieldset>
    </SidePanel>
  );
}

/** A list you type like a list: Enter starts the next line, Backspace in an empty one removes it, and pasted lines become items. */
function Lines({ title, items, onChange }: { title: string; items: string[]; onChange: (items: string[]) => void }) {
  const list = useRef<HTMLUListElement>(null), [held, setHeld] = useState<number>();
  const focus = (i: number) => requestAnimationFrame(() => { const el = list.current?.querySelectorAll("textarea")[i]; el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); });
  const put = (i: number, words: string) => {
    const parts = words.split(/\n+/).map((w) => w.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""));
    onChange([...items.slice(0, i), ...parts, ...items.slice(i + 1)]);
    if (parts.length > 1) focus(i + parts.length - 1);
  };
  const keys = (e: KeyboardEvent, i: number) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); onChange([...items.slice(0, i + 1), "", ...items.slice(i + 1)]); focus(i + 1); }
    if (e.key === "Backspace" && !items[i]) { e.preventDefault(); onChange(items.filter((_, n) => n !== i)); focus(Math.max(0, i - 1)); }
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); move(i, i + (e.key === "ArrowUp" ? -1 : 1)); }
  };
  const move = (from: number, to: number) => { if (to < 0 || to >= items.length || from === to) return; const next = [...items]; next.splice(to, 0, ...next.splice(from, 1)); onChange(next); focus(to); };
  return (
    <section className="mt-7"><h3 className="text-sm font-semibold">{title}</h3>
      <ul ref={list} className="mt-2 space-y-0.5">
        {items.map((item, i) => (
          <li key={i} onDragOver={(e) => { if (held !== undefined) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (held !== undefined) move(held, i); setHeld(undefined); }} className={cn("group flex items-start gap-1", held === i && "opacity-40")}>
            <span draggable onDragStart={() => setHeld(i)} onDragEnd={() => setHeld(undefined)} title="Drag to reorder, or Alt and an arrow key" className="-ml-1 flex size-8 shrink-0 cursor-grab items-center justify-center text-[#b9afb5] group-hover:text-muted-foreground"><GripVertical className="size-4" aria-hidden="true" /></span>
            <textarea rows={1} value={item} maxLength={400} aria-label={`${title}, item ${i + 1}`} onChange={(e) => put(i, e.target.value)} onKeyDown={(e) => keys(e, i)} className={cn(bare, "field-sizing-content resize-none py-1 text-[15px] leading-6")} />
            <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => onChange(items.filter((_, n) => n !== i))} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground opacity-0 outline-none hover:bg-muted focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100 max-sm:opacity-100"><X className="size-4" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => { onChange([...items, ""]); focus(items.length); }} className="mt-1 flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground outline-none hover:bg-[#f6f3f4] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden="true" />Add a line</button>
    </section>
  );
}
