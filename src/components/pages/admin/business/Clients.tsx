"use client";
import { useAdmin } from "../AdminShell";
import { canAccess } from "@/lib/admin/permissions";
import Link from "next/link";
import { onboardingEnabled } from "./api";
import RecordLifecycle from "./RecordLifecycle";
import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Mail,
  Phone,
  Plus,
  Search,
  UserRound,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { WorkspaceEmptyState } from "../WorkspaceEmptyState";
import {
  PageHead,
  Btn,
  Field,
  Input,
  Textarea,
  Select,
  Modal,
  Badge,
} from "./WorkspaceForm";
import { api, Client, labels, message } from "./api";
import { ErrorBox, Pager, useList } from "./shared";
const blank = {
  name: "",
  contactName: "",
  email: "",
  phone: "",
  billingAddress: "",
  gstin: "",
  notes: "",
  status: "active",
};
export default function Clients() {
  const { account } = useAdmin();
  return canAccess(account, "clients", "read") ? (
    <ClientsContent />
  ) : (
    <p>You do not have access to clients.</p>
  );
}
function ClientsContent() {
  const { account } = useAdmin();
  const permitted = (action: string) => canAccess(account, "clients", action);
  const commercialRead = canAccess(account, "commercial", "read"),
    commercialEdit =
      commercialRead && canAccess(account, "commercial", "update");
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [edit, setEdit] = useState<Client | null>(),
    [form, setForm] = useState(blank),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const list = useList<Client>(
    `/clients?q=${encodeURIComponent(q)}&status=${status}&page=${page}`,
  );
  function open(c: Client | null) {
    setEdit(c);
    setForm(
      c
        ? {
            name: c.name,
            contactName: c.contactName,
            email: c.email,
            phone: c.phone,
            billingAddress: c.billingAddress ?? "",
            gstin: c.gstin ?? "",
            notes: c.notes ?? "",
            status: c.status,
          }
        : blank,
    );
    setError("");
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!permitted(edit ? "update" : "create")) return;
    setBusy(true);
    setError("");
    try {
      await api(
        edit ? `/clients/${edit.id}` : "/clients",
        edit ? "PATCH" : "POST",
        {
          name: form.name,
          contactName: form.contactName,
          email: form.email,
          phone: form.phone,
          ...(commercialEdit
            ? {
                billingAddress: form.billingAddress,
                gstin: form.gstin,
                notes: form.notes,
              }
            : {}),
          ...(!edit || form.status !== edit.status
            ? { status: form.status }
            : {}),
          ...(edit ? { revision: edit.revision } : {}),
        },
      );
      setEdit(undefined);
      list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="maple-workspace maple-studio studio-canvas text-foreground">
      <PageHead
        title="Clients"
        sub="Contacts, billing details and the context behind each relationship."
        action={
          permitted("create") ? (
            <Btn variant="primary" onClick={() => open(null)}>
              <Plus className="size-4" aria-hidden="true" /> Add client
            </Btn>
          ) : null
        }
      />
      <div className="studio-toolbar mb-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search clients"
              placeholder="Search clients…"
              className="pl-9"
              maxLength={120}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            aria-label="Client status"
            className="w-full sm:w-44"
            value={status}
            options={[
              { value: "", label: "All statuses" },
              ...labels(["active", "archived"]),
            ]}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          />
          {(q || status) && (
            <Button
              variant="ghost"
              onClick={() => {
                setQ("");
                setStatus("");
                setPage(1);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {list.data
            ? `${list.data.items.length} shown · ${list.data.meta.total} ${q || status ? "matching" : "accessible"} clients`
            : list.error
              ? "Client list unavailable"
              : "Loading clients…"}
        </p>
      </div>
      <ErrorBox error={list.error} />
      {list.error && (
        <Button variant="outline" className="mb-4" onClick={list.reload}>
          Try again
        </Button>
      )}
      {!list.data && !list.error && (
        <div
          role="status"
          aria-label="Loading clients"
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-64 rounded-xl" />
          ))}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.data?.items.map((c) => (
          <article
            key={c.id}
            className="flex min-w-0 flex-col rounded-xl border bg-card p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Building2 className="size-4" aria-hidden="true" />
              </span>
              <Badge>{c.status}</Badge>
            </div>
            <h2 className="mt-4 break-words text-lg font-semibold tracking-tight">
              {onboardingEnabled ? (
                <Link
                  href={"/admin/clients/" + c.id}
                  className="hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {c.name}
                </Link>
              ) : (
                c.name
              )}
            </h2>
            <div className="my-4 space-y-2 text-sm text-muted-foreground">
              <p className="flex items-start gap-2">
                <UserRound
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="break-words">
                  {c.contactName || "Contact not set"}
                </span>
              </p>
              <p className="flex items-start gap-2">
                <Mail className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span className="break-all">{c.email || "Email not set"}</span>
              </p>
              <p className="flex items-start gap-2">
                <Phone className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{c.phone || "Phone not set"}</span>
              </p>
            </div>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              {onboardingEnabled && (
                <Link
                  href={"/admin/clients/" + c.id}
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Open onboarding
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
              )}
              {permitted("update") && (
                <Btn onClick={() => open(c)}>Edit details</Btn>
              )}
            </div>
            {["delete", c.status === "archived" ? "restore" : "archive"].some(
              (a) => permitted(a),
            ) && (
              <details className="mt-3 border-t pt-3">
                <summary className="w-fit cursor-pointer text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                  Manage client
                </summary>
                <div className="pt-3">
                  <RecordLifecycle
                    path={`/clients/${c.id}`}
                    revision={c.revision}
                    archived={c.status === "archived"}
                    capabilities={Object.fromEntries(
                      ["delete", "archive", "restore"].map((a) => [
                        a,
                        permitted(a),
                      ]),
                    )}
                    reload={list.reload}
                  />
                </div>
              </details>
            )}
          </article>
        ))}
      </div>
      {list.data?.items.length === 0 && (
        <WorkspaceEmptyState
          icon={Building2}
          title={
            q || status
              ? "No matching clients"
              : "Your client relationships start here"
          }
          description={
            q || status
              ? "Try a different search or clear the filters to see more clients."
              : permitted("create")
                ? "Add a client to keep contacts and onboarding in one place."
                : "Clients you have access to will appear here."
          }
          action={
            q || status ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQ("");
                  setStatus("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : permitted("create") ? (
              <Button onClick={() => open(null)}>
                <Plus className="size-4" aria-hidden="true" />
                Add client
              </Button>
            ) : undefined
          }
        />
      )}
      {list.data && (
        <div className="[&>div]:flex-wrap">
          <Pager meta={list.data.meta} page={page} setPage={setPage} />
        </div>
      )}
      {edit !== undefined && permitted(edit ? "update" : "create") && (
        <Modal
          title={edit ? "Edit client" : "New client"}
          onClose={() => {
            if (!busy) setEdit(undefined);
          }}
        >
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["name", "Company / client name"],
                  ["contactName", "Contact name"],
                  ["email", "Email"],
                  ["phone", "Phone"],
                  ["gstin", "GSTIN (optional)"],
                ] as const
              )
                .filter(([key]) => key !== "gstin" || commercialRead)
                .map(([key, label]) => (
                  <Field key={key} label={label}>
                    <Input
                      readOnly={key === "gstin" && !commercialEdit}
                      required={key === "name"}
                      type={key === "email" ? "email" : "text"}
                      value={form[key]}
                      maxLength={key === "gstin" ? 15 : 160}
                      onChange={(e) =>
                        setForm({ ...form, [key]: e.target.value })
                      }
                    />
                  </Field>
                ))}
              <Field label="Status">
                <Select
                  value={form.status}
                  disabled={
                    edit?.status === "archived"
                      ? !permitted("restore")
                      : !permitted("archive")
                  }
                  options={labels(["active", "archived"])}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                />
              </Field>
            </div>
            {commercialRead ? (
              <>
                <Field label="Billing address">
                  <Textarea
                    readOnly={!commercialEdit}
                    value={form.billingAddress}
                    maxLength={1500}
                    onChange={(e) =>
                      setForm({ ...form, billingAddress: e.target.value })
                    }
                  />
                </Field>
                <Field label="Private client notes">
                  <Textarea
                    readOnly={!commercialEdit}
                    value={form.notes}
                    maxLength={5000}
                    onChange={(e) =>
                      setForm({ ...form, notes: e.target.value })
                    }
                  />
                </Field>
              </>
            ) : null}
            <ErrorBox error={error} />
            <Btn variant="primary" disabled={busy} type="submit">
              {busy ? "Saving…" : "Save client"}
            </Btn>
          </form>
        </Modal>
      )}
    </div>
  );
}
