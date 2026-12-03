"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHead, Field, Input, Select } from "../business/WorkspaceForm";
import { ErrorBox } from "../business/shared";
import { today } from "../business/api";
import { teamRequest } from "./api";
import { useAdmin } from "../AdminShell";
import OwnerTasks from "./OwnerTasks";

type AssignedTask = {
  id: string;
  title: string;
  status: string;
  dueDate: string;
  projectId: string;
  priority: string;
};
type MyWork = {
  tasks: AssignedTask[];
  reviews?: AssignedTask[];
  projects: { id: string; title: string; status: string; tasksCreate?: boolean }[];
};
const taskStatuses = [
  "backlog",
  "ready",
  "in-progress",
  "blocked",
  "in-review",
  "done",
];

function dateLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function MyTasks() {
  const { account } = useAdmin();
  if (!account) return null;
  return account.role === "owner" ? <OwnerTasks /> : <AssignedTasks />;
}

function AssignedTasks() {
  const [data, setData] = useState<MyWork>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState("");
  const [projectId, setProjectId] = useState("");
  const [status, setStatus] = useState("open");
  const [view, setView] = useState("assigned");
  const [creationProject, setCreationProject] = useState("");

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    // The employee endpoint applies project membership, read scopes and the
    // authenticated assignee. Never substitute the project-wide task list here.
    teamRequest<MyWork>("/team/self")
      .then((result) => {
        if (current) setData(result);
      })
      .catch((err: unknown) => {
        if (current) {
          setData(undefined);
          setError(
            err instanceof Error
              ? err.message
              : "Could not load your tasks. Try refreshing.",
          );
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [refresh]);

  const projects = new Map(
    data?.projects.map((project) => [project.id, project]),
  );
  const tasks = ((view === "reviews" ? data?.reviews : data?.tasks) ?? []).filter((task) =>
    projects.has(task.projectId),
  );
  const creatable = data?.projects.filter(p=>p.tasksCreate) ?? [];
  const targetProject = creationProject || (creatable.length === 1 ? creatable[0].id : "");
  const visible = tasks
    .filter(
      (task) =>
        (!projectId || task.projectId === projectId) &&
        (status === "all" ||
          (status === "open"
            ? task.status !== "done"
            : task.status === status)) &&
        (!query.trim() ||
          `${task.title} ${projects.get(task.projectId)?.title}`
            .toLowerCase()
            .includes(query.trim().toLowerCase())),
    )
    .sort((a, b) => {
      if ((a.status === "done") !== (b.status === "done"))
        return a.status === "done" ? 1 : -1;
      return (
        (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31") ||
        a.title.localeCompare(b.title)
      );
    });

  return (
    <div className="maple-workspace text-foreground">
      <PageHead
        title="My tasks"
        sub="Manage your assigned work and review tasks submitted by teammates."
        action={
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => setRefresh((value) => value + 1)}
          >
            {loading ? "Refreshing…" : "Refresh tasks"}
          </Button>
        }
      />
      {creatable.length > 0 && (
        <div className="mb-6 flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <Field label="Create a task in">
              <Select value={targetProject} onChange={e=>setCreationProject(e.target.value)} options={[{value:"",label:"Choose a project"},...creatable.map(p=>({value:p.id,label:p.title}))]} />
            </Field>
          </div>
          {targetProject ? <Button asChild><Link href={`/admin/projects/${targetProject}?tab=work-board&newTask=1`}>Create task</Link></Button> : <Button disabled>Create task</Button>}
        </div>
      )}
      <Tabs value={view} onValueChange={setView} className="mb-5">
        <TabsList aria-label="Task responsibility">
          <TabsTrigger value="assigned">Assigned to me</TabsTrigger>
          <TabsTrigger value="reviews">To review ({data?.reviews?.length ?? 0})</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Search tasks">
          <Input
            type="search"
            value={query}
            placeholder="Search by task or project"
            onChange={(event) => setQuery(event.target.value)}
          />
        </Field>
        <Field label="Project">
          <Select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            options={[
              { value: "", label: "All assigned projects" },
              ...(data?.projects ?? []).map((project) => ({
                value: project.id,
                label: project.title,
              })),
            ]}
          />
        </Field>
        <Field label="Status">
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={[
              { value: "open", label: "Open tasks" },
              { value: "all", label: "All statuses" },
              ...taskStatuses.map((value) => ({
                value,
                label: value.replaceAll("-", " "),
              })),
            ]}
          />
        </Field>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your assigned tasks…
        </p>
      ) : (
        data && (
          <>
            <p role="status" className="mb-3 text-sm text-muted-foreground">
              {visible.length} {visible.length === 1 ? "task" : "tasks"}
              {loading ? " · Refreshing…" : ""}
            </p>
            {visible.length ? (
              <ul className="divide-y rounded-xl border border-border">
                {visible.map((task) => {
                  const overdue =
                    !!task.dueDate &&
                    task.dueDate < today() &&
                    task.status !== "done";
                  return (
                    <li key={task.id} className="p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <Link
                            className="break-words font-medium underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                            href={`/admin/projects/${task.projectId}?tab=work-board&task=${task.id}`}
                          >
                            {task.title}
                          </Link>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {projects.get(task.projectId)?.title}
                          </p>
                        </div>
                        <Badge
                          variant={
                            task.status === "blocked" ? "outline" : "secondary"
                          }
                          className="capitalize"
                        >
                          {task.status.replaceAll("-", " ")}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                        <span
                          className={
                            overdue ? "font-medium text-destructive" : undefined
                          }
                        >
                          {task.dueDate
                            ? `${overdue ? "Overdue · " : "Due "}${dateLabel(task.dueDate)}`
                            : "No due date set"}
                        </span>
                        <span className="capitalize">
                          {task.priority} priority
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="rounded-xl border border-border p-6">
                <h2 className="font-medium">
                  {tasks.length
                    ? "No tasks match this view"
                    : view === "reviews" ? "No tasks waiting for your review" : "No tasks assigned yet"}
                </h2>
                <p className="mt-2 max-w-xl text-sm text-muted-foreground">
                  {tasks.length
                    ? "Try another project or status, or clear your search."
                    : view === "reviews" ? "Tasks appear here when a teammate chooses you as reviewer and submits their work." : "Tasks assigned to you will appear here. Create a task above or ask your project lead to assign work."}
                </p>
                {tasks.length > 0 && (
                  <Button
                    className="mt-4"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setProjectId("");
                      setStatus("all");
                    }}
                  >
                    Show all my tasks
                  </Button>
                )}
              </div>
            )}
            {data.tasks.length >= 200 && (
              <p className="mt-4 text-sm text-muted-foreground">
                This view shows up to 200 assigned tasks. Open a project work
                board for its full task history.
              </p>
            )}
          </>
        )
      )}
    </div>
  );
}
