"use client";

import { useState, type FormEvent } from "react";
import { MAX_SIGNED_OFFER_BYTES } from "@/lib/admin/offer-limits";
import { Btn, Card, Field, Input } from "../cms/ui";
import { displayOfferTime, indiaDate, type Offer, type OfferAction } from "./offers-api";

type Panel = OfferAction["action"] | "upload";

const actionLabels: Record<Panel, string> = {
  approve: "Approve offer",
  send: "Record delivery",
  upload: "Upload signed PDF",
  accept: "Record acceptance",
  withdraw: "Withdraw offer",
  decline: "Record decline",
  expire: "Mark expired",
};
const confirmations = {
  approve: "Approval freezes the terms and the issued PDF. Review the draft before approving.",
  withdraw: "Confirm that you’re withdrawing this offer.",
  decline: "Confirm that the recipient declined this offer.",
  expire: "Confirm that the acceptance deadline passed without acceptance.",
};

const istOffset = 330 * 60_000;
const istInput = (date: Date) => new Date(date.getTime() + istOffset).toISOString().slice(0, 16);
const fromIstInput = (value: string) => new Date(`${value}:00+05:30`);

export default function OfferActions({
  offer, busy, onAction, onUpload,
}: {
  offer: Offer;
  busy: boolean;
  onAction: (action: OfferAction) => void;
  onUpload: (file: File) => void;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [sentAt, setSentAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [acceptedAt, setAcceptedAt] = useState("");
  const [verified, setVerified] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  const canUpload = !offer.hasSigned && (offer.status === "approved" || offer.status === "sent");
  const canAccept = offer.status === "sent" && offer.hasSigned;
  const canExpire = offer.status === "sent" && Boolean(offer.acceptanceDueAt) && new Date(offer.acceptanceDueAt!).getTime() <= Date.now();
  const actions: Panel[] = [];
  if (offer.status === "draft") actions.push("approve");
  if (offer.status === "approved") actions.push("send");
  if (canUpload) actions.push("upload");
  if (canAccept) actions.push("accept");
  if (offer.status === "approved" || offer.status === "sent") actions.push("withdraw");
  if (offer.status === "sent") actions.push("decline", "expire");
  if (!actions.length) return null;

  function open(next: Panel) {
    setError("");
    if (next === "send") {
      const now = new Date();
      setSentAt(istInput(now));
      setDueAt(istInput(new Date(now.getTime() + offer.terms.acceptanceHours * 3_600_000)));
    }
    if (next === "accept") {
      setAcceptedAt(indiaDate());
      setVerified(false);
    }
    setFile(null);
    setPanel(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!panel || busy) return;
    setError("");
    if (panel === "upload") {
      if (file) onUpload(file);
    } else if (panel === "send") {
      const delivered = fromIstInput(sentAt);
      const deadline = fromIstInput(dueAt);
      if (!Number.isFinite(delivered.getTime()) || !Number.isFinite(deadline.getTime()) || delivered.getTime() > Date.now() || deadline <= delivered) {
        setError("Enter a delivery time up to now and a deadline after delivery.");
        return;
      }
      onAction({ action: "send", sentAt: delivered.toISOString(), acceptanceDueAt: deadline.toISOString() });
    } else if (panel === "accept") {
      if (verified) onAction({ action: "accept", verified: true, acceptedAt });
    } else {
      onAction({ action: panel });
    }
  }

  return (
    <Card>
      <h2 className="mb-3 font-serif-luxury text-xl">Offer actions</h2>
      <div className="flex flex-wrap gap-2">
        {actions.filter(action=>offer.capabilities?.[action==="approve"||action==="accept"?"approve":action==="send"?"issue":action==="upload"?"upload":"revoke"]).map((action) => (
          <Btn key={action} type="button" aria-expanded={panel === action}
            aria-controls={panel === action ? "offer-action-panel" : undefined}
            variant={panel === action ? "primary" : "ghost"}
            disabled={busy || (action === "expire" && !canExpire)}
            onClick={() => open(action)}>{actionLabels[action]}</Btn>
        ))}
      </div>
      {offer.status === "sent" && !canAccept ? (
        <p className="mt-3 text-sm text-[#6b6259]">Store the returned signed PDF to record acceptance.</p>
      ) : null}
      {offer.status === "sent" && !canExpire && offer.acceptanceDueAt ? (
        <p className="mt-2 text-sm text-[#6b6259]">You can mark the offer expired after {displayOfferTime(offer.acceptanceDueAt)}.</p>
      ) : null}
      {panel ? (
        <form id="offer-action-panel" key={panel} aria-label={actionLabels[panel]} onSubmit={submit}
          className="mt-4 rounded-lg border border-[#d8c3a5] p-4">
          <fieldset disabled={busy} className="min-w-0">
            <legend className="mb-3 text-base font-semibold">{actionLabels[panel]}</legend>
            {panel === "send" ? (
              <>
                <p className="mb-3 text-sm text-[#6b6259]">Record delivery after you’ve shared the issued PDF with the recipient. Times are India Standard Time (IST).</p>
                <div className="grid gap-3 md:grid-cols-2">
                  <Field label="Delivered at (IST)">
                    <Input type="datetime-local" required max={istInput(new Date())} value={sentAt} onChange={(event) => {
                      const next = event.target.value;
                      setSentAt(next);
                      const parsed = fromIstInput(next);
                      if (Number.isFinite(parsed.getTime())) {
                        setDueAt(istInput(new Date(parsed.getTime() + offer.terms.acceptanceHours * 3_600_000)));
                      }
                    }} />
                  </Field>
                  <Field label="Acceptance deadline (IST)">
                    <Input type="datetime-local" required value={dueAt} onChange={(event) => setDueAt(event.target.value)} />
                  </Field>
                </div>
              </>
            ) : panel === "accept" ? (
              <>
                <Field label="Acceptance date">
                  <Input type="date" required min={offer.sentAt ? indiaDate(new Date(offer.sentAt)) : undefined}
                    max={indiaDate()} value={acceptedAt} onChange={(event) => setAcceptedAt(event.target.value)} />
                </Field>
                <label className="mt-3 flex items-start gap-2 text-sm">
                  <input type="checkbox" required checked={verified} className="mt-1 accent-[#741a14]" onChange={(event) => setVerified(event.target.checked)} />
                  I reviewed the returned signed PDF.
                </label>
              </>
            ) : panel === "upload" ? (
              <>
                <p className="mb-3 text-sm text-[#6b6259]">Store one returned PDF, up to 2 MiB. This file is permanent for this offer.</p>
                <Field label="Returned signed PDF">
                  <Input type="file" required accept="application/pdf,.pdf" onChange={(event) => {
                    const chosen = event.target.files?.[0];
                    setFile(null);
                    setError("");
                    if (!chosen) return;
                    if (!chosen.size || (chosen.type ? chosen.type !== "application/pdf" : !/\.pdf$/i.test(chosen.name))) {
                      setError("Choose a nonempty PDF file.");
                    } else if (chosen.size > MAX_SIGNED_OFFER_BYTES) {
                      setError("The signed PDF exceeds 2 MiB.");
                    } else {
                      setFile(chosen);
                    }
                  }} />
                </Field>
              </>
            ) : (
              <p className="text-sm text-[#6b6259]">{confirmations[panel]}</p>
            )}
            {error ? <p role="alert" className="mt-3 text-sm text-red-800">{error}</p> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <Btn type="submit" variant="primary" disabled={panel === "upload" && !file || panel === "accept" && !verified}>
                {busy ? "Saving…" : panel === "upload" ? "Confirm upload" : panel === "approve" ? "Confirm approval" : `Confirm ${panel === "send" ? "delivery" : panel === "accept" ? "acceptance" : panel === "withdraw" ? "withdrawal" : panel === "decline" ? "decline" : "expiration"}`}
              </Btn>
              <Btn type="button" onClick={() => setPanel(null)}>Cancel</Btn>
            </div>
          </fieldset>
        </form>
      ) : null}
    </Card>
  );
}
