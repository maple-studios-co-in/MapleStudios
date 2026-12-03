import { beforeEach, expect, it, vi } from "vitest";
import { cmsPermissions, cmsResource } from "../../../src/lib/admin/access-policy";
import { GET } from "../../../src/app/api/admin/cms/[resource]/export/route";
const context = vi.hoisted(() => ({ denied: false, seen: [] as unknown[], contactReads: 0 }));
vi.mock("../../../src/lib/admin/cms/guard", () => ({ denyForPermissions: async (_req: Request, permissions: unknown) => { context.seen.push(permissions); return context.denied ? new Response(JSON.stringify({ error: "Denied" }), { status: 403 }) : null; } }));
vi.mock("../../../src/lib/admin/cms/contacts", () => ({ listContacts: async () => { context.contactReads++; return [
  { id: "1", name: "A", company: "Acme", email: "a@example.com", message: "hello", project: "Web", status: "new" },
  { id: "2", name: "B", company: "Acme", email: "b@example.com", message: "hello", project: "Web", status: "replied" },
]; } }));
vi.mock("../../../src/lib/admin/cms/newsletter", () => ({ listSubscribers: async () => [
  { id: "1", email: "a@example.com", source: "Event", status: "active" },
  { id: "2", email: "b@example.com", source: "Event", status: "unsubscribed" },
  { id: "3", email: "c@example.com", source: "Direct", status: "active" },
], newsletterError: () => new Response(null, { status: 503 }) }));
beforeEach(() => { context.denied = false; context.seen = []; context.contactReads = 0; });
const get = (resource: string, query: string) => GET(new Request(`http://localhost/api/admin/cms/${resource}/export?${query}`), { params: Promise.resolve({ resource }) });
it("uses one inquiries permission family and filters export by company and status", async () => {
  expect(cmsResource("contacts")).toBe("inquiries");
  expect(cmsPermissions("/api/admin/cms/contacts/id", "PATCH", { status: "replied" })).toEqual([{ resource: "inquiries", action: "read" }, { resource: "inquiries", action: "update" }, { resource: "inquiries", action: "reply" }]);
  const result = await get("contacts", "q=ACME&status=new");
  expect((await result.json()).rows.map((row: { id: string }) => row.id)).toEqual(["1"]);
  expect(context.seen).toEqual([[{ resource: "inquiries", action: "read" }, { resource: "inquiries", action: "export" }]]);
});
it("does not fetch records when export permission is denied", async () => {
  context.denied = true;
  expect((await get("contacts", "")).status).toBe(403);
  expect(context.contactReads).toBe(0);
});
it("active newsletter export excludes unsubscribed rows and respects source search", async () => {
  const result = await get("newsletter", "q=event&status=active");
  expect((await result.json()).rows.map((row: { id: string }) => row.id)).toEqual(["1"]);
  expect(context.seen).toEqual([[{ resource: "audience.newsletter", action: "read" }, { resource: "audience.newsletter", action: "export" }]]);
});
