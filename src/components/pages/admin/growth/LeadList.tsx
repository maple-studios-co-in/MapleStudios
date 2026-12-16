"use client";

import { cn } from "@/lib/utils";
import { cap, fmtIst, fullName, growthTone, istDateKey, todayIst } from "./shared";
import { OfferTags } from "./OfferPicker";
import type { Lead } from "./types";

const tones = { live: "bg-[#e6f1e8] text-[#25603f]", draft: "bg-[#f1edef] text-[#5c5358]", accent: "bg-accent text-accent-foreground", archived: "bg-muted text-muted-foreground", neutral: "bg-[#edf0f7] text-[#3d4b73]" };
const Tag = ({ stage }: { stage: string }) => <span className={cn("inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium", tones[growthTone(stage)])}>{cap(stage)}</span>;
const closed = (l: Lead) => ["won", "lost", "unsubscribed"].includes(l.stage);

function When({ lead }: { lead: Lead }) {
  if (!lead.nextAction?.at) return <span className="text-muted-foreground">{closed(lead) ? "Closed" : "No follow-up planned"}</span>;
  const day = istDateKey(lead.nextAction.at), late = !closed(lead) && day < todayIst();
  return <span className={cn("tabular-nums", late && "font-medium text-[#b3372b]")}>{late ? <span className="sr-only">Overdue, </span> : null}<time dateTime={lead.nextAction.at}>{day === todayIst() ? `Today, ${fmtIst(lead.nextAction.at).split(", ").at(-1)}` : fmtIst(lead.nextAction.at)}</time></span>;
}

type Props = { items: Lead[]; view: "list" | "cards"; selected: Set<string>; canSelect: boolean; onToggle: (id: string) => void; onToggleAll: () => void; onOpen: (id: string) => void; owner: (l: Lead) => string };
export default function LeadList({ items, view, selected, canSelect, onToggle, onToggleAll, onOpen, owner }: Props) {
  const box = (l: Lead) => canSelect ? <input type="checkbox" checked={selected.has(l.id)} onChange={() => onToggle(l.id)} aria-label={`Select ${l.company || fullName(l)}`} className="size-[18px] cursor-pointer accent-primary" /> : null;
  // Work is won from companies, so the company leads and the person follows.
  // The whole line or card opens the lead; only the name is a stop for the keyboard.
  const open = (l: Lead, className: string) => <button type="button" data-lead={l.id} onClick={(e) => { e.stopPropagation(); onOpen(l.id); }} className={cn("block max-w-full break-words text-left text-[15px] font-medium outline-none", className)}>{l.company || fullName(l) || l.email || l.phone}</button>;
  const all = items.every((l) => selected.has(l.id));
  const suppressed = <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">Suppressed</span>;
  if (view === "cards") return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((l) => (
          <li key={l.id} className={cn("relative rounded-xl border border-border bg-background p-4 transition-shadow hover:shadow-[0_4px_14px_-6px_rgba(60,30,42,0.22)]", selected.has(l.id) && "border-ring bg-accent")}>
            <div className="flex items-start gap-3"><div className="min-w-0 flex-1">{open(l, "after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring")}<p className="truncate text-sm text-muted-foreground">{(l.company && fullName(l)) || l.email || l.phone}</p></div><Tag stage={l.stage} />{canSelect ? <span className="relative z-10 -m-2 p-2">{box(l)}</span> : null}</div>
            <div className="mt-2.5"><OfferTags tags={l.tags} /></div>
            <p className="mt-2.5 text-sm"><When lead={l} /></p>
            {l.nextAction?.note ? <p className="mt-0.5 line-clamp-2 text-sm">{l.nextAction.note}</p> : null}
            <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><span className="truncate">{owner(l)}</span>{l.suppressed ? suppressed : null}</p>
          </li>
        ))}
      </ul>
      {canSelect ? <label className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-muted-foreground"><input type="checkbox" checked={all} onChange={onToggleAll} className="size-[18px] accent-primary" />Select all on this page</label> : null}
    </>
  );
  const th = "px-3 py-2.5 text-left text-sm font-medium text-muted-foreground";
  return (
    <div className="quiet-scroll -mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[820px] border-collapse text-sm">
        <thead><tr className="border-b border-border">{canSelect ? <th className="w-10 px-1 py-2.5 text-left"><input type="checkbox" checked={all} onChange={onToggleAll} aria-label="Select all on this page" className="size-[18px] cursor-pointer accent-primary align-middle" /></th> : null}<th className={th}>Company</th><th className={th}>Could use</th><th className={th}>Stage</th><th className={th}>Owner</th><th className={th}>Next follow-up</th></tr></thead>
        <tbody>
          {items.map((l) => (
            <tr key={l.id} onClick={() => onOpen(l.id)} className={cn("cursor-pointer border-b border-[#f0ebee] transition-colors hover:bg-[#f8f5f7]", selected.has(l.id) && "bg-accent hover:bg-accent")}>
              {canSelect ? <td className="px-1 py-3" onClick={(e) => e.stopPropagation()}>{box(l)}</td> : null}
              <td className="max-w-[280px] px-3 py-3">{open(l, "rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2")}<span className="block truncate text-muted-foreground">{(l.company && fullName(l)) || l.email || l.phone}</span></td>
              <td className="max-w-[240px] px-3 py-3"><OfferTags tags={l.tags} /></td>
              <td className="px-3 py-3"><span className="flex flex-wrap gap-1.5"><Tag stage={l.stage} />{l.suppressed ? suppressed : null}</span></td>
              <td className="px-3 py-3">{owner(l)}{!l.ownerId && l.owner ? <span className="block text-muted-foreground">Earlier: {l.owner}</span> : null}</td>
              <td className="max-w-[320px] px-3 py-3"><When lead={l} />{l.nextAction?.note ? <span className="block truncate text-muted-foreground">{l.nextAction.note}</span> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
