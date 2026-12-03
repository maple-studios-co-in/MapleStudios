import { NextResponse } from "next/server";
import { denyForPermissions } from "@/lib/admin/cms/guard";
import { filterContacts, filterSubscribers } from "@/lib/admin/cms/audience-filter";
import { listContacts } from "@/lib/admin/cms/contacts";
import { listSubscribers, newsletterError } from "@/lib/admin/cms/newsletter";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Export is independently authorized; browser filters are applied on the server too. */
export async function GET(req: Request, { params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  if (resource !== "contacts" && resource !== "newsletter") return NextResponse.json({ error: "Unknown export." }, { status: 404 });
  const permission = resource === "contacts" ? "inquiries" : "audience.newsletter";
  const denied = await denyForPermissions(req, [{ resource: permission, action: "read" }, { resource: permission, action: "export" }]);
  if (denied) return denied;
  const query = new URL(req.url).searchParams;
  try {
    const rows = resource === "contacts" ? filterContacts(await listContacts(), query.get("q") ?? "", query.get("status") ?? "") : filterSubscribers(await listSubscribers(), query.get("q") ?? "", query.get("status") ?? "");
    return NextResponse.json({ rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return newsletterError(error); }
}
