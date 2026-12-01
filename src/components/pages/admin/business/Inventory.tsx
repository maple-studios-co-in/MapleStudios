"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Choice, FormField } from "./WorkspaceControls";
import {
  api,
  message,
  labels,
  type Project,
  type Person,
  type Environment,
  type Repository,
} from "./api";
import { ErrorBox } from "./shared";
export default function Inventory({
  project,
  people,
  reload,
}: {
  project: Project;
  people: Person[];
  reload: () => void;
}) {
  const [repos, setRepos] = useState(project.repositories),
    [envs, setEnvs] = useState(project.environments),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const admin = project.capabilities.updateInfrastructure && project.capabilities.updateProject;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/projects/" + project.id, "PATCH", {
        revision: project.revision,
        repositories: repos,
        environments: envs,
      });
      reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function fields<T extends Repository | Environment>(
    entry: T,
    keys: readonly (readonly [keyof T, string])[],
    update: (r: T) => void,
  ) {
    return keys.map(([k, label]) => (
      <FormField key={String(k)} label={label}>
        <Input
          required={k === "name" || (k === "url" && "owner" in entry)}
          type={k === "url" ? "url" : "text"}
          value={String(entry[k] || "")}
          onChange={(e) => update({ ...entry, [k]: e.target.value })}
        />
      </FormField>
    ));
  }
  return (
    <form onSubmit={save} className="maple-workspace space-y-5">
      <Badge variant="outline">Manually recorded · Unverified</Badge>
      {admin && (
        <Card>
          <CardHeader>
            <CardTitle>Repositories</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {repos.map((r) => (
              <fieldset
                key={r.id}
                className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
              >
                {fields(
                  r,
                  [
                    ["name", "Display name"],
                    ["url", "HTTPS repository URL"],
                    ["provider", "Provider"],
                    ["owner", "Owning organization"],
                    ["defaultBranch", "Default branch"],
                    ["notes", "Notes"],
                  ],
                  (next) =>
                    setRepos(repos.map((x) => (x.id === r.id ? next : x))),
                )}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setRepos(repos.filter((x) => x.id !== r.id))}
                >
                  Remove repository
                </Button>
              </fieldset>
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRepos([
                  ...repos,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    url: "",
                    owner: "",
                    provider: "",
                    defaultBranch: "",
                    notes: "",
                  },
                ])
              }
            >
              Add repository
            </Button>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Environments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!envs.length && (
            <p className="text-sm text-muted-foreground">
              No environments recorded.
            </p>
          )}
          {envs.map((r) =>
            admin ? (
              <fieldset
                key={r.id}
                className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
              >
                {fields(
                  r,
                  [
                    ["name", "Name"],
                    ["url", "Application URL"],
                    ["provider", "Hosting provider"],
                    ["service", "Server or service reference"],
                    ["notes", "Deployment notes"],
                  ],
                  (next) =>
                    setEnvs(envs.map((x) => (x.id === r.id ? next : x))),
                )}
                <Choice
                  label="Environment type"
                  value={r.type}
                  options={labels(["development", "staging", "production"])}
                  onChange={(v) =>
                    setEnvs(
                      envs.map((x) =>
                        x.id === r.id
                          ? { ...x, type: v as Environment["type"] }
                          : x,
                      ),
                    )
                  }
                />
                <Choice
                  label="Accountable teammate"
                  value={r.accountableId}
                  options={[
                    { value: "", label: "Unassigned" },
                    ...people.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                  onChange={(accountableId) =>
                    setEnvs(
                      envs.map((x) =>
                        x.id === r.id ? { ...x, accountableId } : x,
                      ),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEnvs(envs.filter((x) => x.id !== r.id))}
                >
                  Remove environment
                </Button>
              </fieldset>
            ) : (
              <div key={r.id}>
                <b>{r.name}</b> · {r.type}
                {r.url && (
                  <a
                    className="ml-2 underline"
                    href={r.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open application
                  </a>
                )}
              </div>
            ),
          )}
          {admin && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setEnvs([
                  ...envs,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    type: "development",
                    url: "",
                    service: "",
                    provider: "",
                    notes: "",
                    accountableId: "",
                  },
                ])
              }
            >
              Add environment
            </Button>
          )}
        </CardContent>
      </Card>
      <ErrorBox error={error} />
      {admin && (
        <Button type="submit" disabled={busy}>
          Save inventory
        </Button>
      )}
    </form>
  );
}
