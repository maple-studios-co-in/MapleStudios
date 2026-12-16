"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { message } from "../business/api";
import { teamRequest } from "../team/api";

type Request = { email: string; makes?: string; joinedAt: string };
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

/** People who asked for Maple Content on its landing page. The server shows them to an owner only. */
export default function InviteRequests() {
  const [requests, setRequests] = useState<Request[]>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setRequests((await teamRequest<{ signups: Request[] }>("/waitlist")).signups); }
    catch (cause) { setError(message(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return <div className="min-w-0 space-y-6">
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">Invite requests</h1>
      <p className="max-w-prose text-sm text-muted-foreground">People who asked for Maple Content on its landing page. Asking gives no access. To let someone in, add them in Team, give them a role on one project and send them their setup link.</p>
    </header>
    {error ? <p role="alert" className="text-sm text-destructive">{error} <Button variant="ghost" size="sm" onClick={() => void load()}>Try again</Button></p>
      : !requests ? <p role="status" className="text-sm text-muted-foreground">Loading requests…</p>
      : !requests.length ? <p className="text-sm text-muted-foreground">Nobody has asked yet.</p>
      : <Table>
        <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>What they make</TableHead><TableHead>Asked on (IST)</TableHead></TableRow></TableHeader>
        <TableBody>{requests.map(request => <TableRow key={request.email}>
          <TableCell className="font-medium">{request.email}</TableCell>
          <TableCell className="whitespace-normal">{request.makes || <span className="text-muted-foreground">Not said</span>}</TableCell>
          <TableCell className="tabular-nums">{day.format(new Date(request.joinedAt))}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
  </div>;
}
