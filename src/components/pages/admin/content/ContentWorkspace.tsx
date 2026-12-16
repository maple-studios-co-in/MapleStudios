"use client";

import { workspaceTheme } from "./workspace-theme";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  ChartNoAxesColumn,
  CalendarDays,
  FolderOpen,
  Send,
  House,
  PanelsTopLeft,
  Settings2,
} from "lucide-react";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import ContentPlanner from "./ContentPlanner";
import { touchTargets } from "./studio/types";
import Channels from "./Channels";
import {
  contentPath,
  contentView,
  marketingProject,
  type ContentView,
} from "./project-home";
import { cn } from "@/lib/utils";

const primary = [
  ["home", "Home", House],
  ["calendar", "Planner", CalendarDays],
  ["production", "Studio", PanelsTopLeft],
  ["media", "Library", FolderOpen],
  ["publishing", "Publishing", Send],
  ["analytics", "Analytics", ChartNoAxesColumn],
] as const;

export default function ContentWorkspace() {
  const { account } = useAdmin();
  const params = useSearchParams();
  const content = canAccess(account, "content", "read");
  const channels =
    canAccess(account, "socialAccounts", "read") ||
    canAccess(account, "socialPosts", "read");
  const ideas = canAccess(account, "ideas", "read");
  const settings = canAccess(account, "generation", "read");
  const media = canAccess(account, "content", "download");
  const [projectSlot, setProjectSlot] = useState<HTMLElement | null>(null);
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  const requested = contentView(params.get("view"), content, ideas, channels);
  const view = requested === "media" && !media ? "home" : requested;
  const project = params.get("project");
  const current =
    view === "topics" || view === "saved"
      ? "calendar"
      : view === "review"
        ? "production"
        : view === "channels"
          ? "publishing"
          : view;
  const sub: [ContentView, string][] = [];
  if (current === "calendar" && ideas && project === marketingProject) {
    sub.push(
      ["calendar", "Calendar"],
      ["topics", "Discover"],
      ["saved", "Saved ideas"],
    );
  } else if (current === "production") {
    sub.push(["production", "All work"], ["review", "Review queue"]);
  } else if (current === "publishing" && channels) {
    sub.push(["publishing", "Schedule"], ["channels", "Channels"]);
  }
  const nav = (id: ContentView, label: string, icon?: ReactNode) => (
    <Link
      key={id}
      href={contentPath(params.toString(), id)}
      aria-current={
        view === id ? "page" : icon && current === id ? "location" : undefined
      }
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 font-medium outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-ring",
        icon
          ? "min-h-12 py-1 flex-1 flex-col border-b-2 px-1 text-[11px] sm:flex-none sm:flex-row sm:px-3 sm:text-sm"
          : "min-h-9 rounded-lg px-3 text-sm",
        icon
          ? current === id
            ? "border-current text-foreground"
            : "border-transparent text-muted-foreground hover:text-foreground"
          : view === id
            ? "bg-muted text-foreground"
            : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icon}
      {label}
    </Link>
  );
  return (
    <div
      style={workspaceTheme}
      className={cn(
        "maple-workspace maple-studio min-w-0 bg-background text-foreground",
        touchTargets,
      )}
    >
      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-2 pb-2 sm:gap-3">
          <h1 className="mr-auto min-w-0 text-xl font-semibold tracking-tight sm:text-2xl">
            Content
          </h1>
          <div
            ref={setProjectSlot}
            className="order-last min-w-0 basis-full empty:hidden sm:order-none sm:basis-56"
          />
          {settings && (
            <Link
              href={
                "/admin/content/settings" +
                (project ? "?project=" + encodeURIComponent(project) : "")
              }
              aria-label="Creative settings"
              title="Creative settings"
              className="grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:outline-2"
            >
              <Settings2 aria-hidden className="size-4" />
            </Link>
          )}
          <div ref={setActionSlot} className="empty:hidden" />
        </div>
        {content && (
          <nav
            aria-label="Content workspace"
            className="grid grid-cols-3 items-end gap-y-2 border-b sm:flex sm:flex-wrap sm:gap-1"
          >
            {primary
              .filter(([id]) => id !== "media" || media)
              .map(([id, title, Icon]) =>
                nav(id, title, <Icon aria-hidden className="size-4" />),
              )}
          </nav>
        )}
        {content && sub.length > 0 && (
          <nav
            aria-label={
              current === "calendar"
                ? "Planner views"
                : current === "publishing"
                  ? "Publishing views"
                  : "Studio views"
            }
            className="mt-4 flex flex-wrap gap-1"
          >
            {sub.map(([id, title]) => nav(id, title))}
          </nav>
        )}
      </header>
      {!view ? (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Open Creative settings to manage the projects available to your role.
        </p>
      ) : view === "channels" ? (
        <Channels />
      ) : (
        <ContentPlanner
          key={view}
          workspaceView={view}
          projectSlot={projectSlot}
          actionSlot={actionSlot}
        />
      )}
    </div>
  );
}
