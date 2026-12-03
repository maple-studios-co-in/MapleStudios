import { Suspense } from "react";
import Leads from "@/components/pages/admin/growth/Leads";

export default function Page() {
  return <Suspense fallback={<p>Loading sales workspace…</p>}><Leads /></Suspense>;
}
