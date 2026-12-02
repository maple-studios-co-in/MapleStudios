"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Choice, FormField } from "./WorkspaceControls";
import { WorkHistory } from "./WorkHistory";
import {
  api,
  all,
  type List,
  labels,
  message,
  type Project,
  type Person,
} from "./api";
import RecordLifecycle from "./RecordLifecycle";
import { ErrorBox } from "./shared";
const lanes = [
  "backlog",
  "ready",
  "in-progress",
  "in-review",
  "done",
  "blocked",
];
const priorities = ["low", "normal", "high", "urgent"];
type Kind = "tasks" | "milestones";
type Work = {
  archived?: boolean;
  contentItemId?: string;
  capabilities?: Record<string, boolean>;
  id: string;
  revision: number;
  kind: Kind;
  title: string;
  description: string;
  priority: string;
  milestoneId: string;
  milestoneTitle?: string;
  assigneeId: string;
  status: string;
  dueDate: string;
  blockedReason: string;
  reference: string;
};
const blank = (kind: Kind): Work => ({
  id: "",
  revision: 0,
  kind,
  title: "",
  description: "",
  priority: "normal",
  milestoneId: "",
  assigneeId: "",
  status: kind === "tasks" ? "backlog" : "planned",
  dueDate: "",
  blockedReason: "",
  reference: "",
});
export default function TaskBoard({
  project,
  people,
  initialTaskId,
  onInitialTaskOpened,
}: {
  project: Project;
  people: Person[];
  userId?: string;
  initialTaskId?: string;
  onInitialTaskOpened?: () => void;
}) {
  const [rows, setRows] = useState<Work[]>([]),
    [tick, setTick] = useState(0),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [draft, setDraft] = useState<Work>(),
    [comment, setComment] = useState(""),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  const [pages, setPages] = useState({ tasks: 1, milestones: 1 }),
    [totals, setTotals] = useState({
      tasks: 0,
      milestones: 0,
      accepted: 0,
      completed: 0,
    }),
    [original, setOriginal] = useState<Work>(),
    [milestoneOptions, setMilestoneOptions] = useState<Work[]>([]);
  const initialTaskOpened = useRef("");
  const path = "/projects/" + project.id;
  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.all(
      (["tasks", "milestones"] as const).map((k) =>
        project.capabilities[k === "tasks" ? "tasksRead" : "milestonesRead"]
          ? api<List<Work> & { done: number }>(
              path + "/" + k + "?page=" + pages[k] + "&limit=30",
            )
          : Promise.resolve({ items: [], done: 0, meta: { total: 0 } }),
      ),
    )
      .then((results) => {
        if (live) {
          setRows(results.flatMap((r) => r.items));
          setTotals({
            tasks: results[0].meta.total,
            milestones: results[1].meta.total,
            accepted: results[0].done,
            completed: results[1].done,
          });
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(message(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [path, tick, pages, project.capabilities]);
  const tasks = rows.filter((r) => r.kind === "tasks"),
    milestones = useMemo(
      () => rows.filter((r) => r.kind === "milestones"),
      [rows],
    );
  const closed = ["archived", "completed"].includes(project.status);
  const lead =
    !closed &&
    (draft
      ? draft.id
        ? !!draft.capabilities?.assign
        : !!project.capabilities[
            draft.kind === "tasks" ? "tasksCreate" : "milestonesCreate"
          ]
      : !!(
          project.capabilities.tasksCreate ||
          project.capabilities.milestonesCreate
        ));
  const writable =
    !closed &&
    !!draft &&
    !draft.archived &&
    (draft.id ? !!draft.capabilities?.update : lead);
  const acceptedTask = original?.kind === "tasks" && original.status === "done";
  const editable =
    writable && (!acceptedTask || (lead && draft?.status !== "done"));
  const open = useCallback(
    async (r: Work) => {
      if (busy) return;
      setBusy(true);
      setError("");
      setFormError("");
      setComment("");
      try {
        const [detail, choices] = await Promise.all([
          r.id
            ? api<{ item: Work }>(path + "/" + r.kind + "/" + r.id)
            : Promise.resolve({ item: r }),
          r.kind === "tasks" && project.capabilities.milestonesRead
            ? all<Work>(path + "/milestones")
            : Promise.resolve(milestones),
        ]);
        setOriginal(r.id ? detail.item : undefined);
        setMilestoneOptions(choices);
        setDraft({ ...detail.item });
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, path, project.capabilities.milestonesRead, milestones],
  );
  useEffect(() => {
    if (
      !initialTaskId ||
      loading ||
      busy ||
      initialTaskOpened.current === initialTaskId ||
      !project.capabilities.tasksRead
    )
      return;
    initialTaskOpened.current = initialTaskId;
    void open({ ...blank("tasks"), id: initialTaskId });
    onInitialTaskOpened?.();
  }, [
    initialTaskId,
    loading,
    busy,
    open,
    onInitialTaskOpened,
    project.capabilities.tasksRead,
  ]);
  function pager(kind: Kind) {
    const totalPages = Math.ceil(totals[kind] / 30);
    if (totalPages <= 1) return null;
    return (
      <div className="flex items-center gap-2 text-sm">
        <Button
          type="button"
          variant="outline"
          disabled={pages[kind] <= 1}
          onClick={() => setPages({ ...pages, [kind]: pages[kind] - 1 })}
        >
          Previous {kind}
        </Button>
        <span>
          {pages[kind]} / {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={pages[kind] >= totalPages}
          onClick={() => setPages({ ...pages, [kind]: pages[kind] + 1 })}
        >
          Next {kind}
        </Button>
      </div>
    );
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const task = draft.kind === "tasks";
    const keys: (keyof Work)[] = lead
      ? [
          "title",
          "description",
          "dueDate",
          ...(task ? (["priority", "milestoneId", "assigneeId"] as const) : []),
        ]
      : [];
    if (draft.id || !task) keys.push("status");
    if (task && draft.id) keys.push("reference", "blockedReason");
    const body = Object.fromEntries(
      keys
        .filter((k) => !original || original[k] !== draft[k])
        .map((k) => [k, draft[k]]),
    );
    setBusy(true);
    setFormError("");
    try {
      await api(
        path + "/" + draft.kind + (draft.id ? "/" + draft.id : ""),
        draft.id ? "PATCH" : "POST",
        {
          ...body,
          ...(draft.id ? { revision: draft.revision } : {}),
          ...(comment ? { comment } : {}),
        },
      );
      setDraft(undefined);
      setTick((t) => t + 1);
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const field = (
    k: "title" | "description" | "dueDate" | "blockedReason" | "reference",
    label: string,
    disabled = false,
  ) =>
    draft && (
      <FormField label={label}>
        {k === "description" ? (
          <Textarea
            value={draft[k]}
            disabled={disabled}
            onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
          />
        ) : (
          <Input
            value={draft[k]}
            disabled={disabled}
            type={k === "dueDate" ? "date" : "text"}
            required={
              k === "title" ||
              (k === "blockedReason" && draft.status === "blocked")
            }
            onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
          />
        )}
      </FormField>
    );
  return (
    <section className="maple-workspace space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Work board</h2>
          <p className="text-sm text-muted-foreground">
            {totals.accepted} of {totals.tasks} tasks accepted ·{" "}
            {totals.completed} of {totals.milestones} milestones complete
          </p>
        </div>
        {lead && (
          <div className="flex gap-2">
            <Button
              disabled={!project.capabilities.milestonesCreate}
              variant="outline"
              onClick={() => open(blank("milestones"))}
            >
              Add milestone
            </Button>
            <Button
              disabled={!project.capabilities.tasksCreate}
              onClick={() => open(blank("tasks"))}
            >
              Add task
            </Button>
          </div>
        )}
      </div>
      <Progress
        aria-label="Accepted task progress"
        value={totals.tasks ? (100 * totals.accepted) / totals.tasks : 0}
      />
      <ErrorBox error={error} />
      {loading ? (
        <p role="status">Loading work…</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {milestones.map((m) => (
              <Button variant="outline" key={m.id} onClick={() => open(m)}>
                {m.title}
                <Badge variant="secondary">{m.status}</Badge>
              </Button>
            ))}
          </div>
          {pager("milestones")}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lanes.map((state) => {
              const cards = tasks.filter((t) => t.status === state);
              return (
                <section
                  key={state}
                  aria-label={state}
                  className="min-w-0 rounded-xl border bg-muted/40 p-3"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold capitalize">
                      {state.replaceAll("-", " ")}
                    </h3>
                    <Badge variant="outline">{cards.length}</Badge>
                  </div>
                  <div className="space-y-2">
                    {cards.map((t) => (
                      <Card key={t.id} className="gap-0 py-0">
                        <CardContent className="p-3">
                          <button
                            className="w-full text-left font-medium hover:underline"
                            onClick={() => open(t)}
                          >
                            {t.title}
                          </button>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <Badge variant="secondary">{t.priority}</Badge>
                            {people.find((p) => p.id === t.assigneeId)?.name ||
                              "Unassigned"}
                            {t.dueDate && <time>{t.dueDate}</time>}
                          </div>
                          {t.status === "blocked" && (
                            <p className="mt-2 text-xs">{t.blockedReason}</p>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                    {!cards.length && (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        No tasks
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          {pager("tasks")}
        </>
      )}
      {draft && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v && !busy) setDraft(undefined);
          }}
        >
          <DialogContent className="max-h-[88dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {draft.id
                  ? draft.title
                  : draft.kind === "tasks"
                    ? "New task"
                    : "New milestone"}
              </DialogTitle>
              <DialogDescription>
                {draft.id
                  ? "Review work details and recorded activity."
                  : "Record the title, assignment and target date."}
              </DialogDescription>
            </DialogHeader>
            {draft.contentItemId && (
              <p className="text-sm">
                <a
                  className="font-medium underline"
                  href={`/admin/content?project=${project.id}&item=${draft.contentItemId}`}
                >
                  Open production item
                </a>{" "}
                to edit the script, upload final assets, change assignment or
                submit for review.
              </p>
            )}
            <form className="space-y-4" onSubmit={save}>
              {field("title", "Title", !editable)}
              {field("description", "Description", !editable)}
              {field("dueDate", "Due date", !editable)}
              {draft.kind === "tasks" && (
                <>
                  <Choice
                    disabled={!!draft.contentItemId || !(lead && editable)}
                    label="Assignee"
                    value={draft.assigneeId}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...people
                        .filter((p) =>
                          project.memberships.some(
                            (m) => m.userId === p.id && m.role !== "viewer",
                          ),
                        )
                        .map((p) => ({ value: p.id, label: p.name })),
                    ]}
                    onChange={(assigneeId) =>
                      setDraft({ ...draft, assigneeId })
                    }
                  />
                  <Choice
                    disabled={!(lead && editable)}
                    label="Milestone"
                    value={draft.milestoneId}
                    options={[
                      { value: "", label: "No milestone" },
                      ...(draft.milestoneTitle &&
                      !milestoneOptions.some((m) => m.id === draft.milestoneId)
                        ? [
                            {
                              value: draft.milestoneId,
                              label: draft.milestoneTitle,
                            },
                          ]
                        : []),
                      ...milestoneOptions.map((m) => ({
                        value: m.id,
                        label: m.title,
                      })),
                    ]}
                    onChange={(milestoneId) =>
                      setDraft({ ...draft, milestoneId })
                    }
                  />
                  <Choice
                    disabled={!(lead && editable)}
                    label="Priority"
                    value={draft.priority}
                    options={labels(priorities)}
                    onChange={(priority) => setDraft({ ...draft, priority })}
                  />
                </>
              )}
              {(draft.id || draft.kind === "milestones") && (
                <Choice
                  label="Status"
                  disabled={
                    !!draft.contentItemId ||
                    !writable ||
                    (acceptedTask && !lead)
                  }
                  value={draft.status}
                  options={labels(
                    draft.kind === "tasks"
                      ? lanes.filter(
                          (s) =>
                            s !== "done" ||
                            original?.status === "done" ||
                            (draft.capabilities?.review &&
                              original?.status === "in-review"),
                        )
                      : ["planned", "active", "done"],
                  )}
                  onChange={(status) => setDraft({ ...draft, status })}
                />
              )}
              {draft.kind === "tasks" && draft.id && (
                <>
                  {draft.status === "blocked" &&
                    field("blockedReason", "Blocked reason", !editable)}
                  {field("reference", "PR or branch reference", !editable)}
                </>
              )}
              {draft.id && (
                <>
                  {draft.id && (
                    <RecordLifecycle
                      path={path + "/" + draft.kind + "/" + draft.id}
                      revision={draft.revision}
                      archived={draft.archived}
                      capabilities={draft.capabilities}
                      reload={() => {
                        setDraft(undefined);
                        setTick((t) => t + 1);
                      }}
                    />
                  )}
                  {writable && (
                    <FormField label="Comment">
                      <Textarea
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                      />
                    </FormField>
                  )}
                  <WorkHistory
                    key={draft.id}
                    path={path + "/" + draft.kind + "/" + draft.id + "/history"}
                  />
                </>
              )}
              <ErrorBox error={formError} />
              {writable && (
                <Button disabled={busy} type="submit">
                  {busy
                    ? "Saving…"
                    : draft.id
                      ? draft.status === "done" &&
                        original?.status === "in-review"
                        ? "Accept completion"
                        : "Save changes"
                      : "Create"}
                </Button>
              )}
            </form>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
