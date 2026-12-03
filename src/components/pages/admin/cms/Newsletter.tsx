"use client";
import { filterSubscribers } from "@/lib/admin/cms/audience-filter";
import { useAdmin } from "../AdminShell";
import { canAccess } from "@/lib/admin/permissions";

import { useMemo, useState } from "react";
import { Download, Plus, Trash2 } from "lucide-react";

import { useCollection } from "./useCms";
import {
  Badge,
  Btn,
  Confirm,
  Field,
  Input,
  Modal,
  PageHead,
  Select,
  Spinner,
  Table,
  Td,
  Tr,
  downloadCsv,
  shortDate,
  statusTone,
  useToast,
} from "./ui";
import { StatCard } from "../AdminShell";
import type { Subscriber } from "@/lib/admin/cms/types";

/** Subscribers and growth signal. */
export default function Newsletter() {
  const { account } = useAdmin();
  return canAccess(account, "audience.newsletter", "read") ? (
    <NewsletterContent />
  ) : (
    <p>You do not have access to this page.</p>
  );
}
function NewsletterContent() {
  const { account, adminFetch } = useAdmin();
  const permitted = (action: string) =>
    canAccess(account, "audience.newsletter", action);
  const { data, loading, error, create, update, remove } =
    useCollection<Subscriber>("newsletter");
  const canAdd = permitted("create") && permitted("consent");
  const canChangeConsent = permitted("update") && permitted("consent");
  const [q, setQ] = useState("");
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState<Subscriber | null>(null);
  const { show, node: toast } = useToast();

  const all = useMemo(() => data ?? [], [data]);

  const rows = useMemo(() => filterSubscribers(all, q, status), [all, q, status]);

  const stats = useMemo(() => {
    const active = all.filter((s) => s.status === "active").length;
    const bySource = new Map<string, number>();
    for (const s of all) {
      const k = s.source || "direct";
      bySource.set(k, (bySource.get(k) ?? 0) + 1);
    }
    const top = [...bySource.entries()].sort((a, b) => b[1] - a[1])[0];
    return { active, total: all.length, top };
  }, [all]);

  if (loading) return <Spinner />;
  if (error)
    return (
      <p className="font-sans-luxury text-[13px] text-[#a3231b]">{error}</p>
    );

  return (
    <>
      <PageHead
        title="Newsletter"
        sub="Explicit newsletter opt-ins. Unsubscribes also block acquisition campaigns."
        action={
          <>
            {canAdd ? (
              <Btn onClick={() => setAdding(true)}>
                <Plus size={12} /> Add
              </Btn>
            ) : null}
            {permitted("export") ? (
              <Btn
                onClick={async () => {
                  setExporting(true);
                try {
                const response = await adminFetch(`/api/admin/cms/newsletter/export?${new URLSearchParams({ q, status })}`);
                  const body = await response.json();
                  if (!response.ok) { show(body.error || "Export failed"); return; }
                  downloadCsv(
                    `maple-subscribers-${new Date().toISOString().slice(0, 10)}.csv`,
                    (body.rows as Subscriber[]).map((s) => ({
                      email: s.email,
                      source: s.source,
                      status: s.status,
                      joined: s.createdAt,
                    })),
                  );
                } catch (error) { show(error instanceof Error ? error.message : "Export failed"); }
                finally { setExporting(false); }
              }}
                disabled={exporting || !rows.length}
              >
                <Download size={12} /> Export filtered results
              </Btn>
            ) : null}
          </>
        }
      />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Active subscribers" value={stats.active} />
        <StatCard label="Subscriber records" value={stats.total} />
        <StatCard
          label="Top source"
          value={
            stats.top ? (
              <span className="text-[24px] leading-tight">{stats.top[0]}</span>
            ) : (
              "—"
            )
          }
          hint={
            stats.top
              ? `${stats.top[1]} sign-up${stats.top[1] === 1 ? "" : "s"}`
              : undefined
          }
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-full max-w-[340px]">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search email or source…"
          />
        </div>
        <div className="w-full max-w-[220px]">
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={[
              { value: "", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "unsubscribed", label: "Unsubscribed" },
              { value: "suppressed", label: "Suppressed" },
            ]}
          />
        </div>
      </div>

      <Table
        head={["Email", "Source", "Status", "Joined", "Actions"]}
        empty="No subscribers yet."
      >
        {rows.map((s) => (
          <Tr key={s.id}>
            <Td>{s.email}</Td>
            <Td className="text-[#8b8178]">{s.source || "direct"}</Td>
            <Td>
              <Badge tone={statusTone(s.status)}>{s.status}</Badge>
            </Td>
            <Td className="text-[#8b8178]">{shortDate(s.createdAt)}</Td>
            <Td className="whitespace-nowrap text-right">
              <div className="flex items-center justify-end gap-1.5">
                {canChangeConsent && s.status === "active" ? (
                  <Btn
                    onClick={async () => {
                      try { await update(s.id, { status: "unsubscribed" }); show("Marked unsubscribed"); }
                      catch (error) { show(error instanceof Error ? error.message : "Could not unsubscribe"); }
                    }}
                  >
                    Unsubscribe
                  </Btn>
                ) : null}
                {permitted("delete") ? (
                  <button
                    aria-label="Delete subscriber"
                    onClick={() => setConfirming(s)}
                    className="cursor-pointer rounded-full p-1.5 text-[#8b8178] transition-colors hover:bg-[#a3231b]/10 hover:text-[#a3231b]"
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            </Td>
          </Tr>
        ))}
      </Table>

      {adding && canAdd ? (
        <AddSubscriber
          onCancel={() => setAdding(false)}
          onSave={async (email, source, consentEvidence) => {
            await create({ email, source, status: "active", consentEvidence });
            show("Subscriber added");
            setAdding(false);
          }}
        />
      ) : null}

      {confirming && permitted("delete") ? (
        <Confirm
          title="Delete this subscriber?"
          body={`${confirming.email} will be removed from the list permanently. Existing opt-outs remain blocked even after deletion. To stop sending, unsubscribe first.`}
          onCancel={() => setConfirming(null)}
          onConfirm={async () => {
            await remove(confirming.id);
            show("Deleted");
            setConfirming(null);
          }}
        />
      ) : null}

      {toast}
    </>
  );
}

function AddSubscriber({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: (email: string, source: string, consentEvidence: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [source, setSource] = useState("manual");
  const [consentEvidence, setConsentEvidence] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  return (
    <Modal title="Add subscriber" onClose={onCancel}>
      <div className="space-y-4">
        <Field label="Email" required>
          <Input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </Field>
        <Field label="Source" hint="where the sign-up came from">
          <Input value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <Field label="Opt-in evidence" hint="How and when the person explicitly subscribed" required>
          <Input value={consentEvidence} onChange={e => setConsentEvidence(e.target.value)} placeholder="Requested newsletter by email on…" />
        </Field>
      </div>
      {problem ? (
        <p
          role="alert"
          className="mt-3 font-sans-luxury text-[12.5px] text-[#a3231b]"
        >
          {problem}
        </p>
      ) : null}
      <div className="mt-6 flex justify-end gap-2">
        <Btn onClick={onCancel}>Cancel</Btn>
        <Btn
          variant="primary"
          onClick={async () => {
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()))
              return setProblem("Enter a valid email address.");
            if (consentEvidence.trim().length < 5) return setProblem("Record how and when this person opted in.");
            try { await onSave(email.trim(), source.trim() || "manual", consentEvidence.trim()); }
            catch (error) { setProblem(error instanceof Error ? error.message : "Could not add subscriber."); }
          }}
        >
          Add
        </Btn>
      </div>
    </Modal>
  );
}
