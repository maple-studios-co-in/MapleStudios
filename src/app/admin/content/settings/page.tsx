import type { Metadata } from "next";
import CreativeSettings from "@/components/pages/admin/settings/CreativeSettings";

export const metadata: Metadata = { title: "Creative settings — Maple Studios" };
export default function Page() {
  return <div className="min-w-0"><header className="space-y-2"><a href="/admin/content" className="text-sm font-medium text-primary">← Content</a><h1 className="text-2xl font-semibold tracking-tight">Creative settings</h1><p className="text-sm text-muted-foreground">Set the direction once. Keep every creative on brand.</p></header><CreativeSettings /></div>;
}
