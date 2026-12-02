"use client";
import { useState } from "react";
import { Progress } from "@/components/ui/progress";
import { useRouter } from "next/navigation";
import ProjectSetup from "./ProjectSetup";
import Link from "next/link";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { PageHead, Btn, Card, Badge } from "./WorkspaceForm";
import {
  api,
  onboardingEnabled,
  all,
  Client,
  Project,
  Person,
  labels,
  states,
  message,
} from "./api";
import { ErrorBox, Filters, Pager, useList } from "./shared";
export default function Projects() {
  const { account } = useAdmin();
  const router = useRouter();
  const manager = canAccess(account, "projects", "create");
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [open, setOpen] = useState(false),
    [loadingSetup, setLoadingSetup] = useState(false),
    [error, setError] = useState(""),
    [clients, setClients] = useState<Client[]>([]),
    [people, setPeople] = useState<Person[]>([]);
  const list = useList<Project>(
    `/projects?q=${encodeURIComponent(q)}&status=${status}&page=${page}`,
  );
  async function create() {
    setError("");
    setLoadingSetup(true);
    try {
      const [c, p] = await Promise.all([
        canAccess(account, "clients", "read")
          ? all<Client>("/clients?status=active")
          : Promise.resolve([]),
        canAccess(account, "projects", "members") &&
        canAccess(account, "directory", "read")
          ? api<{ items: Person[] }>("/people")
          : Promise.resolve({ items: [] }),
      ]);
      setClients(c);
      setPeople(p.items);
      setOpen(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoadingSetup(false);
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
            <Btn variant="primary" onClick={create} disabled={loadingSetup}>
              {loadingSetup ? "Loading setup…" : "New project"}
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
        <ProjectSetup
          clients={clients}
          people={people}
          canReadClients={canAccess(account, "clients", "read")}
          canCreateClients={canAccess(account, "clients", "create")}
          canEditScope={canAccess(account, "projects", "scope")}
          canAssignTeam={canAccess(account, "projects", "members")}
          canReadDirectory={canAccess(account, "directory", "read")}
          onClose={() => setOpen(false)}
          onCreated={(project) => {
            setOpen(false);
            router.push(`/admin/projects/${project.id}`);
          }}
        />
      )}
    </div>
  );
}
