'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Circle, RefreshCw, Send, MessageCircle, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useAdmin } from './AdminShell';
import { watchVisibleSession } from '@/lib/admin/visible-session';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';

type Health = { enabled: boolean; configured: boolean; sendEnabled: boolean; published: boolean; credentialsPresent: boolean; providerOk: boolean; verifiedAt: string | null; lastEventAt: string | null; checkedAt: string | null; retentionDays: number; account: string; phone: string };
type Conversation = { id: string; peer: string; lastAt: string; lastInboundAt: string | null };
type Message = { id: string; direction: 'inbound' | 'outbound'; text: string | null; type: string; state: string; occurredAt: string; errorCode: string | null };
const root = '/api/v2/admin/whatsapp';
const stamp = (value: string | null) => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet';

export default function WhatsApp() {
  const { account, adminFetch } = useAdmin();
  const [health, setHealth] = useState<Health | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [messagePage, setMessagePage] = useState(1);
  const [moreMessages, setMoreMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const accessEpoch = useRef(0);
  const sendIntent = useRef<{ conversation: string; text: string; key: string } | null>(null);
  const owner = account?.role === 'owner';
  const selectedId = selected?.id;

  const api = useCallback(async (path: string, init?: RequestInit) => {
    const epoch = accessEpoch.current;
    const response = await adminFetch(root + path, init);
    if (response.status === 401 || response.status === 403) {
      accessEpoch.current++; generation.current++; setConversations([]); setMessages([]); setSelected(null); setHealth(null); setDraft('');
      throw new Error('Your access has changed. Sign in with an active owner account.');
    }
    const data = await response.json();
    if (epoch !== accessEpoch.current) throw new Error("Your access has changed.");
    if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
    return data;
  }, [adminFetch]);

  const refresh = useCallback(async () => {
    if (!owner) return;
    setLoading(true); setError('');
    try {
      const [status, list] = await Promise.all([api('/status'), api('/conversations?page=' + page)]);
      setHealth(status); setConversations(list.items); setMore(list.hasMore);
      setSelected(current => current ? list.items.find((item: Conversation) => item.id === current.id) ?? current : null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load WhatsApp.'); }
    finally { setLoading(false); }
  }, [api, owner, page]);
  useEffect(() => { void refresh(); }, [refresh]);

  const loadMessages = useCallback(async () => {
    if (!owner || !selectedId) return;
    const current = ++generation.current;
    setLoadingMessages(true);
    try {
      const data = await api(`/conversations/${selectedId}/messages?page=${messagePage}`);
      if (current === generation.current) { setMessages(data.items); setMoreMessages(data.hasMore); }
    } catch (e) { if (current === generation.current) setError(e instanceof Error ? e.message : 'Unable to load messages.'); }
    finally { if (current === generation.current) setLoadingMessages(false); }
  }, [api, selectedId, owner, messagePage]);
  useEffect(() => {
    setMessages([]); void loadMessages();
    const requestGeneration = generation;
    return () => { requestGeneration.current++; };
  }, [loadMessages]);

  useEffect(() => {
    if (!owner) return;
    return watchVisibleSession(() => { void refresh(); void loadMessages(); }, () => {
      accessEpoch.current++; generation.current++;
      setConversations([]); setMessages([]); setSelected(null); setHealth(null); setDraft('');
    });
  }, [owner, refresh, loadMessages]);

  async function check() {
    setBusy(true); setError('');
    try { await api('/check', { method: 'POST' }); setNotice('Account and phone verified with Meta.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Connection check failed.'); }
    finally { setBusy(false); void refresh(); }
  }
  async function send() {
    if (!selected || !draft.trim()) return;
    const conversation = selected.id, text = draft.trim();
    if (!sendIntent.current || sendIntent.current.conversation !== conversation || sendIntent.current.text !== text) sendIntent.current = { conversation, text, key: crypto.randomUUID() };
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await api(`/conversations/${conversation}/replies`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, idempotencyKey: sendIntent.current.key }) });
      setNotice(data.item.state === 'cancelled' ? 'Reply cancelled because access changed. No message was sent.' : data.item.state === 'unknown' ? 'Send outcome is uncertain. Check Meta before composing another reply; this request will not be resent automatically.' : data.item.state === 'failed' ? 'Meta rejected this reply. Review its status before trying again.' : 'Reply accepted by Meta. Delivery updates will appear here.');
      setDraft(''); sendIntent.current = null; await loadMessages(); void refresh();
    } catch (e) { setError((e instanceof Error ? e.message : 'Unable to confirm send.') + ' If this was a connection failure, retry the unchanged draft to check the same send request.'); }
    finally { setBusy(false); }
  }
  if (!owner) return <Card><CardHeader><CardTitle>WhatsApp is owner-only</CardTitle></CardHeader><CardContent>Use your individual owner account to view messages and connection settings.</CardContent></Card>;
  const openWindow = !!selected?.lastInboundAt && Date.now() - new Date(selected.lastInboundAt).getTime() < 86400000;
  const canSend = health?.enabled && health?.sendEnabled && health?.published && health?.providerOk && openWindow;
  const checks = [
    ['Receiver configured', health?.enabled && health?.configured], ['Webhook verified', !!health?.verifiedAt],
    ['Provider checked', health?.providerOk], ['App published', health?.published],
  ] as const;
  return <div className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="size-4" />Owner workspace</div><h1 className="text-3xl font-semibold tracking-tight">WhatsApp</h1><p className="mt-2 text-sm text-muted-foreground">Company conversations, with deliberate replies and a clear connection status.</p></div>
      <Button variant="outline" onClick={() => { void refresh(); void loadMessages(); }} disabled={loading}><RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>
    </header>
    {error && <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">{error}</div>}
    {notice && <div role="status" className="rounded-xl border bg-muted/40 p-4 text-sm">{notice}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{checks.map(([label, checked]) => <Card key={label} className="gap-2 py-4"><CardContent className="flex items-center justify-between gap-2 px-4"><span className="text-sm font-medium">{label}</span>{checked ? <CheckCircle2 aria-label="Complete" className="size-5 text-emerald-600" /> : <Circle aria-label="Pending" className="size-5 text-muted-foreground" />}</CardContent></Card>)}</div>
    <Card className="gap-4"><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle className="text-base">Connection activity</CardTitle><p className="mt-2 text-sm text-muted-foreground">Last accepted event: {stamp(health?.lastEventAt ?? null)}</p></div><Button variant="outline" disabled={busy || !health?.credentialsPresent || !health?.enabled} onClick={() => void check()}>Check with Meta</Button></CardHeader><CardContent className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground"><span>Last provider check: {stamp(health?.checkedAt ?? null)}</span><span>Message retention: {health?.retentionDays ?? 30} days</span><span>Automatic replies are off</span></CardContent></Card>
    <div className="grid min-h-[540px] gap-4 lg:grid-cols-[300px_1fr]">
      <Card className={`gap-0 overflow-hidden ${selected ? 'hidden lg:flex' : ''}`}><CardHeader className="border-b"><CardTitle className="text-base">Conversations</CardTitle></CardHeader><CardContent className="flex-1 p-0">
        {loading ? <p className="p-6 text-sm text-muted-foreground">Loading conversations…</p> : !conversations.length ? <div className="p-6 text-sm text-muted-foreground"><MessageCircle className="mb-3 size-6" /><p>No messages received yet.</p><p className="mt-2">Messages appear after webhook setup, publication and an incoming message. Existing WhatsApp history is not imported.</p></div> : conversations.map(item => <button key={item.id} disabled={busy} className={`block w-full border-b p-4 text-left hover:bg-muted/60 focus-visible:outline focus-visible:outline-2 ${selectedId === item.id ? 'bg-muted' : ''}`} onClick={() => { setSelected(item); setMessagePage(1); setDraft(''); setNotice(''); }}><span className="block break-all text-sm font-medium">{item.peer}</span><span className="mt-1 block text-xs text-muted-foreground">{stamp(item.lastAt)}</span></button>)}
      </CardContent><div className="flex items-center justify-between gap-2 border-t p-3"><Button size="sm" variant="ghost" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-xs">{page}</span><Button size="sm" variant="ghost" disabled={!more || loading} onClick={() => setPage(page + 1)}>Next</Button></div></Card>
      <Card className={`gap-0 overflow-hidden ${!selected ? 'hidden lg:flex' : ''}`}>
        {!selected ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground"><MessageCircle className="mb-4 size-10" /><p>Select a conversation to review its messages.</p></div> : <>
          <CardHeader className="flex flex-row flex-wrap items-center gap-3 border-b"><Button variant="ghost" size="icon" aria-label="Back to conversations" className="lg:hidden" onClick={() => setSelected(null)}><ArrowLeft className="size-4" /></Button><div className="min-w-0 flex-1"><CardTitle className="break-all text-base">{selected.peer}</CardTitle><p className="mt-1 text-xs text-muted-foreground">Last incoming: {stamp(selected.lastInboundAt)}</p></div><Badge variant={openWindow ? 'secondary' : 'outline'}>{openWindow ? 'Reply window open' : 'Reply window closed'}</Badge></CardHeader>
          <CardContent className="flex max-h-[560px] min-h-[270px] flex-1 flex-col gap-4 overflow-auto bg-muted/20 p-4">
            {loadingMessages ? <p className="text-sm text-muted-foreground">Loading messages…</p> : !messages.length ? <p className="text-sm text-muted-foreground">No retained messages on this page.</p> : [...messages].reverse().map(m => <div key={m.id} className={`max-w-[90%] rounded-xl border p-3 sm:max-w-[80%] ${m.direction === 'outbound' ? 'self-end bg-primary text-primary-foreground' : 'self-start bg-background'}`}><p className="whitespace-pre-wrap break-words text-sm">{m.text ?? `[${m.type} message — media is not downloaded]`}</p><p className="mt-2 text-[11px] opacity-70">{stamp(m.occurredAt)} · {m.state}{m.errorCode ? ` (${m.errorCode})` : ''}</p></div>)}
          </CardContent><div className="flex justify-between border-t px-3 py-1"><Button size="sm" variant="ghost" disabled={!moreMessages || loadingMessages} onClick={() => setMessagePage(messagePage + 1)}>Older messages</Button><Button size="sm" variant="ghost" disabled={messagePage === 1 || loadingMessages} onClick={() => setMessagePage(messagePage - 1)}>Newer messages</Button></div>
          <div className="space-y-3 border-t p-4"><label htmlFor="whatsapp-reply" className="text-sm font-medium">Reply</label><Textarea id="whatsapp-reply" value={draft} onChange={e => setDraft(e.target.value)} disabled={busy || !canSend} maxLength={4096} rows={3} placeholder={canSend ? 'Write a reply…' : 'Replies are available after activation and a recent incoming message.'} /><div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{draft.length}/4096 · Sends only when you click.</p><Button disabled={busy || !canSend || !draft.trim()} onClick={() => void send()}><Send className="size-4" />{busy ? 'Working…' : 'Send reply'}</Button></div></div>
        </>}
      </Card>
    </div>
  </div>;
}
