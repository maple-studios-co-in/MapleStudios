"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { MotionConfig, motion } from "motion/react";
import { ExternalLink, Link2, Plus, Search, StickyNote } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { canAccess } from "@/lib/admin/permissions";
import type { Career } from "@/lib/admin/cms/types";
import { cn } from "@/lib/utils";
import { useAdmin } from "../AdminShell";
import { useCollection } from "../cms/useCms";
import { readNotices } from "../notifications/Bell";
import { TeamRequestError, teamRequest } from "../team/api";
import { ago } from "../tasks/activity";
import { Avatar } from "../tasks/glyphs";
import { Picker } from "../tasks/Picker";
import { Notice } from "../tasks/TaskWorkspace";
import ApplicantPanel, { StageDot } from "./ApplicantPanel";
import RolePanel from "./RolePanel";
import { iconButton } from "./SidePanel";
import { asPerson, columns, countsFor, type Applicant, type Stage } from "./applicants";

type Rights = { update: boolean; download: boolean; delete: boolean };
type Page = { items: Applicant[]; capabilities: Rights; meta: { pages: number } };
const MOST_PAGES = 10;
const told = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

/** Hiring in one place: the roles on the website, and the people who answered them. */
export default function CareersWorkspace({ start = "roles" }: { start?: "roles" | "applicants" }) {
  const { account } = useAdmin();
  const seesRoles = canAccess(account, "website.careers", "read"), seesPeople = canAccess(account, "applications", "read");
  const [view, setView] = useState(start), [notice, setNotice] = useState(""), [job, setJob] = useState("");
  const [people, setPeople] = useState<Applicant[]>(), [rights, setRights] = useState<Rights>({ update: false, download: false, delete: false }), [error, setError] = useState(""), [cut, setCut] = useState(false);
  const roles = useCollection<Career>("careers");
  const load = useCallback(async () => {
    if (!seesPeople) return setPeople([]);
    try {
      const get = (page: number) => teamRequest<Page>(`/admin/applications?limit=100&page=${page}`);
      const first = await get(1), rest = await Promise.all(Array.from({ length: Math.min(first.meta.pages, MOST_PAGES) - 1 }, (_, i) => get(i + 2)));
      setPeople([first, ...rest].flatMap((p) => p.items));
      setRights(first.capabilities);
      setCut(first.meta.pages > MOST_PAGES);
      setError("");
    } catch (e) { setError(told(e)); }
  }, [seesPeople]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (new URLSearchParams(location.search).get("view") === "applicants") setView("applicants"); }, []);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 6000); return () => clearTimeout(t); }, [notice]);
  const shown = !seesRoles ? "applicants" : !seesPeople ? "roles" : view;
  // Looking at the applicants is reading the news that they came.
  useEffect(() => { if (shown === "applicants") for (const id of new Set((people ?? []).filter((a) => a.status === "new").map((a) => a.jobId))) readNotices(`job:${id}`); }, [shown, people]);

  const fresh = people?.filter((a) => a.status === "new").length ?? 0;
  const tab = (id: typeof view, label: string, extra?: number) => <button type="button" aria-pressed={shown === id} onClick={() => setView(id)} className={cn("flex items-center gap-2 rounded-lg text-[26px] font-semibold tracking-[-0.02em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", shown === id ? "text-foreground" : "text-[#a1969c] hover:text-foreground")}>{label}{extra ? <span className="rounded-full bg-[#9f334d] px-2 py-0.5 text-xs font-semibold tabular-nums tracking-normal text-white"><span className="sr-only">New: </span>{extra}</span> : null}</button>;
  return (
    <div className="maple-workspace maple-studio text-foreground">
      <h1 className="mb-6 flex flex-wrap gap-x-5 gap-y-1">{seesRoles ? tab("roles", "Roles") : null}{seesPeople ? tab("applicants", "Applicants", fresh) : null}</h1>
      {shown === "roles" ? <Roles roles={roles} people={people ?? []} seesPeople={seesPeople} say={setNotice} toPeople={(id) => { setJob(id); setView("applicants"); }} />
        : <People list={people} setList={setPeople} rights={rights} error={error} cut={cut} reload={load} say={setNotice} job={job} setJob={setJob} />}
      <Notice store={{ notice, setNotice }} />
    </div>
  );
}

function Roles({ roles, people, seesPeople, say, toPeople }: { roles: ReturnType<typeof useCollection<Career>>; people: Applicant[]; seesPeople: boolean; say: (t: string) => void; toPeople: (jobId: string) => void }) {
  const { account } = useAdmin();
  const may = (action: string) => canAccess(account, "website.careers", action);
  const [open, setOpen] = useState<string | "new">();
  const list = [...(roles.data ?? [])].sort((a, b) => Number(b.published) - Number(a.published) || b.createdAt.localeCompare(a.createdAt));
  const item = list.find((r) => r.id === open);
  if (roles.loading) return <div role="status" aria-label="Loading roles" className="max-w-[980px] space-y-3">{[1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}</div>;
  return (
    <div className="max-w-[980px]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted-foreground">Open roles are on <a href="/careers" target="_blank" className="text-accent-foreground underline-offset-4 hover:underline">maplestudios.ai/careers</a>.</p>
        {may("create") ? <button type="button" onClick={() => setOpen("new")} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground outline-none transition-[background-color,transform] hover:bg-[#87283f] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98]"><Plus className="size-4" aria-hidden="true" />New role</button> : null}
      </div>
      {roles.error ? <p role="alert" className="mb-4 text-sm text-destructive">{roles.error}</p> : null}
      {list.length ? <ul className="divide-y divide-[#f0ebee]">{list.map((r) => {
        const { total, fresh } = countsFor(people, r.id);
        return (
          <li key={r.id} className={cn("group relative flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl px-3 py-4 transition-colors hover:bg-[#f8f5f7]", open === r.id && "bg-accent hover:bg-accent")}>
            <div className="min-w-0 flex-1 basis-64">
              <button type="button" onClick={() => setOpen(r.id)} className="block max-w-full break-words text-left text-[17px] font-semibold leading-6 outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{r.role}</button>
              <p className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground"><span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", r.published ? "bg-[#2d8058]" : "bg-[#b9afb5]")} />{[r.published ? "Open" : "Closed", r.type, r.location].filter(Boolean).join(" · ")}</p>
            </div>
            {seesPeople ? <button type="button" onClick={() => toPeople(r.id)} className="relative z-10 min-h-9 rounded-lg px-3 text-sm outline-none hover:bg-white focus-visible:ring-2 focus-visible:ring-ring"><span className="font-medium tabular-nums">{total}</span> <span className="text-muted-foreground">{total === 1 ? "applicant" : "applicants"}</span>{fresh ? <span className="ml-2 font-medium text-[#9f334d]">{fresh} new</span> : null}</button> : null}
            {r.published && r.slug ? <span className="relative z-10 flex"><button type="button" aria-label={`Copy link to ${r.role}`} title="Copy link" className={iconButton} onClick={() => void navigator.clipboard.writeText(`${location.origin}/careers/${r.slug}`).then(() => say("Link copied."), () => say("The link could not be copied."))}><Link2 className="size-4" aria-hidden="true" /></button><a href={`/careers/${r.slug}`} target="_blank" aria-label={`View ${r.role} on the website`} title="View on the website" className={iconButton}><ExternalLink className="size-4" aria-hidden="true" /></a></span> : null}
          </li>
        );
      })}</ul> : roles.error ? null : <div className="py-12"><h2 className="font-medium">No roles yet</h2><p className="mt-1.5 max-w-md text-[15px] leading-6 text-muted-foreground">Write a role and open it. It gets its own page and application form on the website.</p></div>}
      {open === "new" || item ? <RolePanel key={open} item={item} can={{ edit: may(item ? "update" : "create"), publish: may("publish"), remove: may("delete") }} onClose={() => setOpen(undefined)}
        save={async (patch) => { if (item) { await roles.update(item.id, patch); say(patch.published === true ? "The role is open on the website." : patch.published === false ? "The role is closed." : "Saved."); } else { await roles.create(patch as Partial<Career>); say(patch.published ? "The role is open on the website." : "Saved as a draft."); setOpen(undefined); } }}
        remove={item ? async () => { await roles.remove(item.id); setOpen(undefined); say("Role deleted."); } : undefined} /> : null}
    </div>
  );
}

function People({ list, setList, rights, error, cut, reload, say, job, setJob }: { list?: Applicant[]; setList: (f: (l?: Applicant[]) => Applicant[] | undefined) => void; rights: Rights; error: string; cut: boolean; reload: () => Promise<void>; say: (t: string) => void; job: string; setJob: (id: string) => void }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState<string>(), [over, setOver] = useState<Stage>(), [dragging, setDragging] = useState<string>();
  const held = useRef<Applicant>(undefined);
  const put = (next: Applicant) => setList((l) => l?.map((a) => (a.id === next.id ? next : a)));
  async function change(a: Applicant, patch: { status?: Stage; note?: string }) {
    if (patch.status) put({ ...a, status: patch.status });
    try { put((await teamRequest<{ item: Applicant }>(`/admin/applications/${a.id}`, "PATCH", { revision: a.revision, ...patch })).item); } catch (e) {
      put(a);
      if (e instanceof TeamRequestError && e.status === 409) void reload();
      say(told(e));
      throw e;
    }
  }
  if (!list) return error ? <p role="alert" className="text-sm text-destructive">{error} <button type="button" className="underline underline-offset-4" onClick={() => void reload()}>Try again</button></p> : <div role="status" aria-label="Loading applicants" className="flex gap-2.5 overflow-hidden">{[2, 1, 1, 0, 1].map((n, i) => <div key={i} className="min-h-[280px] min-w-[208px] flex-1 space-y-2 rounded-2xl bg-[#f6f3f5] p-2"><Skeleton className="m-2 h-4 w-20" />{Array.from({ length: n }, (_, k) => <Skeleton key={k} className="h-20 rounded-xl bg-white" />)}</div>)}</div>;
  const jobs = [...new Map(list.map((a) => [a.jobId, a.jobTitle])).entries()], item = list.find((a) => a.id === open);
  const release = () => { held.current = undefined; setDragging(undefined); setOver(undefined); };
  if (!list.length) return <div className="py-12"><h2 className="font-medium">No applicants yet</h2><p className="mt-1.5 max-w-md text-[15px] leading-6 text-muted-foreground">When someone applies on the careers page, they appear here with their resume, and the bell tells you.</p></div>;
  const board = columns(list, { job, q });
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative max-sm:w-full"><span className="sr-only">Search applicants</span><Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or phone" className="h-9 w-full rounded-lg bg-[#f5f2f4] pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:bg-white focus:ring-2 focus:ring-ring sm:w-60" /></label>
        {jobs.length > 1 || job ? <Picker label="Role" value={job} options={[{ value: "", label: "All roles" }, ...jobs.map(([value, label]) => ({ value, label }))]} onPick={setJob} className={cn("inline-flex min-h-9 max-w-72 items-center rounded-lg px-2.5 text-sm text-muted-foreground outline-none hover:bg-[#f5f2f4] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", job && "bg-accent text-accent-foreground")}><span className="truncate">{jobs.find(([id]) => id === job)?.[1] ?? (job ? "This role" : "All roles")}</span></Picker> : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : cut ? <p className="text-sm text-muted-foreground">Showing the latest {MOST_PAGES * 100} applicants.</p> : null}
      </div>
      <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 520, damping: 42 }}>
        <div role="list" aria-label="Applicants by stage" className="quiet-scroll -mx-5 flex snap-x scroll-px-5 items-stretch gap-2.5 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:snap-none sm:px-8">
          {board.map((column) => {
            const enter = (e: DragEvent) => { if (!held.current || !rights.update || held.current.status === column.id) return; e.preventDefault(); if (over !== column.id) setOver(column.id); };
            return (
              <section key={column.id} role="listitem" aria-label={`${column.label}, ${column.items.length}`} onDragEnter={enter} onDragOver={enter} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === column.id ? undefined : o)); }}
                onDrop={(e) => { e.preventDefault(); const a = held.current; release(); if (a) void change(a, { status: column.id }).catch(() => {}); }}
                className={cn("flex min-h-[320px] w-[84vw] shrink-0 snap-start flex-col rounded-2xl bg-[#f6f3f5] p-2 transition-[background-color,box-shadow] duration-150 sm:w-auto sm:min-w-[196px] sm:max-w-[360px] sm:flex-1", over === column.id && "bg-[#f6e3e9] shadow-[inset_0_0_0_2px_#a94c62]")}>
                <h3 className="flex min-h-9 items-center gap-2 px-2 text-sm font-semibold"><StageDot stage={column.id} />{column.label}<span className="font-normal tabular-nums text-muted-foreground">{column.items.length || ""}</span></h3>
                <ul className="mt-1 space-y-2">{column.items.map((a) => (
                  <motion.li key={a.id} layout="position" layoutId={a.id}>
                    <article draggable={rights.update} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", a.name); held.current = a; requestAnimationFrame(() => { if (held.current) setDragging(a.id); }); }} onDragEnd={release}
                      className={cn("relative rounded-xl bg-white p-3 shadow-[0_1px_2px_rgba(60,30,42,0.09),0_0_0_1px_rgba(60,30,42,0.05)] transition-shadow hover:shadow-[0_4px_14px_-4px_rgba(60,30,42,0.2),0_0_0_1px_rgba(60,30,42,0.08)]", rights.update && "sm:cursor-grab", open === a.id && "shadow-[0_0_0_2px_#a94c62]", dragging === a.id && "opacity-40")}>
                      <div className="flex items-start gap-2.5"><Avatar person={asPerson(a)} size={30} /><div className="min-w-0 flex-1"><button type="button" onClick={() => setOpen(a.id)} className="block w-full break-words text-left text-sm font-medium leading-5 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{a.name}</button><p className="mt-0.5 truncate text-xs text-muted-foreground">{job ? a.email : a.jobTitle}</p></div></div>
                      <p className="mt-2 flex items-center gap-3 text-xs text-muted-foreground"><span>{ago(a.appliedAt)}</span>{a.history.some((h) => h.note) ? <span className="ml-auto inline-flex items-center gap-1 tabular-nums"><StickyNote className="size-3.5" aria-hidden="true" />{a.history.filter((h) => h.note).length}<span className="sr-only"> notes</span></span> : null}</p>
                    </article>
                  </motion.li>
                ))}</ul>
              </section>
            );
          })}
        </div>
      </MotionConfig>
      {item ? <ApplicantPanel key={item.id} item={item} can={rights} onClose={() => setOpen(undefined)} change={(patch) => change(item, patch)} remove={async () => { try { await teamRequest(`/admin/applications/${item.id}`, "DELETE"); setOpen(undefined); setList((l) => l?.filter((a) => a.id !== item.id)); say("Application deleted."); } catch (e) { say(told(e)); throw e; } }} /> : null}
    </div>
  );
}
