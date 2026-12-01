"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { message } from "../business/api";
import { contentApi, formatInstant } from "./api";

type Idea = {
  _id: string;
  title: string;
  angle: string;
  revision?: number;
  state: string;
  archived?: boolean;
  deleted?: boolean;
  hasProductionHistory: boolean;
  activeProduction: boolean;
  sources: { url: string }[];
};
type Meta = { page: number; pages: number; total: number };
type Data = {
  ideas: Idea[];
  capabilities: Record<string, boolean>;
  meta: Meta;
};
type History = {
  history: {
    _id: string;
    action: string;
    revision: number;
    at: string;
    snapshot: Idea;
  }[];
  meta: Meta;
};
type Editor = { idea?: Idea; title: string; angle: string; links: string };

export default function IdeaLibrary(props: {
  projectId: string;
  onChanged: () => void | Promise<void>;
}) {
  const { account } = useAdmin();
  if (!canAccess(account, "ideas", "read")) return null;
  return (
    <details className="rounded-lg border bg-background p-4">
      <summary className="cursor-pointer font-medium">
        Manage topic library
      </summary>
      <Library {...props} />
    </details>
  );
}

function Library({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged: () => void | Promise<void>;
}) {
  const root = `/projects/${projectId}`;
  const [view, setView] = useState("active"),
    [page, setPage] = useState(1);
  const [data, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<Editor>(),
    [history, setHistory] = useState<{ idea: Idea; data: History }>();
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    const result = await contentApi<Data>(
      `${root}/idea-library?view=${view}&page=${page}`,
    );
    setData(result);
  }, [root, view, page]);
  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setError("");
    contentApi<Data>(`${root}/idea-library?view=${view}&page=${page}`)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((e) => {
        if (!cancelled) setError(message(e));
      });
    return () => {
      cancelled = true;
    };
  }, [root, view, page]);
  async function mutate(path: string, method: string, body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await contentApi(root + path, method, body);
      setEditor(undefined);
      setHistory(undefined);
      await refresh();
      await onChanged();
      setNotice("Topic saved.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function showHistory(idea: Idea, historyPage = 1) {
    setBusy(true);
    setError("");
    try {
      setHistory({
        idea,
        data: await contentApi<History>(
          `${root}/ideas/${encodeURIComponent(idea._id)}/history?page=${historyPage}`,
        ),
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function lifecycle(idea: Idea, action: "archive" | "restore" | "delete") {
    if (
      action === "delete" &&
      !window.confirm(
        `Remove “${idea.title}” from the topic library? Its history and production items will be retained, and it can be restored.`,
      )
    )
      return;
    void mutate(
      `/ideas/${encodeURIComponent(idea._id)}${action === "delete" ? "" : "/" + action}`,
      action === "delete" ? "DELETE" : "POST",
      { revision: idea.revision ?? 0 },
    );
  }
  const caps = data?.capabilities ?? {};
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-sm">
          Topics
          <select
            className="rounded-md border bg-background p-2"
            value={view}
            disabled={busy || !!editor}
            onChange={(e) => {
              setView(e.target.value);
              setPage(1);
              setHistory(undefined);
            }}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="deleted">Removed</option>
            <option value="all">All topics</option>
          </select>
        </label>
        {caps.create && (
          <Button
            disabled={busy || !!editor}
            onClick={() => setEditor({ title: "", angle: "", links: "" })}
          >
            Add topic
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {editor && (
        <form
          className="space-y-3 rounded-md border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void mutate(
              editor.idea
                ? `/ideas/${encodeURIComponent(editor.idea._id)}`
                : "/ideas",
              editor.idea ? "PATCH" : "POST",
              {
                title: editor.title,
                angle: editor.angle,
                sourceUrls: editor.links
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
                ...(editor.idea ? { revision: editor.idea.revision ?? 0 } : {}),
              },
            );
          }}
        >
          <h3 className="font-medium">
            {editor.idea ? "Edit topic" : "New topic"}
          </h3>
          <label className="grid gap-1 text-sm">
            Title
            <Input
              required
              maxLength={240}
              value={editor.title}
              disabled={busy}
              onChange={(e) => setEditor({ ...editor, title: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Angle / brief
            <Textarea
              required
              maxLength={2000}
              value={editor.angle}
              disabled={busy}
              onChange={(e) => setEditor({ ...editor, angle: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Source links, one per line (up to 5)
            <Textarea
              value={editor.links}
              disabled={busy}
              onChange={(e) => setEditor({ ...editor, links: e.target.value })}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Add public HTTPS links. New links are references; claims still need
            verification before drafting.
          </p>
          <div className="flex gap-2">
            <Button
              disabled={busy || !(editor.idea ? caps.update : caps.create)}
            >
              Save topic
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setEditor(undefined)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {!data ? (
        <p className="text-sm text-muted-foreground">Loading topic library…</p>
      ) : (
        <>
          {!data.ideas.length && (
            <p className="text-sm text-muted-foreground">
              No topics in this view.
            </p>
          )}
          <div className="space-y-3">
            {data.ideas.map((idea) => (
              <article
                key={idea._id}
                className="space-y-2 rounded-md border p-3"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-medium">{idea.title}</h3>
                  <span className="text-xs text-muted-foreground">
                    {idea.deleted
                      ? "Removed"
                      : idea.archived
                        ? "Archived"
                        : idea.state === "new"
                          ? "Awaiting selection"
                          : idea.state === "dismissed"
                            ? "Dismissed"
                            : "Selected"}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                  {idea.angle}
                </p>
                {idea.hasProductionHistory && (
                  <p className="text-xs text-muted-foreground">
                    {idea.activeProduction
                      ? "A production job is active. Finish or resolve it before archiving or removing this topic."
                      : "Production history is retained. Create a new topic to change this brief."}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {caps.update &&
                    idea.state === "new" &&
                    !idea.archived &&
                    !idea.deleted &&
                    !idea.hasProductionHistory && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !!editor}
                        onClick={() =>
                          setEditor({
                            idea,
                            title: idea.title,
                            angle: idea.angle,
                            links: idea.sources.map((s) => s.url).join("\n"),
                          })
                        }
                      >
                        Edit
                      </Button>
                    )}
                  {caps.archive && !idea.archived && !idea.deleted && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !!editor || idea.activeProduction}
                      onClick={() => lifecycle(idea, "archive")}
                    >
                      Archive
                    </Button>
                  )}
                  {caps.restore && (idea.archived || idea.deleted) && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !!editor}
                      onClick={() => lifecycle(idea, "restore")}
                    >
                      Restore
                    </Button>
                  )}
                  {caps.delete && !idea.deleted && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy || !!editor || idea.activeProduction}
                      onClick={() => lifecycle(idea, "delete")}
                    >
                      Remove
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void showHistory(idea)}
                  >
                    History
                  </Button>
                </div>
              </article>
            ))}
          </div>
          <Pagination
            meta={data.meta}
            busy={busy || !!editor}
            onPage={setPage}
          />
        </>
      )}
      {history && (
        <section className="space-y-3 rounded-md border p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium">History: {history.idea.title}</h3>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setHistory(undefined)}
            >
              Close history
            </Button>
          </div>
          {!history.data.history.length && (
            <p className="text-sm text-muted-foreground">
              No library changes recorded yet.
            </p>
          )}
          {history.data.history.map((event) => (
            <details key={event._id} className="text-sm">
              <summary className="cursor-pointer">
                {event.action.replaceAll("_", " ")} · Version {event.revision} ·{" "}
                {formatInstant(event.at)}
              </summary>
              <p className="mt-2 font-medium">{event.snapshot.title}</p>
              <p className="whitespace-pre-wrap text-muted-foreground">
                {event.snapshot.angle}
              </p>
            </details>
          ))}
          <Pagination
            meta={history.data.meta}
            busy={busy}
            onPage={(p) => void showHistory(history.idea, p)}
          />
        </section>
      )}
    </div>
  );
}
function Pagination({
  meta,
  busy,
  onPage,
}: {
  meta: Meta;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  if (meta.pages <= 1) return null;
  return (
    <div className="flex items-center gap-3">
      <Button
        size="sm"
        variant="outline"
        disabled={busy || meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
      >
        Previous
      </Button>
      <span className="text-xs text-muted-foreground">
        Page {meta.page} of {meta.pages}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={busy || meta.page >= meta.pages}
        onClick={() => onPage(meta.page + 1)}
      >
        Next
      </Button>
    </div>
  );
}
