"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { contentApi, formatInstant, isAccessDenied } from "./api";
import { message } from "../business/api";
import { WorkspaceLink } from "./WorkspaceLink";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { WorkList, type Row } from "./views";

type Job = { id: string; itemId: string; title: string; status: string; version: number; scheduledAt: string; url?: string; error?: string };
type Feed = { enabled: boolean; account: { handle: string } | null; jobs: Job[]; hasMore: boolean };
const labels: Record<string, string> = { scheduled: "Scheduled", preparing: "Preparing media", publishing: "Publishing", published: "Published", failed: "Needs attention", uncertain: "Check Instagram", cancelled: "Cancelled" };

export default function ProjectPublishing({ projectId, rows, person, onOpen, onAccessLost, onRefresh, refreshing, revision }: {
  projectId: string; rows: Row[]; person: (id: string | null) => string; onOpen: (row: Row) => void; onAccessLost: (error: unknown) => void; onRefresh: () => void; refreshing: boolean; revision: string;
}) {
  const { account } = useAdmin();
  const channels = canAccess(account,"socialAccounts","read") || canAccess(account,"socialPosts","read");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<Feed>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setData(undefined); setError("");
    void contentApi<Feed>(`/projects/${projectId}/publishing?page=${page}`).then(result => { if (active) setData(result); }).catch(e => {
      if (!active) return;
      if (isAccessDenied(e)) onAccessLost(e); else setError(message(e));
    });
    return () => { active = false; };
  }, [projectId, page, reload, revision, onAccessLost]);
  const ready = rows.filter(row => !row.item.archived && row.variant?.status === "approved");
  return <div className="space-y-6">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight">Publishing</h2><p className="mt-1 text-sm text-muted-foreground">Open approved content to schedule it or check its publishing result.</p></div><Button variant="outline" size="icon" className="shrink-0" aria-label="Refresh publishing" title="Refresh publishing" disabled={refreshing} onClick={() => { setReload(n => n + 1); onRefresh(); }}><RefreshCw className={refreshing ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} aria-hidden="true" /></Button></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!data && channels && <WorkspaceLink view="channels">Manage channels</WorkspaceLink>}
    {data && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h3 className="text-sm font-semibold">{data.account ? "Instagram · @"+data.account.handle : "No Instagram destination"}</h3>
        <p className="max-w-prose text-sm text-muted-foreground">{!data.enabled ? "Automatic publishing is off. Publish approved posts manually and record their links." :
          data.account ? "Schedule an approved Instagram version from its draft. Record other platforms manually." : "Assign an Instagram account to schedule an approved post."}</p>
      </div>
      {channels && <WorkspaceLink view="channels">Manage channels</WorkspaceLink>}
    </CardContent></Card>}
    <section className="space-y-3" aria-label="Approved content"><h3 className="font-semibold">Approved content</h3><WorkList rows={ready} onOpen={onOpen} person={person} /></section>
    <section className="space-y-3" aria-label="Publishing activity"><h3 className="font-semibold">Schedule & publishing history</h3>
      {!data && !error ? <p className="text-sm text-muted-foreground">Loading publishing activity…</p> : data && <>
        {!data.jobs.length && <p className="rounded-lg border p-4 text-sm text-muted-foreground">No publishing activity yet. Scheduled posts and their results will appear here.</p>}
        <ul className="space-y-3">{data.jobs.map(job => {
          const row = rows.find(row => row.item.id === job.itemId && row.variant?.channel === "instagram");
          return <li key={job.id} className="space-y-2 rounded-lg border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-medium">{job.title}</h4><Badge variant="outline">{labels[job.status] || job.status}</Badge></div><p className="text-sm text-muted-foreground">Instagram · Version {job.version} · {formatInstant(job.scheduledAt)}</p>{job.error && <p className="text-sm text-muted-foreground">{job.error}</p>}<div className="flex flex-wrap items-center gap-3">{row && <Button size="sm" variant="outline" onClick={() => onOpen(row)}>Open content</Button>}{job.url && <a href={job.url} target="_blank" rel="noreferrer" className="text-sm underline">View published post</a>}</div></li>;
        })}</ul>
        {(page > 1 || data.hasMore) && <div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</Button><span className="text-sm">Page {page}</span><Button variant="outline" size="sm" disabled={!data.hasMore} onClick={() => setPage(p => p + 1)}>Next</Button></div>}
      </>}
    </section>
    <details className="space-y-3 rounded-xl border p-4"><summary className="cursor-pointer font-medium">Published posts</summary>
    <section className="space-y-3" aria-label="Published content"><p className="text-sm text-muted-foreground">Includes posts published manually and recorded by the team. Open an item to see its published links and versions.</p><WorkList rows={rows.filter(row => row.variant?.status === "published")} onOpen={onOpen} person={person} /></section>
    </details>
  </div>;
}
