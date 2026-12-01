"use client";
import RecordLifecycle from "../business/RecordLifecycle";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge, Btn, Card, PageHead } from "../cms/ui";
import { TeamRequestError, teamRequest } from "./api";
import OfferActions from "./OfferActions";
import OfferChecklist from "./OfferChecklist";
import OfferForm from "./OfferForm";
import {
  checklistLabels, displayOfferDate, displayOfferTime, downloadOffer, offerPath, readOffer, uploadSignedOffer,
  type ChecklistKey, type Offer, type OfferAction, type OfferFileSource,
} from "./offers-api";

const actionMessages: Record<OfferAction["action"], string> = {
  approve: "Offer approved. The issued PDF is ready to download.",
  send: "Delivery recorded.",
  accept: "Acceptance recorded.",
  withdraw: "Offer withdrawn.",
  decline: "Decline recorded.",
  expire: "Offer marked expired.",
};

const historyLabels: Record<string, string> = {
  created: "Draft created",
  imported: "Original letter imported",
  edited: "Draft updated",
  approved: "Offer approved",
  sent: "Delivery recorded",
  accepted: "Acceptance recorded",
  withdrawn: "Offer withdrawn",
  declined: "Decline recorded",
  expired: "Offer marked expired",
  signed_uploaded: "Returned signed PDF stored",
  checklist_done: "Checklist item completed",
  checklist_reopened: "Checklist item reopened",
};

function DataFields({ fields }: { fields: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {fields.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-[#6b6259]">{label}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function OfferTermsCard({ offer }: { offer: Offer }) {
  const { terms } = offer;
  const paragraphs = terms.paragraphs.length ? terms.paragraphs : offer.defaultParagraphs;
  const monthlyAmount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(terms.monthlyPaise / 100);
  return (
    <Card>
      <h2 className="mb-3 font-serif-luxury text-xl">Offer terms</h2>
      <DataFields fields={[
        ["Engagement", <span key="engagement" className="capitalize">{terms.engagementType}</span>],
        ["Issue date", displayOfferDate(terms.issueDate)],
        ["Greeting name", terms.greetingName],
        ["Personal delivery email", terms.deliveryEmail],
        ["Work email", offer.workEmail],
        ["Manager", `${terms.managerName}, ${terms.managerTitle}`],
        ["Start date", displayOfferDate(terms.startDate)],
        ["End date", terms.endDate ? displayOfferDate(terms.endDate) : "Open-ended"],
        ["Compensation", terms.compensationType === "paid" ? `${monthlyAmount} / month` : "Unpaid"],
        ["Work location", terms.location],
        ["Working schedule", terms.workingSchedule],
        ["Leave allowance", terms.leaveAllowance],
        ["Notice terms", terms.notice],
        ["Printed acceptance window", `${terms.acceptanceHours} hours`],
        ...(terms.education ? [["Education", terms.education] satisfies [string, string]] : []),
      ]} />
      <details className="mt-4 border-t border-[#d8c3a5]/60 pt-3">
        <summary className="cursor-pointer text-sm font-semibold text-[#741a14]">Company and signatory</summary>
        <div className="mt-3">
          <DataFields fields={[
            ["Company name", terms.company.name],
            ["Website", terms.company.website],
            ["Address", terms.company.address],
            ["Phone", terms.company.phone],
            ["Email", terms.company.email],
            ["Signatory", `${terms.company.signatoryName}, ${terms.company.signatoryTitle}`],
          ]} />
        </div>
      </details>
      {paragraphs.length ? (
        <details className="mt-3 border-t border-[#d8c3a5]/60 pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-[#741a14]">Letter clauses ({paragraphs.length})</summary>
          <div className="mt-3 space-y-3 text-sm">
            {paragraphs.map((paragraph, index) => (
              <div key={index}>
                {paragraph.label ? <h3 className="font-semibold">{paragraph.label}</h3> : null}
                <p className="whitespace-pre-wrap break-words leading-relaxed">{paragraph.body}</p>
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {offer.notes ? (
        <div className="mt-3 border-t border-[#d8c3a5]/60 pt-3">
          <h3 className="text-sm font-semibold">Internal notes</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{offer.notes}</p>
        </div>
      ) : null}
    </Card>
  );
}

function OfferDocuments({ offer, busy, onDownload }: {
  offer: Offer;
  busy: boolean;
  onDownload: (source: OfferFileSource) => void;
}) {
  const draft = offer.status === "draft";
  const files = [
    { source: "generated", label: draft ? "Download draft PDF" : "Download issued PDF", info: offer.issued },
    { source: "original", label: "Download original PDF", info: offer.original },
    { source: "signed", label: "Download signed PDF", info: offer.signed },
  ] as const;

  return (
    <Card>
      <h2 className="mb-3 font-serif-luxury text-xl">Documents</h2>
      <ul className="space-y-3">
        {files.filter(({ source, info }) => info || source === "generated" && draft).map(({ source, label, info }) => (
          <li key={source}>
            <Btn type="button" disabled={busy || !offer.capabilities?.download} onClick={() => onDownload(source)}>{label}</Btn>
            {info ? (
              <p className="mt-1 break-words text-xs text-[#6b6259]">
                {source === "original" ? "Imported " : source === "signed" ? "Stored " : "Approved "}
                {displayOfferTime(info.at)} · {info.by}
              </p>
            ) : <p className="mt-1 text-xs text-[#6b6259]">Watermarked preview from the saved draft.</p>}
          </li>
        ))}
      </ul>
      {offer.original ? <p className="mt-3 text-xs text-[#6b6259]">The imported original is kept as a separate source document.</p> : null}
    </Card>
  );
}

function OfferHistory({ offer }: { offer: Offer }) {
  return (
    <Card>
      <h2 className="mb-3 font-serif-luxury text-xl">Audit history</h2>
      <ol className="divide-y divide-[#d8c3a5]/60">
        {[...offer.history].reverse().map((event, index) => (
          <li key={`${event.at}-${index}`} className="py-2.5 first:pt-0 last:pb-0">
            <p className="break-words text-sm font-medium">{historyLabels[event.action] ?? event.action}
              {event.key ? ` · ${checklistLabels[event.key]}` : ""}
            </p>
            <p className="mt-0.5 break-words text-xs text-[#6b6259]">{event.actor} · {displayOfferTime(event.at)}</p>
            {event.note ? <p className="mt-1 whitespace-pre-wrap break-words text-sm">{event.note}</p> : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default function OfferDetail({ id }: { id: string }) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [reload, setReload] = useState(0);
  const [actionsVersion, setActionsVersion] = useState(0);
  const [checklistVersion, setChecklistVersion] = useState(0);
  const locked = useRef(false);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const path = offerPath(id);

  useEffect(() => {
    let active = true;
    void readOffer(id).then(
      (item) => {
        if (!active) return;
        setOffer(item);
        setEditing(false);
        setNeedsRefresh(false);
        setActionsVersion((value) => value + 1);
        setChecklistVersion((value) => value + 1);
      },
      (failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Could not load the offer.");
      },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, reload]);
  useEffect(() => { if (error) alertRef.current?.focus(); }, [error]);

  async function run(task: () => Promise<void>) {
    if (locked.current || needsRefresh) return;
    locked.current = true;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await task();
    } catch (failure) {
      const text = failure instanceof Error ? failure.message : "Could not complete the request.";
      if (failure instanceof TeamRequestError && failure.status === 409) {
        try {
          const latest = await readOffer(id);
          if (latest.revision !== offer?.revision) {
            setOffer(latest);
            setEditing(false);
            setActionsVersion((value) => value + 1);
            setChecklistVersion((value) => value + 1);
            setError("This offer changed. The latest version has been loaded. Review it before retrying.");
          } else {
            setError(text);
          }
        } catch {
          setNeedsRefresh(true);
          setError(`${text} The latest version could not load. Reload the offer before retrying.`);
        }
      } else {
        setError(text);
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function mutate(request: () => Promise<{ item: Offer }>, success: string, after?: () => void) {
    void run(async () => {
      const { item } = await request();
      setOffer(item);
      setMessage(success);
      after?.();
    });
  }

  function retryLoad() {
    setError("");
    setLoading(true);
    setReload((value) => value + 1);
  }

  function action(input: OfferAction) {
    if (!offer) return;
    mutate(
      () => teamRequest<{ item: Offer }>(`${path}/actions`, "POST", { ...input, revision: offer.revision }),
      actionMessages[input.action],
      () => setActionsVersion((value) => value + 1),
    );
  }

  function upload(file: File) {
    if (!offer) return;
    mutate(() => uploadSignedOffer(id, offer.revision, file), "Returned signed PDF stored.", () => setActionsVersion((value) => value + 1));
  }

  function updateChecklist(key: ChecklistKey, done: boolean, note: string) {
    if (!offer) return;
    mutate(
      () => teamRequest<{ item: Offer }>(`${path}/checklist`, "PATCH", { revision: offer.revision, key, done, note }),
      done ? "Checklist item completed." : "Checklist item reopened.",
    );
  }

  const disabled = busy || needsRefresh || loading;
  return (
    <>
      <Link href="/admin/offers" className="mb-3 inline-block text-sm text-[#741a14] underline">Back to offers</Link>
      <PageHead title={offer?.employeeName || "Offer"} sub={offer ? `${offer.reference} · ${offer.title}` : undefined}
        action={offer?.status === "draft" && offer.capabilities?.update && !editing ? (
          <Btn type="button" disabled={disabled} onClick={() => { setEditing(true); setError(""); setMessage(""); }}>Edit draft</Btn>
        ) : undefined}
      />
      {error ? (
        <div className="mb-4 rounded-lg border border-red-800/30 bg-[#fff8ed] p-3 text-sm text-red-800">
          <p role="alert" tabIndex={-1} ref={alertRef}>{error}</p>
          {(!offer || needsRefresh) && !loading ? <Btn type="button" className="mt-2" onClick={retryLoad}>Reload offer</Btn> : null}
        </div>
      ) : null}
      {message ? <p role="status" className="mb-4 text-sm text-[#2f6b4a]">{message}</p> : null}
      {loading ? <p role="status" className="text-sm">Loading offer…</p> : null}
      {offer && !loading ? editing && offer.status === "draft" ? (
        <OfferForm offer={offer} busy={disabled} onCancel={() => setEditing(false)}
          onSave={({ terms, notes }) => mutate(
            () => teamRequest<{ item: Offer }>(path, "PATCH", { revision: offer.revision, terms, notes }),
            "Draft saved.",
            () => setEditing(false),
          )}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif-luxury text-xl">Offer status</h2>
                <Badge tone={offer.status === "accepted" ? "live" : offer.status === "draft" ? "draft" : "accent"}>{offer.status}</Badge>
              </div>
              {offer.sentAt ? (
                <DataFields fields={[
                  ["Delivered", displayOfferTime(offer.sentAt)],
                  ["Acceptance deadline", offer.acceptanceDueAt ? displayOfferTime(offer.acceptanceDueAt) : "—"],
                  ...(offer.acceptedAt ? [
                    ["Accepted on", displayOfferDate(offer.acceptedAt)] satisfies [string, string],
                    ["Reviewed by", offer.acceptedBy || "—"] satisfies [string, string],
                  ] : []),
                ]} />
              ) : (
                <p className="text-sm text-[#6b6259]">{offer.status === "draft" ? "Review the saved draft before approving it." : "Delivery has not been recorded."}</p>
              )}
            </Card>
            <OfferDocuments offer={offer} busy={disabled} onDownload={(source) => void run(() => downloadOffer(id, source))} />
          </div>
          <RecordLifecycle path={path} revision={offer.revision} capabilities={{delete:offer.status==="draft"&&offer.capabilities?.delete}} reload={()=>setReload(v=>v+1)}/>
          <OfferActions key={actionsVersion} offer={offer} busy={disabled} onAction={action} onUpload={upload} />
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <OfferTermsCard offer={offer} />
            <OfferChecklist key={checklistVersion} offer={offer} busy={disabled || !offer.capabilities?.update} onUpdate={updateChecklist} />
          </div>
          <OfferHistory offer={offer} />
        </div>
      ) : null}
    </>
  );
}
