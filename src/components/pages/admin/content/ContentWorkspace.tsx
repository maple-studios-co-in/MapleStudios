"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Settings2 } from "lucide-react";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import ContentPlanner from "./ContentPlanner";
import { touchTargets } from "./studio/types";
import Channels from "./Channels";
import { contentPath, contentView } from "./project-home";
import { cn } from "@/lib/utils";

const names = { home:"Home", topics:"Ideas", production:"Library", review:"Review queue", calendar:"Planner", publishing:"Publishing", channels:"Channels" };

export default function ContentWorkspace() {
  const { account } = useAdmin();
  const params = useSearchParams();
  const content = canAccess(account, "content", "read");
  const channels = canAccess(account, "socialAccounts", "read") || canAccess(account, "socialPosts", "read");
  const ideas = canAccess(account, "ideas", "read");
  const settings = canAccess(account, "generation", "read");
  const [projectSlot, setProjectSlot] = useState<HTMLElement | null>(null);
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  const view = contentView(params.get("view"), content, ideas, channels);
  const project = params.get("project");
  const subpage = view && view !== "home" && content;
  return <div className={cn("maple-workspace maple-studio min-w-0 bg-background text-foreground",touchTargets)}>
    <header className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-3 border-b pb-4">
      <h1 className="mr-auto flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
        {subpage ? <>
          <Link href={contentPath(params.toString(),"home")} aria-label="Content home" className="rounded-md text-sm font-medium text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">Content</Link>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden/>
          <span className="text-base sm:text-xl">{names[view]}</span>
        </> : "Content"}
      </h1>
      <div ref={setProjectSlot} className="order-last min-w-0 basis-full empty:hidden sm:order-none sm:basis-56" />
      {settings && <Link href={`/admin/content/settings${project ? `?project=${encodeURIComponent(project)}` : ""}`}
        aria-label="Creative settings" title="Creative settings"
        className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
        <Settings2 aria-hidden className="size-4"/>
      </Link>}
      <div ref={setActionSlot} className="empty:hidden" />
    </header>
    {!view ? <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Open Creative settings to manage the projects available to your role.</p> :
      view === "channels" ? <Channels /> : <ContentPlanner key={view} workspaceView={view} projectSlot={projectSlot} actionSlot={actionSlot} />}
  </div>;
}
