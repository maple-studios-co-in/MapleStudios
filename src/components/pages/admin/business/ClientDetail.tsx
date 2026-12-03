"use client";
import ClientSalesContext from "./ClientSalesContext";
import { useAdmin } from "../AdminShell";
import { canAccess } from "@/lib/admin/permissions";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Check, Plus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { FormField } from "./WorkspaceControls";
import {
  api,
  checklistLabels,
  message,
  type Client,
  type ChecklistKey,
  type Project,
  all,
} from "./api";
import { ErrorBox } from "./shared";
export default function ClientDetail({ id }: { id: string }) {
  const { account } = useAdmin();
  return canAccess(account, "clients", "read") ? (
    <ClientDetailContent id={id} />
  ) : (
    <p>You do not have access to this client.</p>
  );
}
function ClientDetailContent({ id }: { id: string }) {
  const { account } = useAdmin();
  const canEdit = canAccess(account, "clients", "update"),
    canReadProjects = canAccess(account, "projects", "read");
  const [client, setClient] = useState<Client>(),
    [projects, setProjects] = useState<Project[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setClient(undefined);
    setError("");
    setNotice("");
    Promise.all([
      api<{ item: Client }>("/clients/" + id),
      canReadProjects
        ? all<Project>("/projects?clientId=" + id)
        : Promise.resolve([] as Project[]),
    ])
      .then(([r, p]) => {
        if (live) {
          setClient(r.item);
          setProjects(p.filter((x) => x.clientId === id));
        }
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [id, canReadProjects, retry]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!client || !canEdit) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await api<{ item: Client }>("/clients/" + id, "PATCH", {
        revision: client.revision,
        contacts: client.contacts,
        checklist: client.checklist,
      });
      setClient(r.item);
      setNotice("Client onboarding saved.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (!client)
    return (
      <>
        <ErrorBox error={error} />
        {error && (
          <Button
            variant="outline"
            onClick={() => setRetry((value) => value + 1)}
          >
            Try again
          </Button>
        )}
        {!error && (
          <div role="status" aria-label="Loading client">
            <Skeleton className="h-12 w-64" />
            <Skeleton className="mt-6 h-96 w-full rounded-xl" />
          </div>
        )}
      </>
    );
  const checklistEntries = Object.entries(checklistLabels);
  const done = checklistEntries.filter(([key]) =>
    client.checklist.some((x) => x.key === key && x.done),
  ).length;
  return (
    <div className="maple-workspace maple-studio studio-canvas space-y-5">
      <Link
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
        href="/admin/clients"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> All clients
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-3xl font-semibold tracking-tight">
            {client.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Client onboarding, key contacts and linked projects.
          </p>
        </div>
        <Badge variant="secondary">{client.status}</Badge>
      </header>
      <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
        <span>
          <span className="font-semibold tabular-nums">
            {done}/{checklistEntries.length}
          </span>{" "}
          onboarding steps complete
        </span>
        <span>
          <span className="font-semibold tabular-nums">
            {client.contacts.length}
          </span>{" "}
          operational contacts
        </span>
        {canReadProjects && (
          <span>
            <span className="font-semibold tabular-nums">
              {projects.length}
            </span>{" "}
            linked projects
          </span>
        )}
      </div>
      <ClientSalesContext key={id} clientId={id} />
      <form className="space-y-4" onSubmit={save}>
        <fieldset disabled={!canEdit || busy} className="space-y-5">
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(260px,1fr)_minmax(0,1.6fr)]">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg tracking-tight">
                  Onboarding checklist
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {done === checklistEntries.length
                    ? "All onboarding steps are complete."
                    : `${checklistEntries.length - done} steps remaining`}
                </p>
                <Progress
                  value={(100 * done) / checklistEntries.length}
                  aria-label="Client onboarding completion"
                />
                {checklistEntries.map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-3 border-b py-3 text-sm last:border-b-0"
                  >
                    <Checkbox
                      disabled={!canEdit || busy}
                      checked={client.checklist.some(
                        (c) => c.key === key && c.done,
                      )}
                      onCheckedChange={(v) =>
                        setClient({
                          ...client,
                          checklist: [
                            ...client.checklist.filter((c) => c.key !== key),
                            { key: key as ChecklistKey, done: v === true },
                          ],
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg tracking-tight">
                  <Users
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  Operational contacts
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Keep the right people connected to this client.
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                {!client.contacts.length && (
                  <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">
                    No operational contacts yet.
                    {canEdit
                      ? " Add a contact to coordinate work and approvals."
                      : " Contacts will appear here when added."}
                  </p>
                )}
                {client.contacts.map((c, i) => (
                  <fieldset
                    key={i}
                    className="grid gap-3 border-b pb-5 last:border-b-0 sm:grid-cols-2"
                  >
                    <legend className="mb-3 text-xs font-medium text-muted-foreground">
                      Contact {i + 1}
                      {c.primary ? " · Primary" : ""}
                    </legend>
                    {(["name", "role", "email", "phone"] as const).map((k) => (
                      <FormField
                        key={k}
                        label={k[0].toUpperCase() + k.slice(1)}
                      >
                        <Input
                          type={k === "email" ? "email" : "text"}
                          required={k === "name"}
                          value={c[k]}
                          onChange={(e) =>
                            setClient({
                              ...client,
                              contacts: client.contacts.map((x, n) =>
                                n === i ? { ...x, [k]: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </FormField>
                    ))}
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="primaryContact"
                        checked={c.primary}
                        onChange={() =>
                          setClient({
                            ...client,
                            contacts: client.contacts.map((x, n) => ({
                              ...x,
                              primary: n === i,
                            })),
                          })
                        }
                      />
                      Primary contact
                    </label>
                    {canEdit ? (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          const remaining = client.contacts.filter(
                            (_, n) => n !== i,
                          );
                          setClient({
                            ...client,
                            contacts: remaining.map((x, n) => ({
                              ...x,
                              primary: x.primary || (c.primary && n === 0),
                            })),
                          });
                        }}
                      >
                        Remove contact
                      </Button>
                    ) : null}
                  </fieldset>
                ))}
                {canEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setClient({
                        ...client,
                        contacts: [
                          ...client.contacts,
                          {
                            name: "",
                            role: "",
                            email: "",
                            phone: "",
                            primary: !client.contacts.length,
                          },
                        ],
                      })
                    }
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Add contact
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          </div>
          <ErrorBox error={error} />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
            <p
              role="status"
              className={
                notice
                  ? "inline-flex items-center gap-2 text-sm text-primary"
                  : "text-sm text-muted-foreground"
              }
            >
              {notice && <Check className="size-4" aria-hidden="true" />}
              {notice ||
                (canEdit
                  ? "Save your checklist and contact changes together."
                  : "You have read-only access to this client.")}
            </p>
            {canEdit && (
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save onboarding"}
              </Button>
            )}
          </div>
        </fieldset>
      </form>
      {canReadProjects ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg tracking-tight">
              Projects{" "}
              <span className="ml-1 text-sm font-normal tabular-nums text-muted-foreground">
                {projects.length}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {projects.length
              ? projects.map((p) => (
                  <Link
                    key={p.id}
                    href={"/admin/projects/" + p.id}
                    className="flex items-center justify-between gap-3 border-b py-3 text-sm font-medium hover:text-primary last:border-0 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="min-w-0 break-words">{p.title}</span>
                    <span className="flex shrink-0 items-center gap-3">
                      <Badge variant="secondary">{p.status}</Badge>
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                    </span>
                  </Link>
                ))
              : "No projects linked yet."}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
