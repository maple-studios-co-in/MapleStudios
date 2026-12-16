"use client";

import { useEffect, useState } from "react";

import { sessionFetch } from "@/lib/admin/session-client";
import { PageHead, Btn, Badge, Field, Input, Modal, Select, Textarea } from "../business/WorkspaceForm";
import { ErrorBox } from "../business/shared";
import { requireTeamSuccess, teamRequest } from "../team/api";

type Application = {
  id: string; jobTitle: string; jobSlug: string; name: string; email: string; phone: string; portfolioUrl: string; message: string;
  resumeBytes: number; status: string; revision: number; appliedAt: string; history: { at: string; by: string; status: string; note: string }[];
};
type Page = {
  items: Application[]; jobs: { id: string; title: string; total: number; fresh: number }[];
  capabilities: { update: boolean; download: boolean; delete: boolean }; meta: { page: number; pages: number; total: number };
};
const statuses: Record<string, string> = { new: "New", reviewing: "Reviewing", shortlisted: "Shortlisted", interview: "Interview", rejected: "Not selected", hired: "Hired" };
const choices = Object.entries(statuses).map(([value, label]) => ({ value, label }));
const when = (at: string) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const told = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

export default function Applications() {
  const [data, setData] = useState<Page>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState({ jobId: "", status: "", q: "", page: 1 });
  const [refresh, setRefresh] = useState(0);
  const [open, setOpen] = useState<Application>();

  useEffect(() => {
    let current = true;
    setLoading(true);
    // Typing in the search box waits for a pause instead of asking on every letter.
    const timer = setTimeout(() => {
      teamRequest<Page>(`/admin/applications?${new URLSearchParams({ ...filter, page: String(filter.page) })}`)
        .then((page) => { if (current) { setData(page); setError(""); } })
        .catch((e) => { if (current) setError(told(e)); })
        .finally(() => { if (current) setLoading(false); });
    }, filter.q ? 250 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [filter, refresh]);

  const change = (patch: Partial<typeof filter>) => setFilter((f) => ({ ...f, page: 1, ...patch }));
  const filtered = Boolean(filter.jobId || filter.status || filter.q);

  return (
    <div className="maple-workspace space-y-5 text-foreground">
      <PageHead title="Job applications" sub="Everyone who applied through the careers page, with their resume."
        action={<Btn disabled={loading} onClick={() => setRefresh((n) => n + 1)}>{loading ? "Refreshing…" : "Refresh"}</Btn>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Search"><Input type="search" placeholder="Name, email or phone" value={filter.q} onChange={(e) => change({ q: e.target.value })} /></Field>
        <Field label="Role"><Select value={filter.jobId} onChange={(e) => change({ jobId: e.target.value })}
          options={[{ value: "", label: "All roles" }, ...(data?.jobs ?? []).map((j) => ({ value: j.id, label: `${j.title} (${j.total})` }))]} /></Field>
        <Field label="Status"><Select value={filter.status} onChange={(e) => change({ status: e.target.value })} options={[{ value: "", label: "All statuses" }, ...choices]} /></Field>
      </div>
      <ErrorBox error={error} />
      {data ? (
        <>
          <p role="status" className="text-sm text-muted-foreground">{data.meta.total} {data.meta.total === 1 ? "application" : "applications"}</p>
          {data.items.length ? (
            <ul className="divide-y rounded-xl border border-border">
              {data.items.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setOpen(a)} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring sm:p-5">
                    <span className="min-w-0">
                      <span className="block break-words font-medium">{a.name}</span>
                      <span className="mt-1 block break-words text-sm text-muted-foreground">{a.jobTitle} · {when(a.appliedAt)}</span>
                    </span>
                    <Badge tone={a.status === "new" ? "live" : "neutral"}>{statuses[a.status] ?? a.status}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl border border-border p-6">
              <h2 className="font-medium">{filtered ? "No applications match" : "No applications yet"}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{filtered ? "Change the search, role or status." : "When someone applies for a published role, they appear here."}</p>
            </div>
          )}
          {data.meta.pages > 1 ? (
            <div className="flex items-center justify-between">
              <Btn disabled={data.meta.page <= 1 || loading} onClick={() => change({ page: data.meta.page - 1 })}>Previous</Btn>
              <span className="text-sm text-muted-foreground">{data.meta.page} / {data.meta.pages}</span>
              <Btn disabled={data.meta.page >= data.meta.pages || loading} onClick={() => change({ page: data.meta.page + 1 })}>Next</Btn>
            </div>
          ) : null}
        </>
      ) : loading ? <p role="status" className="text-sm text-muted-foreground">Loading applications…</p> : null}
      {open && data ? <Detail key={`${open.id}:${open.revision}`} item={open} can={data.capabilities} onClose={() => setOpen(undefined)}
        onSaved={(item) => { setOpen(item); setRefresh((n) => n + 1); }} /> : null}
    </div>
  );
}

function Detail({ item, can, onClose, onSaved }: { item: Application; can: Page["capabilities"]; onClose: () => void; onSaved: (item?: Application) => void }) {
  const [status, setStatus] = useState(item.status);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const changed = status !== item.status || Boolean(note.trim());

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) { setError(told(e)); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const { item: next } = await teamRequest<{ item: Application }>(`/admin/applications/${item.id}`, "PATCH", {
      revision: item.revision, ...(status !== item.status ? { status } : {}), ...(note.trim() ? { note: note.trim() } : {}),
    });
    onSaved(next);
  });
  const download = () => run(async () => {
    const response = await sessionFetch(`/api/v2/admin/applications/${item.id}/resume`);
    await requireTeamSuccess(response);
    const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "resume.pdf";
    const url = URL.createObjectURL(await response.blob());
    const link = Object.assign(document.createElement("a"), { href: url, download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  const remove = () => run(async () => {
    await teamRequest(`/admin/applications/${item.id}`, "DELETE");
    onSaved(undefined);
  });

  return (
    <Modal title={item.name} onClose={() => { if (!busy) onClose(); }} className="sm:max-w-2xl">
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">Applied for {item.jobTitle} on {when(item.appliedAt)}</p>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Email</dt><dd className="mt-1 break-all"><a className="underline underline-offset-4" href={`mailto:${item.email}`}>{item.email}</a></dd></div>
          <div><dt className="text-muted-foreground">Phone</dt><dd className="mt-1"><a className="underline underline-offset-4" href={`tel:${item.phone.replace(/[^+\d]/g, "")}`}>{item.phone}</a></dd></div>
          {item.portfolioUrl && /^https?:\/\//i.test(item.portfolioUrl) ? (
            <div className="sm:col-span-2"><dt className="text-muted-foreground">Portfolio</dt><dd className="mt-1 break-all"><a className="underline underline-offset-4" href={item.portfolioUrl} target="_blank" rel="noopener noreferrer nofollow">{item.portfolioUrl}</a></dd></div>
          ) : null}
        </dl>
        {item.message ? <div><h3 className="text-sm font-medium">Message</h3><p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-4 text-sm leading-6">{item.message}</p></div> : null}
        <div className="space-y-2">
          <Btn variant="primary" disabled={busy || !can.download} onClick={() => void download()}>Download resume (PDF, {item.resumeBytes < 1048576 ? `${Math.max(1, Math.round(item.resumeBytes / 1024))} KB` : `${(item.resumeBytes / 1048576).toFixed(1)} MB`})</Btn>
          <p className="text-xs text-muted-foreground">{can.download ? "This file came from a member of the public and has not been scanned for viruses." : "Ask an Owner for permission to download resumes."}</p>
        </div>
        {can.update ? (
          <div className="space-y-4 border-t pt-5">
            <Field label="Status"><Select value={status} disabled={busy} options={choices} onChange={(e) => setStatus(e.target.value)} /></Field>
            <Field label="Private note" hint="Only people with access to applications can see this."><Textarea rows={3} maxLength={2000} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} /></Field>
            <Btn disabled={busy || !changed} onClick={() => void save()}>{busy ? "Saving…" : "Save review"}</Btn>
          </div>
        ) : null}
        <ErrorBox error={error} />
        {item.history.length ? (
          <div className="border-t pt-5">
            <h3 className="text-sm font-medium">Review history</h3>
            <ul className="mt-3 space-y-3 text-sm">
              {[...item.history].reverse().map((h, i) => (
                <li key={i}><p className="text-muted-foreground">{statuses[h.status] ?? h.status} · {h.by} · {when(h.at)}</p>{h.note ? <p className="mt-1 whitespace-pre-wrap break-words">{h.note}</p> : null}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {can.delete ? (
          <div className="border-t pt-5">
            {confirming ? (
              <div role="alert" className="space-y-3 text-sm">
                <p>Delete {item.name}&apos;s details and resume for good? This cannot be undone.</p>
                <div className="flex gap-2"><Btn disabled={busy} onClick={() => setConfirming(false)}>Keep application</Btn><Btn disabled={busy} onClick={() => void remove()} className="text-destructive">Delete application</Btn></div>
              </div>
            ) : <Btn variant="ghost" disabled={busy} onClick={() => setConfirming(true)}>Delete application</Btn>}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
