"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PanelRight, CalendarDays, ChevronDown } from "lucide-react";
import { ProjectStatus } from "./ProjectStatus";
import {
  Sheet,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetContent,
} from "@/components/ui/sheet";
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
    [reviewers, setReviewers] = useState<(Person & {manager?:boolean})[]>([]);
  const initialTaskOpened = useRef("");
  const [confirmClose, setConfirmClose] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);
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
  const dirty = !!draft && (unsavedDetails || !!comment.trim() || (!draft.id && !!(draft.title.trim() || draft.description.trim() || draft.dueDate)));
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function closeDrawer() {
    if (busy) return;
    if (dirty) setConfirmClose(true);
    else setDraft(undefined);
  }
  const loadReviewers = useCallback(
    async (assigneeId: string) =>
      (await api<{items:(Person & {manager?:boolean})[]}>(path + "/task-reviewers" + (assigneeId ? "?assigneeId=" + assigneeId : ""))).items,
    [path],
  );
  const latestAssignee = useRef("");
  async function chooseAssignee(assigneeId: string) {
    latestAssignee.current = assigneeId;
    setDraft((d) => d && { ...d, assigneeId, reviewerId: assigneeId === d.reviewerId ? "" : d.reviewerId });
    try {
      const items = await loadReviewers(assigneeId);
      // A later choice, or another task, may already be on screen; only the latest list may be applied.
      if (latestAssignee.current !== assigneeId) return;
      setReviewers(items);
      setDraft((d) => d && d.assigneeId === assigneeId && d.reviewerId && !items.some((p) => p.id === d.reviewerId) ? { ...d, reviewerId: "" } : d);
    } catch (e) {
      setFormError(message(e));
    }
  }
  const open = useCallback(
    async (r: Work) => {
      if (busy) return;
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setConfirmClose(false);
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
        const initial = { ...detail.item, reviewerId: detail.item.reviewerId || "", ...(!r.id && r.kind === "tasks" && !project.capabilities.tasksAssign ? { assigneeId: userId || "" } : {}) };
        // Who may review depends on who does the work: the people they report to are offered as well.
        const reviewChoices = r.kind === "tasks" ? await loadReviewers(initial.assigneeId) : [];
        setOriginal(initial);
        setMilestoneOptions(choices);
        latestAssignee.current = initial.assigneeId;
        setReviewers(reviewChoices);
        setDraft(initial);
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, path, project.capabilities.milestonesRead, project.capabilities.tasksAssign, milestones, userId, loadReviewers],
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
        .filter((k) => !draft.id || !original || original[k] !== draft[k])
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
    <section className="maple-workspace maple-projects maple-studio space-y-5">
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
          <details className="group rounded-xl border bg-card p-4">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">Milestones <span className="text-muted-foreground">{totals.completed}/{totals.milestones}</span><ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" aria-hidden="true"/></summary>
            <div className="mt-3 flex flex-wrap gap-2">
            {milestones.map((m) => (
              <Button variant="outline" key={m.id} onClick={() => open(m)}>
                {m.title}
                <Badge variant="secondary">{m.status}</Badge>
              </Button>
            ))}
            {!milestones.length && <p className="text-sm text-muted-foreground">No milestones yet.</p>}
          </div>
          {pager("milestones")}
          </details>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lanes.map((state) => {
              const cards = tasks.filter((t) => t.status === state);
              return (
                <section
                  key={state}
                  aria-label={state}
                  className="project-lane min-w-0 rounded-xl border bg-muted/40 p-3"
                  data-status={state}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold"><ProjectStatus status={state}/></h3>
                    <Badge variant="outline">{cards.length}</Badge>
                  </div>
                  <div className="studio-lane-items space-y-2">
                    {cards.map((t) => (
                      <Card key={t.id} className="project-task-card gap-0 py-0 shadow-none">
                        <CardContent className="p-3">
                          <button
                            className="w-full rounded-sm text-left text-sm font-medium leading-6 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                            disabled={busy}
                            onClick={() => open(t)}
                          >
                            {t.title}
                          </button>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {t.priority !== "normal" && <Badge variant="outline" className={t.priority === "urgent" ? "text-destructive" : ""}>{t.priority}</Badge>}
                            {people.find((p) => p.id === t.assigneeId)?.name ||
                              "Unassigned"}
                            {t.dueDate && <span className="ml-auto flex items-center gap-1"><CalendarDays className="size-3" aria-hidden="true"/><time dateTime={t.dueDate}>{new Intl.DateTimeFormat("en-IN", {day:"numeric", month:"short", timeZone:"UTC"}).format(new Date(t.dueDate+"T00:00:00Z"))}</time></span>}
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
        <Sheet open onOpenChange={(v) => { if (!v) closeDrawer(); }}>
          <SheetContent side="right" overlayClassName="bg-black/20" className="maple-projects maple-studio w-full gap-0 sm:w-[min(42rem,90vw)] sm:max-w-none [&>button]:flex [&>button]:size-9 [&>button]:items-center [&>button]:justify-center" onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus.current?.focus(); }}>
            <SheetHeader className="shrink-0 border-b px-6 py-5 pr-14">
              <SheetDescription className="flex items-center gap-2"><PanelRight className="size-4 shrink-0" aria-hidden="true"/><span className="truncate">{project.title}</span></SheetDescription>
              <SheetTitle className="break-words text-xl leading-7">
                {draft.id
                  ? draft.title
                  : draft.kind === "tasks"
                    ? "New task"
                    : "New milestone"}
              </SheetTitle>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs"><ProjectStatus status={draft.status}/>{draft.archived && <Badge variant="secondary">Archived</Badge>}{dirty && <span className="text-muted-foreground">Unsaved changes</span>}</div>
            </SheetHeader>
            <form className="flex min-h-0 flex-1 flex-col" onSubmit={save}>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">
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

              {field("title", "Title", !editable)}
              {field("description", "Description", !editable)}
              <div className="grid gap-4 sm:grid-cols-2">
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
                    onChange={(assigneeId) => void chooseAssignee(assigneeId)}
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
                  <fieldset className="space-y-3 border-t pt-4 sm:col-span-2">
                    <legend className="px-1 text-sm font-semibold">Review</legend>
                    <Choice
                      label="Reviewer"
                      disabled={!editable || !!draft.contentItemId}
                      value={draft.reviewerId}
                      options={[
                        {value:"",label:"No reviewer selected"},
                        ...(draft.reviewerId && !reviewers.some(p=>p.id===draft.reviewerId) ? [{value:draft.reviewerId,label:(draft.reviewerName || "Previous reviewer") + " (unavailable)"}] : []),
                        ...reviewers.filter(p=>p.id!==draft.assigneeId).map(p=>({value:p.id,label:p.manager?`${p.name} (manager)`:p.name})),
                      ]}
                      onChange={reviewerId=>setDraft({...draft,reviewerId})}
                    />
                    <p className="text-xs text-muted-foreground">A different teammate reviews and accepts the work.</p>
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
              </div>
              {draft.kind === "tasks" && draft.id && (
                <>
                  {draft.status === "blocked" &&
                    field("blockedReason", "Blocked reason", !editable)}
                  {field("reference", "PR or branch reference", !editable)}
                </>
              )}
              {draft.id && (
                <>
                  {(writable || draft.capabilities?.review) && (
                    <FormField label="Comment">
                      <Textarea
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                      />
                    </FormField>
                  )}
                  <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Activity & history</summary><div className="mt-3">
                  <WorkHistory
                    key={draft.id}
                    path={path + "/" + draft.kind + "/" + draft.id + "/history"}
                  /></div></details>
                  {(draft.capabilities?.archive || draft.capabilities?.restore || draft.capabilities?.delete) && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-xs text-muted-foreground">Manage record</summary><div className="mt-3">{draft.id && (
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
                  )}</div></details>}
                </>
              )}
            </div>
            <div className="shrink-0 space-y-3 border-t bg-background px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <ErrorBox error={formError} />
              {confirmClose && <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p>Discard unsaved changes?</p><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setConfirmClose(false)}>Keep editing</Button><Button type="button" variant="destructive" disabled={busy} onClick={() => { setConfirmClose(false); setDraft(undefined); }}>Discard changes</Button></div></div>}
              {!closed && !draft.archived && !draft.contentItemId && original?.status === "in-review" && draft.capabilities?.review && (
                <div className="space-y-2">
                  {unsavedDetails && <p className="text-sm text-muted-foreground">Save your edits before reviewing this task.</p>}
                  <div className="flex flex-wrap gap-2">
                  <Button type="button" disabled={busy || unsavedDetails} onClick={()=>review("done")}>Approve task</Button>
                  <Button type="button" variant="outline" disabled={busy || unsavedDetails} onClick={()=>review("in-progress")}>Request changes</Button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={closeDrawer}>Close</Button>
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
              </div>
            </div>
            </form>
          </SheetContent>
        </Sheet>
      )}
    </section>
  );
}
