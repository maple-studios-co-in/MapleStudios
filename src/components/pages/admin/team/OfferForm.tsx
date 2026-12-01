"use client";
import {useAdmin} from "../AdminShell";
import {canAccess} from "@/lib/admin/permissions";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Btn, Card, Field, Input, PageHead, Select, Textarea } from "../cms/ui";
import { teamRequest, type Employee } from "./api";
import { indiaDate, offersPath, type Offer, type OfferCompany, type OfferTermsInput } from "./offers-api";

type DraftInput = {
  employeeId: string;
  reference?: string;
  terms: OfferTermsInput;
  notes: string;
};

const blankTerms = (): OfferTermsInput => ({
  engagementType: "internship",
  title: "",
  greetingName: "",
  deliveryEmail: "",
  education: "",
  issueDate: indiaDate(),
  managerName: "",
  managerTitle: "",
  startDate: "",
  endDate: null,
  compensationType: "unpaid",
  monthlyPaise: 0,
  location: "",
  workingSchedule: "",
  leaveAllowance: "",
  notice: "",
  acceptanceHours: 48,
  paragraphs: [],
});

const blankCompany: OfferCompany = {
  name: "", website: "", address: "", phone: "", email: "", signatoryName: "", signatoryTitle: "",
};

const companyFields = [
  ["name", "Company name", 100],
  ["website", "Company website", 180],
  ["address", "Company address", 180],
  ["phone", "Company phone", 42],
  ["email", "Company email", 120],
  ["signatoryName", "Signatory name", 120],
  ["signatoryTitle", "Signatory title", 120],
] as const;

const termsFields = [
  ["title", "Offer title", 180],
  ["greetingName", "Greeting name", 120],
  ["deliveryEmail", "Personal delivery email", 120],
  ["managerName", "Manager name", 120],
  ["managerTitle", "Manager title", 120],
  ["location", "Work location", 300],
  ["workingSchedule", "Working schedule", 300],
  ["leaveAllowance", "Leave allowance", 400],
  ["notice", "Notice terms", 400],
] as const;

const sectionStyle = "mt-6 border-t border-[#d8c3a5]/65 pt-5";
const sectionTitle = "mb-3 font-serif-luxury text-xl";
const termsSignature = (terms: OfferTermsInput, monthlyPaise: number) =>
  JSON.stringify({ ...terms, monthlyPaise, paragraphs: [] });

export default function OfferForm({
  offer, employees = [], busy, onSave, onCancel,
}: {
  offer?: Offer;
  employees?: Employee[];
  busy: boolean;
  onSave: (values: DraftInput) => void;
  onCancel: () => void;
}) {
  const [terms, setTerms] = useState<OfferTermsInput>(() => offer?.terms || blankTerms());
  const [employeeId, setEmployeeId] = useState(offer?.employeeId || "");
  const [reference, setReference] = useState(offer?.reference || "");
  const [notes, setNotes] = useState(offer?.notes || "");
  const [amount, setAmount] = useState(() => offer?.terms.monthlyPaise ? (offer.terms.monthlyPaise / 100).toFixed(2) : "");
  const [baseline, setBaseline] = useState(() => offer ? termsSignature(offer.terms, offer.terms.monthlyPaise) : "");
  const [reviewedAgainst, setReviewedAgainst] = useState("");
  const [clauseError, setClauseError] = useState("");
  const internship = terms.engagementType === "internship";
  const paid = terms.compensationType === "paid";
  const monthlyPaise = paid ? Math.round(Number(amount) * 100) : 0;
  const signature = termsSignature(terms, monthlyPaise);
  const hasCustom = terms.paragraphs.length > 0;
  const reviewRequired = hasCustom && baseline !== "" && baseline !== signature;
  const company = terms.company;

  function setTerm<K extends keyof OfferTermsInput>(key: K, value: OfferTermsInput[K]) {
    setTerms((current) => ({ ...current, [key]: value }));
  }

  function changeEmployee(id: string) {
    const employee = employees.find((person) => person.id === id);
    setEmployeeId(id);
    setReference("");
    setTerms((current) => ({
      ...current, title: employee?.title || "", greetingName: employee?.name || "",
      education: "", deliveryEmail: "",
    }));
  }

  function addClause() {
    if (!hasCustom) setBaseline(signature);
    setTerm("paragraphs", [...terms.paragraphs, { label: "", body: "" }]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (terms.paragraphs.reduce((total, clause) => total + clause.label.length + clause.body.length, 0) > 28_000) {
      setClauseError("The letter clauses exceed the combined 28,000-character limit.");
      return;
    }
    setClauseError("");
    onSave({
      employeeId,
      reference: reference.trim() || undefined,
      terms: { ...terms, monthlyPaise },
      notes,
    });
  }

  return (
    <Card>
      <form aria-label={offer ? "Edit draft offer" : "Create offer"} onSubmit={submit}>
        <fieldset disabled={busy} className="min-w-0">
          <legend className={sectionTitle}>{offer ? "Edit draft terms" : "Offer details"}</legend>
          <div className="grid gap-4 md:grid-cols-2">
            {offer ? (
              <>
                <Field label="Employee"><Input value={offer.employeeName} readOnly /></Field>
                <Field label="Reference"><Input value={reference} readOnly /></Field>
              </>
            ) : (
              <>
                <Field label="Employee">
                  <Select required value={employeeId} onChange={(event) => changeEmployee(event.target.value)}>
                    <option value="">Choose employee</option>
                    {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name} ({employee.email})</option>)}
                  </Select>
                </Field>
                <Field label="Reference (optional)" hint="Leave blank to assign a reference when the draft is saved.">
                  <Input maxLength={48} value={reference} onChange={(event) => setReference(event.target.value)} />
                </Field>
              </>
            )}
            <Field label="Engagement type">
              <Select value={terms.engagementType} onChange={(event) => {
                const type = event.target.value as OfferTermsInput["engagementType"];
                setTerms((current) => ({
                  ...current,
                  engagementType: type,
                  compensationType: type === "employment" ? "paid" : current.compensationType,
                  education: type === "employment" ? "" : current.education,
                }));
              }}>
                <option value="internship">Internship</option>
                <option value="employment">Employment</option>
              </Select>
            </Field>
            <Field label="Issue date"><Input type="date" required value={terms.issueDate} onChange={(event) => setTerm("issueDate", event.target.value)} /></Field>
            {termsFields.slice(0, 3).map(([key, label, max]) => (
              <Field key={key} label={label}>
                <Input required type={key === "deliveryEmail" ? "email" : "text"} maxLength={max} value={terms[key]} onChange={(event) => setTerm(key, event.target.value)} />
              </Field>
            ))}
            {internship ? (
              <Field label="Education (optional)">
                <Textarea rows={2} maxLength={500} className="min-h-0" value={terms.education} onChange={(event) => setTerm("education", event.target.value)} />
              </Field>
            ) : null}
          </div>

          <section className={sectionStyle} aria-labelledby="placement-heading">
            <h2 id="placement-heading" className={sectionTitle}>Assignment and compensation</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Start date"><Input type="date" required value={terms.startDate} onChange={(event) => setTerm("startDate", event.target.value)} /></Field>
              <Field label={internship ? "End date" : "End date (optional)"}>
                <Input type="date" required={internship} min={terms.startDate || undefined} value={terms.endDate || ""} onChange={(event) => setTerm("endDate", event.target.value || null)} />
              </Field>
              <Field label="Compensation" hint={internship ? undefined : "Employment offers require a monthly salary."}>
                <Select disabled={!internship} value={terms.compensationType} onChange={(event) => {
                  const compensation = event.target.value as OfferTermsInput["compensationType"];
                  setTerm("compensationType", compensation);
                  if (compensation === "unpaid") setAmount("");
                }}>
                  <option value="paid">Paid</option>
                  {internship ? <option value="unpaid">Unpaid</option> : null}
                </Select>
              </Field>
              {paid ? (
                <Field label={internship ? "Monthly stipend (INR)" : "Monthly salary (INR)"}>
                  <Input type="number" inputMode="decimal" required min="0.01" max="10000000" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
                </Field>
              ) : null}
              {termsFields.slice(3).map(([key, label, max]) => (
                <Field key={key} label={label}>
                  <Input required maxLength={max} value={terms[key]} onChange={(event) => setTerm(key, event.target.value)} />
                </Field>
              ))}
              <Field label="Acceptance window (hours)" hint="Printed in the generated letter. The actual deadline is recorded with delivery.">
                <Input type="number" required min="1" max="720" step="1"
                  value={terms.acceptanceHours || ""}
                  onChange={(event) => setTerm("acceptanceHours", Number(event.target.value))}
                />
              </Field>
            </div>
          </section>

          <section className={sectionStyle} aria-labelledby="company-heading">
            <h2 id="company-heading" className={sectionTitle}>Company and signatory</h2>
            {!offer ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(company)} className="accent-[#741a14]"
                  onChange={(event) => setTerm("company", event.target.checked ? blankCompany : undefined)} />
                Customize company details
              </label>
            ) : null}
            {company ? (
              <div className="mt-3 grid gap-4 md:grid-cols-2">
                {companyFields.map(([key, label, max]) => (
                  <Field key={key} label={label}>
                    <Input required type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                      maxLength={max} value={company[key]}
                      onChange={(event) => setTerm("company", { ...company, [key]: event.target.value })} />
                  </Field>
                ))}
              </div>
            ) : <p className="mt-2 text-sm text-[#6b6259]">The draft will use Maple Studios’ company and signatory details.</p>}
          </section>

          <section className={sectionStyle} aria-labelledby="clauses-heading">
            <h2 id="clauses-heading" className={sectionTitle}>Letter clauses</h2>
            {!hasCustom ? (
              <>
                <p className="mb-3 text-sm text-[#6b6259]">Template clauses follow the terms above. Save the draft to review the generated letter and customize the template.</p>
                <div className="flex flex-wrap gap-2">
                  {offer?.defaultParagraphs.length ? (
                    <Btn type="button" disabled={signature !== termsSignature(offer.terms, offer.terms.monthlyPaise)} onClick={() => {
                      setBaseline(signature);
                      setTerm("paragraphs", offer.defaultParagraphs);
                    }}>Customize template clauses</Btn>
                  ) : null}
                  <Btn type="button" onClick={addClause}>Write custom clauses</Btn>
                </div>
              </>
            ) : (
              <>
                <p className="mb-3 text-sm text-[#6b6259]">These custom clauses replace the full template body.</p>
                <div className="space-y-3">
                  {terms.paragraphs.map((clause, index) => (
                    <fieldset key={index} className="min-w-0 rounded-lg border border-[#d8c3a5]/70 px-3 pb-3">
                      <legend className="px-1 text-sm font-medium">Clause {index + 1}</legend>
                      <div className="space-y-3">
                        <Field label="Heading (optional)">
                          <Input value={clause.label} maxLength={120} onChange={(event) => setTerm("paragraphs", terms.paragraphs.map((item, position) => position === index ? { ...item, label: event.target.value } : item))} />
                        </Field>
                        <Field label="Clause text">
                          <Textarea required rows={3} value={clause.body} maxLength={6000}
                            onChange={(event) => setTerm("paragraphs", terms.paragraphs.map((item, position) => position === index ? { ...item, body: event.target.value } : item))} />
                        </Field>
                        <Btn type="button" aria-label={`Remove clause ${index + 1}`} onClick={() => setTerm("paragraphs", terms.paragraphs.filter((_, position) => position !== index))}>Remove</Btn>
                      </div>
                    </fieldset>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Btn type="button" disabled={terms.paragraphs.length >= 24} onClick={addClause}>Add clause</Btn>
                  <Btn type="button" onClick={() => {
                    setTerm("paragraphs", []); setReviewedAgainst(""); setClauseError("");
                  }}>Restore template clauses</Btn>
                </div>
                {reviewRequired ? (
                  <label className="mt-3 flex items-start gap-2 rounded-lg border border-[#d8c3a5] p-3 text-sm">
                    <input type="checkbox" required checked={reviewedAgainst === signature} className="mt-1 accent-[#741a14]"
                      onChange={(event) => setReviewedAgainst(event.target.checked ? signature : "")} />
                    I reviewed the custom clauses against the updated terms.
                  </label>
                ) : null}
              </>
            )}
            {clauseError ? <p role="alert" className="mt-3 text-sm text-red-800">{clauseError}</p> : null}
          </section>

          <div className={sectionStyle}>
            <Field label="Internal notes (optional)" hint="Visible to owners and admins. Omitted from the PDF.">
              <Textarea rows={3} maxLength={3000} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Btn type="submit" variant="primary">{busy ? "Saving…" : offer ? "Save changes" : "Create draft"}</Btn>
            <Btn type="button" onClick={onCancel}>Cancel</Btn>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}

export function NewOffer() {
  const {account}=useAdmin();
  const allowed=canAccess(account,"offers","create");
  const router = useRouter();
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [directoryError, setDirectoryError] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let active = true;
    if(!allowed||!canAccess(account,"directory","read")&&!canAccess(account,"employees","read"))return;
    void teamRequest<{ items: Employee[] }>("/team/employees").then(
      ({ items }) => { if (active) setEmployees(items); },
      () => { if (active) setDirectoryError(true); },
    );
    return () => { active = false; };
  }, [reload,allowed,account]);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  async function save(values: DraftInput) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const { item } = await teamRequest<{ item: Offer }>(offersPath, "POST", values);
      router.replace(`/admin/offers/${item.id}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not create the draft.");
      saving.current = false;
      setBusy(false);
    }
  }

  if(!allowed)return <p role="alert">Offer creation permission is required.</p>;
  return (
    <>
      <Link href="/admin/offers" className="mb-3 inline-block text-sm text-[#741a14] underline">Back to offers</Link>
      <PageHead title="New offer" sub="Create a draft for an existing employee and review the letter before approval." />
      {error ? <p ref={errorRef} tabIndex={-1} role="alert" className="mb-4 rounded-lg border border-red-800/30 bg-[#fff8ed] p-3 text-sm text-red-800">{error}</p> : null}
      {directoryError ? (
        <Card>
          <p role="alert" className="text-sm text-red-800">The employee directory could not load.</p>
          <Btn type="button" className="mt-3" onClick={() => { setDirectoryError(false); setReload((value) => value + 1); }}>Retry</Btn>
        </Card>
      ) : !employees ? (
        <p role="status">Loading the employee directory…</p>
      ) : employees.length ? (
        <OfferForm employees={employees} busy={busy} onSave={(values) => void save(values)} onCancel={() => router.push("/admin/offers")} />
      ) : (
        <Card>
          <p>Add an employee in <Link href="/admin/team" className="text-[#741a14] underline">Team &amp; attendance</Link> before creating an offer.</p>
        </Card>
      )}
    </>
  );
}
