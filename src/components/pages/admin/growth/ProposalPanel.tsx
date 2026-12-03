"use client";
import { useState } from "react";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { Badge, Btn, Field, Input, Spinner, Textarea } from "../cms/ui";
import { useAction, useApi, useItem, useList } from "./api";
import { ErrorText, fmtIst, isoToIstInput, istInputToIso } from "./shared";
import type { Lead } from "./types";
import type { ProposalSummary, ProposalText, SalesProposal } from "./proposalTypes";

type Props = { lead: Lead; show: (text: string, bad?: boolean) => void; onChanged: () => void };
export default function ProposalPanel({ lead, show, onChanged }: Props) {
  const { account } = useAdmin();
  const readable = canAccess(account, "salesProposals", "read");
  const list = useList<ProposalSummary>(readable ? `/leads/${lead.id}/proposals` : null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  if (!readable) return null;
  const changed = () => { void list.reload(); onChanged(); };
  return <section className="mt-6 space-y-3 border-t border-[#d8c3a5]/45 pt-5" aria-label="Sales proposals">
    <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Proposals</h3>
      {canAccess(account, "salesProposals", "create") && <Btn disabled={editorBusy} onClick={() => setSelected("new")}>New proposal</Btn>}
    </div>
    <p className="text-sm text-[#4a443d]">Draft the scope and commercial terms, freeze a reviewed version, then record the client’s acceptance. Nothing is sent automatically.</p>
    <ErrorText>{list.error}</ErrorText>
    <div className="space-y-2">{list.items.map(proposal => <button key={proposal.id} disabled={editorBusy} onClick={() => setSelected(proposal.id)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#d8c3a5]/60 p-3 text-left text-sm" aria-pressed={selected === proposal.id}>
      <span>{proposal.title}</span><Badge>{proposal.status}{proposal.acceptedVersion ? ` · v${proposal.acceptedVersion}` : ""}</Badge>
    </button>)}</div>
    {selected && <ProposalEditor key={`${lead.id}:${selected}`} lead={lead} proposalId={selected} show={show} onChanged={changed} onCreated={setSelected} onBusyChange={setEditorBusy} onClose={() => setSelected(null)} />}
  </section>;
}
function ProposalEditor({ lead, proposalId, show, onChanged, onCreated, onClose, onBusyChange }: Props & { proposalId: string; onCreated: (id: string) => void; onClose: () => void; onBusyChange: (busy: boolean) => void }) {
  const api = useApi();
  const isNew = proposalId === "new";
  const state = useItem<SalesProposal>(isNew ? null : `/leads/${lead.id}/proposals/${proposalId}`);
  const { busy, run } = useAction(show);
  const [dirty, setDirty] = useState(isNew);
  const act = async (key: string, work: () => Promise<unknown>, done?: string) => {
    onBusyChange(true);
    try { return await run(key, work, done); } finally { onBusyChange(false); }
  };
  if (!isNew && !state.item) return <><ErrorText>{state.error}</ErrorText>{state.loading && <Spinner />}</>;
  const item = state.item;
  const update = (updated: SalesProposal) => { setDirty(false); state.setItem(updated); onChanged(); };
  return <div className="space-y-4 rounded-lg border border-[#d8c3a5]/70 p-4">
    <div className="flex justify-between gap-3"><span className="text-sm font-medium">{isNew ? "New draft" : item?.status === "accepted" ? "Accepted proposal" : "Proposal draft"}</span><Btn variant="quiet" onClick={onClose} disabled={!!busy}>Close</Btn></div>
    <ErrorText>{state.error}</ErrorText>
    <ProposalForm key={item ? `${item.id}:${item.revision}` : "new"} item={item} busy={!!busy} onDirtyChange={setDirty} onSave={input => void act("save", async () => {
      const result = await api.request<{ item: SalesProposal }>(isNew ? "POST" : "PATCH", `/leads/${lead.id}/proposals${isNew ? "" : `/${proposalId}`}`, isNew ? input : { ...input, revision: item!.revision });
      update(result.item); if (isNew) onCreated(result.item.id);
    }, "Proposal saved")} onIssue={() => void act("issue", async () => {
      const result=await api.request<{ item: SalesProposal }>("POST", `/leads/${lead.id}/proposals/${proposalId}/issue`, { revision: item!.revision });update(result.item);
    }, "Reviewed version frozen; nothing was sent")} />
    {!isNew && <Btn disabled={!!busy || dirty} onClick={() => void act("reload", () => state.reload())}>Reload saved proposal</Btn>}
    {item?.status === "issued" && item.capabilities.accept && <AcceptanceForm key={`${item.id}:${item.versions.at(-1)!.version}`} version={item.versions.at(-1)!.version} dirty={dirty} busy={!!busy || dirty} onAccept={(evidence, acceptedAt) => { if (dirty) return; void act("accept", async () => {
      const result=await api.request<{ item: SalesProposal }>("POST", `/leads/${lead.id}/proposals/${proposalId}/accept`, { revision: item.revision, version: item.versions.at(-1)!.version, evidence, acceptedAt });update(result.item);
    }, "Client acceptance recorded"); }} />}
    {item?.acceptance && <div className="space-y-1 text-sm"><p className="font-medium">Accepted version {item.acceptance.version} · {fmtIst(item.acceptance.acceptedAt)}</p><p className="whitespace-pre-wrap">{item.acceptance.evidence}</p><p className="text-xs">Recorded by {item.acceptance.recordedBy}. Select this accepted proposal in Client onboarding handoff after saving the lead as Won.</p></div>}
    {item && item.versions.length > 0 && <div className="space-y-2"><h4 className="text-sm font-medium">Issued versions</h4>{item.versions.slice().reverse().map(version => <details key={version.version} className="rounded-lg border border-[#d8c3a5]/50 p-3 text-sm">
      <summary className="cursor-pointer">Version {version.version} · {fmtIst(version.issuedAt)}</summary>
      <p className="mt-2 font-medium">{version.title}</p><p>{[version.recipient.name, version.recipient.company].filter(Boolean).join(" · ")}</p>
      <p className="mt-3 font-medium">Scope</p><p className="whitespace-pre-wrap">{version.scope}</p>
      <p className="mt-3 font-medium">Commercial terms</p><p className="whitespace-pre-wrap">{version.commercialTerms}</p>
      <p className="mt-2 text-xs">Issued by {version.issuedBy}. This saved version is frozen.</p>
      {item.capabilities.export && <div className="mt-3 flex gap-2">{["html", "docx"].map(format => <Btn key={format} disabled={!!busy} onClick={() => void act("export", () => api.download(`/leads/${lead.id}/proposals/${proposalId}/versions/${version.version}/export`, `maple-proposal-${proposalId}-v${version.version}.${format}`, { format }))}>{format === "docx" ? "Download Word" : "Download HTML"}</Btn>)}</div>}
    </details>)}</div>}
  </div>;
}
function ProposalForm({ item, busy, onSave, onIssue, onDirtyChange }: { item: SalesProposal | null; busy: boolean; onSave: (input: ProposalText) => void; onIssue: () => void; onDirtyChange: (dirty: boolean) => void }) {
  const { account } = useAdmin();
  const [title,setTitle]=useState(item?.draft.title ?? "");
  const [scope,setScope]=useState(item?.draft.scope ?? "");
  const [terms,setTerms]=useState(item?.draft.commercialTerms ?? "");
  const canEdit=item ? item.capabilities.update && item.status !== "accepted" : canAccess(account,"salesProposals","create");
  const dirty=!item || title!==item.draft.title || scope!==item.draft.scope || terms!==item.draft.commercialTerms;
  const changed = (nextTitle: string, nextScope: string, nextTerms: string) => {
    setTitle(nextTitle); setScope(nextScope); setTerms(nextTerms);
    onDirtyChange(!item || nextTitle !== item.draft.title || nextScope !== item.draft.scope || nextTerms !== item.draft.commercialTerms);
  };
  return <div className="space-y-3">
    <Field label="Proposal title"><Input disabled={!canEdit || busy} maxLength={200} value={title} onChange={event=>changed(event.target.value,scope,terms)} /></Field>
    <Field label="Scope"><Textarea disabled={!canEdit || busy} rows={5} maxLength={2000} value={scope} onChange={event=>changed(title,event.target.value,terms)} /></Field>
    <Field label="Commercial terms" hint="Enter the reviewed terms for this client. No prices, currency, tax or payment terms are supplied automatically."><Textarea disabled={!canEdit || busy} rows={5} maxLength={1500} value={terms} onChange={event=>changed(title,scope,event.target.value)} /></Field>
    <div className="flex flex-wrap gap-2">{canEdit && <Btn disabled={busy || !title.trim() || !dirty} onClick={()=>onSave({title,scope,commercialTerms:terms})}>Save draft</Btn>}
      {item?.capabilities.issue && item.status === "draft" && <Btn variant="primary" disabled={busy || dirty || !scope.trim() || !terms.trim()} onClick={onIssue}>Freeze reviewed version</Btn>}
      {item && dirty && <Btn disabled={busy} onClick={() => changed(item.draft.title,item.draft.scope,item.draft.commercialTerms)}>Discard unsaved edits</Btn>}
    </div>
    {item?.status === "issued" && canEdit && <p className="text-xs">Saving changes starts another draft. Previously issued versions stay unchanged.</p>}
    {dirty && item?.capabilities.issue && <p className="text-xs">Save this draft before freezing a reviewed version.</p>}
  </div>;
}
function AcceptanceForm({ busy, dirty, version, onAccept }: { busy: boolean; dirty: boolean; version: number; onAccept: (evidence: string, acceptedAt: string) => void }) {
  const [evidence,setEvidence]=useState("");const [acceptedAt,setAcceptedAt]=useState(()=>isoToIstInput(new Date().toISOString()));
  return <div className="space-y-3 border-t border-[#d8c3a5]/50 pt-4">
    <h4 className="text-sm font-medium">Record client acceptance · issued version {version}</h4>
    {dirty && <p className="text-sm">Save or discard the unsaved edits above before recording acceptance. Changed terms must be issued as a new version.</p>}
    <Field label="Acceptance evidence" hint="Identify the acceptance email or signed document for this issued version."><Textarea disabled={busy} maxLength={500} rows={3} value={evidence} onChange={event=>setEvidence(event.target.value)} /></Field>
    <Field label="Accepted at (IST)"><Input disabled={busy} type="datetime-local" value={acceptedAt} onChange={event=>setAcceptedAt(event.target.value)} /></Field>
    <Btn disabled={busy || !evidence.trim() || !acceptedAt} onClick={()=>onAccept(evidence,istInputToIso(acceptedAt))}>Record client acceptance</Btn>
  </div>;
}
