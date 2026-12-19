"use client";

import Link from "next/link";
import { workspaceTheme } from "./workspace-theme";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { contentPath } from "./project-home";
import { WorkspaceLink } from "./WorkspaceLink";
import {
  Bookmark,
  Archive,
  ArrowUpRight,
  Lightbulb,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { type Person, type Project, message } from "../business/api";
import { contentApi, formatInstant, type Channel } from "./api";
import { selectClass, checkboxClass } from "./studio/types";
import { Choice, option, channelOptions } from "./views";
import { formatsFor } from "./DeliveryControls";
import TopicImport from "./TopicImport";
import TopicReferences from "./TopicReferences";
import { PlatformLogo } from "./PlatformLogo";
import { canInlineRetryDraft, needsFreshEvidence } from "./idea-recovery";

type Idea = {
  savedAt?: string;
  sourceImportIds?: string[];
  _id: string;
  revision?: number;
  title: string;
  angle: string;
  state: string;
  archived?: boolean;
  deleted?: boolean;
  createdAt: string;
  sources: { id: string; title: string; url: string; publishedAt: string }[];
  referenceUrl?: string;
  referenceDraft?: string;
  provenance?: { provider: string };
  hasProductionHistory: boolean;
  activeProduction: boolean;
};
type Job = {
  _id: string;
  state: string;
  ideaId?: string;
  channel?: string;
  format?: string;
  itemId?: string;
  error?: string;
};
type Data = {
  dailyTime?: string | null;
  ideas: Idea[];
  deliveries: Job[];
  capabilities: Record<string, boolean>;
  meta: { page: number; pages: number; total: number };
};
type Editor = { idea?: Idea; title: string; angle: string; links: string };
const deliveryLabels: Record<string, string> = {
  queued: "Waiting to draft",
  running: "Preparing draft",
  generated: "Draft ready to finish",
  applying: "Creating task",
  complete: "Ready in Studio",
  failed: "Stopped before it was ready",
};
const sourceCount = (idea: Idea) =>
  new Set([
    ...idea.sources.map((source) => source.id),
    ...(idea.sourceImportIds ?? []),
  ]).size;
const topicState = (idea: Idea) =>
  idea.deleted
    ? "Removed"
    : idea.archived
      ? "Archived"
      : idea.state === "dismissed"
        ? "Dismissed"
        : idea.hasProductionHistory || idea.state === "selected"
          ? "Draft history"
          : idea.savedAt || idea.provenance?.provider === "manual"
            ? "Saved idea"
            : "AI suggestion";

export default function IdeaInbox({
  project,
  people,
  onOpen,
  discover,
  userId,
}: {
  userId: string;
  discover: boolean;
  project: Project;
  people: Person[];
  onOpen: (id: string) => void;
}) {
  const router = useRouter(),
    params = useSearchParams();
  const [data, setData] = useState<Data>();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState("");
  const [view, setView] = useState(discover ? "discover" : "saved"),
    [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>(),
    [editor, setEditor] = useState<Editor>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const changingDialog = useRef(false);
  function restoreFocus(event: Event) {
    event.preventDefault();
    if (changingDialog.current) {
      changingDialog.current = false;
      return;
    }
    (opener.current?.isConnected
      ? opener.current
      : headingRef.current
    )?.focus();
  }
  const root = `/projects/${project.id}`;
  const url = `${root}/idea-library?view=${view}&page=${page}&q=${encodeURIComponent(query)}`;
  const currentUrl = useRef(url),
    requestSequence = useRef(0);
  if (currentUrl.current !== url) {
    currentUrl.current = url;
    requestSequence.current++;
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const refresh = useCallback(async () => {
    if (currentUrl.current !== url) return;
    const sequence = ++requestSequence.current;
    try {
      const result = await contentApi<Data>(url);
      if (currentUrl.current === url && requestSequence.current === sequence) {
        if (page > result.meta.pages) setPage(result.meta.pages);
        else setData(result);
        setError("");
      }
      return result;
    } catch (error) {
      if (currentUrl.current === url && requestSequence.current === sequence)
        throw error;
    } finally {
      if (currentUrl.current === url && requestSequence.current === sequence)
        setLoading(false);
    }
  }, [url, page]);
  useEffect(() => {
    let active = true;
    const sequence = ++requestSequence.current;
    setLoading(true);
    setData(undefined);
    const current = () =>
      active &&
      currentUrl.current === url &&
      requestSequence.current === sequence;
    contentApi<Data>(url)
      .then((result) => {
        if (current()) {
          if (page > result.meta.pages) setPage(result.meta.pages);
          else setData(result);
          setError("");
        }
      })
      .catch((e) => {
        if (current()) setError(message(e));
      })
      .finally(() => {
        if (current()) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [url, page]);
  const hasJobs = data?.deliveries.some((j) =>
    ["queued", "running", "generated", "applying"].includes(j.state),
  );
  useEffect(() => {
    if (!hasJobs || busy) return;
    const timer = setInterval(
      () => void refresh().catch((e) => setError(message(e))),
      15000,
    );
    return () => clearInterval(timer);
  }, [refresh, hasJobs, busy]);
  async function action(
    path: string,
    body: unknown = {},
    method = "POST",
    success = "Saved.",
  ) {
    if (busy) return false;
    requestSequence.current++;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await contentApi(root + path, method, body);
      setNotice(success);
      try {
        await refresh();
      } catch (e) {
        setError(
          "Saved successfully, but the list could not refresh. Use Refresh ideas. " +
            message(e),
        );
      }
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function lifecycle(idea: Idea, actionName: "dismiss" | "restore") {
    if (
      await action(
        `/ideas/${encodeURIComponent(idea._id)}/${actionName}`,
        { revision: idea.revision ?? 0 },
        "POST",
        actionName === "dismiss"
          ? "Moved to Saved ideas → Dismissed."
          : "Idea restored.",
      )
    )
      setSelected(undefined);
  }
  const members = people.filter((p) =>
    project.memberships?.some((m) => m.userId === p.id && m.role !== "viewer"),
  );
  const active = data?.ideas.find((i) => i._id === selected),
    caps = data?.capabilities ?? {};
  const inactive = ["archived", "deleted", "dismissed"].includes(view);
  const heading = discover ? "Discover" : "Saved ideas";
  const help = discover
    ? "Check the sources and save useful AI suggestions for your team."
    : view === "production"
      ? "Track draft requests, retry failures or open the finished work in Studio."
      : inactive
        ? "Restore ideas to return them to their previous list."
        : "Your team’s briefs and picks from Discover. Open an idea to choose a format and assign a draft.";
  async function saveIdea(idea: Idea) {
    if (
      await action(
        "/ideas/" + encodeURIComponent(idea._id),
        { revision: idea.revision ?? 0, save: true },
        "PATCH",
        "Saved to the team’s ideas.",
      )
    )
      setSelected(undefined);
  }
  function showList(value: string) {
    setView(value);
    setPage(1);
    setSelected(undefined);
    setSearch("");
    setQuery("");
    setNotice("");
  }
  function afterCreate() {
    setEditor(undefined);
    if (discover) router.push(contentPath(params.toString(), "saved"));
    else showList("saved");
  }
  return (
    <section className="space-y-4" aria-label={heading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="flex items-center gap-2 text-xl font-semibold tracking-tight"
        >
          {heading}
          {data && <Badge variant="secondary">{data.meta.total}</Badge>}
        </h2>

        {caps.create && (
          <Button
            variant="outline"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setEditor({ title: "", angle: "", links: "" });
            }}
          >
            <Plus aria-hidden />
            Add idea
          </Button>
        )}
        <p className="basis-full text-sm leading-5 text-muted-foreground">
          {help}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!discover && (
          <select
            aria-label="Idea list"
            className="min-h-10 rounded-lg border bg-background px-3 text-sm"
            value={view}
            onChange={(e) => showList(e.target.value)}
          >
            <option value="saved">Ready to plan</option>
            <option value="production">Draft history</option>
            <option value="dismissed">Dismissed</option>
            <option value="archived">Archived</option>
            <option value="deleted">Removed</option>
          </select>
        )}
        <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <Search
            aria-hidden
            className="absolute left-3 top-3 size-4 text-muted-foreground"
          />
          <Input
            aria-label={"Search " + heading}
            className="h-10 pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={discover ? "Search suggestions" : "Search ideas"}
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Refresh ideas"
          disabled={busy || loading}
          onClick={() => void refresh().catch((e) => setError(message(e)))}
        >
          <RefreshCw className="size-4" />
        </Button>
        {discover && data?.dailyTime !== undefined && (
          <Link
            href={
              "/admin/content/settings?project=" +
              encodeURIComponent(project.id) +
              "&tab=models"
            }
            className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline sm:ml-auto"
          >
            {data.dailyTime
              ? "Daily suggestions at " + data.dailyTime + " IST"
              : "Daily suggestions off"}{" "}
            <ArrowUpRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl bg-accent px-4 py-2 text-sm text-accent-foreground"
        >
          {notice}
          {discover && <WorkspaceLink view="saved">Saved ideas</WorkspaceLink>}
        </div>
      )}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-52" />
          ))}
        </div>
      ) : data?.ideas.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.ideas.map((idea) => {
              const manual = idea.provenance?.provider === "manual";
              const jobs = data.deliveries.filter(
                (job) => job.ideaId === idea._id,
              );
              return (
                <article
                  key={idea._id}
                  className="studio-topic-card flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card"
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 flex-col gap-3 p-5 text-left outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setSelected(idea._id);
                    }}
                  >
                    <span className="flex w-full flex-wrap items-center gap-2 text-xs font-medium text-primary">
                      {manual ? (
                        <Lightbulb aria-hidden className="size-4" />
                      ) : (
                        <Sparkles aria-hidden className="size-4" />
                      )}
                      {manual ? "Team brief" : "AI suggestion"}
                      <span className="ml-auto text-muted-foreground">
                        {new Date(idea.createdAt).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    </span>
                    <span className="text-lg font-semibold leading-6 tracking-tight wrap-anywhere">
                      {idea.title}
                    </span>
                    <span className="line-clamp-4 text-sm leading-6 text-muted-foreground wrap-anywhere">
                      {idea.angle}
                    </span>
                    {view === "production" && (
                      <Badge variant="secondary">
                        {idea.activeProduction
                          ? "Preparing draft"
                          : jobs.some((j) => j.state === "failed")
                            ? "Needs attention"
                            : jobs.length
                              ? "In Studio"
                              : "No drafts yet"}
                      </Badge>
                    )}
                    <span className="mt-auto flex w-full items-center gap-2 pt-2 text-xs text-muted-foreground">
                      <Link2 className="size-3.5 shrink-0" aria-hidden />
                      <span className="line-clamp-2 wrap-anywhere">
                        {idea.sources[0]?.title ||
                          (sourceCount(idea)
                            ? "Imported reference"
                            : "No sources attached")}
                        {sourceCount(idea) > 1
                          ? " +" + (sourceCount(idea) - 1)
                          : ""}
                      </span>
                      <ArrowUpRight
                        aria-hidden
                        className="ml-auto size-4 shrink-0"
                      />
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-1 border-t px-3 py-2">
                    {discover && caps.update ? (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void saveIdea(idea)}
                      >
                        <Bookmark />
                        Save idea
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(event) => {
                          opener.current = event.currentTarget;
                          setSelected(idea._id);
                        }}
                      >
                        {view === "saved" && caps.select
                          ? "Plan draft"
                          : view === "production"
                            ? "View drafts"
                            : "View idea"}
                      </Button>
                    )}
                    {!inactive && caps.dismiss && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || idea.activeProduction}
                        onClick={() => void lifecycle(idea, "dismiss")}
                        title={
                          idea.activeProduction
                            ? "Wait for the draft job to finish"
                            : undefined
                        }
                      >
                        Dismiss
                      </Button>
                    )}
                    {inactive && caps.restore && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void lifecycle(idea, "restore")}
                      >
                        <RotateCcw className="size-3.5" />
                        Restore
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {data.meta.pages > 1 && (
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>
                Page {page} of {data.meta.pages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1 || busy}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= data.meta.pages || busy}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      ) : (
        !error && (
          <div className="rounded-xl border border-dashed px-5 py-10 text-center">
            <Lightbulb className="mx-auto mb-3 size-7 text-muted-foreground" />
            <h3 className="font-medium">
              {query
                ? "No matching ideas"
                : discover
                  ? "No new suggestions"
                  : view === "saved"
                    ? "No saved ideas yet"
                    : view === "production"
                      ? "No drafts requested yet"
                      : "Nothing here yet"}
            </h3>
            <p className="my-2 text-sm text-muted-foreground">
              {query
                ? "Try a different search."
                : discover
                  ? "Suggestions appear here when your team runs idea generation."
                  : view === "saved"
                    ? "Save a suggestion or add your own brief. Ideas already sent for drafting are under Draft history."
                    : null}
            </p>
            {view === "saved" && !query && (
              <WorkspaceLink view="topics">Discover suggestions</WorkspaceLink>
            )}
          </div>
        )
      )}
      <Sheet
        open={!!active}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(undefined);
        }}
      >
        <SheetContent
          onCloseAutoFocus={restoreFocus}
          style={workspaceTheme}
          overlayClassName="bg-black/20"
          className="maple-studio w-full overflow-y-auto sm:max-w-xl"
        >
          <div className="studio-drawer-accent" aria-hidden="true" />
          <SheetHeader>
            <SheetTitle>{active?.title ?? "Idea"}</SheetTitle>
            <SheetDescription>
              {active ? topicState(active) : "Idea details"}
            </SheetDescription>
          </SheetHeader>
          {active && (
            <div className="space-y-5 p-5">
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="text-sm text-muted-foreground">
                  {notice}
                </p>
              )}
              {discover && caps.update && (
                <Button disabled={busy} onClick={() => void saveIdea(active)}>
                  <Bookmark />
                  Save idea
                </Button>
              )}
              <TopicDetail
                key={active._id}
                idea={active}
                jobs={data!.deliveries.filter((j) => j.ideaId === active._id)}
                members={members}
                userId={userId}
                caps={
                  discover && caps.update ? { ...caps, select: false } : caps
                }
                busy={busy}
                action={async (path, ...args) => {
                  const ok = await action(path, ...args);
                  if (
                    ok &&
                    path.endsWith("/select") &&
                    !discover &&
                    view === "saved"
                  ) {
                    showList("production");
                    setNotice(
                      "Draft queued. When it’s ready, you’ll find it in Studio and the owner will have a linked task.",
                    );
                  }
                  return ok;
                }}
                onOpen={(id) => {
                  setSelected(undefined);
                  onOpen(id);
                }}
                onEdit={() => {
                  changingDialog.current = true;
                  setEditor({
                    idea: active,
                    title: active.title,
                    angle: active.angle,
                    links: active.sources.map((s) => s.url).join("\n"),
                  });
                  setSelected(undefined);
                }}
                lifecycle={(name) => lifecycle(active, name)}
                root={root}
                onReferencesUpdated={async () => {
                  await refresh();
                }}
                projectId={project.id}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Dialog
        open={!!editor}
        onOpenChange={(open) => {
          if (!open && !busy) setEditor(undefined);
        }}
      >
        <DialogContent
          onCloseAutoFocus={restoreFocus}
          style={workspaceTheme}
          className="maple-studio max-h-[90vh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>
              {editor?.idea ? "Edit idea" : "Add an idea"}
            </DialogTitle>
            <DialogDescription>
              Write a brief or import a source, then save the idea for your
              team.
            </DialogDescription>
          </DialogHeader>
          {editor && (
            <TopicImport
              writeOnly={!!editor.idea}
              key={editor.idea?._id ?? "new"}
              root={root}
              onBusyChange={setBusy}
              onCreated={async () => {
                afterCreate();
                if (!discover && view === "saved") await refresh();
              }}
              write={
                <form
                  className="space-y-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (
                      await action(
                        editor.idea
                          ? `/ideas/${encodeURIComponent(editor.idea._id)}`
                          : "/ideas",
                        {
                          title: editor.title,
                          angle: editor.angle,
                          sourceUrls: editor.links
                            .split("\n")
                            .map((s) => s.trim())
                            .filter(Boolean),
                          ...(editor.idea
                            ? { revision: editor.idea.revision ?? 0 }
                            : {}),
                        },
                        editor.idea ? "PATCH" : "POST",
                        "Idea saved.",
                      )
                    ) {
                      if (editor.idea) setEditor(undefined);
                      else afterCreate();
                    }
                  }}
                >
                  {error && (
                    <p role="alert" className="text-sm text-destructive">
                      {error}
                    </p>
                  )}
                  <label className="grid gap-2 text-sm">
                    Title
                    <Input
                      required
                      maxLength={240}
                      value={editor.title}
                      disabled={busy}
                      onChange={(e) =>
                        setEditor({ ...editor, title: e.target.value })
                      }
                    />
                  </label>
                  <label className="grid gap-2 text-sm">
                    Brief / angle
                    <Textarea
                      required
                      maxLength={2000}
                      className="min-h-32"
                      value={editor.angle}
                      disabled={busy}
                      onChange={(e) =>
                        setEditor({ ...editor, angle: e.target.value })
                      }
                    />
                  </label>
                  <details>
                    <summary className="cursor-pointer text-sm text-muted-foreground">
                      Add source links (optional)
                    </summary>
                    <Textarea
                      aria-label="Source links"
                      className="mt-3"
                      placeholder="One HTTPS link per line"
                      value={editor.links}
                      disabled={busy}
                      onChange={(e) =>
                        setEditor({ ...editor, links: e.target.value })
                      }
                    />
                  </details>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setEditor(undefined)}
                    >
                      Cancel
                    </Button>
                    <Button disabled={busy}>
                      {busy ? "Saving…" : "Save idea"}
                    </Button>
                  </div>
                </form>
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function TopicDetail({
  idea,
  jobs,
  members,
  caps,
  busy,
  action,
  onOpen,
  onEdit,
  lifecycle,
  root,
  onReferencesUpdated,
  userId,
  projectId,
}: {
  /** Whoever opens the idea is offered as its owner when they can hold work here. */
  userId: string;
  projectId: string;
  idea: Idea;
  jobs: Job[];
  members: Person[];
  caps: Record<string, boolean>;
  busy: boolean;
  action: (
    path: string,
    body?: unknown,
    method?: string,
    success?: string,
  ) => Promise<boolean>;
  onOpen: (id: string) => void;
  onEdit: () => void;
  lifecycle: (name: "dismiss" | "restore") => Promise<void>;
  root: string;
  onReferencesUpdated: () => Promise<void>;
}) {
  const [channel, setChannel] = useState("instagram"),
    [format, setFormat] = useState("reel"),
    [maker, setMaker] = useState(() => (members.some((p) => p.id === userId) ? userId : ""));
  const formatTouched = useRef(false);
  useEffect(() => {
    let live = true;
    void contentApi<{ defaults: { format: string } }>(
      root + "/creative-defaults",
    )
      .then((r) => {
        if (live && !formatTouched.current) setFormat(r.defaults.format);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [root]);
  const [history, setHistory] =
      useState<{ action: string; at: string; revision: number }[]>(),
    [historyError, setHistoryError] = useState("");
  const allowed = formatsFor(channel),
    chosen = allowed.some((f) => f.value === format)
      ? format
      : allowed[0].value;
  const matching = jobs.find(
      (j) => j.channel === channel && j.format === chosen,
    ),
    recoverable = canInlineRetryDraft(matching);
  const inactive = idea.state === "dismissed" || idea.archived || idea.deleted;
  return (
    <>
      <h3 className="text-sm font-semibold">
        {idea.provenance?.provider === "manual" ? "Brief" : "Suggested angle"}
      </h3>
      <p className="whitespace-pre-wrap text-sm leading-6">{idea.angle}</p>
      <div className="flex flex-wrap gap-2">
        {!inactive &&
          caps.update &&
          idea.state === "new" &&
          !idea.hasProductionHistory && (
            <Button size="sm" variant="outline" onClick={onEdit}>
              Edit idea
            </Button>
          )}
        {!inactive && caps.dismiss && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || idea.activeProduction}
            onClick={() => void lifecycle("dismiss")}
          >
            <Archive className="size-4" />
            Dismiss idea
          </Button>
        )}
        {inactive && caps.restore && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void lifecycle("restore")}
          >
            <RotateCcw className="size-4" />
            Restore idea
          </Button>
        )}
      </div>
      {inactive && (
        <p className="text-xs text-muted-foreground">
          Retained with its history. Existing production items have not been
          removed.
        </p>
      )}
      {!!jobs.length && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Production</h3>
          {jobs.map((j) => (
            <div
              key={j._id}
              className="flex items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="text-sm">
                <p className="capitalize">
                  <PlatformLogo channel={j.channel as Channel} /> · {j.format}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {deliveryLabels[j.state] ?? "Needs attention"}
                </p>
                {j.error && (
                  <p role="status" className="mt-1 text-xs">
                    {j.error}
                  </p>
                )}
                {j.state === "failed" && needsFreshEvidence(j.error) && !inactive && (
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                    <WorkspaceLink view="topics">Browse Discover</WorkspaceLink>
                    {caps.retry && (
                      <Link
                        href={
                          "/admin/content/settings?project=" +
                          encodeURIComponent(projectId) +
                          "&tab=models"
                        }
                        className="font-medium text-primary hover:underline"
                      >
                        Generation settings
                      </Link>
                    )}
                  </div>
                )}
              </div>
              {canInlineRetryDraft(j) && caps.retry && caps.select && !inactive && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void action(
                      `/automation/jobs/${encodeURIComponent(j._id)}/retry`,
                      {},
                      "POST",
                      "Trying again. It will appear in Studio when it is ready.",
                    )
                  }
                >
                  Try again
                </Button>
              )}
              {j.state === "complete" && j.itemId && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onOpen(j.itemId!)}
                >
                  Open draft
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
      {!inactive && caps.select && (
        <details
          className="rounded-lg border p-3"
          open={!jobs.length || undefined}
        >
          <summary className="cursor-pointer text-sm font-medium">
            {jobs.length ? "Create another format" : "Create a draft"}
          </summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice
                label="Platform"
                value={channel}
                onChange={setChannel}
                options={channelOptions}
              />
              <Choice
                label="Format"
                value={chosen}
                onChange={(v) => {
                  formatTouched.current = true;
                  setFormat(v);
                }}
                options={allowed}
              />
            </div>
            <Choice
              label="Owner"
              value={maker || "none"}
              onChange={setMaker}
              options={[
                option("none", "Choose a teammate"),
                ...members.map((p) => option(p.id, p.id === userId ? `${p.name} (you)` : p.name)),
              ]}
            />
            <Button
              className="w-full"
              disabled={
                busy ||
                !maker ||
                maker === "none" ||
                (!!matching && !recoverable) ||
                !!(recoverable && !caps.retry)
              }
              onClick={() =>
                void (recoverable
                  ? action(
                      `/automation/jobs/${encodeURIComponent(matching!._id)}/retry`,
                      { assigneeId: maker },
                      "POST",
                      "Draft retry queued.",
                    )
                  : action(
                      `/ideas/${encodeURIComponent(idea._id)}/select`,
                      {
                        channel,
                        format: chosen,
                        assigneeId: maker,
                        ideaRevision: idea.revision ?? 0,
                      },
                      "POST",
                      "Draft queued. It will appear in Studio with an assigned task.",
                    ))
              }
            >
              {recoverable ? "Retry draft" : "Create draft & assign task"}
            </Button>
            <p className="text-xs text-muted-foreground">
              This uses the project’s AI budget and assigns a task. Choose a
              date and submit for review in Studio.
            </p>
          </div>
        </details>
      )}
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Source links ({idea.sources.length})
        </summary>
        <div className="mt-3 space-y-3">
          {idea.sources.map((s) => (
            <div key={s.id} className="text-sm">
              <a
                className="underline"
                target="_blank"
                rel="noreferrer"
                href={s.url}
              >
                {s.title}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">
                {s.publishedAt
                  ? formatInstant(s.publishedAt)
                  : "Publication date unknown"}
              </p>
            </div>
          ))}
          {!idea.sources.length && (
            <p className="text-xs text-muted-foreground">
              Original idea; no source links added.
            </p>
          )}
          {idea.referenceUrl && (
            <a
              className="text-sm underline"
              target="_blank"
              rel="noreferrer"
              href={idea.referenceUrl}
            >
              Original reference
            </a>
          )}
          {idea.referenceDraft && (
            <p className="whitespace-pre-wrap text-sm">{idea.referenceDraft}</p>
          )}
        </div>
      </details>
      <TopicReferences
        root={root}
        ideaId={idea._id}
        revision={idea.revision ?? 0}
        canEdit={
          !inactive &&
          !!caps.update &&
          idea.state === "new" &&
          !idea.hasProductionHistory
        }
        onUpdated={onReferencesUpdated}
      />
      {caps.feedback && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Feedback for future ideas
          </summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void action(
                "/editorial/feedback",
                {
                  eventId: crypto.randomUUID(),
                  ideaId: idea._id,
                  outcome: f.get("outcome"),
                  tags: f.getAll("tags"),
                  reason: f.get("reason"),
                },
                "POST",
                "Feedback saved.",
              );
            }}
          >
            <label className="grid gap-2 text-sm">
              Assessment
              <select
                name="outcome"
                className={selectClass + " w-auto max-w-full"}
              >
                <option value="useful">Useful</option>
                <option value="not_relevant">Not relevant</option>
                <option value="repeated">Repeated topic</option>
                <option value="unsupported">Needs stronger evidence</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-3">
              {[
                ["shorter", "Shorter"],
                ["clearer", "Clearer"],
                ["less_hype", "Less hype"],
                ["stronger_sources", "Stronger sources"],
                ["more_practical", "More practical"],
                ["avoid_repetition", "Avoid repetition"],
              ].map(([tag, label]) => (
                <label key={tag} className="flex gap-2 text-xs">
                  <input
                    type="checkbox"
                    className={checkboxClass}
                    name="tags"
                    value={tag}
                  />
                  {label}
                </label>
              ))}
            </div>
            <Textarea
              name="reason"
              aria-label="Feedback notes"
              placeholder="Optional notes"
              maxLength={2000}
            />
            <Button size="sm" disabled={busy}>
              Save feedback
            </Button>
          </form>
        </details>
      )}
      <details className="rounded-lg border p-3">
        <summary
          className="cursor-pointer text-sm font-medium"
          onClick={() => {
            if (!history)
              void contentApi<{
                history: { action: string; at: string; revision: number }[];
              }>(`${root}/ideas/${encodeURIComponent(idea._id)}/history`)
                .then((r) => setHistory(r.history))
                .catch((e) => setHistoryError(message(e)));
          }}
        >
          Idea history
        </summary>
        <div className="mt-3 space-y-2">
          {historyError && (
            <p className="text-sm text-destructive">{historyError}</p>
          )}
          {history?.length ? (
            history.map((h, i) => (
              <p key={i} className="text-xs text-muted-foreground">
                {h.action.replaceAll("_", " ")} · {formatInstant(h.at)} · v
                {h.revision}
              </p>
            ))
          ) : (
            <p className="text-xs text-muted-foreground">
              {history ? "No recorded changes." : "Loading history…"}
            </p>
          )}
        </div>
      </details>
    </>
  );
}
