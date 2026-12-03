"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Circle,
  ClipboardList,
  Download,
  FileText,
  FolderKanban,
  RefreshCw,
  Search,
  Upload,
} from "lucide-react";
import { teamRequest, requireTeamSuccess } from "./api";
import { sessionFetch } from "@/lib/admin/session-client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHead } from "../business/WorkspaceForm";
import { WorkspaceEmptyState } from "../WorkspaceEmptyState";

type Offer = {
  capabilities?: Record<string, boolean>;
  id: string;
  reference: string;
  title: string;
  status: string;
  revision: number;
  hasIssued: boolean;
  hasReturned: boolean;
  checklist: { key: string; done: boolean }[];
};
type AssignedWork = {
  id: string;
  title: string;
  status: string;
  dueDate: string;
  projectId: string;
};
type Workspace = {
  employee: {
    name: string;
    title: string;
    email: string;
    contractStart?: string;
  };
  projects: { id: string; title: string }[];
  tasks: AssignedWork[];
  deliverables: AssignedWork[];
  offers: Offer[];
};
const labels: Record<string, string> = {
  offerAcceptance: "Offer accepted",
  ndaIp: "Confidentiality and IP",
  policies: "Policies received",
  access: "Tools and access",
  managerIntroduction: "Manager introduction",
  joining: "Joining complete",
};
const isComplete = (work: AssignedWork) =>
  ["done", "approved"].includes(work.status);
function formatDate(value: string) {
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(date);
}
export default function MyWorkspace() {
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "open" | "complete">("all");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await teamRequest<Workspace>("/team/self"));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load workspace.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function upload(offer: Offer, file?: File) {
    if (!file) return;
    setMessage("");
    setError("");
    if (file.size > 2 * 1024 * 1024) {
      setError("Choose a PDF no larger than 2 MiB.");
      return;
    }
    setBusy(offer.id);
    try {
      const r = await sessionFetch(
        `/api/v2/team/self/offers/${offer.id}/signed?revision=${offer.revision}`,
        {
          method: "PUT",
          headers: { "content-type": "application/pdf" },
          body: file,
        },
      );
      await requireTeamSuccess(r);
      setMessage(
        "Your copy was uploaded for review. Acceptance will be recorded by your administrator.",
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy("");
    }
  }
  const assignedWork = data
    ? [
        ...data.tasks.map((t) => ({ ...t, kind: "Task" })),
        ...data.deliverables.map((t) => ({ ...t, kind: "Deliverable" })),
      ]
    : [];
  const openCount = assignedWork.filter((t) => !isComplete(t)).length;
  const visibleWork = assignedWork.filter((task) => {
    const project =
      data?.projects.find((p) => p.id === task.projectId)?.title || "";
    return (
      (view === "all" ||
        (view === "complete" ? isComplete(task) : !isComplete(task))) &&
      `${task.title} ${project}`.toLowerCase().includes(query.toLowerCase())
    );
  });
  return (
    <div className="maple-workspace maple-studio studio-canvas text-foreground">
      <PageHead
        title="My workspace"
        sub="Your assigned work, attendance and personal documents."
        action={
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {loading ? "Refreshing…" : "Refresh"}
          </Button>
        }
      />
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="mb-4 rounded-lg bg-accent p-3 text-sm text-accent-foreground"
        >
          {message}
        </p>
      )}
      {!data ? (
        error ? (
          <WorkspaceEmptyState
            icon={ClipboardList}
            title="Your workspace could not load"
            description="Try refreshing. If the problem continues, contact your administrator."
            action={
              <Button
                variant="outline"
                disabled={loading}
                onClick={() => void load()}
              >
                Try again
              </Button>
            }
          />
        ) : (
          <div
            role="status"
            aria-label="Loading your workspace"
            className="grid gap-5 lg:grid-cols-3"
          >
            <Skeleton className="h-96 rounded-xl lg:col-span-2" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        )
      ) : (
        <>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
            <section
              aria-labelledby="assigned-work-heading"
              className="min-w-0 overflow-hidden rounded-xl border bg-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
                <h2
                  id="assigned-work-heading"
                  className="text-lg font-semibold tracking-tight"
                >
                  Assigned work
                </h2>
                <span className="text-xs text-muted-foreground">
                  <span className="font-medium tabular-nums text-foreground">
                    {openCount}
                  </span>{" "}
                  open in this workspace
                </span>
              </div>
              <div className="space-y-3 border-b p-5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="Search assigned work"
                    placeholder="Search work or project…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    className="flex flex-wrap gap-1"
                    aria-label="Assigned work status"
                  >
                    {(
                      [
                        ["all", "All work"],
                        ["open", "Open"],
                        ["complete", "Completed"],
                      ] as const
                    ).map(([value, label]) => (
                      <Button
                        key={value}
                        size="sm"
                        variant={view === value ? "secondary" : "ghost"}
                        className={
                          view === value
                            ? "bg-accent text-accent-foreground"
                            : ""
                        }
                        aria-pressed={view === value}
                        onClick={() => setView(value)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  <span
                    className="text-xs tabular-nums text-muted-foreground"
                    aria-live="polite"
                  >
                    {visibleWork.length} of {assignedWork.length} loaded
                  </span>
                </div>
              </div>
              {visibleWork.length ? (
                <ul className="divide-y">
                  {visibleWork.map((task) => (
                    <li key={`${task.kind}-${task.id}`}>
                      <Link
                        href={`/admin/projects/${task.projectId}`}
                        className="group flex items-start gap-3 px-5 py-4 transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        {isComplete(task) ? (
                          <Check
                            className="mt-1 size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="mt-1 size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium group-hover:text-primary">
                            {task.title}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span>
                              {data.projects.find(
                                (p) => p.id === task.projectId,
                              )?.title || "Project"}
                            </span>
                            <span>{task.kind}</span>
                            <span className="inline-flex items-center gap-1">
                              <CalendarDays
                                className="size-3"
                                aria-hidden="true"
                              />
                              {task.dueDate
                                ? `Due ${formatDate(task.dueDate)}`
                                : "No deadline"}
                            </span>
                          </div>
                          <Badge variant="secondary" className="mt-2 text-xs">
                            {task.status.replaceAll("-", " ")}
                          </Badge>
                        </div>
                        <ArrowUpRight
                          className="mt-1 size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="px-2">
                  <WorkspaceEmptyState
                    className="border-0 bg-transparent"
                    icon={ClipboardList}
                    title={
                      assignedWork.length
                        ? "No matching work"
                        : "No work assigned yet"
                    }
                    description={
                      assignedWork.length
                        ? "Try another search or switch to all work."
                        : "Tasks and deliverables appear here when they are assigned to you."
                    }
                    action={
                      assignedWork.length ? (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setQuery("");
                            setView("all");
                          }}
                        >
                          Show all work
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              )}
            </section>
            <aside className="min-w-0 space-y-5">
              <section
                className="rounded-xl border bg-card p-5"
                aria-labelledby="my-profile-heading"
              >
                <h2
                  id="my-profile-heading"
                  className="break-words text-lg font-semibold tracking-tight"
                >
                  {data.employee.name}
                </h2>
                <p className="mt-1 text-sm">{data.employee.title}</p>
                <p className="mt-2 break-all text-sm text-muted-foreground">
                  {data.employee.email}
                </p>
                {data.employee.contractStart && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Started {formatDate(data.employee.contractStart)}
                  </p>
                )}
                <div className="mt-5 border-t pt-4">
                  <h3 className="text-sm font-medium">Attendance & leave</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Record attendance, check your history and request leave.
                  </p>
                  <Link
                    href="/admin/team"
                    className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    Open attendance & leave
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </section>
              <section
                className="rounded-xl border bg-card p-5"
                aria-labelledby="my-projects-heading"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2
                    id="my-projects-heading"
                    className="font-semibold tracking-tight"
                  >
                    My projects
                  </h2>
                  <Badge variant="secondary" className="tabular-nums">
                    {data.projects.length}
                  </Badge>
                </div>
                {data.projects.length ? (
                  <ul className="mt-3 divide-y">
                    {data.projects.map((p) => (
                      <li key={p.id}>
                        <Link
                          href={`/admin/projects/${p.id}`}
                          className="flex items-start gap-2 py-3 text-sm hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <FolderKanban
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 break-words">
                            {p.title}
                          </span>
                          <ArrowUpRight
                            className="mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Your assigned projects will appear here.
                  </p>
                )}
              </section>
            </aside>
          </div>
          <section className="mt-8" aria-labelledby="my-documents-heading">
            <div className="mb-4">
              <h2
                id="my-documents-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Personal documents
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Your offers, returned copies and onboarding progress.
              </p>
            </div>
            {data.offers.length ? (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {data.offers.map((offer) => (
                  <article
                    key={offer.id}
                    className="min-w-0 rounded-xl border bg-card p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold tracking-tight">
                          {offer.title}
                        </h3>
                        <p className="mt-1 break-all text-xs text-muted-foreground">
                          {offer.reference}
                        </p>
                      </div>
                      <Badge variant="outline">{offer.status}</Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {offer.hasIssued && offer.capabilities?.download && (
                        <Button variant="outline" size="sm" asChild>
                          <a href={`/api/v2/team/self/offers/${offer.id}/pdf`}>
                            <Download className="size-4" aria-hidden="true" />
                            Offer & documents
                          </a>
                        </Button>
                      )}
                      {offer.hasReturned && offer.capabilities?.download && (
                        <Button variant="outline" size="sm" asChild>
                          <a
                            href={`/api/v2/team/self/offers/${offer.id}/signed`}
                          >
                            <FileText className="size-4" aria-hidden="true" />
                            Your returned copy
                          </a>
                        </Button>
                      )}
                    </div>
                    {offer.capabilities?.upload &&
                      !offer.hasReturned &&
                      ["approved", "sent"].includes(offer.status) && (
                        <label className="mt-5 block rounded-lg border border-dashed bg-muted/40 p-4 text-sm">
                          <span className="flex items-center gap-2 font-medium">
                            <Upload className="size-4" aria-hidden="true" />
                            {busy === offer.id
                              ? "Uploading signed PDF…"
                              : "Upload your signed PDF"}
                          </span>
                          <input
                            className="mt-3 block w-full min-w-0 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                            type="file"
                            accept="application/pdf"
                            disabled={!!busy}
                            onChange={(e) =>
                              void upload(offer, e.target.files?.[0])
                            }
                          />
                          <span className="mt-2 block text-xs leading-5 text-muted-foreground">
                            PDF up to 2 MiB. Return the complete package if your
                            documents were provided together. Your administrator
                            will review the upload.
                          </span>
                        </label>
                      )}
                    <div className="mt-5 border-t pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-medium">
                          Onboarding checklist
                        </h4>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {offer.checklist.filter((item) => item.done).length}{" "}
                          of {offer.checklist.length} complete
                        </span>
                      </div>
                      <ul className="mt-3 space-y-2.5">
                        {offer.checklist.map((item) => (
                          <li
                            key={item.key}
                            className="flex items-start justify-between gap-3 text-sm"
                          >
                            <span className="flex items-start gap-2">
                              {item.done ? (
                                <Check
                                  className="mt-0.5 size-4 shrink-0 text-primary"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle
                                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              )}
                              {labels[item.key] || item.key}
                            </span>
                            <span className="shrink-0 text-xs leading-5 text-muted-foreground">
                              {item.done ? "Complete" : "Pending"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <WorkspaceEmptyState
                icon={FileText}
                title="No documents yet"
                description="Your approved documents will appear here when they are ready."
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
