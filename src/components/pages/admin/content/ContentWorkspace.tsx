"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CheckCheck, Film, Lightbulb, Radio, Send, Settings2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import ContentPlanner from "./ContentPlanner";
import { touchTargets } from "./studio/types";
import Channels from "./Channels";

export default function ContentWorkspace() {
  const { account } = useAdmin();
  const router = useRouter();
  const params = useSearchParams();
  const canReadContent = canAccess(account, "content", "read");
  const canReadChannels = canAccess(account, "socialAccounts", "read") || canAccess(account, "socialPosts", "read");
  const canReadIdeas = canAccess(account, "ideas", "read");
  const canReadSettings = canAccess(account, "generation", "read");
  // The planner fills these with the project switcher and the primary action, so the page has one header.
  const [projectSlot, setProjectSlot] = useState<HTMLElement | null>(null);
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  const requested = params.get("view");
  const view = requested === "channels" && canReadChannels ? "channels"
    : canReadContent ? requested === "topics" && canReadIdeas ? "topics" : requested === "publishing" || requested === "review" || requested === "calendar" ? requested : "production" : "channels";
  function changeView(next: string) {
    const query = new URLSearchParams(params.toString());
    query.set("view", next);
    query.delete("item");
    query.delete("connected");
    query.delete("error");
    router.replace(`/admin/content?${query}`, { scroll: false });
  }
  return <div className={`maple-workspace maple-studio studio-canvas min-w-0 space-y-5 text-foreground ${touchTargets}`}>
    <header className="studio-heading flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="mr-auto flex min-w-0 items-center gap-3">
        <span className="studio-heading-icon"><Film className="size-5" aria-hidden="true"/></span>
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Content</h1>
          <p className="max-w-prose text-sm text-muted-foreground">From the first idea to the final post.</p>
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto lg:justify-end">
        <div ref={setProjectSlot} className="w-full min-w-0 empty:hidden sm:w-64" />
        {canReadSettings && <Link href={`/admin/content/settings${params.get("project") ? `?project=${encodeURIComponent(params.get("project")!)}` : ""}`} className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"><Settings2 className="size-4" aria-hidden="true"/>Creative settings</Link>}
        <div ref={setActionSlot} className="empty:hidden" />
      </div>
    </header>
    {!canReadContent && !canReadChannels && <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Open Creative settings to manage the projects available to your role.</p>}
    <Tabs value={view} onValueChange={changeView} className="min-w-0 gap-5">
      <div className="max-w-full overflow-x-auto pb-1"><TabsList className="studio-view-tabs max-sm:[&_[data-slot=tabs-trigger]]:min-h-10!" aria-label="Content workflow">
        {canReadContent && canReadIdeas && <TabsTrigger value="topics"><Lightbulb aria-hidden="true" />Topics</TabsTrigger>}
        {canReadContent && <TabsTrigger value="production"><Film aria-hidden="true" />Production</TabsTrigger>}
        {canReadContent && <TabsTrigger value="review"><CheckCheck aria-hidden="true" />Review</TabsTrigger>}
        {canReadContent && <TabsTrigger value="calendar"><CalendarDays aria-hidden="true" />Calendar</TabsTrigger>}
        {canReadContent && <TabsTrigger value="publishing"><Send aria-hidden="true" />Publishing</TabsTrigger>}
        {canReadChannels && <TabsTrigger value="channels"><Radio aria-hidden="true" />Channels</TabsTrigger>}
      </TabsList></div>
      {canReadContent && <TabsContent value={view === "channels" ? "production" : view} className="min-w-0">
        {view !== "channels" && <ContentPlanner workspaceView={view} projectSlot={projectSlot} actionSlot={actionSlot} />}
      </TabsContent>}
      {canReadChannels && <TabsContent value="channels" className="min-w-0"><Channels /></TabsContent>}
    </Tabs>
  </div>;
}
