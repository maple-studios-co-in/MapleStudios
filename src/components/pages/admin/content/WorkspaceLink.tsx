"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { contentPath, type ContentView } from "./project-home";

export function WorkspaceLink({ view, children, day, platform }: { view: ContentView; children: string; day?:string; platform?:string }) {
  const params = useSearchParams();
  const query = new URLSearchParams(params.toString());
  if (day) query.set("day",day);
  if (platform) query.set("platform",platform);
  return <Link href={contentPath(query.toString(),view)}
    className="inline-flex min-h-10 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring">
    {children}<ArrowRight aria-hidden className="size-3.5"/>
  </Link>;
}
