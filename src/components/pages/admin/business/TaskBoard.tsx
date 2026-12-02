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
  reviewerId: string;
  reviewerName?: string;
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
  reviewerId: "",
  status: kind === "tasks" ? "backlog" : "planned",
  dueDate: "",
  blockedReason: "",
  reference: "",
});
export default function TaskBoard({
  project,
  people,
  userId,
  initialTaskId,
  initialCreateTask,
  onInitialTaskOpened,
}: {
  project: Project;
  people: Person[];
  userId?: string;
  initialTaskId?: string;
  initialCreateTask?: boolean;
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
    [milestoneOptions, setMilestoneOptions] = useState<Work[]>([]),
    [reviewers, setReviewers] = useState<Person[]>([]);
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
  const canCreate = !closed && !!(project.capabilities.tasksCreate || project.capabilities.milestonesCreate);
  const canAssign = draft?.id ? !!draft.capabilities?.assign : !!project.capabilities.tasksAssign;
  const writable =
    !closed &&
    !!draft &&
    !draft.archived &&
    (draft.id ? !!draft.capabilities?.update : !!project.capabilities[draft.kind === "tasks" ? "tasksCreate" : "milestonesCreate"]);
  const acceptedTask = original?.kind === "tasks" && original.status === "done";
  const editable =
    writable && (!acceptedTask || (!!draft?.capabilities?.review && draft.status !== "done"));
  const unsavedDetails = !!draft && !!original && (["title","description","dueDate","assigneeId","reviewerId","priority","milestoneId","status","reference","blockedReason"] as const).some(key=>(draft[key] || "") !== (original[key] || ""));
  const open = useCallback(
    async (r: Work) => {
      if (busy) return;
      setBusy(true);
      setError("");
      setFormError("");
      setComment("");
      try {
        const [detail, choices, reviewChoices] = await Promise.all([
          r.id
            ? api<{ item: Work }>(path + "/" + r.kind + "/" + r.id)
            : Promise.resolve({ item: r }),
          r.kind === "tasks" && project.capabilities.milestonesRead
            ? all<Work>(path + "/milestones")
            : Promise.resolve(milestones),
          r.kind === "tasks" ? api<{items:Person[]}>(path + "/task-reviewers") : Promise.resolve({items:[]}),
        ]);
        setOriginal(r.id ? detail.item : undefined);
        setMilestoneOptions(choices);
        setReviewers(reviewChoices.items);
        setDraft({ ...detail.item, reviewerId:detail.item.reviewerId || "", ...(!r.id && r.kind === "tasks" && !project.capabilities.tasksAssign ? {assigneeId:userId || ""} : {}) });
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, path, project.capabilities.milestonesRead, project.capabilities.tasksAssign, milestones, userId],
  );
  useEffect(() => {
    if (
      (!initialTaskId && !initialCreateTask) ||
      loading ||
      busy ||
      initialTaskOpened.current === (initialTaskId || "new") ||
      !project.capabilities.tasksRead
    )
      return;
    if (initialCreateTask && !project.capabilities.tasksCreate) return;
    initialTaskOpened.current = initialTaskId || "new";
    void open({ ...blank("tasks"), id: initialTaskId || "" });
    onInitialTaskOpened?.();
  }, [
    initialTaskId,
    initialCreateTask,
    loading,
    busy,
    open,
    onInitialTaskOpened,
    project.capabilities.tasksRead,
    project.capabilities.tasksCreate,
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
    const keys: (keyof Work)[] = editable
      ? [
          "title",
          "description",
          "dueDate",
          ...(task ? (["priority", "milestoneId", "reviewerId"] as const) : []),
        ]
      : [];
    if (task && canAssign && editable) keys.push("assigneeId");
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
  async function review(status: "done" | "in-progress") {
    if (!draft?.id) return;
    if (status === "in-progress" && !comment.trim()) {
      setFormError("Add a comment explaining the changes needed.");
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      await api(path + "/tasks/" + draft.id, "PATCH", {revision:draft.revision,status,...(comment.trim()?{comment:comment.trim()}:{})});
      setDraft(undefined);
      setTick(t=>t+1);
    } catch(e) {setFormError(message(e));} finally {setBusy(false);}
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
        {canCreate && (
          <div className="flex flex-wrap gap-2">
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
                          {t.reviewerId && <p className="mt-1 text-xs text-muted-foreground">Reviewer: {people.find(p=>p.id===t.reviewerId)?.name || "Assigned teammate"}</p>}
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
                    disabled={!!draft.contentItemId || !(canAssign && editable)}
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
                      setDraft({ ...draft, assigneeId, reviewerId: assigneeId === draft.reviewerId ? "" : draft.reviewerId })
                    }
                  />
                  <Choice
                    disabled={!editable}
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
                    disabled={!editable}
                    label="Priority"
                    value={draft.priority}
                    options={labels(priorities)}
                    onChange={(priority) => setDraft({ ...draft, priority })}
                  />
                  <fieldset className="space-y-3 border-t pt-4">
                    <legend className="px-1 text-sm font-semibold">Review</legend>
                    <Choice
                      label="Reviewer"
                      disabled={!editable || !!draft.contentItemId}
                      value={draft.reviewerId}
                      options={[
                        {value:"",label:"No reviewer selected"},
                        ...(draft.reviewerId && !reviewers.some(p=>p.id===draft.reviewerId) ? [{value:draft.reviewerId,label:(draft.reviewerName || "Previous reviewer") + " (unavailable)"}] : []),
                        ...reviewers.filter(p=>p.id!==draft.assigneeId).map(p=>({value:p.id,label:p.name})),
                      ]}
                      onChange={reviewerId=>setDraft({...draft,reviewerId})}
                    />
                    <p className="text-sm text-muted-foreground">Choose a teammate other than the assignee. Submitted work appears in their Tasks page under To review.</p>
                  </fieldset>
                </>
              )}
              {(draft.id || draft.kind === "milestones") && (
                <Choice
                  label="Status"
                  disabled={
                    !!draft.contentItemId ||
                    !writable ||
                    (acceptedTask && !draft.capabilities?.review)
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
                  {(writable || draft.capabilities?.review) && (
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
              {!closed && !draft.archived && !draft.contentItemId && original?.status === "in-review" && draft.capabilities?.review && (
                <div className="space-y-2 border-t pt-4">
                  {unsavedDetails && <p className="text-sm text-muted-foreground">Save your edits before reviewing this task.</p>}
                  <div className="flex flex-wrap gap-2">
                  <Button type="button" disabled={busy || unsavedDetails} onClick={()=>review("done")}>Approve task</Button>
                  <Button type="button" variant="outline" disabled={busy || unsavedDetails} onClick={()=>review("in-progress")}>Request changes</Button>
                  </div>
                </div>
              )}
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
