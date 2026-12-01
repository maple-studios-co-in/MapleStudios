"use client";
import { useAdmin } from "../AdminShell";
import { canAccess } from "@/lib/admin/permissions";
import { useEffect, useState } from "react";
import Link from "next/link";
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
    [notice, setNotice] = useState("");
  useEffect(() => {
    let live = true;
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
  }, [id, canReadProjects]);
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
        {!error && <p>Loading client…</p>}
      </>
    );
  const done = client.checklist.filter((x) => x.done).length;
  return (
    <div className="maple-workspace space-y-5">
      <Link className="text-sm underline" href="/admin/clients">
        ← Clients
      </Link>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">{client.name}</h1>
        <p className="text-muted-foreground">Client onboarding</p>
      </header>
      <form className="space-y-4" onSubmit={save}>
        <fieldset disabled={!canEdit} className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Onboarding checklist</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm">{done} of 6 complete</p>
              <Progress value={(100 * done) / 6} />
              {Object.entries(checklistLabels).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 rounded-md border p-3 text-sm"
                >
                  <Checkbox
                    disabled={!canEdit}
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
              <CardTitle>Operational contacts</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {client.contacts.map((c, i) => (
                <fieldset
                  key={i}
                  className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
                >
                  {(["name", "role", "email", "phone"] as const).map((k) => (
                    <FormField key={k} label={k[0].toUpperCase() + k.slice(1)}>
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
                  Add contact
                </Button>
              ) : null}
            </CardContent>
          </Card>
          <ErrorBox error={error} />
          <p role="status">{notice}</p>
          {canEdit ? (
            <Button type="submit" disabled={busy}>
              Save onboarding
            </Button>
          ) : null}
        </fieldset>
      </form>
      {canReadProjects ? (
        <Card>
          <CardHeader>
            <CardTitle>Projects</CardTitle>
          </CardHeader>
          <CardContent>
            {projects.length
              ? projects.map((p) => (
                  <Link
                    key={p.id}
                    href={"/admin/projects/" + p.id}
                    className="block py-2 underline"
                  >
                    {p.title}
                  </Link>
                ))
              : "No projects linked yet."}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
