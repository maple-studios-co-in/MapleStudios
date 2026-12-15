"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { useApi, useList } from "../growth/api";
import { PLATFORMS, PLATFORM_LABEL, type Platform, type SocialAccount, type SocialPost } from "../growth/types";
import { message } from "../business/api";
import { WorkspaceLink } from "./WorkspaceLink";
import { formatInstant } from "./api";

export default function Channels() {
  const { account } = useAdmin();
  const api = useApi();
  const params = useSearchParams();
  const accounts = useList<SocialAccount>(canAccess(account, "socialAccounts", "read") ? "/social/accounts" : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [disconnect, setDisconnect] = useState<SocialAccount | null>(null);
  const connected = params.get("connected");
  async function connect(platform: Platform) {
    setBusy(true); setError("");
    try {
      const { url } = await api.request<{ url: string }>("GET", `/social/connect/${platform}`);
      window.location.assign(url);
    } catch (e) { setError(message(e)); setBusy(false); }
  }
  async function remove() {
    if (!disconnect) return;
    setBusy(true); setError("");
    try { await api.request("DELETE", `/social/accounts/${disconnect.id}`); await accounts.reload(); setDisconnect(null); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-6">
    {canAccess(account,"content","read") && <WorkspaceLink view="publishing">Back to publishing</WorkspaceLink>}
    <div className="space-y-2"><h2 className="text-xl font-semibold">Connected channels</h2><p className="max-w-prose text-sm text-muted-foreground">Connect your destination accounts here. Choose a project’s Instagram account and schedule its approved version from the content item.</p><p className="text-sm text-muted-foreground">Automatic publishing currently supports Instagram when enabled. Connecting LinkedIn or X does not enable approved-content publishing to those channels.</p></div>
    {connected && <p role="status" className="rounded-md border p-3 text-sm">{PLATFORM_LABEL[connected as Platform] ?? "Account"} connected. Open an approved content item to choose its project’s destination.</p>}
    {params.get("error") && <p role="alert" className="text-sm text-destructive">The account could not be connected. Please try again.</p>}
    {(error || accounts.error) && <p role="alert" className="text-sm text-destructive">{error || accounts.error}</p>}
    {canAccess(account, "socialAccounts", "read") && <>
      <Button variant="outline" disabled={busy || accounts.loading} onClick={() => void accounts.reload()}>Refresh connections</Button>
      <div className="grid gap-4 lg:grid-cols-3">{PLATFORMS.map(platform => <Card key={platform}><CardContent className="space-y-4">
        <h3 className="font-semibold">{PLATFORM_LABEL[platform]}</h3>
        {accounts.loading ? <p className="text-sm text-muted-foreground">Loading connections…</p> : accounts.items.filter(a => a.platform === platform).length ?
          <ul className="space-y-4">{accounts.items.filter(a => a.platform === platform).map(a => <li key={a.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2"><span className="break-all text-sm">{a.displayName} · @{a.handle.replace(/^@/, "")}</span><Badge variant="outline">{a.status}</Badge></div>
            {a.expiresAt && <p className="text-xs text-muted-foreground">Access expires {formatInstant(a.expiresAt)}</p>}
            {canAccess(account, "socialAccounts", "disconnect") && <Button size="sm" variant="outline" disabled={busy} onClick={() => setDisconnect(a)}>Disconnect @{a.handle.replace(/^@/, "")}</Button>}
          </li>)}</ul> : <p className="text-sm text-muted-foreground">Not connected</p>}
        {canAccess(account, "socialAccounts", "connect") && <Button variant="outline" disabled={busy} onClick={() => void connect(platform)}>{accounts.items.some(a => a.platform === platform) ? "Connect or reconnect" : "Connect"} {PLATFORM_LABEL[platform]}</Button>}
      </CardContent></Card>)}</div>
    </>}

    {canAccess(account, "socialPosts", "read") && <PreviousPosts />}
    <Dialog open={!!disconnect} onOpenChange={open => { if (!open && !busy) setDisconnect(null); }}><DialogContent className="maple-studio"><DialogHeader><DialogTitle>Disconnect @{disconnect?.handle.replace(/^@/, "")}?</DialogTitle><DialogDescription>Content stays in the planner. Scheduled posts using this account will not publish until a valid destination is connected. Existing posts on the social platform stay published.</DialogDescription></DialogHeader><Button variant="destructive" disabled={busy} onClick={() => void remove()}>{busy ? "Disconnecting…" : "Disconnect account"}</Button></DialogContent></Dialog>
  </div>;
}

function PreviousPosts() {
  const [open, setOpen] = useState(false);
  return <details className="rounded-lg border p-4" onToggle={event => setOpen(event.currentTarget.open)}><summary className="cursor-pointer font-medium">Previous drafts & posting history</summary><p className="mt-2 text-sm text-muted-foreground">Read-only records from the earlier publishing workflow. Create new work in Production so it follows the project’s review process.</p>{open && <PreviousPostList />}</details>;
}

function PreviousPostList() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const posts = useList<SocialPost>("/social/posts", { from, to });
  return <div className="mt-4 space-y-3">
    <div className="flex flex-wrap gap-3"><div className="space-y-1"><Label htmlFor="previous-posts-from">From (IST)</Label><Input id="previous-posts-from" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></div><div className="space-y-1"><Label htmlFor="previous-posts-to">Through (IST)</Label><Input id="previous-posts-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></div></div>
    {posts.error ? <p role="alert" className="text-sm text-destructive">{posts.error}<Button variant="ghost" onClick={() => void posts.reload()}>Retry</Button></p> : posts.loading ? <p className="text-sm">Loading previous records…</p> : <>
      {!posts.items.length && <p className="text-sm text-muted-foreground">No previous records.</p>}
      <ul className="divide-y">{posts.items.map(post => <li key={post.id} className="space-y-2 py-4"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{post.status}</Badge><span className="text-xs text-muted-foreground">{post.platforms.map(p => PLATFORM_LABEL[p]).join(" · ")} · {formatInstant(post.scheduledAt || post.publishedAt || post.createdAt)}</span></div><p className="whitespace-pre-wrap break-words text-sm">{post.text || "Untitled draft"}</p>{post.results.filter(r => r.url).map(r => <a key={r.platform} href={r.url} target="_blank" rel="noreferrer" className="mr-3 text-sm underline">View {PLATFORM_LABEL[r.platform]} post</a>)}</li>)}</ul>
      {posts.items.length >= 500 && <p className="text-sm text-muted-foreground">Showing the first 500 records. Narrow the dates to find more.</p>}
    </>}
  </div>;
}
