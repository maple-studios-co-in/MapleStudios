"use client";

import { useCallback, useEffect, useState } from "react";
import { Laptop, LoaderCircle, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { contentApi } from "../content/api";

type Connection = { id: string; device: string; connectedAt: string; expiresAt: string; lastUsedAt: string | null; recent: { at: string; what: string; title: string }[] };
const base = "/connector";
const when = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value));
const day = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
const said = (error: unknown) => (error instanceof Error ? error.message : "That did not work. Please try again.");

/** Lets a person connect the Claude on their own computer, and see and end the connections they have. Absent where it is switched off. */
export function ClaudeConnectionCard() {
  const [rows, setRows] = useState<Connection[] | null>(null), [code, setCode] = useState(""), [asking, setAsking] = useState<{ code: string; device: string; askedAt: string } | null>(null);
  const [ending, setEnding] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const load = useCallback(async () => setRows((await contentApi<{ connections: Connection[] }>(base + "/connections")).connections), []);
  useEffect(() => { let live = true; contentApi<{ connections: Connection[] }>(base + "/connections").then((data) => { if (live) setRows(data.connections); }).catch(() => {}); return () => { live = false; }; }, []);
  if (!rows) return null;
  async function act(work: () => Promise<void>) { setBusy(true); setError(""); setNotice(""); try { await work(); } catch (e) { setError(said(e)); } finally { setBusy(false); } }
  return <article className="flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6 md:col-span-2" aria-label="Claude for reels">
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3"><span aria-hidden="true" className="flex size-11 items-center justify-center rounded-xl border bg-muted/50"><Laptop className="size-5" /></span><div><h2 className="font-semibold">Claude for reels</h2><p className="text-xs text-muted-foreground">The Claude on your own computer</p></div></div>
      <Badge variant="secondary">{rows.length ? `${rows.length} connected` : "Not connected"}</Badge>
    </div>
    <div className="space-y-2 text-sm leading-relaxed">
      <p>Claude can read the reels you may edit, and send back the storyboard, credits, story frames, sound sheet and final video.</p>
      <p className="text-xs text-muted-foreground">It works as you, and only on reels. It cannot approve, submit, schedule, publish or delete.</p>
    </div>
    {asking ? <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
      <p className="text-sm font-medium">Connect “{asking.device}”?</p>
      <p className="text-xs leading-relaxed text-muted-foreground">Asked for on {when(asking.askedAt)}. Continue only if you started this yourself on that computer. Anyone using that computer’s Claude will work on reels as you.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void act(async () => { await contentApi(base + "/approve", "POST", { code: asking.code }); setNotice(`“${asking.device}” is allowed. Go back to Claude and tell it you are done.`); setAsking(null); setCode(""); })}>{busy && <LoaderCircle className="size-4 animate-spin" />}Connect this computer</Button><Button variant="outline" disabled={busy} onClick={() => { setAsking(null); setError(""); }}>Cancel</Button></div>
    </div> : <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { const found = await contentApi<{ device: string; askedAt: string }>(base + "/lookup", "POST", { code }); setAsking({ code, ...found }); }); }}>
      <Label htmlFor="claude-code">Code from Claude</Label>
      <div className="flex flex-wrap gap-2"><Input id="claude-code" className="w-44 font-mono uppercase tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH" maxLength={12} autoComplete="off" spellCheck={false} disabled={busy} /><Button type="submit" variant="outline" disabled={busy || code.replace(/[^a-z0-9]/gi, "").length !== 8}>{busy && <LoaderCircle className="size-4 animate-spin" />}Check code</Button></div>
      <p className="text-xs text-muted-foreground">In Claude, say “Connect to Maple”. It shows a code that works for 10 minutes.</p>
    </form>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {rows.length > 0 && <ul className="divide-y rounded-xl border">{rows.map((row) => <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
      <div className="min-w-0 space-y-1"><p className="truncate text-sm font-medium">{row.device}</p><p className="text-xs text-muted-foreground">{row.lastUsedAt ? `Last change ${when(row.lastUsedAt)}` : "No changes made yet"} · Ends {day(row.expiresAt)}</p>
        {row.recent.length > 0 && <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">Recent changes</summary><ul className="mt-2 space-y-1">{row.recent.map((r, n) => <li key={n}>{when(r.at)}: {r.what}, {r.title}</li>)}</ul></details>}</div>
      {ending === row.id ? <div className="flex gap-2"><Button size="sm" variant="destructive" disabled={busy} onClick={() => void act(async () => { await contentApi(`${base}/connections/${row.id}`, "DELETE"); setEnding(""); await load(); setNotice(`“${row.device}” is disconnected.`); })}>Disconnect</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setEnding("")}>Keep</Button></div>
        : <Button size="sm" variant="outline" disabled={busy} onClick={() => setEnding(row.id)} aria-label={`Disconnect ${row.device}`}><Unplug className="size-4" />Disconnect</Button>}
    </li>)}</ul>}
    {notice && !asking && <Button size="sm" variant="ghost" className="self-start" disabled={busy} onClick={() => void act(load)}>Refresh list</Button>}
  </article>;
}
