"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "./WorkspaceForm";
import { Choice, Roles } from "./WorkspaceControls";
import { ErrorBox, TeamPicker } from "./shared";
import {
  all,
  api,
  message,
  onboardingEnabled,
  type Client,
  type Membership,
  type Person,
  type Project,
} from "./api";

const steps = ["Project", "Scope & team", "Review"];

export default function ProjectSetup({
  clients: initialClients,
  people,
  canReadClients,
  canCreateClients,
  canEditScope,
  canAssignTeam,
  canReadDirectory,
  onClose,
  onCreated,
}: {
  clients: Client[];
  people: Person[];
  canReadClients: boolean;
  canCreateClients: boolean;
  canEditScope: boolean;
  canAssignTeam: boolean;
  canReadDirectory: boolean;
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  const [clients, setClients] = useState(initialClients);
  const [refreshingClients, setRefreshingClients] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const [form, setForm] = useState({
    kind: "client",
    clientId: "",
    title: "",
    scope: "",
    startDate: "",
    dueDate: "",
    memberships: [] as Membership[],
    assigneeIds: [] as string[],
  });
  const selectedClient = clients.find((client) => client.id === form.clientId);
  const hasIdentity =
    !!form.title.trim() && (form.kind === "internal" || !!selectedClient);

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  function goTo(next: number) {
    setError("");
    setStep(next);
  }

  async function refreshClients() {
    setRefreshingClients(true);
    setError("");
    try {
      setClients(await all<Client>("/clients?status=active"));
    } catch (err) {
      setError(message(err));
    } finally {
      setRefreshingClients(false);
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!hasIdentity) {
      setStep(0);
      setError(
        "Enter a project title and choose a client, or select an internal product.",
      );
      return;
    }
    if (
      step > 0 &&
      form.startDate &&
      form.dueDate &&
      form.dueDate < form.startDate
    ) {
      setStep(1);
      setError("Choose a due date on or after the start date.");
      return;
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ item: Project }>("/projects", "POST", {
        title: form.title.trim(),
        clientId: form.kind === "client" ? form.clientId : undefined,
        ...(canEditScope ? { scope: form.scope.trim() } : {}),
        startDate: form.startDate,
        dueDate: form.dueDate,
        status: onboardingEnabled ? "draft" : "planned",
        ...(onboardingEnabled ? { kind: form.kind } : {}),
        ...(canAssignTeam && canReadDirectory
          ? onboardingEnabled
            ? { memberships: form.memberships }
            : { assigneeIds: form.assigneeIds }
          : {}),
      });
      onCreated(result.item);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="maple-studio flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-xl"
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            {onboardingEnabled
              ? "Start with what you know. Save a draft and finish the details with your team."
              : "Set up the project, confirm its dates and review before creating it."}
          </DialogDescription>
        </DialogHeader>
        <ol
          aria-label="Project setup steps"
          className="grid shrink-0 grid-cols-3 gap-2 border-b pb-4 text-sm"
        >
          {steps.map((label, index) => (
            <li
              key={label}
              aria-current={step === index ? "step" : undefined}
              className={
                step === index
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground"
              }
            >
              {index + 1}. {label}
            </li>
          ))}
        </ol>
        <form
          onSubmit={submit}
          className="flex min-h-0 flex-col overflow-hidden"
          aria-busy={busy}
        >
          <div className="min-h-0 overflow-y-auto px-1 pb-5">
          <fieldset
            disabled={busy}
            className="min-w-0 space-y-4"
          >
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-lg font-semibold outline-none"
            >
              {step === 0
                ? "What are we working on?"
                : step === 1
                  ? "Define the starting point"
                  : "Review your project"}
            </h2>
            {step === 0 && (
              <>
                {onboardingEnabled && (
                  <Choice
                    label="Project type"
                    value={form.kind}
                    options={[
                      { value: "client", label: "Client project" },
                      { value: "internal", label: "Internal product" },
                    ]}
                    onChange={(kind) => setForm({ ...form, kind })}
                  />
                )}
                <Field
                  label="Project title"
                  hint="Use a name the client and team will recognize."
                >
                  <Input
                    required
                    maxLength={200}
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                  />
                </Field>
                {form.kind === "client" && (
                  <>
                    <Field
                      label="Client"
                      hint="Choose the client this project belongs to."
                    >
                      <Select
                        required
                        disabled={!canReadClients || !clients.length}
                        value={form.clientId}
                        options={[
                          { value: "", label: "Choose an active client" },
                          ...clients.map((client) => ({
                            value: client.id,
                            label: client.name,
                          })),
                        ]}
                        onChange={(e) =>
                          setForm({ ...form, clientId: e.target.value })
                        }
                      />
                    </Field>
                    {!canReadClients ? (
                      <p className="text-sm text-muted-foreground">
                        Ask someone with client access to set up this client
                        project.
                      </p>
                    ) : (
                      !clients.length && (
                        <p className="text-sm text-muted-foreground">
                          No active clients are available.{" "}
                          {canCreateClients
                            ? "Add a client, then refresh this list."
                            : "Ask someone with client access to add one."}
                        </p>
                      )
                    )}
                    {canReadClients && (
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={refreshingClients}
                          onClick={refreshClients}
                        >
                          {refreshingClients
                            ? "Refreshing clients…"
                            : "Refresh clients"}
                        </Button>
                        {canCreateClients && (
                          <Link
                            className="underline underline-offset-4"
                            href="/admin/clients"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Add a client (new tab)
                          </Link>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
            {step === 1 && (
              <>
                <p className="text-sm text-muted-foreground">
                  {onboardingEnabled
                    ? "These details are optional for a draft. Only add confirmed information."
                    : "Dates are required. Scope and team can be added later."}
                </p>
                {canEditScope ? (
                  <Field
                    label="Scope (optional)"
                    hint="Describe the agreed outcome, deliverables and any exclusions."
                  >
                    <Textarea
                      rows={4}
                      maxLength={5000}
                      value={form.scope}
                      onChange={(e) =>
                        setForm({ ...form, scope: e.target.value })
                      }
                    />
                  </Field>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    A teammate with scope access can add the agreed scope after
                    setup.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {(["startDate", "dueDate"] as const).map((key) => (
                    <Field
                      key={key}
                      label={`${key === "startDate" ? "Start date" : "Due date"}${onboardingEnabled ? " (optional)" : ""}`}
                    >
                      <Input
                        type="date"
                        required={!onboardingEnabled}
                        value={form[key]}
                        min={
                          key === "dueDate"
                            ? form.startDate || undefined
                            : undefined
                        }
                        onChange={(e) =>
                          setForm({ ...form, [key]: e.target.value })
                        }
                      />
                    </Field>
                  ))}
                </div>
                {canAssignTeam && canReadDirectory ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      Team assignments are optional.{" "}
                      {onboardingEnabled &&
                        "Choose a lead when responsibility is confirmed; viewers cannot contribute work."}
                    </p>
                    {onboardingEnabled ? (
                      <Roles
                        people={people}
                        value={form.memberships}
                        onChange={(memberships) =>
                          setForm({ ...form, memberships })
                        }
                      />
                    ) : (
                      <TeamPicker
                        people={people}
                        selected={form.assigneeIds}
                        onChange={(assigneeIds) =>
                          setForm({ ...form, assigneeIds })
                        }
                      />
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    A teammate with team-assignment and directory access can
                    assign people after setup.
                  </p>
                )}
              </>
            )}
            {step === 2 && (
              <>
                <dl className="space-y-4 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Project title</dt>
                    <dd className="mt-1 break-words font-medium">
                      {form.title.trim()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      {form.kind === "internal" ? "Project type" : "Client"}
                    </dt>
                    <dd className="mt-1">
                      {form.kind === "internal"
                        ? "Internal product"
                        : selectedClient?.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Scope</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words">
                      {form.scope.trim() || "To be confirmed"}
                    </dd>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground">Start date</dt>
                      <dd className="mt-1">
                        {form.startDate || "To be confirmed"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Due date</dt>
                      <dd className="mt-1">
                        {form.dueDate || "To be confirmed"}
                      </dd>
                    </div>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Project team</dt>
                    <dd className="mt-1">
                      {onboardingEnabled ? (
                        form.memberships.length ? (
                          <ul className="space-y-1">
                            {form.memberships.map((member) => (
                              <li key={member.userId}>
                                {
                                  people.find(
                                    (person) => person.id === member.userId,
                                  )?.name
                                }{" "}
                                <span className="capitalize text-muted-foreground">
                                  · {member.role}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          "To be assigned"
                        )
                      ) : (
                        form.assigneeIds
                          .map(
                            (id) =>
                              people.find((person) => person.id === id)?.name,
                          )
                          .join(", ") || "To be assigned"
                      )}
                    </dd>
                  </div>
                </dl>
                <div className="border-t pt-4 text-sm">
                  <p className="font-medium">
                    {onboardingEnabled
                      ? "Will be saved as a draft"
                      : "Will be created as planned"}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {onboardingEnabled
                      ? "Before moving to active, confirm the scope, start and due dates, and a project lead. You can finish these on the project page."
                      : "You can continue planning on the project page."}
                  </p>
                </div>
              </>
            )}
            <ErrorBox error={error} />
          </fieldset>
          </div>
          <div className="flex shrink-0 flex-wrap justify-between gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => (step ? goTo(step - 1) : onClose())}
            >
              {step ? "Back" : "Cancel"}
            </Button>
            <Button
              type="submit"
              disabled={busy || (step === 0 && !hasIdentity)}
            >
              {busy
                ? "Creating project…"
                : step === 2
                  ? onboardingEnabled
                    ? "Create draft project"
                    : "Create project"
                  : step === 1
                    ? "Review project"
                    : "Continue"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
