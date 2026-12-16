import type { Metadata } from "next";
import InviteRequests from "@/components/pages/admin/content/InviteRequests";

export const metadata: Metadata = { title: "Invite requests — Maple Studios" };

export default function Page() {
  return <InviteRequests />;
}
