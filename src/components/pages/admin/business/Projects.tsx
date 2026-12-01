"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Choice, Roles } from "./WorkspaceControls";
import Link from "next/link";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import {
  PageHead,
  Btn,
  Card,
  Field,
  Input,
  Textarea,
  Select,
  Badge,
} from "./WorkspaceForm";
import {
  api,
  onboardingEnabled,
  type Membership,
  all,
  Client,
  Project,
  Person,
  labels,
  states,
  today,
  message,
} from "./api";
import { ErrorBox, Filters, Pager, TeamPicker, useList } from "./shared";
export default function Projects() {
  const { account } = useAdmin();
  const manager = canAccess(account,"projects","create");
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [clients, setClients] = useState<Client[]>([]),
    [people, setPeople] = useState<Person[]>([]);
  const [form, setForm] = useState({
    kind: "client",
    memberships: [] as Membership[],
    clientId: "",
    title: "",
    scope: "",
    startDate: onboardingEnabled ? "" : today(),
    dueDate: onboardingEnabled ? "" : today(),
    status: onboardingEnabled ? "draft" : "planned",
    assigneeIds: [] as string[],
  });
  const list = useList<Project>(
    `/projects?q=${encodeURIComponent(q)}&status=${status}&page=${page}`,
  );
  async function create() {
    setError("");
    try {
      const [c, p] = await Promise.all([
        canAccess(account,"clients","read")?all<Client>("/clients?status=active"):Promise.resolve([]),
        canAccess(account,"directory","read")?api<{ items: Person[] }>("/people"):Promise.resolve({items:[]}),
      ]);
      setClients(c);
      setPeople(p.items);
      setForm({
        kind: "client",
        memberships: [],
        clientId: "",
        title: "",
        scope: "",
        startDate: onboardingEnabled ? "" : today(),
        dueDate: onboardingEnabled ? "" : today(),
        status: onboardingEnabled ? "draft" : "planned",
        assigneeIds: [],
      });
      setOpen(true);
    } catch (e) {
      setError(message(e));
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { kind, memberships, ...legacy } = form;
      await api(
        "/projects",
        "POST",
        onboardingEnabled
          ? {
              ...legacy,
              kind,
              memberships,
              clientId: kind === "client" ? form.clientId : undefined,
            }
          : legacy,
      );
      setOpen(false);
      list.reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="maple-workspace text-foreground">
      <PageHead
        title="Projects"
        sub={
          manager
            ? "Plan the work, assign the team and keep client approvals tied to a submitted version."
            : "Your assigned projects and upcoming deliverables."
        }
        action={
          manager && (
            <Btn variant="primary" onClick={create}>
              New project
            </Btn>
          )
        }
      />
      <Filters
        q={q}
        setQ={(v) => {
          setQ(v);
          setPage(1);
        }}
        status={status}
        setStatus={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={labels(states)}
      />
      <ErrorBox error={list.error || (!open ? error : "")} />
      <div className="grid gap-4 md:grid-cols-2">
        {list.data?.items.map((p) => (
          <Card key={p.id}>
            <div className="flex justify-between gap-3">
              <p className="text-sm text-muted-foreground">{p.clientName}</p>
              <Badge>{p.status}</Badge>
            </div>
            <h2 className="my-2 font-semibold tracking-tight text-2xl">
              <Link
                className="underline decoration-border underline-offset-4"
                href={`/admin/projects/${p.id}`}
              >
                {p.title}
              </Link>
            </h2>
            <p className="text-sm">
              {p.scope && (
                <span className="mb-3 block line-clamp-2 text-muted-foreground">
                  {p.scope}
                </span>
              )}
              {p.dueDate ? "Due " + p.dueDate : "No target date"} ·{" "}
              {p.assigneeIds.length} teammates
            </p>
            {onboardingEnabled && p.summary && (
              <div className="mt-4 space-y-2 border-t pt-3">
                <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {p.summary.accepted} / {p.summary.tasks} tasks accepted
                  </span>
                  <span>{p.summary.milestones} milestones</span>
                </div>
                <Progress
                  value={
                    p.summary.tasks
                      ? (p.summary.accepted / p.summary.tasks) * 100
                      : 0
                  }
                  aria-label="Accepted work"
                />
              </div>
            )}
          </Card>
        ))}
      </div>
      {list.data?.items.length === 0 && (
        <Card>
          {manager
            ? "No projects yet. Create a project to start planning."
            : "No projects assigned to you yet."}
        </Card>
      )}
      <Pager meta={list.data?.meta} page={page} setPage={setPage} />
      {open && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!busy) setOpen(open);
          }}
        >
          <DialogContent className="max-h-[85dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>New project</DialogTitle>
              <DialogDescription>
                Choose a project type, record its scope and assign the team.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={save} className="space-y-4">
              {onboardingEnabled && (
                <>
                  <div className="flex justify-between text-sm">
                    <span>Project setup</span>
                    <span>
                      {
                        [
                          !!form.title,
                          !!form.scope,
                          !!form.memberships.length,
                        ].filter(Boolean).length
                      }{" "}
                      / 3
                    </span>
                  </div>
                  <Progress
                    value={
                      ([
                        !!form.title,
                        !!form.scope,
                        !!form.memberships.length,
                      ].filter(Boolean).length /
                        3) *
                      100
                    }
                  />
                  <Choice
                    label="Project type"
                    value={form.kind}
                    options={[
                      { value: "client", label: "Client project" },
                      { value: "internal", label: "Internal product" },
                    ]}
                    onChange={(kind) => setForm({ ...form, kind })}
                  />
                </>
              )}
              {form.kind === "client" && (
                <Field label="Client">
                  <Select
                    required
                    value={form.clientId}
                    onChange={(e) =>
                      setForm({ ...form, clientId: e.target.value })
                    }
                    options={[
                      { value: "", label: "Choose client" },
                      ...clients.map((c) => ({ value: c.id, label: c.name })),
                    ]}
                  />
                </Field>
              )}
              {form.kind === "client" && !clients.length && (
                <Link href="/admin/clients" className="underline">
                  Add a client first
                </Link>
              )}
              <Field label="Project title">
                <Input
                  required
                  maxLength={200}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </Field>
              <Field label="Scope">
                <Textarea
                  maxLength={5000}
                  value={form.scope}
                  onChange={(e) => setForm({ ...form, scope: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                {(["startDate", "dueDate"] as const).map((k) => (
                  <Field
                    key={k}
                    label={k === "startDate" ? "Start date" : "Due date"}
                  >
                    <Input
                      required={!onboardingEnabled}
                      type="date"
                      value={form[k]}
                      onChange={(e) =>
                        setForm({ ...form, [k]: e.target.value })
                      }
                    />
                  </Field>
                ))}
              </div>
              {onboardingEnabled ? (
                <Roles
                  people={people}
                  value={form.memberships}
                  onChange={(memberships) => setForm({ ...form, memberships })}
                />
              ) : (
                <TeamPicker
                  people={people}
                  selected={form.assigneeIds}
                  onChange={(assigneeIds) => setForm({ ...form, assigneeIds })}
                />
              )}
              <ErrorBox error={error} />
              <Button
                type="submit"
                disabled={busy || (form.kind === "client" && !form.clientId)}
              >
                {busy ? "Saving…" : "Create project"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
