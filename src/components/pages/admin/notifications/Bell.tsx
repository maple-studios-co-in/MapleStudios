"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Popover } from "radix-ui";
import { Bell as BellIcon, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { teamRequest } from "../team/api";
import { ago } from "../tasks/activity";
import { Avatar } from "../tasks/glyphs";

type Notice = { id: string; kind: string; about: string; title: string; body: string; href: string; actor: { id: string; name: string } | null; at: string; unread: boolean };
type Feed = { items: Notice[]; unread: number; email: { available: boolean; on: boolean } };
const CHANGED = "maple:notices";

/** Opening something reads its notices, wherever it was opened from. */
export function readNotices(about: string) {
  void teamRequest("/team/notifications/read", "POST", { about }).then(() => window.dispatchEvent(new Event(CHANGED))).catch(() => {});
}
const alertsOn = () => { try { return "Notification" in window && window.Notification.permission === "granted" && localStorage.getItem("maple-alerts") === "on"; } catch { return false; } };

export default function Bell() {
  const [feed, setFeed] = useState<Feed>(), [open, setOpen] = useState(false), [error, setError] = useState(""), [alerts, setAlerts] = useState(false);
  const router = useRouter(), pathname = usePathname();
  const latest = useRef("");

  const load = useCallback(async () => {
    try {
      const next = await teamRequest<Feed>("/team/notifications");
      const newest = next.items.find((n) => n.unread);
      // The first answer only sets the mark: nobody wants yesterday's news announced on opening a page.
      if (newest && latest.current && newest.at > latest.current && document.hidden && alertsOn()) {
        const shown = new window.Notification(newest.title, { body: newest.body, tag: newest.about });
        shown.onclick = () => { window.focus(); location.assign(newest.href); };
      }
      latest.current = newest && newest.at > latest.current ? newest.at : latest.current || new Date().toISOString();
      setFeed(next);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load notifications."); }
  }, []);
  useEffect(() => {
    setAlerts(alertsOn());
    void load();
    const timer = setInterval(() => void load(), 45_000);
    const now = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", now);
    window.addEventListener(CHANGED, load);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", now); window.removeEventListener(CHANGED, load); };
  }, [load]);

  const mark = (which: object, match: (n: Notice) => boolean) => {
    setFeed((f) => { if (!f) return f; const items = f.items.map((n) => (match(n) ? { ...n, unread: false } : n)); return { ...f, items, unread: items.filter((n) => n.unread).length }; });
    return teamRequest("/team/notifications/read", "POST", which).catch(() => void load());
  };
  async function go(n: Notice) {
    setOpen(false);
    await mark({ about: n.about }, (x) => x.about === n.about);
    // A page already open reads its address once, so the same page is loaded afresh.
    if (n.href.split("?")[0] === pathname) location.assign(n.href); else router.push(n.href);
  }
  async function toggleAlerts() {
    if (alerts) { try { localStorage.setItem("maple-alerts", "off"); } catch {} return setAlerts(false); }
    const answer = await window.Notification.requestPermission();
    if (answer !== "granted") return setError("This browser is blocking alerts from Maple. You can allow them in the browser's site settings.");
    try { localStorage.setItem("maple-alerts", "on"); } catch {}
    setAlerts(alertsOn());
  }
  const setEmail = (on: boolean) => { setFeed((f) => f && { ...f, email: { ...f.email, on } }); teamRequest("/team/notifications/settings", "PATCH", { email: on }).catch((e) => { setError(e instanceof Error ? e.message : "Could not save."); void load(); }); };

  const count = feed?.unread ?? 0;
  return (
    <Popover.Root open={open} onOpenChange={(v) => { setOpen(v); if (v) void load(); }}>
      <Popover.Trigger asChild>
        <button type="button" aria-label={count ? `Notifications, ${count} unread` : "Notifications"} className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-lg:size-10">
          <BellIcon className="size-[18px]" aria-hidden="true" />
          {count ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#9f334d] px-1 text-[10.5px] font-semibold tabular-nums leading-none text-white ring-2 ring-background">{count > 99 ? "99+" : count}</span> : null}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} aria-label="Notifications" className="maple-workspace maple-studio z-[60] flex max-h-[min(640px,calc(100dvh-90px))] w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-border bg-popover shadow-[0_24px_64px_-16px_rgba(60,30,42,0.32)] outline-none">
          <div className="flex min-h-13 shrink-0 items-center justify-between gap-3 px-4 pt-2">
            <h2 className="text-[15px] font-semibold">Notifications</h2>
            {count && feed ? <button type="button" onClick={() => void mark({ until: feed.items[0].at }, () => true)} className="min-h-9 rounded-lg px-2 text-sm text-accent-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">Mark all as read</button> : null}
          </div>
          {error ? <p role="alert" className="px-4 pb-2 text-sm text-destructive">{error}</p> : null}
          <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {feed?.items.length ? <ul className="space-y-1">{feed.items.map((n) => (
              <li key={n.id}>
                <a href={n.href} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return void mark({ about: n.about }, (x) => x.about === n.about); e.preventDefault(); void go(n); }} className={cn("flex gap-3 rounded-xl p-2.5 outline-none transition-colors hover:bg-[#f6f3f5] focus-visible:ring-2 focus-visible:ring-ring", n.unread && "bg-[#fcf5f7]")}>
                  {n.actor ? <Avatar person={n.actor} size={34} /> : <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#e0ead9] text-[#3a5a25]"><UserPlus className="size-4" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className={cn("block break-words text-sm leading-5", n.unread ? "font-medium" : "text-[#4f474c]")}>{n.unread ? <span className="sr-only">Unread: </span> : null}{n.title}</span>
                    {n.body ? <span className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">{n.body}</span> : null}
                    <time dateTime={n.at} className="mt-0.5 block text-xs text-muted-foreground">{ago(n.at)}</time>
                  </span>
                  {n.unread ? <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-[#9f334d]" /> : null}
                </a>
              </li>
            ))}</ul> : feed ? <div className="px-4 py-10 text-center"><p className="font-medium">You are up to date</p><p className="mx-auto mt-1 max-w-[30ch] text-sm leading-6 text-muted-foreground">You will hear here when work is given to you, needs your review or changes.</p></div> : error ? null : <p role="status" className="px-4 py-8 text-sm text-muted-foreground">Loading…</p>}
          </div>
          <div className="shrink-0 space-y-0.5 border-t border-border p-2">
            {"Notification" in globalThis ? <Switch label="Alerts on this computer" hint="While Maple is open in a tab" on={alerts} onChange={() => void toggleAlerts()} /> : null}
            {feed?.email.available ? <Switch label="Email me about my work" hint="Only if I have not read it within five minutes" on={feed.email.on} onChange={() => setEmail(!feed.email.on)} /> : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onChange} className="flex w-full items-center justify-between gap-4 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
      <span><span className="block text-sm">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <span aria-hidden="true" className={cn("flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors", on ? "bg-primary" : "bg-[#d3cad0]")}><span className={cn("size-4 rounded-full bg-white shadow-sm transition-transform", on && "translate-x-4")} /></span>
    </button>
  );
}
