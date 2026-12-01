"use client";

import { useState } from "react";
import { Badge, Btn, Card, Field, Input } from "../cms/ui";
import { checklistKeys, checklistLabels, displayOfferTime, type ChecklistKey, type Offer } from "./offers-api";

type Update = (key: ChecklistKey, done: boolean, note: string) => void;

function ChecklistRow({ task, item, busy, onUpdate }: {
  task: ChecklistKey;
  item: Offer["checklist"][ChecklistKey];
  busy: boolean;
  onUpdate: Update;
}) {
  const [note, setNote] = useState(item.note);
  const label = checklistLabels[task];
  const action = item.done ? "Reopen" : "Mark complete";
  return (
    <li className="border-t border-[#d8c3a5]/60 py-3 first:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        <Badge tone={item.done ? "live" : "neutral"}>{item.done ? "Complete" : "Pending"}</Badge>
      </div>
      {item.actor && item.at ? <p className="mt-1 break-words text-xs text-[#6b6259]">{item.actor} · {displayOfferTime(item.at)}</p> : null}
      <form aria-label={label} className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onUpdate(task, !item.done, note);
      }}>
        <Field label="Note (optional)" className="min-w-0 flex-1 basis-48">
          <Input aria-label={`Note for ${label}`} disabled={busy} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <Btn type="submit" disabled={busy} className="mb-0.5" aria-label={`${action} ${label}`}>{action}</Btn>
      </form>
    </li>
  );
}

export default function OfferChecklist({ offer, busy, onUpdate }: { offer: Offer; busy: boolean; onUpdate: Update }) {
  const accepted = offer.checklist.offerAcceptance;
  const complete = checklistKeys.filter((key) => offer.checklist[key].done).length + Number(accepted.done);
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-serif-luxury text-xl">Onboarding checklist</h2>
        <p className="text-sm text-[#6b6259]">{complete} of {checklistKeys.length + 1} complete</p>
      </div>
      <p className="mb-3 text-sm text-[#6b6259]">Record each step after it happens. The employee’s contract record remains separate.</p>
      <div className="mb-1 rounded-lg border border-[#d8c3a5]/60 bg-[#f3e8d5]/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Offer acceptance</h3>
          <Badge tone={accepted.done ? "live" : "neutral"}>{accepted.done ? "Complete" : "Pending"}</Badge>
        </div>
        <p className="mt-1 break-words text-xs text-[#6b6259]">
          {accepted.actor && accepted.at ? `${accepted.actor} · ${displayOfferTime(accepted.at)}` : "Updated when you record acceptance of the offer."}
        </p>
      </div>
      <ul>
        {checklistKeys.map((task) => {
          const item = offer.checklist[task];
          return <ChecklistRow key={`${task}-${item.at || ""}-${item.done}`} item={item} task={task} busy={busy} onUpdate={onUpdate} />;
        })}
      </ul>
    </Card>
  );
}
