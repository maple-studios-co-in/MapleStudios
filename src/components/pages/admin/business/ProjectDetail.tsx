"use client";
import { useEffect, useRef, useState } from "react";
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
  Modal,
  Badge,
} from "./WorkspaceForm";
import {
  api,
  Deliverable,
  Project,
  Person,
  labels,
  states,
  today,
  message,
} from "./api";
import { ErrorBox, TeamPicker } from "./shared";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Roles } from "./WorkspaceControls";
import TaskBoard from "./TaskBoard";
import Inventory from "./Inventory";
import { onboardingEnabled } from "./api";
import RecordLifecycle from "./RecordLifecycle";
import Drafts from "./Drafts";
import ProjectReadiness from "./ProjectReadiness";
import { projectReadiness } from "./project-setup-readiness";
export default function ProjectDetail({ id }: { id: string }) {
  const { account } = useAdmin(),
    canUpdateProjects = canAccess(account, "projects", "update");
  const [p, setP] = useState<Project>(),
    [people, setPeople] = useState<Person[]>([]),
    [eligible, setEligible] = useState<Person[]>([]),
    [ds, setDs] = useState<Deliverable[]>([]),
    [tab, setTab] = useState("overview"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0),
    [edit, setEdit] = useState<Deliverable | null>(),
    [history, setHistory] = useState<Deliverable>(),
    [decision, setDecision] = useState<Deliverable>();
  const [df, setDf] = useState({
    title: "",
    description: "",
    dueDate: today(),
    assigneeId: "",
    status: "planned",
    submissionReference: "",
    note: "",
  });
  const [approval, setApproval] = useState({
    decision: "approved",
    approverName: "",
    decisionDate: today(),
    evidenceReference: "",
  });
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);
  const [savedStatus, setSavedStatus] = useState("");
  const [linkedTaskId, setLinkedTaskId] = useState<string>();
  const [createLinkedTask, setCreateLinkedTask] = useState(false);
  const initialNavigation = useRef("");
  const manager = canUpdateProjects && !!p?.capabilities.updateProject;
  useEffect(() => {
    let alive = true;
    setError("");
    Promise.all([
      api<{ item: Project; people: Person[] }>(`/projects/${id}`),
      canAccess(account, "deliverables", "read")
        ? api<{ items: Deliverable[] }>(`/projects/${id}/deliverables`)
        : Promise.resolve({ items: [] }),
      canAccess(account, "directory", "read")
        ? api<{ items: Person[] }>("/people")
        : Promise.resolve({ items: [] as Person[] }),
    ])
      .then(([a, b, c]) => {
        if (alive) {
          setP(a.item);
          setSavedStatus(a.item.status);
          setPeople(a.people);
          setDs(b.items);
          setEligible(c.items);
        }
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [id, tick, account]);
  useEffect(() => {
    if (!p || initialNavigation.current === p.id) return;
    initialNavigation.current = p.id;
    const query = new URLSearchParams(window.location.search);
    if (
      onboardingEnabled &&
      query.get("tab") === "work-board" &&
      (p.capabilities.tasksRead || p.capabilities.milestonesRead)
    ) {
      setTab("work-board");
      const taskId = query.get("task");
      if (p.capabilities.tasksRead && taskId && /^[a-f0-9]{24}$/i.test(taskId))
        setLinkedTaskId(taskId);
      else if (p.capabilities.tasksCreate && query.get("newTask") === "1") setCreateLinkedTask(true);
    }
  }, [p]);
  async function saveProject(e: React.FormEvent) {
    e.preventDefault();
    if (!p || !manager) return;
    setSaved(false);
    const missing = projectReadiness(p).filter((check) => !check.done);
    if (
      onboardingEnabled &&
      p.status === "active" &&
      savedStatus !== "active" &&
      missing.length
    ) {
      setError(
        `Before moving to active: ${missing.map((check) => check.label.toLowerCase()).join(", ")}. You can keep this project in draft while confirming the details.`,
      );
      return;
    }
    if (p.startDate && p.dueDate && p.dueDate < p.startDate) {
      setError("Choose a due date on or after the start date.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const {
        title,
        scope,
        startDate,
        dueDate,
        status,
        assigneeIds,
        revision,
      } = p;
      await api(`/projects/${id}`, "PATCH", {
        title,
        ...(p.capabilities.scope ? { scope } : {}),
        startDate,
        dueDate,
        status,
        ...(p.capabilities.manageMembers
          ? onboardingEnabled
            ? { memberships: p.memberships }
            : { assigneeIds }
          : {}),
        revision,
      });
      setSaved(true);
      setTick((t) => t + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function open(d: Deliverable | null) {
    setFormError("");
    setEdit(d);
    setDf(
      d
        ? {
            title: d.title,
            description: d.description,
            dueDate: d.dueDate,
            assigneeId: d.assigneeId,
            status: d.status,
            submissionReference: d.submissionReference,
            note: d.note,
          }
        : {
            title: "",
            description: "",
            dueDate: p!.dueDate,
            assigneeId: "",
            status: "planned",
            submissionReference: "",
            note: "",
          },
    );
  }
  async function saveDeliverable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      if (!edit) {
        const { title, description, dueDate, assigneeId } = df;
        await api(`/projects/${id}/deliverables`, "POST", {
          title,
          description,
          dueDate,
          assigneeId,
        });
      } else {
        const progress = {
          submissionReference: df.submissionReference,
          note: df.note,
          ...(df.status !== edit.status || df.status === "in-review"
            ? { status: df.status }
            : {}),
        };
        await api(`/deliverables/${edit.id}`, "PATCH", {
          revision: edit.revision,
          ...(edit.capabilities?.update
            ? {
                title: df.title,
                description: df.description,
                dueDate: df.dueDate,
                ...(edit.capabilities?.assign &&
                df.assigneeId !== edit.assigneeId
                  ? { assigneeId: df.assigneeId }
                  : {}),
              }
            : {}),
          ...progress,
        });
      }
      setEdit(undefined);
      setTick((t) => t + 1);
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function recordDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!decision) return;
    setBusy(true);
    setFormError("");
    try {
      await api(`/deliverables/${decision.id}/decision`, "POST", {
        ...approval,
        revision: decision.revision,
        submissionVersion: decision.submissionVersion,
      });
      setDecision(undefined);
      setTick((t) => t + 1);
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (!p)
    return (
      <>
        <ErrorBox error={error} />
        <p>Loading project…</p>
      </>
    );
  return (
    <div className="maple-workspace text-foreground">
      <Link
        href="/admin/projects"
        className="mb-4 inline-block text-sm underline"
      >
        ← All projects
      </Link>
      <PageHead
        title={p.title}
        sub={`${p.clientName} · ${p.dueDate ? "Due " + p.dueDate : "No target date"}`}
      />
      {onboardingEnabled && (
        <ProjectReadiness
          project={p}
          onNavigate={(nextTab, field) => {
            setTab(nextTab);
            if (field)
              requestAnimationFrame(() =>
                document.getElementById(field)?.focus(),
              );
          }}
        />
      )}
      <Tabs value={tab} onValueChange={setTab} className="mb-5">
        <TabsList className="max-w-full flex-wrap justify-start gap-y-1 group-data-[orientation=horizontal]/tabs:h-auto">
          {[
            "overview",
            ...(onboardingEnabled &&
            (p.capabilities.tasksRead || p.capabilities.milestonesRead)
              ? ["work-board"]
              : []),
            ...(onboardingEnabled && p.capabilities.viewInfrastructure
              ? ["inventory"]
              : []),
            ...(p.capabilities.deliverablesRead ? ["deliverables"] : []),
            ...(p.capabilities.documentsRead && p.kind !== "internal"
              ? ["client-drafts"]
              : []),
          ].map((t) => (
            <TabsTrigger key={t} value={t} className="min-h-9 capitalize">
              {t.replaceAll("-", " ")}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab}>
          {tab === "work-board" && (
            <TaskBoard
              project={p}
              people={people}
              userId={account?.id}
              initialTaskId={linkedTaskId}
              initialCreateTask={createLinkedTask}
              onInitialTaskOpened={() => {setLinkedTaskId(undefined);setCreateLinkedTask(false);}}
            />
          )}
          {tab === "inventory" && (
            <Inventory
              key={p.revision}
              project={p}
              people={people}
              reload={() => setTick((t) => t + 1)}
            />
          )}
          <ErrorBox error={error} />
          {tab === "overview" && (
            <Card>
              <RecordLifecycle
                path={`/projects/${id}`}
                revision={p.revision}
                archived={p.status === "archived"}
                capabilities={p.capabilities}
                reload={() => {
                  window.location.href = "/admin/projects";
                }}
              />
              <form
                onSubmit={saveProject}
                className="space-y-4"
                onChange={() => setSaved(false)}
              >
                {saved && (
                  <p role="status" className="text-sm">
                    Project changes saved.
                  </p>
                )}
                <Field label="Title">
                  <Input
                    disabled={!manager}
                    value={p.title}
                    required
                    maxLength={200}
                    onChange={(e) => setP({ ...p, title: e.target.value })}
                  />
                </Field>
                <Field
                  label="Scope"
                  hint={
                    onboardingEnabled
                      ? "Required before moving to active. Describe the agreed outcome and deliverables."
                      : undefined
                  }
                >
                  <Textarea
                    id="project-scope"
                    disabled={!manager || !p.capabilities.scope}
                    rows={5}
                    value={p.scope}
                    maxLength={5000}
                    onChange={(e) => setP({ ...p, scope: e.target.value })}
                  />
                </Field>
                {!!p.scopeHistory?.length && (
                  <ScopeHistory key={p.id + "/" + p.revision} project={p} />
                )}
                <div className="grid gap-4 sm:grid-cols-3">
                  {(["startDate", "dueDate"] as const).map((k) => (
                    <Field
                      key={k}
                      label={`${k === "startDate" ? "Start date" : "Due date"}${onboardingEnabled && p.status !== "active" ? " (optional)" : ""}`}
                    >
                      <Input
                        id={`project-${k}`}
                        disabled={!manager}
                        min={
                          k === "dueDate" ? p.startDate || undefined : undefined
                        }
                        required={p.status === "active"}
                        type="date"
                        value={p[k]}
                        onChange={(e) => setP({ ...p, [k]: e.target.value })}
                      />
                    </Field>
                  ))}
                  <Field
                    label="Status"
                    hint={
                      onboardingEnabled
                        ? "Active projects need scope, a project lead, and both dates. Save as draft while these are being confirmed."
                        : undefined
                    }
                  >
                    <Select
                      id="project-status"
                      disabled={!manager}
                      value={p.status}
                      options={labels(
                        states.filter(
                          (s) =>
                            s !== "archived" ||
                            canAccess(account, "projects", "archive"),
                        ),
                      )}
                      onChange={(e) => setP({ ...p, status: e.target.value })}
                    />
                  </Field>
                </div>
                <div
                  id="project-team"
                  tabIndex={-1}
                  className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  {manager &&
                  p.capabilities.manageMembers &&
                  onboardingEnabled ? (
                    <Roles
                      people={[
                        ...eligible,
                        ...p.memberships
                          .filter(
                            (m) => !eligible.some((a) => a.id === m.userId),
                          )
                          .map((m) => ({
                            id: m.userId,
                            name: "Inactive teammate " + m.userId.slice(-6),
                          })),
                      ]}
                      value={p.memberships}
                      onChange={(memberships) => {
                        setSaved(false);
                        setP({
                          ...p,
                          memberships,
                          assigneeIds: memberships.map((m) => m.userId),
                        });
                      }}
                    />
                  ) : manager && p.capabilities.manageMembers ? (
                    <TeamPicker
                      people={[
                        ...eligible,
                        ...people
                          .filter((x) => !eligible.some((a) => a.id === x.id))
                          .map((x) => ({ ...x, name: x.name + " (inactive)" })),
                      ]}
                      selected={p.assigneeIds}
                      onChange={(assigneeIds) => setP({ ...p, assigneeIds })}
                    />
                  ) : (
                    <p className="text-sm">
                      Team:{" "}
                      {people.map((x) => x.name).join(", ") ||
                        "No team assigned"}
                    </p>
                  )}
                </div>
                {manager && (
                  <Btn type="submit" variant="primary" disabled={busy}>
                    {busy ? "Saving…" : "Save project"}
                  </Btn>
                )}
              </form>
            </Card>
          )}
          {tab === "deliverables" && (
            <div className="space-y-4">
              {p.capabilities.deliverablesCreate && (
                <Btn variant="primary" onClick={() => open(null)}>
                  Add deliverable
                </Btn>
              )}
              {!ds.length && <Card>No deliverables recorded yet.</Card>}
              {ds.map((d) => (
                <Card key={d.id}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <h2 className="font-semibold tracking-tight text-xl">
                      {d.title}
                    </h2>
                    <Badge tone={d.status === "approved" ? "live" : "neutral"}>
                      {d.status}
                    </Badge>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm">
                    {d.description}
                  </p>
                  <p className="my-3 text-sm text-muted-foreground">
                    Due {d.dueDate} ·{" "}
                    {people.find((x) => x.id === d.assigneeId)?.name ||
                      "Unassigned"}{" "}
                    · Submission {d.submissionVersion}
                  </p>
                  {d.submissionReference && (
                    <p className="mb-3 break-all text-sm">
                      Reference: {d.submissionReference}
                    </p>
                  )}
                  {d.currentApproval && (
                    <p className="my-3 text-sm">
                      Approved by {d.currentApproval.approverName} on{" "}
                      {d.currentApproval.decisionDate} ·{" "}
                      {d.currentApproval.evidenceReference}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {d.capabilities?.update && (
                      <Btn onClick={() => open(d)}>Update work</Btn>
                    )}
                    {d.capabilities?.review && d.status === "in-review" && (
                      <Btn
                        onClick={() => {
                          setDecision(d);
                          setFormError("");
                          setApproval({
                            decision: "approved",
                            approverName: "",
                            decisionDate: today(),
                            evidenceReference: "",
                          });
                        }}
                      >
                        Record client decision
                      </Btn>
                    )}
                    <Btn onClick={() => setHistory(d)}>History</Btn>
                    <RecordLifecycle
                      path={`/deliverables/${d.id}`}
                      revision={d.revision}
                      archived={d.archived}
                      capabilities={d.capabilities}
                      reload={() => setTick((t) => t + 1)}
                    />
                  </div>
                </Card>
              ))}
            </div>
          )}
          {tab === "client-drafts" && p.capabilities.documentsRead && (
            <Drafts projectId={id} />
          )}
        </TabsContent>
      </Tabs>
      {edit !== undefined && (
        <Modal
          title={edit ? "Update deliverable" : "New deliverable"}
          onClose={() => {
            if (!busy) setEdit(undefined);
          }}
        >
          <form onSubmit={saveDeliverable} className="space-y-4">
            {(!edit || edit.capabilities?.update) && (
              <>
                <Field label="Title">
                  <Input
                    required
                    value={df.title}
                    maxLength={200}
                    onChange={(e) => setDf({ ...df, title: e.target.value })}
                  />
                </Field>
                <Field label="Description">
                  <Textarea
                    value={df.description}
                    maxLength={5000}
                    onChange={(e) =>
                      setDf({ ...df, description: e.target.value })
                    }
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Due date">
                    <Input
                      required
                      type="date"
                      value={df.dueDate}
                      onChange={(e) =>
                        setDf({ ...df, dueDate: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Assignee">
                    <Select
                      disabled={
                        edit
                          ? !edit.capabilities?.assign
                          : !p.capabilities.deliverablesAssign
                      }
                      value={df.assigneeId}
                      options={[
                        { value: "", label: "Unassigned" },
                        ...(edit?.assigneeId &&
                        !people.some(
                          (x) =>
                            x.id === edit.assigneeId &&
                            p.memberships.some(
                              (m) => m.userId === x.id && m.role !== "viewer",
                            ),
                        )
                          ? [
                              {
                                value: edit.assigneeId,
                                label:
                                  (people.find((x) => x.id === edit.assigneeId)
                                    ?.name ||
                                    "Former teammate " +
                                      edit.assigneeId.slice(-6)) +
                                  " (previous assignment)",
                                disabled: true,
                              },
                            ]
                          : []),
                        ...people
                          .filter((x) =>
                            p.memberships.some(
                              (m) => m.userId === x.id && m.role !== "viewer",
                            ),
                          )
                          .map((x) => ({ value: x.id, label: x.name })),
                      ]}
                      onChange={(e) =>
                        setDf({ ...df, assigneeId: e.target.value })
                      }
                    />
                  </Field>
                </div>
              </>
            )}
            {edit && (
              <>
                <Field
                  label="Progress"
                  hint="Submitting creates a new review version. Editing approved content requires a new approval."
                >
                  <Select
                    value={df.status}
                    options={labels([
                      ...new Set([
                        edit.status,
                        "planned",
                        "in-progress",
                        "in-review",
                      ]),
                    ])}
                    onChange={(e) => setDf({ ...df, status: e.target.value })}
                  />
                </Field>
                <Field label="Submission link or document reference">
                  <Input
                    value={df.submissionReference}
                    maxLength={1000}
                    onChange={(e) =>
                      setDf({ ...df, submissionReference: e.target.value })
                    }
                  />
                </Field>
                <Field label="Progress note">
                  <Textarea
                    value={df.note}
                    maxLength={5000}
                    onChange={(e) => setDf({ ...df, note: e.target.value })}
                  />
                </Field>
              </>
            )}
            <ErrorBox error={formError} />
            <Btn variant="primary" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save deliverable"}
            </Btn>
          </form>
        </Modal>
      )}
      {decision && (
        <Modal
          title={`Record decision · Submission ${decision.submissionVersion}`}
          onClose={() => {
            if (!busy) setDecision(undefined);
          }}
        >
          <form onSubmit={recordDecision} className="space-y-4">
            <p className="text-sm">
              Record the decision already received from the client for:{" "}
              {decision.submissionReference}
            </p>
            <Field label="Decision">
              <Select
                value={approval.decision}
                options={labels(["approved", "changes-requested"])}
                onChange={(e) =>
                  setApproval({ ...approval, decision: e.target.value })
                }
              />
            </Field>
            <Field label="Client approver name">
              <Input
                required
                maxLength={160}
                value={approval.approverName}
                onChange={(e) =>
                  setApproval({ ...approval, approverName: e.target.value })
                }
              />
            </Field>
            <Field label="Decision date">
              <Input
                required
                type="date"
                max={today()}
                value={approval.decisionDate}
                onChange={(e) =>
                  setApproval({ ...approval, decisionDate: e.target.value })
                }
              />
            </Field>
            <Field label="Email / evidence reference">
              <Input
                required
                maxLength={1000}
                value={approval.evidenceReference}
                onChange={(e) =>
                  setApproval({
                    ...approval,
                    evidenceReference: e.target.value,
                  })
                }
              />
            </Field>
            <ErrorBox error={formError} />
            <Btn type="submit" variant="primary" disabled={busy}>
              Save client decision
            </Btn>
          </form>
        </Modal>
      )}
      {history && (
        <Modal
          title="Deliverable history"
          onClose={() => setHistory(undefined)}
        >
          <div className="space-y-4">
            {history.history
              .slice()
              .reverse()
              .map((h, i) => (
                <div key={i} className="border-b border-border pb-3 text-sm">
                  <strong>
                    {h.action} · Submission {h.submissionVersion ?? 0}
                  </strong>
                  <p>
                    {h.actor} · {new Date(h.at).toLocaleString()}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    {[
                      h.title,
                      h.description,
                      h.submissionReference,
                      h.note,
                      h.approverName,
                      h.decisionDate,
                      h.evidenceReference,
                    ]
                      .filter(Boolean)
                      .join("\n")}
                  </p>
                </div>
              ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function ScopeHistory({ project }: { project: Project }) {
  const latest = (project.scopeHistory ?? []).slice().reverse();
  const [older, setOlder] = useState<typeof latest>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const events = older ?? latest;
  async function loadOlder() {
    const before = events.at(-1)?.revision;
    if (!before) return;
    setLoading(true);
    setError("");
    try {
      const result = await api<{ items: typeof latest }>(
        "/projects/" + project.id + "/scope-history?before=" + before,
      );
      setOlder(result.items);
    } catch (err) {
      setError(message(err));
    } finally {
      setLoading(false);
    }
  }
  return (
    <details>
      <summary className="text-sm font-medium">Scope changes</summary>
      <ol className="mt-2 space-y-3">
        {events.map((h) => (
          <li key={h.revision} className="rounded-md border p-3 text-sm">
            <b>Revision {h.revision}</b> · {h.actor} ·{" "}
            {new Date(h.at).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}
            <dl className="mt-2 grid gap-1">
              <dt className="font-medium">Previous scope</dt>
              <dd className="whitespace-pre-wrap">
                {h.previous || "No scope recorded"}
              </dd>
              <dt className="font-medium">Updated scope</dt>
              <dd className="whitespace-pre-wrap">
                {h.current || "No scope recorded"}
              </dd>
            </dl>
          </li>
        ))}
      </ol>
      {!events.length && <p>No earlier scope changes.</p>}
      <ErrorBox error={error} />
      {events.length === 10 && (
        <Btn type="button" disabled={loading} onClick={loadOlder}>
          Older scope changes
        </Btn>
      )}
      {older && (
        <Btn
          type="button"
          disabled={loading}
          onClick={() => {
            setOlder(undefined);
            setError("");
          }}
        >
          Latest scope changes
        </Btn>
      )}
    </details>
  );
}
