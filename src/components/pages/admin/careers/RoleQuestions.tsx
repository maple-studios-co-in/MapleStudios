"use client";

import { ArrowUp, Plus, X } from "lucide-react";
import { MAX_QUESTIONS, questionKinds, type RoleQuestion } from "@/lib/careers";
import { cn } from "@/lib/utils";
import { Picker } from "../tasks/Picker";

const bare = "w-full rounded-lg bg-transparent px-2 outline-none transition-colors placeholder:text-[#9b9096] hover:bg-[#f6f3f4] focus:bg-white focus:ring-2 focus:ring-ring";
const small = "flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30";
/** As saved: no stray spaces, no empty questions, and no choices on a question that has none. */
export const tidyQuestions = (list: RoleQuestion[]): RoleQuestion[] =>
  list.filter((q) => q.label.trim()).map(({ options, group, ...q }) => ({
    ...q, label: q.label.trim(), ...(group?.trim() ? { group: group.trim() } : {}),
    ...(q.kind === "choice" ? { options: (options ?? []).map((o) => o.trim()).filter(Boolean) } : {}),
  }));

/** What this role's form asks. Every form already asks for name, email, phone, resume and consent. */
export default function RoleQuestions({ items, onChange }: { items: RoleQuestion[]; onChange: (items: RoleQuestion[]) => void }) {
  const put = (i: number, patch: Partial<RoleQuestion>) => onChange(items.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  const up = (i: number) => onChange([...items.slice(0, i - 1), items[i], items[i - 1], ...items.slice(i + 1)]);
  return (
    <section className="mt-7"><h3 className="text-sm font-semibold">Questions on the form</h3>
      <p className="mt-0.5 text-sm text-muted-foreground">{items.length ? "Asked besides name, email, phone and resume. Changing one does not change answers already sent." : "The form asks for name, email, phone, portfolio link, resume and a message. Add questions to ask your own instead of the link and message."}</p>
      <ol className="mt-2 divide-y divide-[#f0ebee]">
        {items.map((q, i) => (
          <li key={q.id} className="py-2">
            <div className="flex items-start gap-1">
              <textarea rows={1} value={q.label} maxLength={300} aria-label={`Question ${i + 1}`} placeholder="Your question" onChange={(e) => put(i, { label: e.target.value.replace(/\n/g, " ") })} className={cn(bare, "-ml-2 field-sizing-content resize-none py-1 text-[15px] leading-6")} />
              <button type="button" disabled={!i} aria-label={`Move question ${i + 1} up`} title="Move up" onClick={() => up(i)} className={small}><ArrowUp className="size-4" aria-hidden="true" /></button>
              <button type="button" aria-label={`Remove question ${i + 1}`} title="Remove" onClick={() => onChange(items.filter((_, n) => n !== i))} className={small}><X className="size-4" aria-hidden="true" /></button>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <Picker label={`Answer to question ${i + 1}`} value={q.kind} options={questionKinds} onPick={(v) => put(i, { kind: v as RoleQuestion["kind"] })} className="-ml-2 inline-flex min-h-8 items-center rounded-lg px-2 outline-none hover:bg-[#f0ecee] focus-visible:ring-2 focus-visible:ring-ring">{questionKinds.find((k) => k.value === q.kind)?.label}</Picker>
              <label className="flex min-h-8 cursor-pointer items-center gap-1.5"><input type="checkbox" checked={!!q.required} onChange={(e) => put(i, { required: e.target.checked })} className="accent-[#9f334d]" />Required</label>
              <input value={q.group ?? ""} maxLength={60} aria-label={`Heading above question ${i + 1}`} placeholder="Heading (optional)" onChange={(e) => put(i, { group: e.target.value })} className={cn(bare, "min-h-8 w-44")} />
            </div>
            {q.kind === "choice" ? <textarea rows={2} value={(q.options ?? []).join("\n")} aria-label={`Choices for question ${i + 1}`} placeholder="One choice on each line" onChange={(e) => put(i, { options: e.target.value.split("\n") })} className={cn(bare, "-ml-2 mt-1 field-sizing-content resize-none bg-[#f9f7f8] py-1.5 text-sm leading-6")} /> : null}
          </li>
        ))}
      </ol>
      {items.length < MAX_QUESTIONS ? <button type="button" onClick={() => onChange([...items, { id: `q-${crypto.randomUUID().slice(0, 8)}`, label: "", kind: "short", group: items.at(-1)?.group }])} className="mt-1 flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground outline-none hover:bg-[#f6f3f4] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden="true" />Add a question</button> : null}
    </section>
  );
}
