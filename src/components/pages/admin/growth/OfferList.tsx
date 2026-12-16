"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { errorMessage, useApi } from "./api";
import LeadPanel, { quiet, solid } from "./LeadPanel";
import { groups, type Offer } from "./offers";

const field = "h-10 min-w-0 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 sm:text-sm";
/** Products and services, kept by whoever assigns leads. Removing one stops it being suggested; leads that have it keep it. */
export default function OfferList({ offers, onChanged, onClose }: { offers: Offer[]; onChanged: (renamed: boolean) => Promise<unknown>; onClose: () => void }) {
  const api = useApi();
  const [name, setName] = useState(""), [group, setGroup] = useState<Offer["group"]>("service"), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [said, setSaid] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string }>();
  async function act(work: () => Promise<unknown>, done: string, renamed = false) {
    setBusy(true);
    setProblem("");
    try { await work(); await onChanged(renamed); setSaid(done); return true; } catch (e) { setProblem(errorMessage(e)); return false; } finally { setBusy(false); }
  }
  const change = (o: Offer, patch: Partial<Offer>, done: string) => act(() => api.request("PATCH", `/leads/offers/${o.id}`, patch), done, !!patch.name);
  async function add() {
    if (!name.trim()) return;
    if (await act(() => api.request("POST", "/leads/offers", { name, group }), `${name.trim()} added.`)) setName("");
  }
  async function rename(o: Offer) {
    const next = editing!.name.trim();
    if (!next || next === o.name || await change(o, { name: next }, `${o.name} is now ${next}.`)) setEditing(undefined);
  }
  const gone = offers.filter((o) => !o.active);
  const uses = (o: Offer) => (o.leads ? `${o.leads} ${o.leads === 1 ? "lead" : "leads"}` : "Not used yet");
  return (
    <LeadPanel leadId="offers" title="Products and services" sub="What you can tag a lead with. Changes apply for everyone." said={said} unsaved={!!name.trim()} onEscape={() => { if (!editing) return false; setEditing(undefined); return true; }} onClose={onClose}
      foot={<button type="button" className={cn(solid, "ml-auto")} onClick={onClose}>Done</button>}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <label className="min-w-0 flex-1 basis-48 text-sm font-medium"><span className="mb-1.5 block">Add a product or service</span><input value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setProblem(""); }} placeholder="For example, Voice agent" className={cn(field, "w-full")} /></label>
        <select aria-label="Where it belongs" value={group} onChange={(e) => setGroup(e.target.value as Offer["group"])} className={field}>{groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
        <button type="submit" disabled={busy || !name.trim()} className={cn(solid, "sm:min-h-10")}>Add</button>
      </form>
      {problem ? <p role="alert" className="mt-2 text-sm text-destructive">{problem}</p> : null}
      {groups.map((g) => {
        const items = offers.filter((o) => o.group === g.id && o.active);
        return items.length ? (
          <section key={g.id} aria-label={g.label} className="mt-7">
            <h3 className="text-[15px] font-semibold">{g.label}</h3>
            <ul className="mt-1 divide-y divide-border">
              {items.map((o) => editing?.id === o.id ? (
                <li key={o.id}><form className="flex items-center gap-1.5 py-2" onSubmit={(e) => { e.preventDefault(); void rename(o); }}>
                  <input autoFocus aria-label={`New name for ${o.name}`} value={editing.name} maxLength={40} onChange={(e) => setEditing({ id: o.id, name: e.target.value })} className={cn(field, "flex-1")} />
                  <button type="submit" disabled={busy} className={solid}>Save</button><button type="button" className={quiet} onClick={() => setEditing(undefined)}>Cancel</button>
                </form></li>
              ) : (
                <li key={o.id} className="flex min-h-12 items-center gap-1">
                  <span className="min-w-0 flex-1 break-words text-[15px]">{o.name}</span><span className="px-2 text-sm text-muted-foreground max-sm:hidden">{uses(o)}</span>
                  <button type="button" disabled={busy} className={quiet} aria-label={`Rename ${o.name}`} onClick={() => setEditing({ id: o.id, name: o.name })}>Rename</button>
                  <button type="button" disabled={busy} className={quiet} aria-label={`Remove ${o.name}`} onClick={() => void change(o, { active: false }, `${o.name} removed.`)}>Remove</button>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
      {gone.length ? (
        <section aria-label="Removed" className="mt-7">
          <h3 className="text-[15px] font-semibold">Removed</h3>
          <p className="mt-1 text-sm text-muted-foreground">No longer suggested. Leads that had one still show it.</p>
          <ul className="mt-1 divide-y divide-border">{gone.map((o) => <li key={o.id} className="flex min-h-12 items-center gap-1"><span className="min-w-0 flex-1 break-words text-[15px] text-muted-foreground">{o.name}</span><span className="px-2 text-sm text-muted-foreground max-sm:hidden">{uses(o)}</span><button type="button" disabled={busy} className={quiet} aria-label={`Bring back ${o.name}`} onClick={() => void change(o, { active: true }, `${o.name} is back.`)}>Bring back</button></li>)}</ul>
        </section>
      ) : null}
    </LeadPanel>
  );
}
