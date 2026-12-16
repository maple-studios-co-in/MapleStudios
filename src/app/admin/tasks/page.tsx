import { Suspense } from "react";
import TasksHome from "@/components/pages/admin/tasks/TasksHome";

export default function Page() {
  return <Suspense fallback={<p role="status">Loading tasks…</p>}><TasksHome /></Suspense>;
}
