"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CheckCheck, Film, Lightbulb, Radio, Send, Settings2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import ContentPlanner from "./ContentPlanner";
import Channels from "./Channels";

export default function ContentWorkspace() {
  const { account } = useAdmin();
  const router = useRouter();
  const params = useSearchParams();
  const canReadContent = canAccess(account, "content", "read");
  const canReadChannels = canAccess(account, "socialAccounts", "read") || canAccess(account, "socialPosts", "read");
  const canReadIdeas = canAccess(account, "ideas", "read");
  const canReadSettings = canAccess(account, "generation", "read");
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
  return <div className="maple-workspace maple-studio studio-canvas min-w-0 space-y-5 text-foreground">
    <header className="studio-heading flex flex-wrap items-center gap-3"><span className="studio-heading-icon"><Film className="size-5" aria-hidden="true"/></span><div className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Content</h1>
      <p className="max-w-prose text-sm text-muted-foreground">From the first idea to the final post.</p>
    </div>{canReadSettings && <Link href={`/admin/content/settings${params.get("project") ? `?project=${encodeURIComponent(params.get("project")!)}` : ""}`} className="ml-auto inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-accent"><Settings2 className="size-4" aria-hidden="true"/>Creative settings</Link>}</header>
    {!canReadContent && !canReadChannels && <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Open Creative settings to manage the projects available to your role.</p>}
    <Tabs value={view} onValueChange={changeView} className="min-w-0 gap-5">
      <div className="max-w-full overflow-x-auto pb-1"><TabsList className="studio-view-tabs" aria-label="Content workflow">
        {canReadContent && canReadIdeas && <TabsTrigger value="topics"><Lightbulb aria-hidden="true" />Topics</TabsTrigger>}
        {canReadContent && <TabsTrigger value="production"><Film aria-hidden="true" />Production</TabsTrigger>}
        {canReadContent && <TabsTrigger value="review"><CheckCheck aria-hidden="true" />Review</TabsTrigger>}
        {canReadContent && <TabsTrigger value="calendar"><CalendarDays aria-hidden="true" />Calendar</TabsTrigger>}
        {canReadContent && <TabsTrigger value="publishing"><Send aria-hidden="true" />Publishing</TabsTrigger>}
        {canReadChannels && <TabsTrigger value="channels"><Radio aria-hidden="true" />Channels</TabsTrigger>}
      </TabsList></div>
      {canReadContent && <TabsContent value={view === "channels" ? "production" : view} className="min-w-0">
        {view !== "channels" && <ContentPlanner workspaceView={view} />}
      </TabsContent>}
      {canReadChannels && <TabsContent value="channels" className="min-w-0"><Channels /></TabsContent>}
    </Tabs>
  </div>;
}
