"use client";
import {useAdmin} from "../AdminShell";
import {canAccess} from "@/lib/admin/permissions";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Btn, Card, Field, Input, PageHead, Select } from "../cms/ui";
import { teamRequest, type Employee } from "./api";
import { displayOfferDate, offersPath, offerStatuses, type OfferList, type OfferStatus } from "./offers-api";

export default function Offers() {
  const {account}=useAdmin();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeError, setEmployeeError] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [status, setStatus] = useState<OfferStatus | "">("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<OfferList | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if(!canAccess(account,"employees","read")&&!canAccess(account,"directory","read"))return;
    void teamRequest<{ items: Employee[] }>("/team/employees").then(
      ({ items }) => { if (active) { setEmployees(items); setEmployeeError(false); } },
      () => { if (active) setEmployeeError(true); },
    );
    return () => { active = false; };
  }, [reload,account]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void teamRequest<OfferList>(`${offersPath}/search`, "POST", {
      page,
      employeeId: employeeId || undefined,
      status: status || undefined,
      search: search || undefined,
    }).then(
      (data) => {
        if (!active) return;
        setResult(data);
        const lastPage = Math.max(1, Math.ceil(data.total / data.limit));
        if (page > lastPage) setPage(lastPage);
      },
      (failure: unknown) => {
        if (!active) return;
        setResult(null);
        setError(failure instanceof Error ? failure.message : "Could not load offers.");
      },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [employeeId, status, search, page, reload]);

  const pages = result ? Math.max(1, Math.ceil(result.total / result.limit)) : 1;
  const totalAcrossStatuses = result && Object.values(result.counts).reduce((sum, value) => sum + value, 0);

  return (
    <>
      <PageHead title="Offers & onboarding" sub="Prepare offer letters, record delivery and acceptance, and track joining."
        action={canAccess(account,"offers","create")?<Link href="/admin/offers/new" className="rounded-full bg-[#741a14] px-4 py-2 text-sm font-semibold text-[#fff8ed] hover:bg-[#5c140f]">New offer</Link>:undefined}
      />
      <Card className="mb-5">
        <form aria-label="Filter offers" className="grid gap-4 md:grid-cols-[2fr_1fr]" onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(searchInput.trim());
        }}>
          <div className="flex items-end gap-2">
            <Field label="Search by name or reference" className="min-w-0 flex-1">
              <Input type="search" maxLength={120} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            </Field>
            <Btn type="submit" className="mb-0.5">Search</Btn>
          </div>
          <Field label="Employee">
            <Select value={employeeId} onChange={(event) => { setEmployeeId(event.target.value); setPage(1); }}>
              <option value="">All employees</option>
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name} ({employee.email})</option>)}
            </Select>
          </Field>
        </form>
        {employeeError ? (
          <p role="alert" className="mt-3 text-sm text-red-800">
            The employee filter could not load. <button type="button" className="underline" onClick={() => setReload((value) => value + 1)}>Retry employee filter</button>
          </p>
        ) : null}
        <div role="group" aria-label="Offer status" className="mt-4 flex flex-wrap gap-2">
          {(["", ...offerStatuses] as const).map((value) => {
            const count = value ? result?.counts[value] : totalAcrossStatuses;
            return (
              <Btn key={value || "all"} type="button" aria-pressed={status === value}
                variant={status === value ? "primary" : "ghost"}
                onClick={() => { setStatus(value); setPage(1); }}>
                {value || "All"} {count == null ? "" : <span>{count}</span>}
              </Btn>
            );
          })}
        </div>
      </Card>

      {error ? (
        <Card>
          <p role="alert" className="text-sm text-red-800">{error}</p>
          <Btn type="button" className="mt-3" onClick={() => setReload((value) => value + 1)}>Retry offers</Btn>
        </Card>
      ) : loading ? (
        <p role="status" className="py-5 text-sm">Loading offers…</p>
      ) : result?.items.length ? (
        <>
          <ul aria-label="Offers" className="space-y-2">
            {result.items.map((offer) => (
              <li key={offer.id}>
                <Link href={`/admin/offers/${offer.id}`}
                  className="grid items-center gap-3 rounded-[12px] border border-[#d8c3a5]/60 bg-[#fff8ed] p-4 hover:border-[#741a14]/45 hover:bg-[#fffaf2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#741a14] sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-[#741a14]">{offer.employeeName}</p>
                    <p className="break-words text-sm">{offer.title}</p>
                  </div>
                  <div className="break-words text-sm text-[#6b6259]">
                    <p className="font-medium">{offer.reference}</p>
                    <p>Starts {displayOfferDate(offer.startDate)}</p>
                  </div>
                  <div className="sm:text-right">
                    <Badge tone={offer.status === "accepted" ? "live" : offer.status === "draft" ? "draft" : "accent"}>{offer.status}</Badge>
                    <p className="mt-1 text-xs capitalize text-[#6b6259]">{offer.engagementType}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm">{result.total} {result.total === 1 ? "offer" : "offers"} · Page {result.page} of {pages}</p>
            {pages > 1 ? (
              <nav className="flex gap-2" aria-label="Offers pagination">
                <Btn type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Btn>
                <Btn type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Btn>
              </nav>
            ) : null}
          </div>
        </>
      ) : (
        <Card>
          <p role="status" className="text-sm">{status || search || employeeId ? "No offers match these filters." : "No offers yet. Create an offer for someone in the team directory."}</p>
          {status || search || employeeId ? (
            <Btn type="button" className="mt-3" onClick={() => {
              setPage(1); setStatus(""); setSearch(""); setSearchInput(""); setEmployeeId("");
            }}>Clear filters</Btn>
          ) : null}
        </Card>
      )}
    </>
  );
}
