import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import request from "supertest";
import { createApp } from "../app.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { AccessRole } from "../modules/access/model.js";
import { signAccessToken } from "../middleware/auth.js";
import { suppress, Suppression } from "../modules/campaigns/suppression.model.js";
import { importNewsletterSuppressions } from "../scripts/newsletter-suppression-import.js";
import { createSubscriber, listSubscribers, updateSubscriber, verifySubscriberDeletion } from "../../../src/lib/admin/cms/newsletter";
import { deleteRow, writeAll } from "../../../src/lib/admin/cms/store";
import { cmsPermissions } from "../../../src/lib/admin/access-policy";
import type { Subscriber } from "../../../src/lib/admin/cms/types";

const context = vi.hoisted(() => ({ headers: new Headers(), dir: "" }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
vi.mock("../../../src/lib/admin/cms/paths", () => ({ get CMS_DIR() { return context.dir; }, get MEDIA_DIR() { return context.dir; } }));
let server: Server;
let oldOrigin: string | undefined;
const app = createApp();
beforeAll(async () => {
  context.dir = await mkdtemp(join(tmpdir(), "maple-newsletter-test-"));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  oldOrigin = process.env.GROWTH_API_ORIGIN;
  process.env.GROWTH_API_ORIGIN = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  if (oldOrigin === undefined) delete process.env.GROWTH_API_ORIGIN; else process.env.GROWTH_API_ORIGIN = oldOrigin;
  await rm(context.dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await writeAll("newsletter", []);
  const owner = await AdminUser.create({ name: "Owner", email: "newsletter-owner@test.local", role: "owner", passwordHash: "unused" });
  context.headers.set("authorization", `Bearer ${signAccessToken({ sub: owner.id, email: owner.email, role: "owner", ver: 0 })}`);
});
afterEach(() => context.headers.delete("authorization"));
const input = { email: "  Person@Example.com ", source: "manual", status: "active", consentEvidence: "Requested newsletter by email on 3 December" };

it("requires explicit consent and prevents normalized duplicate creation even concurrently", async () => {
  expect(cmsPermissions("/api/admin/cms/newsletter", "POST", { email: "x@example.com" })).toContainEqual({ resource: "audience.newsletter", action: "consent" });
  await expect(createSubscriber({ ...input, status: undefined })).rejects.toMatchObject({ status: 400 });
  await expect(createSubscriber({ ...input, consentEvidence: "" })).rejects.toMatchObject({ status: 400 });
  const results = await Promise.allSettled([createSubscriber(input), createSubscriber({ ...input, email: "person@example.com" })]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect((await listSubscribers())[0]?.email).toBe("person@example.com");
});

it("keeps opt-out after deletion and prevents re-add or identity/active status edits", async () => {
  const row = await createSubscriber(input);
  await expect(updateSubscriber(row.id, { email: "other@example.com" })).rejects.toMatchObject({ status: 400 });
  await updateSubscriber(row.id, { status: "unsubscribed" });
  const blocked = (await listSubscribers())[0]!;
  expect(blocked.status).toBe("unsubscribed");
  await verifySubscriberDeletion(blocked);
  await deleteRow("newsletter", row.id);
  await expect(createSubscriber(input)).rejects.toMatchObject({ status: 409 });
  expect(await Suppression.countDocuments({ email: "person@example.com" })).toBe(1);
});

it("shows global delivery blocks separately and does not clear them by adding a subscriber", async () => {
  const row = await createSubscriber(input);
  await suppress(row.email, "bounce");
  expect((await listSubscribers())[0]).toMatchObject({ status: "suppressed", suppressionReason: "bounce" });
  await expect(updateSubscriber(row.id, { status: "active" })).rejects.toMatchObject({ status: 400 });
  await updateSubscriber(row.id, { status: "unsubscribed" });
  expect((await listSubscribers())[0]?.status).toBe("unsubscribed");
  const block = await Suppression.findOne({ email: row.email });
  expect(block?.reason).toBe("bounce");
  expect(block?.unsubscribedAt).toBeTruthy();
  const deletion = await request(app).delete(`/api/v1/admin/suppressions/${block!.id}`).set("authorization", context.headers.get("authorization")!);
  expect(deletion.status).toBe(409);
});

it("prevents deletion of an unbackfilled opt-out, including when a removable bounce exists", async () => {
  const legacy: Subscriber = { id: "legacy", createdAt: "2026-12-03", updatedAt: "2026-12-03", email: "person@example.com", source: "legacy", status: "unsubscribed" };
  await writeAll("newsletter", [legacy]);
  await expect(verifySubscriberDeletion(legacy)).rejects.toMatchObject({ status: 409 });
  await suppress(legacy.email, "bounce");
  expect((await listSubscribers())[0]?.status).toBe("unsubscribed");
  await expect(verifySubscriberDeletion(legacy)).rejects.toMatchObject({ status: 409 });
  expect((await importNewsletterSuppressions([legacy])).mode).toBe("dry-run");
  expect((await Suppression.findOne({ email: legacy.email }))?.unsubscribedAt).toBeUndefined();
  await importNewsletterSuppressions([legacy], true);
  await expect(verifySubscriberDeletion(legacy)).resolves.toBeUndefined();
  expect((await importNewsletterSuppressions([legacy], true)).toPreserve).toBe(0);
});

it("fails closed when shared preferences cannot be read", async () => {
  await createSubscriber(input);
  context.headers.delete("authorization");
  await expect(listSubscribers()).rejects.toMatchObject({ status: 401 });
});

it("read-only newsletter access cannot unsubscribe", async () => {
  const role = await AccessRole.create({ name: "Newsletter reader", grants: [{ resource: "audience.newsletter", action: "read", scope: "all" }] });
  const user = await AdminUser.create({ name: "Reader", email: "newsletter-reader@test.local", role: "member", passwordHash: "unused", accessRoles: [{ roleId: role.id, projectIds: null }] });
  const token = signAccessToken({ sub: user.id, email: user.email, role: "member", ver: 0 });
  expect((await request(app).post("/api/v1/admin/newsletter/preferences").auth(token, { type: "bearer" }).send({ emails: ["person@example.com"] })).status).toBe(200);
  expect((await request(app).post("/api/v1/admin/newsletter/unsubscribe").auth(token, { type: "bearer" }).send({ email: "person@example.com" })).status).toBe(403);
  expect(await Suppression.countDocuments()).toBe(0);
});
