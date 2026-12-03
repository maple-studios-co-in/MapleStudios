"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Plus, Upload, LayoutGrid, List } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card as SalesCard, CardContent } from "@/components/ui/card";
import { canAccess } from "@/lib/admin/permissions";
import { EmptyState, useAdmin } from "../AdminShell";
import { Badge, Btn, Card, Check, Input, PageHead, Select, Spinner, Table, Td, Tr, useToast } from "../cms/ui";
import { useAction, useApi, useList } from "./api";
import ImportWizard from "./ImportWizard";
import LeadDrawer from "./LeadDrawer";
import SegmentsManager from "./Segments";
import { ErrorText, Muted, Pager, cap, fmtIst, fullName, growthTone, useDebounced } from "./shared";
import { EMPTY_FILTERS, filterParams, fromLeadFilter, toLeadFilter, type Filters } from "./leadFilter";
import { LEAD_STAGES, type BulkResult, type Lead, type LeadAssignee, type LeadFilter, type LeadStage, type Segment } from "./types";

const splitCsv = (s: string) =>
  s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

const LIMIT = 50;

const STAGE_OPTIONS = [
  { value: "", label: "All stages" },
  ...LEAD_STAGES.map((s) => ({ value: s, label: cap(s) })),
];

const SORTS = [
  { value: "nextAction", label: "Follow-up date" },
  { value: "updatedAt", label: "Recently updated" },
  { value: "createdAt", label: "Recently added" },
  { value: "company", label: "Company A–Z" },
];

export default function Leads() {
  const api = useApi();
  const searchParams = useSearchParams();
  const linkedLead = searchParams.get("lead");
  const { account } = useAdmin();
  const { show, node: toast } = useToast();
  const { busy, run } = useAction(show);

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sort, setSort] = useState("nextAction");
  const [queue, setQueue] = useState<LeadFilter["followUp"] | "">("today");
  const [ownerId, setOwnerId] = useState("");
  const [view, setView] = useState<"list" | "cards">("list");
  const assignees = useList<LeadAssignee>(canAccess(account, "leads", "assign") ? "/leads/assignees" : null);
  const ownerLabel = (lead: Lead) => !lead.ownerId ? "Unassigned" : lead.ownerId === account?.id ? "You" : assignees.items.find((a) => a.id === lead.ownerId)?.name ?? "Assigned account";
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const q = useDebounced(filters.q, 300);

  const leadFilter = useMemo(() => ({ ...toLeadFilter({ ...filters, q }), ...(ownerId ? { ownerId } : {}), ...(queue ? { followUp: queue } : {}) }), [filters, q, ownerId, queue]);
  const params = useMemo(
    () => ({ ...filterParams(leadFilter), ownerId: ownerId || undefined, followUp: queue || undefined, page, limit: LIMIT, sort }),
    [leadFilter, ownerId, queue, page, sort]
  );

  const list = useList<Lead>("/leads", params);
  const segments = useList<Segment>(canAccess(account, "segments", "read") ? "/segments" : null);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | "new" | null>(null);
  useEffect(() => { if (linkedLead && /^[a-f0-9]{24}$/i.test(linkedLead)) setOpen(linkedLead.toLowerCase()); }, [linkedLead]);
  const [importing, setImporting] = useState(false);
  const [managing, setManaging] = useState(false);

  const setFilter = useCallback(<K extends keyof Filters>(k: K, v: Filters[K]) => {
    setFilters((f) => ({ ...f, [k]: v }));
    setPage(1);
  }, []);

  const applySegment = (s: Segment | null) => {
    setFilters(s ? fromLeadFilter(s.filter) : EMPTY_FILTERS);
    setOwnerId(s?.filter.ownerId ?? "");
    setQueue(s?.filter.followUp ?? "");
    setSelected(new Set());
    setPage(1);
  };

  const pageIds = list.items.map((l) => l.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPage) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const bulk = async (
    body: { set?: { stage?: LeadStage; ownerId?: string | null }; addTags?: string[]; removeTags?: string[] },
    label: string
  ) => {
    const ok = await run("bulk", async () => {
      const res = await api.request<BulkResult>("POST", "/leads/bulk", { ids: [...selected], ...body });
      show(`${label} on ${res.updated} lead${res.updated === 1 ? "" : "s"}`);
      await list.reload();
    });
    if (ok) setSelected(new Set());
  };

  const exportCsv = () =>
    run(
      "export",
      () =>
        api.download(
          "/leads.csv",
          `maple-leads-${new Date().toISOString().slice(0, 10)}.csv`,
          { ...filterParams(leadFilter), ownerId: ownerId || undefined, followUp: queue || undefined }
        ),
      "Export started"
    );

  const stageValue = filters.stage.length === 1 ? filters.stage[0] : filters.stage.length ? "__several" : "";
  const stageOptions =
    filters.stage.length > 1
      ? [{ value: "__several", label: `${filters.stage.length} stages (from segment)` }, ...STAGE_OPTIONS]
      : STAGE_OPTIONS;

  const activeFilters = Object.keys(leadFilter).length;

  return (
    <>
      <PageHead
        title="Sales follow-ups"
        sub="Research potential customers, assign a sales owner, and keep the next follow-up clear."
        action={
          <>
            <Btn onClick={exportCsv} disabled={busy === "export" || list.items.length === 0 || !canAccess(account, "leads", "export")}>
              <Download size={12} /> Export CSV
            </Btn>
            <Btn onClick={() => setImporting(true)} disabled={!canAccess(account, "leads", "import") || !canAccess(account, "leads", "create")}>
              <Upload size={12} /> Import CSV
            </Btn>
            <Btn variant="primary" onClick={() => setOpen("new")} disabled={!canAccess(account, "leads", "create")}>
              <Plus size={13} /> New lead
            </Btn>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Follow-up queues">
        {[{ value: "overdue", label: "Overdue" }, { value: "today", label: "Today" }, { value: "waiting", label: "Waiting for client" }, { value: "upcoming", label: "Upcoming" }, { value: "unassigned", label: "Unassigned" }, { value: "", label: "All leads" }].map((tab) => (
          <Button key={tab.value} variant={queue === tab.value ? "default" : "outline"} size="sm" aria-pressed={queue === tab.value} onClick={() => { setQueue(tab.value as LeadFilter["followUp"] | ""); setPage(1); setSelected(new Set()); }}>{tab.label}</Button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <Button size="icon-sm" variant={view === "list" ? "secondary" : "ghost"} aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}><List /></Button>
          <Button size="icon-sm" variant={view === "cards" ? "secondary" : "ghost"} aria-label="Card view" aria-pressed={view === "cards"} onClick={() => setView("cards")}><LayoutGrid /></Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-[#76695c]">Follow-up dates use IST. Queues exclude won, lost and unsubscribed leads; All leads includes every stage.</p>
      {queue === "waiting" && <p className="mb-3 text-xs text-[#76695c]">The latest manually logged outcome is Waiting. Leads remain here until another outcome is recorded or the lead is closed.</p>}
      {/* ——— filter bar ——— */}
      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <Input
            value={filters.q}
            onChange={(e) => setFilter("q", e.target.value)}
            placeholder="Search name, company, email…"
            aria-label="Search leads"
          />
          <Select
            aria-label="Stage"
            value={stageValue}
            onChange={(e) => setFilter("stage", e.target.value && e.target.value !== "__several" ? [e.target.value as LeadStage] : [])}
            options={stageOptions}
          />
          <Input
            value={filters.tags}
            onChange={(e) => setFilter("tags", e.target.value)}
            placeholder="Tags (any of, comma-separated)"
            aria-label="Tags"
          />
          <Select aria-label="Responsible account filter" value={ownerId} onChange={(e) => { setOwnerId(e.target.value); setPage(1); }} options={[
            { value: "", label: "All visible accounts" },
            ...(account ? [{ value: account.id, label: "Assigned to me" }] : []),
            ...assignees.items.filter((a) => a.id !== account?.id).map((a) => ({ value: a.id, label: a.name })),
          ]} />
          <Select
            aria-label="Saved segment"
            value=""
            onChange={(e) => {
              const s = segments.items.find((x) => x.id === e.target.value) ?? null;
              if (s) applySegment(s);
            }}
            options={[
              { value: "", label: segments.items.length ? "Apply a segment…" : "No segments saved" },
              ...segments.items.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            type="button"
            onClick={() => setMore((v) => !v)}
            className="cursor-pointer font-sans-luxury text-[11px] font-bold uppercase tracking-[0.12em] text-[#741a14] hover:underline"
          >
            {more ? "Fewer filters" : "More filters"}
          </button>
          <button
            type="button"
            onClick={() => setManaging(true)}
            disabled={!canAccess(account, "segments", "read")}
            className="cursor-pointer font-sans-luxury text-[11px] font-bold uppercase tracking-[0.12em] text-[#741a14] hover:underline"
          >
            Segments ({segments.items.length})
          </button>
          {activeFilters ? (
            <button
              type="button"
              onClick={() => applySegment(null)}
              className="cursor-pointer font-sans-luxury text-[11px] font-bold uppercase tracking-[0.12em] text-[#8b8178] hover:text-[#741a14]"
            >
              Clear filters
            </button>
          ) : null}
          <span className="ml-auto">
            <Muted>
              {list.meta ? `${list.meta.total} lead${list.meta.total === 1 ? "" : "s"}` : ""}
            </Muted>
          </span>
          <div className="w-[180px]">
            <Select
              aria-label="Sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              options={SORTS}
            />
          </div>
        </div>

        {more ? (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#d8c3a5]/45 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              value={filters.industry}
              onChange={(e) => setFilter("industry", e.target.value)}
              placeholder="Industry"
              aria-label="Industry"
            />
            <Input
              value={filters.city}
              onChange={(e) => setFilter("city", e.target.value)}
              placeholder="City"
              aria-label="City"
            />
            <Check label="Has email" checked={filters.hasEmail} onChange={(v) => setFilter("hasEmail", v)} />
            <Check label="Has phone" checked={filters.hasPhone} onChange={(v) => setFilter("hasPhone", v)} />
          </div>
        ) : null}
      </Card>

      {/* ——— bulk bar ——— */}
      {selected.size > 0 ? (
        <BulkBar
          count={selected.size}
          busy={busy === "bulk"}
          onClear={() => setSelected(new Set())}
          onStage={(stage) => bulk({ set: { stage } }, "Stage set")}
          onOwner={(ownerId) => bulk({ set: { ownerId } }, "Account assigned")}
          assignees={assignees.items}
          onAddTags={(tags) => bulk({ addTags: tags }, "Tags added")}
          onRemoveTags={(tags) => bulk({ removeTags: tags }, "Tags removed")}
        />
      ) : null}

      <ErrorText>{list.error}</ErrorText>

      {list.loading ? (
        <Spinner />
      ) : list.items.length === 0 ? (
        <EmptyState>
          {activeFilters || queue || ownerId
            ? "No leads match these filters."
            : "No leads yet — import a CSV or add the first one by hand."}
        </EmptyState>
      ) : (
        <>
          {view === "cards" ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list.items.map((lead) => (
                <SalesCard key={lead.id} className="border-[#d8c3a5]/50 bg-[#fff8ed] py-0 shadow-none">
                  <CardContent className="p-4">
                    <div className="mb-3 flex items-start justify-between gap-2"><button className="text-left text-sm font-semibold hover:underline" onClick={() => setOpen(lead.id)}>{fullName(lead)}</button><Badge tone={growthTone(lead.stage)}>{cap(lead.stage)}</Badge></div>
                    <p className="truncate text-xs text-[#76695c]">{lead.company || lead.email || lead.phone}</p>
                    <p className="mt-3 line-clamp-2 text-sm">{lead.nextAction?.note || "Choose the next step"}</p>
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#76695c]"><span>{lead.nextAction?.at ? fmtIst(lead.nextAction.at) : "Not scheduled"}</span><span>{ownerLabel(lead)}</span></div>
                    <Button className="mt-3 w-full" size="sm" variant="outline" onClick={() => setOpen(lead.id)}>Open lead</Button>
                  </CardContent>
                </SalesCard>
              ))}
            </div>
          ) : <Table head={["", "Contact / company", "Stage", "Responsible account", "Next follow-up (IST)"]} empty="No leads match.">
            {list.items.map((l) => (
              <Tr key={l.id}>
                <Td className="w-[36px]"><input type="checkbox" checked={selected.has(l.id)} onChange={() => toggle(l.id)} aria-label={`Select ${fullName(l)}`} className="h-[15px] w-[15px] accent-[#741a14]" /></Td>
                <Td className="max-w-[260px]"><button onClick={() => setOpen(l.id)} className="text-left font-medium text-[#11100e] hover:underline">{fullName(l)}</button><span className="block truncate text-xs text-[#76695c]">{l.company || l.email || l.phone}</span></Td>
                <Td><Badge tone={growthTone(l.stage)}>{cap(l.stage)}</Badge>{l.suppressed ? <span className="ml-1"><Badge tone="archived">Suppressed</Badge></span> : null}</Td>
                <Td><span>{ownerLabel(l)}</span>{!l.ownerId && l.owner ? <span className="block text-xs text-[#76695c]">Legacy: {l.owner}</span> : null}</Td>
                <Td className="max-w-[300px]"><button onClick={() => setOpen(l.id)} className="text-left hover:underline"><span className="block tabular-nums">{l.nextAction?.at ? fmtIst(l.nextAction.at) : "Not scheduled"}</span>{l.nextAction?.note ? <span className="block truncate text-xs text-[#76695c]">{l.nextAction.note}</span> : null}</button></Td>
              </Tr>
            ))}
          </Table>}
          <div className="mt-2 flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 font-sans-luxury text-[11.5px] text-[#8b8178]">
              <input
                type="checkbox"
                checked={allOnPage}
                onChange={toggleAll}
                className="h-[14px] w-[14px] cursor-pointer accent-[#741a14]"
              />
              Select all on this page
            </label>
          </div>
          <Pager meta={list.meta} page={page} onPage={setPage} />
        </>
      )}

      {open ? (
        <LeadDrawer
          key={open}
          leadId={open}
          onClose={() => setOpen(null)}
          onChanged={() => void list.reload()}
          show={show}
        />
      ) : null}

      {importing ? (
        <ImportWizard
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false);
            void list.reload();
            void segments.reload();
          }}
          show={show}
        />
      ) : null}

      {managing ? (
        <SegmentsManager
          segments={segments.items}
          current={leadFilter}
          onApply={(s) => {
            applySegment(s);
            setManaging(false);
          }}
          onChanged={() => void segments.reload()}
          onClose={() => setManaging(false)}
          show={show}
        />
      ) : null}

      {toast}
    </>
  );
}

/* ————— bulk bar ————— */

function BulkBar({
  count,
  busy,
  onClear,
  onStage,
  onOwner,
  assignees,
  onAddTags,
  onRemoveTags,
}: {
  count: number;
  busy: boolean;
  onClear: () => void;
  onStage: (s: LeadStage) => void;
  onOwner: (ownerId: string | null) => void;
  assignees: LeadAssignee[];
  onAddTags: (tags: string[]) => void;
  onRemoveTags: (tags: string[]) => void;
}) {
  const { account } = useAdmin();
  const canUpdate = canAccess(account, "leads", "update");
  const canAssign = canUpdate && canAccess(account, "leads", "assign");
  const canConsent = canAccess(account, "leads", "consent");
  const [stage, setStage] = useState<string>("");
  const [owner, setOwner] = useState("");
  const [add, setAdd] = useState("");
  const [remove, setRemove] = useState("");

  return (
    <div className="mb-4 rounded-[12px] border-2 border-[#741a14] bg-[#fff8ed] px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-[#741a14] px-3 py-1 font-sans-luxury text-[11px] font-bold uppercase tracking-[0.16em] text-[#fff8ed]">
          {count} selected
        </span>

        <div className="flex items-center gap-1.5">
          <div className="w-[150px]">
            <Select
              aria-label="Set stage"
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              options={[{ value: "", label: "Set stage…" }, ...LEAD_STAGES.filter((s) => canConsent || s !== "unsubscribed").map((s) => ({ value: s, label: cap(s) }))]}
            />
          </div>
          <Btn disabled={!stage || busy || !canUpdate} onClick={() => onStage(stage as LeadStage)}>
            Apply
          </Btn>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="w-[130px]">
            <Select aria-label="Set responsible account" disabled={!canAssign} value={owner} onChange={(e) => setOwner(e.target.value)} options={[{ value: "", label: "Choose account…" }, { value: "__clear", label: "Unassign" }, ...assignees.map((a) => ({ value: a.id, label: a.name }))]} />
          </div>
          <Btn disabled={!owner.trim() || busy || !canAssign} onClick={() => onOwner(owner === "__clear" ? null : owner)}>
            Set
          </Btn>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="w-[200px]">
            <Input
              aria-label="Add tags"
              value={add}
              onChange={(e) => setAdd(e.target.value)}
              placeholder="Add tags, comma-separated"
            />
          </div>
          <Btn
            disabled={!splitCsv(add).length || busy || !canUpdate}
            onClick={() => {
              onAddTags(splitCsv(add));
              setAdd("");
            }}
          >
            Add
          </Btn>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="w-[160px]">
            <Input
              aria-label="Remove tags"
              value={remove}
              onChange={(e) => setRemove(e.target.value)}
              placeholder="Remove tags"
            />
          </div>
          <Btn
            disabled={!splitCsv(remove).length || busy || !canUpdate}
            onClick={() => {
              onRemoveTags(splitCsv(remove));
              setRemove("");
            }}
          >
            Remove
          </Btn>
        </div>

        <button
          onClick={onClear}
          className="ml-auto cursor-pointer font-sans-luxury text-[11px] font-bold uppercase tracking-[0.12em] text-[#8b8178] hover:text-[#741a14]"
        >
          Clear selection
        </button>
      </div>
    </div>
  );
}
