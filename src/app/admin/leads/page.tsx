import { Suspense } from "react";
import Leads from "@/components/pages/admin/growth/Leads";

export default function Page() {
  return <Suspense fallback={<p role="status">Loading leads…</p>}><Leads /></Suspense>;
}
