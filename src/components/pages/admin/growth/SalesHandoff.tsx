"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAdmin } from "../AdminShell";
import { canAccess } from "@/lib/admin/permissions";
import { Btn, Field, Input, Select, Textarea } from "../cms/ui";
import { api as businessApi, onboardingEnabled } from "../business/api";
import { useAction, useApi, useItem, useList } from "./api";
import { ErrorText, cap, fmtIst, isoToIstInput, istInputToIso } from "./shared";
import type { ProposalSummary, SalesProposal } from "./proposalTypes";
import type { Lead } from "./types";

type Props = { lead: Lead; onSaved: (lead: Lead) => void; show: (text: string, bad?: boolean) => void };
const section = "mt-6 border-t border-[#d8c3a5]/45 pt-5 space-y-3";

export function FollowUpLog({ lead, onSaved, show }: Props) {
  const { account } = useAdmin();
  const api = useApi();
  const { busy, run } = useAction(show);
  const [channel, setChannel] = useState("call");
  const [outcome, setOutcome] = useState("connected");
  const [summary, setSummary] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => isoToIstInput(new Date().toISOString()));
  const [nextAt, setNextAt] = useState(lead.nextAction?.at ? isoToIstInput(lead.nextAction.at) : "");
  const [nextNote, setNextNote] = useState(lead.nextAction?.note ?? "");
  useEffect(() => {
    setNextAt(lead.nextAction?.at ? isoToIstInput(lead.nextAction.at) : "");
    setNextNote(lead.nextAction?.note ?? "");
  }, [lead.nextAction?.at, lead.nextAction?.note]);
  const canUpdate = canAccess(account, "leads", "update");
  return <section className={section} aria-label="Follow-up outcomes">
    <h3 className="font-semibold">Follow-up outcomes</h3>
    <p className="text-sm text-[#4a443d]">Manually record a call, message or meeting and its next step.</p>
    {canUpdate && <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Channel"><Select value={channel} onChange={e => setChannel(e.target.value)} options={["call", "email", "meeting", "whatsapp", "other"].map(value => ({ value, label: cap(value) }))} /></Field>
        <Field label="Outcome"><Select value={outcome} onChange={e => setOutcome(e.target.value)} options={["connected", "no_answer", "waiting", "completed"].map(value => ({ value, label: cap(value) }))} /></Field>
        <Field label="Occurred at (IST)"><Input type="datetime-local" value={occurredAt} onChange={e => setOccurredAt(e.target.value)} /></Field>
        <Field label="Next follow-up (IST)" hint="Leave blank to clear the next action"><Input type="datetime-local" value={nextAt} onChange={e => setNextAt(e.target.value)} /></Field>
      </div>
      <Field label="Discussion and outcome"><Textarea rows={3} maxLength={4000} value={summary} onChange={e => setSummary(e.target.value)} /></Field>
      {nextAt && <Field label="Next action"><Input maxLength={400} value={nextNote} onChange={e => setNextNote(e.target.value)} /></Field>}
      <Btn disabled={!!busy || !summary.trim() || !occurredAt || (!!nextAt && !nextNote.trim())} onClick={() => void run("follow-up", async () => {
        const result = await api.request<{ item: Lead }>("POST", `/leads/${lead.id}/follow-ups`, {
          channel, outcome, summary, occurredAt: istInputToIso(occurredAt),
          nextAction: nextAt ? { at: istInputToIso(nextAt), note: nextNote } : null,
        });
        onSaved(result.item); setSummary("");
      }, "Follow-up recorded")}>{busy ? "Recording…" : "Record outcome"}</Btn>
    </>}
    {(lead.followUps ?? []).slice().reverse().map((entry, index) => <div key={`${entry.at}-${index}`} className="rounded-lg border border-[#d8c3a5]/50 p-3 text-sm">
      <p className="font-medium">{cap(entry.channel)} · {cap(entry.outcome)}</p>
      <p className="whitespace-pre-wrap">{entry.summary}</p>
      <p className="mt-1 text-xs text-[#76695c]">Manually logged by {entry.by} · occurred {fmtIst(entry.occurredAt)}</p>
      <p className="mt-1 text-xs">{entry.nextAction ? `Next: ${entry.nextAction.note} · ${fmtIst(entry.nextAction.at)}` : "No next action scheduled"}</p>
    </div>)}
  </section>;
}

export function ClientHandoff({ lead, onSaved, show, proposalRefresh = 0 }: Props & { proposalRefresh?: number }) {
  const { account } = useAdmin();
  const api = useApi();
  const { busy, run } = useAction(show);
  const saved = lead.handoff;
  const canRead = canAccess(account, "clients", "read");
  const canConvert = canAccess(account, "leads", "convert") && canAccess(account, "leads", "update") && canRead;
  const canCreate = canAccess(account, "clients", "create") && canAccess(account, "commercial", "update") && onboardingEnabled;
  const canLink = canAccess(account, "clients", "update");
  const [mode, setMode] = useState<"new" | "existing">(saved?.mode ?? (canCreate ? "new" : "existing"));
  const [name, setName] = useState(saved?.clientName ?? lead.company ?? [lead.firstName, lead.lastName].filter(Boolean).join(" "));
  const [clientId, setClientId] = useState(saved?.clientId ?? "");
  const [reference, setReference] = useState(saved?.proposalReference ?? "");
  const [scope, setScope] = useState(saved?.acceptedScope ?? "");
  const [approval, setApproval] = useState(saved?.approvalReference ?? "");
  const [proposalId, setProposalId] = useState(saved?.proposalId ?? "");
  const proposalList = useList<ProposalSummary>(canAccess(account, "salesProposals", "read") ? `/leads/${lead.id}/proposals` : null);
  const { reload: reloadProposals } = proposalList;
  useEffect(() => { void reloadProposals(); }, [proposalRefresh, reloadProposals]);
  const proposal = useItem<SalesProposal>(proposalId && !saved ? `/leads/${lead.id}/proposals/${proposalId}` : null);
  const selectedProposal = proposal.item?.id === proposalId && proposal.item.status === "accepted" ? proposal.item : null;
  const selectedVersion = selectedProposal?.versions.find(version => version.version === selectedProposal.acceptance?.version);
  const effectiveReference = proposalId ? saved?.proposalReference ?? (selectedVersion ? `${selectedVersion.title} · v${selectedVersion.version}` : "") : reference;
  const effectiveScope = proposalId ? saved?.acceptedScope ?? selectedVersion?.scope ?? "" : scope;
  const effectiveApproval = proposalId ? saved?.approvalReference ?? selectedProposal?.acceptance?.evidence ?? "" : approval;
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [query, setQuery] = useState("");
  const [clientError, setClientError] = useState("");
  useEffect(() => {
    if (!canConvert || mode !== "existing" || saved) return;
    let alive = true;
    const timer = setTimeout(() => {
      setClientError("");
      businessApi<{ items: { id: string; name: string }[] }>(`/clients?status=active&limit=100&q=${encodeURIComponent(query)}`)
        .then(result => { if (alive) setClients(result.items); })
        .catch(error => { if (alive) setClientError(error instanceof Error ? error.message : "Could not load clients"); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [canConvert, mode, query, saved]);
  if (!saved && !canConvert) return null;
  return <section className={section} aria-label="Client onboarding handoff">
    <h3 className="font-semibold">Client onboarding handoff</h3>
    <p className="text-sm text-[#4a443d]">Record the approved proposal reference and scope. Delivery lead, dates and team are selected in the project workspace.</p>
    {saved?.completedAt ? <>
      <p className="text-sm">Linked to {saved.clientName} · {fmtIst(saved.completedAt)}</p>
      <p className="text-sm">Proposal: {saved.proposalReference}</p>
      <p className="whitespace-pre-wrap text-sm">{saved.acceptedScope}</p>
      <p className="text-sm">Approval: {saved.approvalReference}</p>
      {canRead && <Link className="inline-block text-sm underline" href={`/admin/clients/${saved.clientId}`}>Open client onboarding</Link>}
    </> : <>
      {saved ? <p className="text-sm">A handoff to {saved.clientName} is pending. Resume with the saved acceptance details.</p> : <>
        <Field label="Client destination"><Select value={mode} onChange={e => setMode(e.target.value as "new" | "existing")} options={[...(canCreate ? [{ value: "new", label: "Create a new client" }] : []), ...(canLink ? [{ value: "existing", label: "Link an existing client" }] : [])]} /></Field>
        {mode === "new" ? <Field label="Client name"><Input maxLength={160} value={name} onChange={e => setName(e.target.value)} /></Field> : <>
          <Field label="Find existing client"><Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by client name" /></Field>
          <Field label="Existing client"><Select value={clientId} onChange={e => setClientId(e.target.value)} options={[{ value: "", label: "Choose a client" }, ...clients.map(client => ({ value: client.id, label: client.name }))]} /></Field>
          <ErrorText>{clientError}</ErrorText>
        </>}
      </>}
      {!saved && proposalList.items.some(item => item.status === "accepted") && <Field label="Acceptance source"><Select value={proposalId} onChange={event => setProposalId(event.target.value)} options={[{ value: "", label: "Manually recorded external proposal" }, ...proposalList.items.filter(item => item.status === "accepted").map(item => ({ value: item.id, label: `${item.title} · accepted v${item.acceptedVersion}` }))]} /></Field>}
      <ErrorText>{proposalId ? proposal.error : null}</ErrorText>
      <Field label="Approved proposal reference" hint="Reference to the reviewed document and version"><Input disabled={!!saved || !!proposalId} maxLength={300} value={effectiveReference} onChange={e => setReference(e.target.value)} /></Field>
      <Field label="Accepted scope"><Textarea disabled={!!saved || !!proposalId} rows={4} maxLength={2000} value={effectiveScope} onChange={e => setScope(e.target.value)} /></Field>
      <Field label="Client approval evidence" hint="For example, the acceptance email date and subject"><Textarea disabled={!!saved || !!proposalId} rows={2} maxLength={500} value={effectiveApproval} onChange={e => setApproval(e.target.value)} /></Field>
      {lead.stage !== "won" && !saved && <p className="text-sm">Save this lead as Won after approval to enable the handoff.</p>}
      <Btn variant="primary" disabled={!!busy || !canConvert || (mode === "new" ? !canCreate || !name.trim() : !canLink || !clientId) || (!saved && lead.stage !== "won") || !effectiveReference.trim() || !effectiveScope.trim() || !effectiveApproval.trim()} onClick={() => void run("convert", async () => {
        const result = await api.request<{ item: Lead }>("POST", `/leads/${lead.id}/convert`, {
          mode, ...(mode === "new" ? { clientName: name } : { clientId }),
          ...(proposalId ? { proposalId, proposalVersion: saved?.proposalVersion ?? selectedVersion?.version } : { proposalReference: reference, acceptedScope: scope, approvalReference: approval }),
        });
        onSaved(result.item);
      }, "Client handoff completed")}>{busy ? "Saving handoff…" : saved ? "Resume saved handoff" : mode === "new" ? "Create client and start onboarding" : "Link client"}</Btn>
    </>}
  </section>;
}
