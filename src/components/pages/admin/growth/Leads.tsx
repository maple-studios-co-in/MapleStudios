"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { Bookmark, Download, LayoutGrid, List, MoreHorizontal, Plus, Search, SlidersHorizontal, Tags, Upload, X } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { canAccess } from "@/lib/admin/permissions";
import { usePhone } from "@/lib/admin/use-phone";
import { cn } from "@/lib/utils";
import { useAdmin } from "../AdminShell";
import { Btn, Input, Select, useToast } from "../cms/ui";
import { useAction, useApi, useList } from "./api";
import ImportWizard from "./ImportWizard";
import LeadDrawer from "./LeadDrawer";
import LeadList from "./LeadList";
import { plain, quiet, solid } from "./LeadPanel";
import OfferList from "./OfferList";
import OfferPicker, { Offers, useOffers } from "./OfferPicker";
import { asOffer, splitOffers, type Offer } from "./offers";
import SegmentsManager from "./Segments";
import { Pager, cap, useDebounced } from "./shared";
import { EMPTY_FILTERS, filterParams, fromLeadFilter, toLeadFilter, type Filters } from "./leadFilter";
import { chips, queues, whyEmpty, type Queue } from "./leadView";
import { LEAD_STAGES, type BulkResult, type Lead, type LeadAssignee, type LeadStage, type Segment } from "./types";

const splitCsv = (s: string) =>
  s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

const LIMIT = 50;

const SORTS = [
  { value: "nextAction", label: "Follow-up" },
  { value: "updatedAt", label: "Last change" },
  { value: "createdAt", label: "Date added" },
  { value: "company", label: "Company" },
];
const control = "h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base outline-none transition-shadow placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 sm:text-sm";
const tool = "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm outline-none transition-colors hover:bg-[#f5f2f4] focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9";

export default function Leads() {
  const api = useApi();
  const linkedLead = useSearchParams().get("lead");
  const { account } = useAdmin();
  const { show, node: toast } = useToast();
  const { busy, run } = useAction(show);
  const phone = usePhone();

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sort, setSort] = useState("nextAction");
  const [queue, setQueue] = useState<Queue>("today");
  const [ownerId, setOwnerId] = useState("");
  // Cards suit a phone and lines suit a desk, until someone says otherwise.
  const [chosen, setChosen] = useState<"list" | "cards">();
  const view = chosen ?? (phone ? "cards" : "list");
  const canUpdate = canAccess(account, "leads", "update"), canCreate = canAccess(account, "leads", "create");
  const canExport = canAccess(account, "leads", "export"), canImport = canCreate && canAccess(account, "leads", "import"), canSegments = canAccess(account, "segments", "read");
  const assignees = useList<LeadAssignee>(canAccess(account, "leads", "assign") ? "/leads/assignees" : null);
  const ownerLabel = (lead: Lead) => !lead.ownerId ? "Nobody yet" : lead.ownerId === account?.id ? "You" : assignees.items.find((a) => a.id === lead.ownerId)?.name ?? "Another account";
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  // Every key press would otherwise be a search.
  const settled = useDebounced(filters, 300);

  const matching = useMemo(() => ({ ...toLeadFilter(settled), ...(ownerId ? { ownerId } : {}) }), [settled, ownerId]);
  const leadFilter = useMemo(() => ({ ...matching, ...(queue ? { followUp: queue } : {}) }), [matching, queue]);
  const params = useMemo(() => ({ ...filterParams(leadFilter), page, limit: LIMIT, sort }), [leadFilter, page, sort]);

  const list = useList<Lead>("/leads", params);
  const segments = useList<Segment>(canSegments ? "/segments" : null);
  const offers = useList<Offer>("/leads/offers");
  const canOffers = canAccess(account, "leads", "assign");
  const filtered = Object.keys(matching).length > 0;
  // Counted only when the list is empty. The server counts what this person may see, never the whole book.
  const none = !list.loading && !list.error && list.meta?.total === 0;
  const everything = useList<Lead>(none ? "/leads" : null, { limit: 1 });
  const elsewhere = useList<Lead>(none && filtered && queue ? "/leads" : null, { ...filterParams(matching), limit: 1 });

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | "new" | null>(null);
  useEffect(() => { if (linkedLead && /^[a-f0-9]{24}$/i.test(linkedLead)) setOpen(linkedLead.toLowerCase()); }, [linkedLead]);
  const [importing, setImporting] = useState(false);
  const [managing, setManaging] = useState(false), [listing, setListing] = useState(false);
  const panelId = useId(), search = useRef<HTMLInputElement>(null), strip = useRef<HTMLDivElement>(null);
  // On a phone the queues scroll sideways; the one in use is never out of sight.
  useEffect(() => { strip.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [queue]);

  const change = useCallback((patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setSelected(new Set());
    setPage(1);
  }, []);
  const toQueue = (next: Queue) => { setQueue(next); setPage(1); setSelected(new Set()); };
  const clear = () => { change(EMPTY_FILTERS); setOwnerId(""); };
  const applySegment = (s: Segment) => {
    change(fromLeadFilter(s.filter));
    setOwnerId(s.filter.ownerId ?? "");
    setQueue(s.filter.followUp ?? "");
  };
  const closeLead = () => {
    setOpen(null);
    // A link to a lead has done its work; left behind, it would not open the same lead twice.
    if (linkedLead) window.history.replaceState(null, "", window.location.pathname);
  };

  const pageIds = list.items.map((l) => l.id);
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev), all = pageIds.every((id) => prev.has(id));
      pageIds.forEach((id) => (all ? next.delete(id) : next.add(id)));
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
      () => api.download("/leads.csv", `maple-leads-${new Date().toISOString().slice(0, 10)}.csv`, filterParams(leadFilter)),
      "Export started"
    );

  const ownerName = ownerId ? (ownerId === account?.id ? "you" : assignees.items.find((a) => a.id === ownerId)?.name ?? "another account") : "";
  const shown = chips(filters, ownerName, (s) => cap(s), (t) => asOffer(t, offers.items));
  const empty = whyEmpty({ queue, filtered, total: everything.meta?.total, matching: elsewhere.meta?.total });
  const stages = filters.stage.length > 1 ? "__several" : filters.stage[0] ?? "";
  const extras = [
    canImport && { label: "Import from a CSV file", icon: Upload, act: () => setImporting(true) },
    canExport && { label: "Export this list as CSV", icon: Download, act: exportCsv, off: busy === "export" || !list.items.length },
    canSegments && { label: `Saved segments${segments.items.length ? ` (${segments.items.length})` : ""}`, icon: Bookmark, act: () => setManaging(true) },
    canOffers && { label: "Products and services", icon: Tags, act: () => setListing(true) },
  ].filter((x) => !!x);

  return (
    <Offers.Provider value={offers.items}>
      <div className="maple-workspace maple-studio text-foreground">
        <div className="flex items-center gap-2">
          <h1 id="leads-title" tabIndex={-1} className="mr-auto text-[26px] font-semibold tracking-[-0.02em] outline-none">Leads</h1>
          {extras.length ? (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger className={cn(tool, "px-2.5")} aria-label="More: import, export, segments and services" title="More"><MoreHorizontal className="size-5" aria-hidden="true" /></DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={6} className="maple-workspace maple-studio z-40 min-w-60 rounded-xl border border-border bg-popover p-1 text-foreground shadow-[0_12px_32px_-8px_rgba(60,30,42,0.22)] outline-none">
                {extras.map(({ label, icon: Icon, act, ...x }) => <DropdownMenu.Item key={label} disabled={"off" in x && x.off} onSelect={() => void act()} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none data-[disabled]:cursor-default data-[highlighted]:bg-muted data-[disabled]:opacity-45"><Icon className="size-4 text-muted-foreground" aria-hidden="true" />{label}</DropdownMenu.Item>)}
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu.Root>
          ) : null}
          {canCreate ? <button type="button" className={solid} onClick={() => setOpen("new")}><Plus className="size-4" aria-hidden="true" />New lead</button> : null}
        </div>

        <div ref={strip} className="-mx-5 mt-4 flex scroll-px-5 gap-1 overflow-x-auto px-5 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden" role="group" aria-label="Show leads by follow-up">
          {queues.map((q) => <button key={q.id} type="button" aria-pressed={queue === q.id} onClick={() => toQueue(q.id)} className={cn(tool, queue === q.id ? "bg-accent font-medium text-accent-foreground hover:bg-accent" : "text-muted-foreground hover:text-foreground")}>{q.label}</button>)}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-full sm:max-w-xs sm:basis-auto"><span className="sr-only">Search leads</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input ref={search} type="search" value={filters.q} onChange={(e) => change({ q: e.target.value })} placeholder="Search name, company or email" className={cn(control, "pl-9")} /></label>
          <button type="button" aria-expanded={more} aria-controls={panelId} onClick={() => setMore(!more)} className={cn(tool, "border border-input", more && "bg-muted")}><SlidersHorizontal className="size-4" aria-hidden="true" />Filters{shown.length ? <span className="rounded-md bg-accent px-1.5 text-xs font-medium leading-5 text-accent-foreground">{shown.length}<span className="sr-only"> in use</span></span> : null}</button>
          <select aria-label="Sort by" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className={cn(control, "w-auto flex-1 cursor-pointer sm:h-9 sm:flex-none")}>{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
          <div className="flex rounded-lg bg-[#f5f2f4] p-0.5 sm:ml-auto" role="group" aria-label="View">
            {([["list", "List", List], ["cards", "Cards", LayoutGrid]] as const).map(([id, label, Icon]) => <button key={id} type="button" aria-label={label} title={label} aria-pressed={view === id} onClick={() => setChosen(id)} className={cn("inline-flex size-9 items-center justify-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:size-8", view === id ? "bg-white shadow-[0_1px_2px_rgba(60,30,42,0.14)]" : "text-muted-foreground hover:text-foreground")}><Icon className="size-4" aria-hidden="true" /></button>)}
          </div>
        </div>

        {more ? (
          <section id={panelId} aria-label="Filters" className="mt-3 grid gap-3 rounded-xl bg-[#f8f5f7] p-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-3"><p className="mb-2 text-sm font-medium">Could use any of</p><OfferPicker tags={splitCsv(filters.tags)} onChange={(v) => change({ tags: v.join(", ") })} className="gap-x-8 lg:grid-cols-[auto_1fr_1fr]" /></div>
            <Box label="Stage"><select value={stages} onChange={(e) => { if (e.target.value !== "__several") change({ stage: e.target.value ? [e.target.value as LeadStage] : [] }); }} className={control}>{filters.stage.length > 1 ? <option value="__several">{filters.stage.length} stages</option> : null}<option value="">Any stage</option>{LEAD_STAGES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></Box>
            <Box label="Owner"><select value={ownerId} onChange={(e) => { setOwnerId(e.target.value); setSelected(new Set()); setPage(1); }} className={control}><option value="">Anyone</option>{account ? <option value={account.id}>You</option> : null}{assignees.items.filter((a) => a.id !== account?.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Box>
            {segments.items.length ? <Box label="Use a saved segment"><select value="" onChange={(e) => { const s = segments.items.find((x) => x.id === e.target.value); if (s) applySegment(s); }} className={control}><option value="">Choose one</option>{segments.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Box> : null}
            <Box label="Other tags"><OtherTags value={filters.tags} onChange={(tags) => change({ tags })} /></Box>
            <Box label="Industry"><input value={filters.industry} onChange={(e) => change({ industry: e.target.value })} className={control} /></Box>
            <Box label="City"><input value={filters.city} onChange={(e) => change({ city: e.target.value })} className={control} /></Box>
            <div className="flex flex-wrap items-end gap-x-5">{([["hasEmail", "Has an email"], ["hasPhone", "Has a phone number"]] as const).map(([key, label]) => <label key={key} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={filters[key]} onChange={(e) => change({ [key]: e.target.checked })} className="size-[18px] accent-primary" />{label}</label>)}</div>
          </section>
        ) : null}

        {shown.length ? (
          <ul aria-label="Filters in use" className="mt-3 flex flex-wrap items-center gap-1.5">
            {shown.map((c) => <li key={c.key}><button type="button" onClick={() => { if (c.without === "owner") { setOwnerId(""); setSelected(new Set()); setPage(1); } else change(c.without); search.current?.focus({ preventScroll: true }); }} aria-label={`Remove filter: ${c.label}`} className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg bg-accent px-2.5 text-sm text-accent-foreground outline-none hover:bg-[#f6e3e9] focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"><span className="truncate">{c.label}</span><X className="size-3.5 shrink-0" aria-hidden="true" /></button></li>)}
            <li><button type="button" className={cn(quiet, "sm:min-h-8")} onClick={clear}>Clear all</button></li>
          </ul>
        ) : null}
        <p className="mb-3 mt-4 text-sm text-muted-foreground"><span role="status">{list.meta && !none ? `${list.meta.total.toLocaleString("en-IN")} ${list.meta.total === 1 ? "lead" : "leads"}. ` : ""}</span>{queue === "waiting" ? "The last outcome logged was Waiting." : queue ? "Dates are in India time. Won, lost and unsubscribed leads are only in All leads." : "Every stage, including won and lost."}</p>

        {selected.size > 0 ? (
          <BulkBar
            count={selected.size}
            busy={busy === "bulk"}
            onClear={() => setSelected(new Set())}
            onStage={(stage) => bulk({ set: { stage } }, "Stage set")}
            onOwner={(ownerId) => bulk({ set: { ownerId } }, "Owner set")}
            assignees={assignees.items}
            onAddTags={(tags) => bulk({ addTags: tags }, "Tags added")}
            onRemoveTags={(tags) => bulk({ removeTags: tags }, "Tags removed")}
          />
        ) : null}

        {list.error ? <p role="alert" className="mb-4 flex flex-wrap items-center gap-x-1 text-sm text-destructive">{list.error}<button type="button" className={quiet} onClick={() => { void list.reload(); void offers.reload(); }}>Try again</button></p> : null}

        {list.loading ? (
          <div role="status" aria-label="Loading leads" className="space-y-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
        ) : none ? (
          <div className="py-12 sm:py-16">
            <h2 className="text-lg font-semibold">{empty.title}</h2>
            {empty.body ? <p className="mt-1.5 max-w-md text-[15px] leading-6 text-muted-foreground">{empty.body}</p> : null}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {empty.act === "all" ? <button type="button" className={solid} onClick={() => toQueue("")}>{empty.label}</button> : empty.act === "clear" ? <button type="button" className={solid} onClick={clear}>{empty.label}</button> : empty.act === "new" && canCreate ? <button type="button" className={solid} onClick={() => setOpen("new")}>Add a lead</button> : null}
              {empty.also ? <button type="button" className={quiet} onClick={clear}>Clear search and filters</button> : null}
              {empty.act === "new" && canImport ? <button type="button" className={quiet} onClick={() => setImporting(true)}>Import from a CSV file</button> : null}
            </div>
          </div>
        ) : list.items.length ? (
          <>
            <LeadList items={list.items} view={view} selected={selected} canSelect={canUpdate} onToggle={toggle} onToggleAll={toggleAll} onOpen={setOpen} owner={ownerLabel} />
            <Pager meta={list.meta} page={page} onPage={setPage} />
          </>
        ) : null}
      </div>

      {open ? (
        <LeadDrawer
          key={open}
          leadId={open}
          onClose={closeLead}
          onChanged={() => { void list.reload(); void offers.reload(); }}
          show={(text, bad) => show(open === "new" && queue && text === "Lead created" ? "Lead created. Find it in All leads." : text, bad)}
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

      {listing ? (
        <OfferList
          offers={offers.items}
          onChanged={(renamed) => Promise.all([offers.reload(), ...(renamed ? [list.reload(), segments.reload()] : [])])}
          onClose={() => setListing(false)}
        />
      ) : null}

      {toast}
    </Offers.Provider>
  );
}

/** Offers have their own buttons, so this holds only the tags people make up. A comma being typed must not vanish. */
function OtherTags({ value, onChange }: { value: string; onChange: (tags: string) => void }) {
  const { offers: on, others } = splitOffers(splitCsv(value), useOffers());
  const [text, setText] = useState(others.join(", "));
  if (splitCsv(text).join() !== others.join()) setText(others.join(", "));
  return <input value={text} onChange={(e) => { setText(e.target.value); onChange([...on, ...splitCsv(e.target.value)].join(", ")); }} placeholder="Any of these, with commas" className={control} />;
}
const Box = ({ label, children }: { label: string; children: ReactNode }) => <label className="block min-w-0 text-sm font-medium"><span className="mb-1.5 block">{label}</span>{children}</label>;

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
  const [remove, setRemove] = useState(""), offers = useOffers();

  return (
    <section aria-label="Change the selected leads" className={cn("mb-4 rounded-xl bg-accent px-4 py-3", plain)}>
      <div className="flex flex-wrap items-center gap-3">
        <span role="status" className="text-sm font-semibold text-accent-foreground">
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
            <Select aria-label="Set owner" disabled={!canAssign} value={owner} onChange={(e) => setOwner(e.target.value)} options={[{ value: "", label: "Set owner…" }, { value: "__clear", label: "Nobody" }, ...assignees.map((a) => ({ value: a.id, label: a.name }))]} />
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
              list="lead-offers"
            />
          </div>
          <datalist id="lead-offers">{offers.filter((o) => o.active).map((o) => <option key={o.id} value={o.name} />)}</datalist>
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
          type="button"
          className={cn(quiet, "ml-auto")}
        >
          Clear selection
        </button>
      </div>
    </section>
  );
}
