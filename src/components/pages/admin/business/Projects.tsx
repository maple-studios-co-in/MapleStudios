"use client";
import { useState } from "react";
import { ArrowUpRight, CalendarDays, FolderKanban, Users } from "lucide-react";
import { ProjectStatus } from "./ProjectStatus";
import { Progress } from "@/components/ui/progress";
import { useRouter } from "next/navigation";
import ProjectSetup from "./ProjectSetup";
import Link from "next/link";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { PageHead, Btn, Card } from "./WorkspaceForm";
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
    <div className="maple-workspace maple-projects text-foreground">
      <PageHead
        title="Projects"
        sub={
          manager
            ? "Work, people and delivery at a glance."
            : "Your projects and delivery progress."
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
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.data?.items.map((p) => (
          <article key={p.id} className="project-summary rounded-xl border bg-card p-5">
            <div className="flex items-center justify-between gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground"><FolderKanban className="size-4" aria-hidden="true"/></span><ProjectStatus status={p.status}/></div>
            <p className="mt-4 truncate text-xs text-muted-foreground">{p.kind==="internal"?"Internal product":p.clientName||"Client project"}</p>
            <h2 className="mt-1 line-clamp-2 min-h-14 text-lg font-semibold leading-7 tracking-tight"><Link className="hover:underline focus-visible:outline-2 focus-visible:outline-ring" href={`/admin/projects/${p.id}`}>{p.title}</Link></h2>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><CalendarDays className="size-3.5" aria-hidden="true"/>{p.dueDate?`Due ${new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(p.dueDate+"T00:00:00Z"))}`:"No target date"}</span><span className="flex items-center gap-1.5"><Users className="size-3.5" aria-hidden="true"/>{p.assigneeIds.length} teammates</span></div>
            {onboardingEnabled&&p.summary&&<div className="mt-5 space-y-2"><div className="flex justify-between gap-2 text-xs text-muted-foreground"><span>{p.summary.accepted}/{p.summary.tasks} tasks accepted</span><span>{p.summary.milestones} milestones</span></div><Progress value={p.summary.tasks?p.summary.accepted/p.summary.tasks*100:0} aria-label="Accepted work"/></div>}
            <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs"><Link className="font-medium hover:underline" href={`/admin/projects/${p.id}`}>Open project</Link>{onboardingEnabled&&p.capabilities.tasksRead&&<Link className="flex items-center gap-1 text-muted-foreground hover:text-foreground" href={`/admin/projects/${p.id}?tab=work-board`}>Tasks<ArrowUpRight className="size-3.5" aria-hidden="true"/></Link>}</div>
          </article>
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
