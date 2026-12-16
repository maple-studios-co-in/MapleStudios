"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, CheckCheck, ClipboardList, FolderGit2, Pencil, Users } from "lucide-react";
import { ProjectStatus } from "./ProjectStatus";
import { Progress } from "@/components/ui/progress";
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
import ProjectTasks from "../tasks/ProjectTasks";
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
  const [editingProject, setEditingProject] = useState(false);
  const [focusField, setFocusField] = useState<string>();
  const projectBeforeEdit = useRef<Project | undefined>(undefined);
  const [workSummary, setWorkSummary] = useState<{tasks?:number;accepted?:number;milestones?:number}>({});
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
  const canReadTasks = onboardingEnabled && !!p?.capabilities.tasksRead;
  const canReadMilestones = onboardingEnabled && !!p?.capabilities.milestonesRead;
  useEffect(() => {
    if(tab!=="overview")return;
    let active = true;
    setWorkSummary({});
    Promise.all([
      canReadTasks ? api<{meta:{total:number};done:number}>(`/projects/${id}/tasks?limit=1&page=1`) : Promise.resolve(undefined),
      canReadMilestones ? api<{meta:{total:number};done:number}>(`/projects/${id}/milestones?limit=1&page=1`) : Promise.resolve(undefined),
    ]).then(([tasks,milestones])=>{if(active)setWorkSummary({tasks:tasks?.meta.total,accepted:tasks?.done,milestones:milestones?.meta.total});}).catch(()=>{if(active)setWorkSummary({});});
    return()=>{active=false;};
  }, [id, tick, tab, canReadTasks, canReadMilestones]);
  useEffect(()=>{
    if(editingProject&&focusField)document.getElementById(focusField)?.focus();
  },[editingProject,focusField]);
  function openProjectEditor(field?:string){
    if(!p||!manager)return;
    projectBeforeEdit.current=structuredClone(p);
    setFocusField(field);
    setSaved(false);
    setError("");
    setEditingProject(true);
  }
  function closeProjectEditor(){
    if(busy)return;
    if(projectBeforeEdit.current)setP(projectBeforeEdit.current);
    setEditingProject(false);
    setFocusField(undefined);
    setError("");
  }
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
      setEditingProject(false);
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
    <div className={`maple-workspace maple-projects maple-studio text-foreground ${tab === "work-board" ? "" : "studio-canvas"}`}>
      {/* The board needs the height, so on Tasks the project is one line. */}
      {tab === "work-board" ? (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-semibold tracking-[-0.015em]"><Link href="/admin/projects" className="font-normal text-muted-foreground hover:text-foreground hover:underline hover:underline-offset-4">Projects</Link><span aria-hidden="true" className="px-2 font-normal text-[#c9bfc5]">/</span>{p.title}</h1>
          <ProjectStatus status={p.status}/>
        </div>
      ) : <>
      <Link
        href="/admin/projects"
        className="mb-4 inline-block text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
      >
        ← All projects
      </Link>
      <PageHead
        title={p.title}
        sub={p.kind === "internal" ? "Internal product" : p.clientName || "Client project"}
        action={manager && <Btn onClick={()=>openProjectEditor()}><Pencil className="size-4"/>Edit project</Btn>}
      />
      </>}
      {saved && <p role="status" className="mb-4 text-sm text-muted-foreground">Project changes saved.</p>}
      {tab !== "work-board" && <div className="mb-5 flex flex-wrap items-center gap-2"><ProjectStatus status={p.status}/><span className="text-xs text-muted-foreground">{p.startDate ? projectDate(p.startDate) : "Start not set"} <span aria-hidden="true">→</span> {p.dueDate ? projectDate(p.dueDate) : "Target not set"}</span></div>}
      {onboardingEnabled && tab !== "work-board" && (
        <ProjectReadiness
          project={p}
          onNavigate={(nextTab, field) => {
            if(nextTab === "overview" && field) openProjectEditor(field);
            else setTab(nextTab);
          }}
        />
      )}
      <Tabs value={tab} onValueChange={setTab} className="mb-5">
        <TabsList className="project-tabs studio-view-tabs max-w-full flex-wrap justify-start gap-y-1 group-data-[orientation=horizontal]/tabs:h-auto">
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
              {{overview:"Overview","work-board":"Tasks","inventory":"Resources","deliverables":"Deliverables","client-drafts":"Client documents"}[t] ?? t}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab}>
          {tab === "work-board" && (
            <ProjectTasks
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
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <ProjectStat icon={CalendarDays} label="Target date" value={p.dueDate ? projectDate(p.dueDate) : "Not set"} detail={p.startDate ? `Starts ${projectDate(p.startDate)}` : "Start date not set"}/>
                <ProjectStat icon={Users} label="Project lead" value={p.memberships.filter(m=>m.role==="lead").map(m=>people.find(person=>person.id===m.userId)?.name??"Assigned lead").join(", ")||"Not assigned"} detail={`${p.memberships.length} teammates`}/>
                {canReadTasks&&<ProjectStat icon={ClipboardList} label="Tasks" value={workSummary.tasks===undefined ? "—" : String(workSummary.tasks)} detail={workSummary.accepted===undefined?"Open Tasks for current progress":`${workSummary.accepted} accepted`} onClick={()=>setTab("work-board")}/>}
                {p.capabilities.deliverablesRead&&<ProjectStat icon={CheckCheck} label="Deliverables" value={String(ds.filter(d=>!d.archived).length)} detail={`${ds.filter(d=>!d.archived&&d.status==="approved").length} approved`} onClick={()=>setTab("deliverables")}/>}
              </div>
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                <div className="space-y-5">
                  <Card><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">Scope</h2>{manager&&p.capabilities.scope&&<Btn onClick={()=>openProjectEditor("project-scope")}>Edit scope</Btn>}</div>
                    {p.scope?<><p className="line-clamp-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{p.scope}</p><details className="mt-3"><summary className="cursor-pointer text-xs font-medium">Read full scope</summary><p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-4 text-sm leading-6">{p.scope}</p></details></>:<p className="text-sm text-muted-foreground">No scope recorded yet.</p>}
                  </Card>
                  {(canReadTasks||canReadMilestones)&&<Card><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Delivery progress</h2><Btn onClick={()=>setTab("work-board")}>Open tasks<ArrowUpRight className="size-4"/></Btn></div>
                    {workSummary.tasks!==undefined&&workSummary.accepted!==undefined?<div className="mt-5 space-y-3"><Progress value={workSummary.tasks?workSummary.accepted/workSummary.tasks*100:0} aria-label="Accepted project tasks"/><div className="flex justify-between gap-3 text-xs text-muted-foreground"><span>{workSummary.accepted} of {workSummary.tasks} tasks accepted</span>{workSummary.milestones!==undefined&&<span>{workSummary.milestones} milestones</span>}</div></div>:<p className="mt-3 text-sm text-muted-foreground">Tasks and milestones are available on the work board.</p>}
                  </Card>}
                  {onboardingEnabled&&p.capabilities.viewInfrastructure&&<Card><div className="flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold"><FolderGit2 className="size-4"/>Resources</h2><Btn onClick={()=>setTab("inventory")}>Open resources</Btn></div><div className="mt-4 flex gap-5 text-sm text-muted-foreground"><span>{p.repositories.length} repositories</span><span>{p.environments.length} environments</span></div></Card>}
                </div>
                <Card><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">Team</h2>{manager&&p.capabilities.manageMembers&&<Btn onClick={()=>openProjectEditor("project-team")}>Manage team</Btn>}</div>
                  <ul className="space-y-3">{p.memberships.map(m=>{const name=people.find(person=>person.id===m.userId)?.name??"Assigned teammate";return <li key={m.userId} className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium" aria-hidden="true">{name.split(" ").slice(0,2).map(n=>n[0]).join("")}</span><div className="min-w-0"><p className="truncate text-sm font-medium">{name}</p><p className="text-xs capitalize text-muted-foreground">{m.role}</p></div></li>;})}</ul>{!p.memberships.length&&<p className="text-sm text-muted-foreground">No team assigned.</p>}
                </Card>
              </div>
              {(!!p.scopeHistory?.length||p.capabilities.archive||p.capabilities.restore||p.capabilities.delete)&&<details className="rounded-lg border p-4"><summary className="cursor-pointer text-xs text-muted-foreground">Project history & management</summary><div className="mt-4 space-y-4">{!!p.scopeHistory?.length&&<ScopeHistory key={p.id+"/"+p.revision} project={p}/>}<RecordLifecycle path={`/projects/${id}`} revision={p.revision} archived={p.status==="archived"} capabilities={p.capabilities} reload={()=>{window.location.href="/admin/projects";}}/></div></details>}
            </div>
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
      {editingProject&&<Modal className="maple-studio" title="Edit project" onClose={closeProjectEditor}>
              <form
                onSubmit={saveProject}
                className="space-y-4"
                onChange={() => setSaved(false)}
              >
                <ErrorBox error={error}/>
                <p className="text-xs text-muted-foreground">Keep scope brief: the outcome and main deliverables.</p>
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
                      ? "Agreed outcome and main deliverables. Required for active projects."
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
                        ? "Active needs scope, a lead and both dates."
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
                <div className="flex justify-end gap-2"><Btn type="button" onClick={closeProjectEditor} disabled={busy}>Cancel</Btn><Btn type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save project"}</Btn></div>
              </form>
      </Modal>}
      {edit !== undefined && (
        <Modal
          className="maple-studio"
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
          className="maple-studio"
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
          className="maple-studio"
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
            <details className="mt-2"><summary className="cursor-pointer text-xs text-muted-foreground">View scope comparison</summary><dl className="mt-3 grid gap-1">
              <dt className="font-medium">Previous scope</dt>
              <dd className="whitespace-pre-wrap">
                {h.previous || "No scope recorded"}
              </dd>
              <dt className="font-medium">Updated scope</dt>
              <dd className="whitespace-pre-wrap">
                {h.current || "No scope recorded"}
              </dd>
            </dl></details>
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

function projectDate(value:string){
  return new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
}
function ProjectStat({icon:Icon,label,value,detail,onClick}:{icon:typeof CalendarDays;label:string;value:string;detail:string;onClick?:()=>void}){
  const content=<><div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-4" aria-hidden="true"/>{label}{onClick&&<ArrowUpRight className="ml-auto size-3.5"/>}</div><p className="truncate text-lg font-semibold" title={value}>{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></>;
  return onClick?<button type="button" className="min-w-0 rounded-xl border bg-card p-4 text-left transition-shadow hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring" onClick={onClick}>{content}</button>:<div className="min-w-0 rounded-xl border bg-card p-4">{content}</div>;
}
