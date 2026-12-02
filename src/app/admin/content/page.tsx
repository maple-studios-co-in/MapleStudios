import type { Metadata } from "next";
import { Suspense } from "react";
import ContentWorkspace from "@/components/pages/admin/content/ContentWorkspace";

export const metadata: Metadata = { title: "Content — Maple Studios" };

export default function Page() {
  return <Suspense fallback={<p>Loading content…</p>}><ContentWorkspace /></Suspense>;
}
