"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Download, MoreHorizontal } from "lucide-react";
import { Popover } from "radix-ui";
import { sessionFetch } from "@/lib/admin/session-client";
import { requireTeamSuccess } from "../team/api";
import { ago } from "../tasks/activity";
import { Avatar } from "../tasks/glyphs";
import { Picker } from "../tasks/Picker";
import { asPerson, stageLabel, stages, type Applicant, type Stage } from "./applicants";
import SidePanel, { iconButton, quiet } from "./SidePanel";

export const StageDot = ({ stage }: { stage: string }) => <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: stages.find((s) => s.id === stage)?.ink }} />;

export default function ApplicantPanel({ item, can, change, remove, onClose }: {
  item: Applicant; can: { update: boolean; download: boolean; delete: boolean }; change: (patch: { status?: Stage; note?: string }) => Promise<unknown>; remove: () => Promise<void>; onClose: () => void;
}) {
  const [resume, setResume] = useState<{ url: string; name: string }>(), [failed, setFailed] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const link = /^https?:\/\//i.test(item.portfolioUrl) ? item.portfolioUrl : "";
  useEffect(() => {
    if (!can.download) return;
    let url = "", gone = false;
    setResume(undefined);
    setFailed("");
    sessionFetch(`/api/v2/admin/applications/${item.id}/resume`).then(async (response) => {
      await requireTeamSuccess(response);
      // Named a PDF here whatever it claims to be, so the browser can only ever open it in its own PDF reader.
      const file = new Blob([await response.arrayBuffer()], { type: "application/pdf" });
      if (gone) return;
      url = URL.createObjectURL(file);
      setResume({ url, name: /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "resume.pdf" });
    }).catch((e) => { if (!gone) setFailed(e instanceof Error ? e.message : "The resume could not be opened."); });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [item.id, can.download]);

  async function say() {
    if (!note.trim() || busy) return;
    setBusy(true);
    try { await change({ note: note.trim() }); setNote(""); requestAnimationFrame(() => end.current?.scrollIntoView({ block: "nearest" })); } catch { /* The notice explains it; the words stay here. */ } finally { setBusy(false); }
  }
  return (
    <SidePanel label={`Applicant: ${item.name}`} onClose={onClose} className="sm:w-[min(1040px,calc(100vw-24px))]"
      top={<><span className="truncate">{item.jobTitle}</span><span className="ml-auto flex items-center gap-1">
        {resume ? <a href={resume.url} download={resume.name} className={iconButton} aria-label="Download resume" title="Download resume. It has not been scanned for viruses."><Download className="size-4" aria-hidden="true" /></a> : null}
        {can.delete ? <Popover.Root onOpenChange={() => setSure(false)}><Popover.Trigger asChild><button type="button" className={iconButton} aria-label="More actions"><MoreHorizontal className="size-[18px]" aria-hidden="true" /></button></Popover.Trigger>
          <Popover.Portal><Popover.Content align="end" sideOffset={6} onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }} className="maple-workspace maple-studio z-[60] w-64 rounded-xl border border-border bg-popover p-1 text-sm shadow-[0_12px_32px_-8px_rgba(60,30,42,0.22)] outline-none">
            {sure ? <div className="p-2"><p>Delete {item.name}&apos;s details and resume for good? This cannot be undone.</p><button type="button" disabled={busy} onClick={() => { setBusy(true); void remove().catch(() => setBusy(false)); }} className="mt-3 min-h-9 rounded-lg bg-destructive px-3 font-medium text-white disabled:opacity-50">Delete application</button></div>
              : <button type="button" onClick={() => setSure(true)} className="flex min-h-9 w-full items-center rounded-lg px-2.5 text-left text-destructive outline-none hover:bg-muted focus-visible:bg-muted">Delete application</button>}
          </Popover.Content></Popover.Portal></Popover.Root> : null}
      </span></>}>
      <div className="quiet-scroll grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:overflow-hidden">
        <div className="order-2 p-4 pt-2 md:order-1 md:min-h-0 md:p-5 md:pr-0 md:pt-3">
          {!can.download ? <p className="rounded-xl bg-muted p-5 text-sm leading-6">You can see this application but not the resume. Ask an Owner for the Job applications download permission.</p>
            : failed ? <p role="alert" className="rounded-xl bg-muted p-5 text-sm text-destructive">{failed}</p>
            : resume ? <>
              <iframe title={`Resume of ${item.name}`} src={`${resume.url}#view=FitH&navpanes=0`} className="hidden size-full min-h-[520px] rounded-xl border border-border bg-[#f6f3f5] md:block" />
              {/* Phones open a PDF in their own reader; an embedded one shows only its first page. */}
              <a href={resume.url} target="_blank" className={`${quiet} w-full border border-border md:hidden`}>Open resume</a>
            </> : <div role="status" className="flex h-24 items-center justify-center rounded-xl bg-[#f6f3f5] text-sm text-muted-foreground md:h-full">Opening resume…</div>}
        </div>
        <div className="order-1 flex min-h-0 flex-col md:order-2">
          <div className="quiet-scroll min-h-0 flex-1 px-4 pt-2 md:overflow-y-auto md:px-5 md:pb-5 md:pt-3">
            <div className="flex items-center gap-3"><Avatar person={asPerson(item)} size={44} /><div className="min-w-0"><h2 className="break-words text-xl font-semibold leading-tight tracking-[-0.015em]">{item.name}</h2><p className="text-sm text-muted-foreground">Applied {ago(item.appliedAt)}</p></div></div>
            <Picker label={`Stage: ${stageLabel(item.status)}`} value={item.status} disabled={!can.update} options={stages.map((s) => ({ value: s.id, label: s.label, icon: <StageDot stage={s.id} /> }))} onPick={(v) => void change({ status: v as Stage }).catch(() => {})}
              className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#f6f3f5] px-3 text-sm font-medium outline-none transition-colors hover:bg-[#ebe6e9] focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-[#f6f3f5]"><StageDot stage={item.status} />{stageLabel(item.status)}</Picker>
            <dl className="mt-5 space-y-2.5 text-sm">
              {[["Email", <a key="e" href={`mailto:${item.email}`}>{item.email}</a>], ["Phone", <a key="p" href={`tel:${item.phone.replace(/[^+\d]/g, "")}`}>{item.phone}</a>], ...(link ? [["Portfolio", <a key="l" href={link} target="_blank" rel="noopener noreferrer nofollow">{link.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}</a>]] : [])].map(([k, v]) => (
                <div key={k as string} className="grid grid-cols-[76px_minmax(0,1fr)]"><dt className="text-muted-foreground">{k}</dt><dd className="break-all [&_a]:underline [&_a]:decoration-[#c9bfc5] [&_a]:underline-offset-4 hover:[&_a]:decoration-current">{v}</dd></div>
              ))}
            </dl>
            {item.message ? <section className="mt-6"><h3 className="text-sm font-semibold">Their message</h3><p className="mt-1.5 whitespace-pre-wrap break-words text-[15px] leading-7">{item.message}</p></section> : null}
            {item.answers?.length ? <section className="mt-6"><h3 className="text-sm font-semibold">Their answers</h3>
              <dl className="mt-2 space-y-3.5">{item.answers.map((a, i) => <div key={i}><dt className="text-sm leading-5 text-muted-foreground">{a.question}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-6">{/^https?:\/\/\S+$/i.test(a.answer) ? <a href={a.answer} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-[#c9bfc5] underline-offset-4 hover:decoration-current">{a.answer.replace(/^https?:\/\/(www\.)?/i, "")}</a> : /^\d{4}-\d\d-\d\d$/.test(a.answer) ? new Date(a.answer + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : a.answer}</dd></div>)}</dl></section> : null}
            <section aria-label="Notes" className="mt-6 pb-4"><h3 className="text-sm font-semibold">Notes</h3>
              {item.history.length ? <ol className="mt-3 space-y-3.5">{item.history.map((h, i) => {
                const moved = h.status !== (item.history[i - 1]?.status ?? "new"), who = h.by.split("@")[0];
                return <li key={i} className="text-sm"><p className="text-muted-foreground"><span className="font-medium text-foreground">{who}</span> {moved ? `moved them to ${stageLabel(h.status)}` : "wrote"} <time dateTime={h.at} className="text-xs">{ago(h.at)}</time></p>{h.note ? <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-6">{h.note}</p> : null}</li>;
              })}</ol> : <p className="mt-1.5 text-sm text-muted-foreground">{can.update ? "Only people who can see applications can read these." : "No notes yet."}</p>}
              <div ref={end} />
            </section>
          </div>
          {can.update ? <div className="shrink-0 px-4 pb-4 md:px-5 md:pb-5"><div className="flex items-end gap-2 rounded-xl border border-input bg-background p-1.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
            <textarea rows={1} value={note} maxLength={2000} disabled={busy} aria-label="Write a note" placeholder="Write a note" onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void say(); } }} className="field-sizing-content max-h-36 min-h-9 w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-6 outline-none placeholder:text-muted-foreground" />
            <button type="button" disabled={busy || !note.trim()} aria-label="Save note" onClick={() => void say()} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35"><ArrowUp className="size-4" aria-hidden="true" /></button>
          </div></div> : null}
        </div>
      </div>
    </SidePanel>
  );
}
