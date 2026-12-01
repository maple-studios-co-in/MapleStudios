import type { Metadata } from "next";
import ContentPlanner from "@/components/pages/admin/content/ContentPlanner";

export const metadata: Metadata = { title: "Content planner — Maple Studios" };

export default function Page() {
  return <ContentPlanner />;
}
