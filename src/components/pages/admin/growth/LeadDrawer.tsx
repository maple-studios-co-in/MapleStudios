"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, ExternalLink, Plus, Trash2 } from "lucide-react";

import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { Badge, Btn, CsvField, Field, Input, Select, Spinner, Textarea } from "../cms/ui";
import { useAction, useApi, useItem, useList } from "./api";
import { ErrorText, Kv, cap, fmtIst, fullName, growthTone, isoToIstInput, istInputToIso } from "./shared";
import { LEAD_STAGES, type Lead, type LeadAssignee, type LeadStage, type OutreachTarget } from "./types";
import LeadPanel, { Ask, quiet, solid } from "./LeadPanel";
import OfferPicker, { useOffers } from "./OfferPicker";
import { splitOffers } from "./offers";
import ProposalPanel from "./ProposalPanel";
import LinkedEnquiries from "./LinkedEnquiries";
import { FollowUpLog, ClientHandoff } from "./SalesHandoff";
import { HANDOFF_KEYS, prepareLeadHandoffInput, toNextActionInput, type LeadHandoffInput } from "./leadHandoff";

/**
 * One lead: editable fields, stage, notes, the activity timeline, and the
 * hand-off into LinkedIn outreach. `leadId === "new"` is the create form.
 */
export default function LeadDrawer({
  leadId,
  onClose,
  onChanged,
  show: toast,
}: {
  leadId: string | "new";
  onClose: () => void;
  onChanged: () => void;
  show: (text: string, bad?: boolean) => void;
}) {
  const api = useApi();
  const { account } = useAdmin();
  const isNew = leadId === "new";
  const { item, loading, error, setItem } = useItem<Lead>(isNew ? null : `/leads/${leadId}`);
  const [said, setSaid] = useState("");
  // The toast sits outside this panel, where a screen reader no longer listens, so the panel says it too.
  const show = (text: string, bad?: boolean) => { toast(text, bad); setSaid(text); };
  const { busy, run } = useAction(show);
  const [confirming, setConfirming] = useState(false);
  const [outreach, setOutreach] = useState(false);
  const [proposalRefresh, setProposalRefresh] = useState(0);
  const [dirty, setDirty] = useState(false);

  const lead = isNew ? null : item;
  const canSave = canAccess(account, "leads", isNew ? "create" : "update");

  const del = () =>
    run(
      "delete",
      async () => {
        await api.request("DELETE", `/leads/${leadId}`);
        onChanged();
        onClose();
      },
      "Lead deleted"
    );
  const save = (values: LeadHandoffInput) =>
    run(
      "save",
      async () => {
        if (isNew) {
          await api.request<{ item: Lead }>("POST", "/leads", values);
          onChanged();
          onClose();
        } else {
          const res = await api.request<{ item: Lead }>("PATCH", `/leads/${leadId}`, values);
          setItem(res.item);
          onChanged();
        }
      },
      isNew ? "Lead created" : "Saved"
    );

  const person = lead ? fullName(lead) : "", name = lead ? lead.company || person || lead.email || "This lead" : "";
  return (
    <LeadPanel
      leadId={leadId}
      title={isNew ? "New lead" : lead ? name : "Lead"}
      sub={lead ? `${lead.company && person ? `${person}. ` : ""}Added ${fmtIst(lead.createdAt, false)}${lead.source ? ` from ${lead.source}` : ""}` : undefined}
      said={said}
      unsaved={dirty}
      first={isNew ? "lead-firstName" : undefined}
      onEscape={() => { if (!confirming && !outreach) return false; setConfirming(false); setOutreach(false); return true; }}
      onClose={onClose}
      foot={confirming ? <Ask text={`Delete ${name}? Their notes and activity go too, and this cannot be undone.`} no="Keep" yes="Delete lead" onNo={() => setConfirming(false)} onYes={() => { setConfirming(false); void del(); }} /> : isNew || lead ? (
        <>
          {lead && canAccess(account, "leads", "delete") ? <button type="button" className={quiet} onClick={() => setConfirming(true)} disabled={busy !== null}><Trash2 className="size-4" aria-hidden="true" /><span className="max-sm:sr-only">Delete</span></button> : null}
          {lead && canAccess(account, "outreach", "create") ? <button type="button" className={quiet} onClick={() => setOutreach(true)} disabled={busy !== null || outreach}><Plus className="size-4" aria-hidden="true" />Add to outreach</button> : null}
          <button type="submit" form="lead-details" className={`${solid} ml-auto`} disabled={busy !== null || !canSave || (!isNew && !dirty)}>{busy === "save" ? "Saving…" : isNew ? "Create lead" : "Save details"}</button>
        </>
      ) : null}
    >
      <ErrorText>{error}</ErrorText>
      {!isNew && loading && !lead ? <Spinner /> : null}

      {(isNew || lead) && (
        <LeadForm
          // remount on every save so the draft shows the server's normalised values
          key={lead ? `${lead.id}:${lead.updatedAt}` : "new"}
          lead={lead}
          canSave={canSave}
          onDirty={setDirty}
          onSave={save}
        />
      )}

      {lead ? (
        <>
          <LinkedEnquiries key={lead.id} leadId={lead.id} />
          <FollowUpLog lead={lead} onSaved={(updated) => { setItem(updated); onChanged(); }} show={show} />
          <ProposalPanel lead={lead} show={show} onChanged={() => { setProposalRefresh(value => value + 1); onChanged(); }} />
          <ClientHandoff proposalRefresh={proposalRefresh} key={`${lead.id}:${lead.handoff?.requestedAt ?? "none"}`} lead={lead} onSaved={(updated) => { setItem(updated); onChanged(); }} show={show} />
          <Notes
            lead={lead}
            busy={busy === "note"}
            onAdd={(text) =>
              run(
                "note",
                async () => {
                  const res = await api.request<{ item: Lead }>("POST", `/leads/${lead.id}/notes`, { text });
                  setItem(res.item);
                  onChanged();
                },
                "Note added"
              )
            }
          />
          <Timeline lead={lead} />
        </>
      ) : null}

      {outreach && lead ? (
        <AddToOutreach lead={lead} onClose={() => setOutreach(false)} show={show} />
      ) : null}
    </LeadPanel>
  );
}

/* ————— the form ————— */

type Draft = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  role: string;
  website: string;
  industry: string;
  city: string;
  segment: string;
  source: string;
  owner: string;
  ownerId: string;
  stage: LeadStage;
  tags: string[];
  nextAt: string;
  nextNote: string;
  serviceInterest: string;
  serviceFit: string;
  sourceUrl: string;
  verifiedAt: string;
  custom: { key: string; value: string }[];
};

function toDraft(l: Lead | null): Draft {
  return {
    firstName: l?.firstName ?? "",
    lastName: l?.lastName ?? "",
    email: l?.email ?? "",
    phone: l?.phone ?? "",
    company: l?.company ?? "",
    role: l?.role ?? "",
    website: l?.website ?? "",
    industry: l?.industry ?? "",
    city: l?.city ?? "",
    segment: l?.segment ?? "",
    source: l?.source ?? "",
    owner: l?.owner ?? "",
    ownerId: l?.ownerId ?? "",
    stage: l?.stage ?? "new",
    tags: l?.tags ?? [],
    nextAt: isoToIstInput(l?.nextAction?.at),
    nextNote: l?.nextAction?.note ?? "",
    serviceInterest: l?.custom?.service_interest ?? "",
    serviceFit: l?.custom?.service_fit ?? "",
    sourceUrl: l?.custom?.source_url ?? "",
    verifiedAt: l?.custom?.verified_at ?? "",
    custom: Object.entries(l?.custom ?? {})
      .filter(([key]) => !HANDOFF_KEYS.includes(key))
      .map(([key, value]) => ({ key, value })),
  };
}

/** On create, blank optional fields are omitted. On edit they are sent as
    "", which the API treats as "clear this field" — omitting them would
    leave the old value in place and make a field impossible to empty. */
function toInput(d: Draft, editing: boolean): LeadHandoffInput {
  const opt = (s: string) => (s.trim() ? s.trim() : editing ? "" : undefined);
  const custom: Record<string, string> = {};
  for (const c of d.custom) if (c.key.trim()) custom[c.key.trim()] = c.value;
  const handoff = { service_interest: d.serviceInterest, service_fit: d.serviceFit, source_url: d.sourceUrl, verified_at: d.verifiedAt };
  for (const [key, value] of Object.entries(handoff)) {
    if (value.trim()) custom[key] = value.trim();
    else delete custom[key];
  }
  return {
    firstName: d.firstName.trim(),
    lastName: d.lastName.trim(),
    email: opt(d.email),
    phone: opt(d.phone),
    company: opt(d.company),
    role: opt(d.role),
    website: opt(d.website),
    industry: opt(d.industry),
    city: opt(d.city),
    segment: opt(d.segment),
    source: opt(d.source),
    owner: opt(d.owner),
    ownerId: d.ownerId || (editing ? null : undefined),
    stage: d.stage,
    tags: d.tags,
    nextAction: toNextActionInput(istInputToIso(d.nextAt), d.nextNote, editing),
    custom,
  };
}

type Part = "fit" | "business" | "custom";
/** Where a problem is, so the form can open that part and put the cursor there. */
type Problem = { text: string; field: string; part?: Part };

function check(d: Draft): Problem | null {
  if (!d.firstName.trim()) return { text: "Add a first name, or a label such as Reception.", field: "firstName" };
  if (!d.email.trim() && !d.phone.trim()) return { text: "Add an email address or a phone number.", field: "email" };
  if (d.nextNote.trim() && !d.nextAt) return { text: "Choose a follow-up date to keep the next action, or clear it.", field: "nextAt" };
  if (d.nextAt && !istInputToIso(d.nextAt)) return { text: "Choose a valid follow-up date and time.", field: "nextAt" };
  if (d.sourceUrl.trim() && !/^https?:\/\/\S+$/i.test(d.sourceUrl.trim())) return { text: "Use a full web address that starts with https:// or http://.", field: "sourceUrl", part: "fit" };
  const twice = d.custom.findIndex((c) => HANDOFF_KEYS.includes(c.key.trim()));
  if (twice >= 0) return { text: `“${d.custom[twice].key.trim()}” already has its own place under Why they may be a good fit.`, field: `custom-${twice}`, part: "custom" };
  return null;
}

function LeadForm({ lead, canSave, onSave, onDirty }: { lead: Lead | null; canSave: boolean; onSave: (values: LeadHandoffInput) => Promise<unknown>; onDirty: (dirty: boolean) => void }) {
  const { account } = useAdmin();
  const canAssign = canAccess(account, "leads", "assign");
  const assignees = useList<LeadAssignee>(canAssign ? "/leads/assignees" : null);
  const canConsent = canAccess(account, "leads", "consent");
  const list = useOffers();
  const [d, setD] = useState<Draft>(() => toDraft(lead));
  const [start] = useState(() => JSON.stringify(d));
  const [problem, setProblem] = useState<Problem | null>(null);
  const filled = {
    fit: [d.serviceInterest, d.serviceFit, d.source, d.sourceUrl, d.verifiedAt].filter((v) => v.trim()).length,
    business: [d.website, d.industry, d.city, d.segment, splitOffers(d.tags, list).others.join("")].filter((v) => v.trim()).length,
    custom: d.custom.filter((c) => c.key.trim()).length,
  };
  // What is already known about a lead is shown. A new one starts with only the parts that matter first.
  const [open, setOpen] = useState<Record<Part, boolean>>({ fit: filled.fit > 0, business: filled.business > 0, custom: filled.custom > 0 });

  const dirty = JSON.stringify(d) !== start;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const at = (field: string) => ({ id: `lead-${field}`, "aria-invalid": problem?.field === field || undefined, "aria-describedby": problem?.field === field ? "lead-problem" : undefined, autoComplete: "off" });
  const text = (field: "firstName" | "lastName" | "email" | "phone" | "company" | "role" | "website" | "industry" | "city" | "segment" | "serviceInterest" | "source" | "sourceUrl") => ({ ...at(field), value: d[field], onChange: (e: { target: { value: string } }) => set(field, e.target.value) });
  const wrong = (...fields: string[]) => problem && fields.includes(problem.field) ? <p id="lead-problem" role="alert" className="text-sm text-destructive sm:col-span-2">{problem.text}</p> : null;

  const submit = () => {
    const found = check(d);
    setProblem(found);
    if (!found) return void onSave(prepareLeadHandoffInput(toInput(d, Boolean(lead)), lead, { canAssign, canConsent }));
    if (found.part) setOpen((o) => ({ ...o, [found.part!]: true }));
    requestAnimationFrame(() => document.getElementById(`lead-${found.field}`)?.focus());
  };
  const part = (id: Part, title: string, children: ReactNode) => (
    <Part title={title} count={filled[id]} open={open[id]} onOpen={(v) => setOpen((o) => ({ ...o, [id]: v }))}>{children}</Part>
  );
  const grid = "grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2";

  return (
    <form id="lead-details" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <fieldset disabled={!canSave} className="min-w-0">
        <Group title="Contact">
          <div className={grid}>
            <Field label="First name" required hint="Or a label, such as Reception"><Input {...text("firstName")} aria-required="true" /></Field>
            <Field label="Last name"><Input {...text("lastName")} /></Field>
            {wrong("firstName")}
            <Field label="Email" hint={lead?.unsubscribedAt ? `Unsubscribed ${fmtIst(lead.unsubscribedAt)}` : undefined}><Input type="email" {...text("email")} /></Field>
            <Field label="Phone" hint="+91 is added to 10-digit numbers"><Input type="tel" {...text("phone")} /></Field>
            {wrong("email") ?? (lead ? null : <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">An email address or a phone number is needed.</p>)}
            <Field label="Company"><Input {...text("company")} /></Field>
            <Field label="Their role"><Input {...text("role")} /></Field>
          </div>
        </Group>

        <Group title="What we could offer">
          <OfferPicker tags={d.tags} onChange={(v) => set("tags", v)} />
        </Group>

        <Group title="Owner and stage">
          <div className={grid}>
            <Field label="Owner" hint={canAssign ? (lead?.owner ? `Earlier owner label: ${lead.owner}` : "Sees this lead and follows it up") : "Someone who assigns leads chooses the owner"}>
              <Select {...at("ownerId")} value={d.ownerId} disabled={!canAssign || assignees.loading}
                onChange={(e) => set("ownerId", e.target.value)}
                options={[{ value: "", label: "Nobody yet" },
                  ...(d.ownerId && !assignees.items.some((a) => a.id === d.ownerId) ? [{ value: d.ownerId, label: d.ownerId === account?.id ? "You" : "Current owner (cannot be chosen again)" }] : []),
                  ...assignees.items.map((a) => ({ value: a.id, label: a.name }))]} />
              <ErrorText>{assignees.error}</ErrorText>
            </Field>
            <Field label="Stage" hint={!canConsent && lead?.stage === "unsubscribed" ? "Consent permission is needed to change an unsubscribed lead" : lead ? "A change is kept in the activity" : undefined}>
              <Select {...at("stage")} value={d.stage}
                disabled={!canConsent && lead?.stage === "unsubscribed"}
                onChange={(e) => set("stage", e.target.value as LeadStage)}
                options={LEAD_STAGES.filter((s) => canConsent || s !== "unsubscribed" || s === lead?.stage).map((s) => ({ value: s, label: cap(s) }))} />
            </Field>
          </div>
        </Group>

        <Group title="Next follow-up">
          <div className={grid}>
            <Field label="Date and time (India)"><Input type="datetime-local" {...at("nextAt")} value={d.nextAt} onChange={(e) => set("nextAt", e.target.value)} /></Field>
            <Field label="What to do"><Input {...at("nextNote")} value={d.nextNote} maxLength={400} onChange={(e) => set("nextNote", e.target.value)} placeholder="Call about their website" /></Field>
            {wrong("nextAt")}
          </div>
          {d.nextAt || d.nextNote ? <button type="button" className={`${quiet} -ml-3 mt-1`} onClick={() => { set("nextAt", ""); set("nextNote", ""); }}>Clear follow-up</button> : null}
        </Group>

        <div className="mt-6 divide-y divide-border border-y border-border">
          {part("fit", "Why they may be a good fit", (
            <div className={grid}>
              <Field label="Service they may need" hint="Your idea, not their request"><Input {...text("serviceInterest")} maxLength={1000} placeholder="Website, content, ads" /></Field>
              <Field label="Where you found them"><Input {...text("source")} maxLength={120} /></Field>
              <Field label="Why this business" className="sm:col-span-2" hint="What you saw. Mark anything you are only guessing."><Textarea {...at("serviceFit")} rows={3} value={d.serviceFit} maxLength={1000} onChange={(e) => set("serviceFit", e.target.value)} /></Field>
              <Field label="Link to the source" hint="A public page that supports this"><Input type="url" {...text("sourceUrl")} maxLength={1000} placeholder="https://" /></Field>
              <Field label="Contact details checked on" hint="Leave empty if nobody has checked"><Input type="date" {...at("verifiedAt")} value={d.verifiedAt} onChange={(e) => set("verifiedAt", e.target.value)} /></Field>
              {wrong("sourceUrl")}
            </div>
          ))}
          {part("business", "About the business", (
            <div className={grid}>
              <Field label="Website"><Input {...text("website")} placeholder="https://" /></Field>
              <Field label="Industry"><Input {...text("industry")} /></Field>
              <Field label="City"><Input {...text("city")} /></Field>
              <Field label="Segment"><Input {...text("segment")} /></Field>
              <CsvField label="Other tags" value={splitOffers(d.tags, list).others} onChange={(v) => set("tags", [...splitOffers(d.tags, list).offers, ...v])} />
            </div>
          ))}
          {part("custom", "Custom fields", (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Email templates can use these as {"{{custom_name}}"}.</p>
              {d.custom.map((c, i) => {
                const change = (patch: Partial<typeof c>) => set("custom", d.custom.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <div key={i} className="flex gap-2">
                    <Input {...at(`custom-${i}`)} placeholder="Name" aria-label={`Custom field ${i + 1}: name`} value={c.key} onChange={(e) => change({ key: e.target.value })} />
                    <Input placeholder="Value" aria-label={`Custom field ${i + 1}: value`} value={c.value} onChange={(e) => change({ value: e.target.value })} />
                    <button type="button" aria-label={`Remove custom field ${i + 1}`} onClick={() => set("custom", d.custom.filter((_, j) => j !== i))} className={`${quiet} shrink-0 px-2.5`}><Trash2 className="size-4" aria-hidden="true" /></button>
                  </div>
                );
              })}
              {problem?.part === "custom" ? wrong(problem.field) : null}
              <button type="button" className={`${quiet} -ml-3`} onClick={() => set("custom", [...d.custom, { key: "", value: "" }])}><Plus className="size-4" aria-hidden="true" />Add a field</button>
            </div>
          ))}
        </div>
      </fieldset>

      {lead ? (
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Kv label="Last recorded contact">{lead.lastContactedAt ? fmtIst(lead.lastContactedAt) : "Not recorded"}</Kv>
          <Kv label="Suppressed">{lead.suppressed ? <Badge tone="archived">Yes</Badge> : "No"}</Kv>
          <Kv label="Import batch">{lead.importBatchId ?? "None"}</Kv>
        </dl>
      ) : null}
    </form>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="mt-6 first:mt-2"><h3 className="mb-3 text-[15px] font-semibold">{title}</h3>{children}</section>
);
/** An optional part of the form. Closed, it still says how much is in it. */
function Part({ title, count, open, onOpen, children }: { title: string; count: number; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  return (
    <details open={open} onToggle={(e) => { if (e.currentTarget.open !== open) onOpen(e.currentTarget.open); }} className="group/part">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-lg text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 text-muted-foreground transition-transform group-open/part:rotate-90 motion-reduce:transition-none" aria-hidden="true" />{title}<span className="ml-auto text-sm font-normal text-muted-foreground">{count ? `${count} filled` : "Optional"}</span></summary>
      <div className="pb-5 pt-1">{children}</div>
    </details>
  );
}

/* ————— notes ————— */

function Notes({ lead, busy, onAdd }: { lead: Lead; busy: boolean; onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const notes = [...(lead.notes ?? [])].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section className="mt-6 border-t border-[#d8c3a5]/45 pt-5">
      <p className="mb-3 font-sans-luxury text-[10px] font-bold uppercase tracking-[0.18em] text-[#8b8178]">
        Discussion notes · manually recorded
      </p>
      <Textarea
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Contact notes"
        placeholder="Record the call or message date, channel, outcome, and next step…"
      />
      <div className="mt-2 flex justify-end">
        <Btn
          disabled={!text.trim() || busy}
          onClick={async () => {
            if (await onAdd(text.trim())) setText("");
          }}
        >
          {busy ? "Adding…" : "Add note"}
        </Btn>
      </div>
      {notes.length ? (
        <ul className="mt-3 space-y-2">
          {notes.map((n, i) => (
            <li key={`${n.at}-${i}`} className="rounded-[8px] bg-[#f3e8d5]/60 px-3 py-2">
              <p className="whitespace-pre-wrap font-sans-luxury text-[12.5px] leading-[1.55] text-[#11100e]">
                {n.text}
              </p>
              <p className="mt-1 font-sans-luxury text-[10.5px] text-[#8b8178]">
                {n.by || "console"} · {fmtIst(n.at)}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/* ————— activity timeline ————— */

function Timeline({ lead }: { lead: Lead }) {
  const items = [...(lead.activities ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  if (!items.length) return null;
  return (
    <section className="mt-6 border-t border-[#d8c3a5]/45 pt-5">
      <p className="mb-3 font-sans-luxury text-[10px] font-bold uppercase tracking-[0.18em] text-[#8b8178]">
        Activity
      </p>
      <ol className="relative ml-2 border-l border-[#d8c3a5]/70 pl-4">
        {items.map((a, i) => (
          <li key={`${a.at}-${i}`} className="relative mb-3 last:mb-0">
            <span className="absolute -left-[21px] top-[5px] h-[9px] w-[9px] rounded-full border-2 border-[#fff8ed] bg-[#741a14]/70" />
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={growthTone(a.type.replace("email_", ""))}>{cap(a.type)}</Badge>
              <span className="font-sans-luxury text-[10.5px] text-[#8b8178]">{fmtIst(a.at)}</span>
            </div>
            <p className="mt-1 font-sans-luxury text-[12.5px] leading-[1.5] text-[#11100e]">{a.summary}</p>
            {a.type === "import" && a.importPurpose ? <p className="mt-1 font-sans-luxury text-[12px] text-[#4a443d]">Import purpose: {a.importPurpose}<span className="block text-[11px] text-[#8b8178]">Batch {a.ref} · Purpose records why the list was imported, not consent or buying intent.</span></p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ————— hand-off to outreach ————— */

function AddToOutreach({
  lead,
  onClose,
  show,
}: {
  lead: Lead;
  onClose: () => void;
  show: (text: string, bad?: boolean) => void;
}) {
  const api = useApi();
  const { busy, run } = useAction(show);
  const guess = lead.custom?.linkedin ?? lead.custom?.linkedin_url ?? lead.custom?.linkedinUrl ?? "";
  const [url, setUrl] = useState(guess);
  const [created, setCreated] = useState<OutreachTarget | null>(null);

  return (
    <div className="mt-6 rounded-[10px] border border-[#741a14]/25 bg-[#f3e8d5]/50 p-4">
      <p className="mb-2 font-sans-luxury text-[10px] font-bold uppercase tracking-[0.18em] text-[#741a14]">
        Add to LinkedIn outreach
      </p>
      {created ? (
        <p className="font-sans-luxury text-[12.5px] text-[#11100e]">
          Added as an outreach target.{" "}
          <Link href="/admin/outreach" className="font-bold text-[#741a14] underline underline-offset-2">
            Open outreach <ExternalLink size={11} className="inline" />
          </Link>
        </p>
      ) : (
        <>
          <Field label="LinkedIn profile URL" required>
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.linkedin.com/in/…"
              autoFocus
            />
          </Field>
          <div className="mt-3 flex justify-end gap-2">
            <Btn onClick={onClose} disabled={busy !== null}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={!/^https?:\/\//i.test(url.trim()) || busy !== null}
              onClick={() =>
                run(
                  "outreach",
                  async () => {
                    const res = await api.request<{ item: OutreachTarget }>("POST", "/outreach", {
                      leadId: lead.id,
                      linkedinUrl: url.trim(),
                    });
                    setCreated(res.item);
                  },
                  "Added to outreach"
                )
              }
            >
              {busy ? "Adding…" : "Add target"}
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}
