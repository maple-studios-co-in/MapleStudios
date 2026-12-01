import { migrateAccess } from "../modules/access/migrate.js";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as proxyGet, POST as proxyPost, PUT as proxyPut } from "../../../src/app/api/v2/[...path]/route";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import { signAccessToken } from "../middleware/auth.js";
import { AdminUser } from "../modules/auth/admin.model.js";
import { Employee } from "../modules/team/team.model.js";
import { TeamOffer } from "../modules/team/offers.model.js";
import { createTeamOffer } from "../modules/team/offers.service.js";

const app = createApp();
const base = "/api/v1/team/offers";
const terms = {
  engagementType: "internship",
  title: "Intern Developer",
  greetingName: "Mira",
  deliveryEmail: "mira.personal@example.com",
  education: "Example College",
  managerName: "Rina Das",
  managerTitle: "Engineering Manager",
  startDate: "2027-01-04",
  endDate: "2027-03-03",
  compensationType: "unpaid",
  location: "on site from our studio",
  workingSchedule: "five days a week, from 10:00 am to 7:00 pm IST",
  leaveAllowance: "2 days",
  notice: "one week's written notice",
};
const headers = { type: "bearer" } as const;
const tokens: Record<"owner" | "admin" | "member", string> = {
  owner: "", admin: "", member: "",
};
let employeeId: string;
beforeEach(async () => {
  for (const role of ["owner", "admin", "member"] as const) {
    const account = await AdminUser.create({
      email: `${role}@example.com`, name: role, role, passwordHash: "unused-test",
    });
    tokens[role] = signAccessToken({ sub: account.id, email: account.email, role, ver: 0 });
  }
  employeeId = (await Employee.create({
    name: "Mira Example", email: "mira.work@example.com",
    title: "Intern Developer", contractStart: terms.startDate,
  })).id;
  await migrateAccess({apply:true});
});
const call = (method: "get" | "post" | "patch" | "put", path = "", role: keyof typeof tokens = "admin") =>
  request(app)[method](base + path).auth(tokens[role], headers);
const create = (fields: Record<string, unknown> = {}) => call("post").send({ employeeId, terms, ...fields });
async function draft(fields: Record<string, unknown> = {}) {
  const result = await create(fields);
  expect(result.status, result.body.error).toBe(201);
  return result.body.item;
}
const action = (id: string, verb: string, revision: number, fields: Record<string, unknown> = {}) =>
  call("post", `/${id}/actions`).send({ action: verb, revision, ...fields });
const sha = (file: Buffer) => createHash("sha256").update(file).digest("hex");
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const tomorrow = () => new Date(Date.now() + 86400_000).toISOString();
const signed = (id: string, revision: number, file: Buffer, type = "application/pdf") =>
  call("put", `/${id}/signed?revision=${revision}`).type(type).send(file);
function pdf(path: string) {
  return call("get", path).buffer().parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk));
    response.on("error", callback);
    response.on("end", () => callback(null, Buffer.concat(chunks)));
  });
}

it("denies anonymous, member and shared-key access before parsing signed PDFs", async () => {
  expect((await request(app).get(base)).status).toBe(401);
  const ownList=await call("get", "", "member");expect(ownList.status).toBe(200);expect(ownList.body.items).toEqual([]);
  const { id } = await draft();
  for (const path of [`/${id}`, `/${id}/pdf`, `/${id}/signed`]) {
    expect((await call("get", path, "member")).status).toBe(403);
  }
  const upload = `/${id}/signed?revision=0`;
  expect((await call("put", upload, "member").type("application/pdf").set("Content-Encoding", "gzip").send(Buffer.from("invalid"))).status).toBe(403);
  expect((await call("put", upload, "member").type("application/json").send("{broken")).status).toBe(403);
  const testEnv = env as { legacyAdminKey?: string };
  const prior = testEnv.legacyAdminKey;
  testEnv.legacyAdminKey = "test-legacy-offers";
  try {
    expect((await request(app).get(base).set("x-admin-key", testEnv.legacyAdminKey)).status).toBe(403);
  } finally {
    testEnv.legacyAdminKey = prior;
  }
  expect((await call("get", "", "owner")).status).toBe(200);
});

it("normalizes and reserves a manual reference while concurrent auto allocations remain unique", async () => {
  const year = today().slice(0, 4);
  const first = await draft({ reference: `ms/${year}/015` });
  expect(first.reference).toBe(`MS/${year}/015`);
  expect(first.terms.issueDate).toBe(today());
  expect((await create({ reference: `MS/${year}/015` })).status).toBe(409);
  const more = await Promise.all([draft(), draft()]);
  expect(more.map((x) => x.reference).sort()).toEqual([`MS/${year}/016`, `MS/${year}/017`]);
});

it("searches by name or reference from JSON while preserving filters, pagination and status counts", async () => {
  await draft({ reference: "TEST-FIRST" });
  await draft({ reference: "TEST-SECOND" });
  const approved = await draft({ reference: "TEST-APPROVED" });
  expect((await action(approved.id, "approve", 0)).status).toBe(200);
  const other = await Employee.create({
    name: "Dana Example", email: "dana@example.com", title: terms.title, contractStart: terms.startDate,
  });
  await draft({ employeeId: other.id, reference: "TEST-OTHER" });

  const page = await call("post", "/search").send({ employeeId, status: "draft", search: " mira ", limit: 1, page: 2 });
  expect(page.status).toBe(200);
  expect(page.body).toMatchObject({ total: 2, counts: { draft: 2, approved: 1 }, page: 2, limit: 1 });
  expect(page.body.items).toHaveLength(1);
  expect(page.body.items[0]).toMatchObject({ employeeName: "Mira Example", status: "draft" });
  expect(JSON.stringify(page.body)).not.toContain(terms.deliveryEmail);

  const ref = await call("post", "/search", "owner").send({ search: "test-approved" });
  expect(ref.status).toBe(200);
  expect(ref.body).toMatchObject({ total: 1, counts: { draft: 0, approved: 1 }, page: 1, limit: 25 });
  expect(ref.body.items[0].id).toBe(approved.id);

  const noMatch = await call("post", "/search").send({ employeeId: other.id, search: "mira" });
  expect(noMatch.status).toBe(200);
  expect(noMatch.body).toMatchObject({ total: 0, items: [], counts: { draft: 0, approved: 0 } });
});

it("keeps GET filters available and rejects URL search terms", async () => {
  const { id } = await draft();
  const page = await call("get", `?employeeId=${employeeId}&status=draft&limit=2&page=1`);
  expect(page.status).toBe(200);
  expect(page.body).toMatchObject({ total: 1, items: [{ id }], page: 1, limit: 2, counts: { draft: 1 } });
  expect((await call("get", "?search=mira")).status).toBe(400);
  expect((await call("post", "/search?search=mira").send({})).status).toBe(400);
});

it("limits personal offer search to authorized records", async () => {
  const query = { search: "mira" };
  expect((await request(app).post(`${base}/search`).send(query)).status).toBe(401);
  const ownSearch=await call("post", "/search", "member").send(query);expect(ownSearch.status).toBe(200);expect(ownSearch.body.items).toEqual([]);
  const testEnv = env as { legacyAdminKey?: string };
  const prior = testEnv.legacyAdminKey;
  testEnv.legacyAdminKey = "test-legacy-offers";
  try {
    expect((await request(app).post(`${base}/search`).set("x-admin-key", testEnv.legacyAdminKey).send(query)).status).toBe(403);
  } finally {
    testEnv.legacyAdminKey = prior;
  }
});

it("validates search JSON and applies the existing request body limit", async () => {
  expect((await call("post", "/search").type("form").send({ search: "mira" })).status).toBe(415);
  for (const input of [{ search: "a".repeat(121) }, { limit: 101 }, { page: 0 }, { extra: true }]) {
    expect((await call("post", "/search").send(input)).status).toBe(400);
  }
  expect((await call("post", "/search").send({ search: "a".repeat(100 * 1024) })).status).toBe(413);
});

it("requires real ordered dates and positive integer monthly paise for employment", async () => {
  for (const change of [
    { issueDate: "2026-02-29" },
    { endDate: "2026-12-31" },
    { endDate: null },
    { compensationType: "paid", monthlyPaise: 1.5 },
    { engagementType: "employment" },
    { compensationType: "unpaid", monthlyPaise: 1 },
  ]) {
    expect((await create({ terms: { ...terms, ...change } })).status).toBe(400);
  }
  const item = await draft({ terms: { ...terms, engagementType: "employment", compensationType: "paid", monthlyPaise: 100_000, endDate: null } });
  expect(item.defaultParagraphs.map(({ label }: { label: string }) => label)).not.toContain("On completion");
  expect(item.defaultParagraphs.map(({ label }: { label: string }) => label)).not.toContain("Nature of engagement");
  expect((await call("patch", `/${item.id}`).send({ revision: 0, status: "approved" })).status).toBe(400);
});

it("freezes approved bytes and restricts original and signed file access", async () => {
  const item = await draft();
  const path = `/${item.id}`;
  expect((await pdf(`${path}/pdf?source=original`)).status).toBe(404);
  const preview = await pdf(`${path}/pdf`);
  expect(preview.status).toBe(200);
  expect(preview.headers["content-type"], preview.body.subarray(0, 180).toString()).toBe("application/pdf");
  expect(preview.body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(preview.headers["content-disposition"]).toContain("-draft.pdf");
  expect((await action(item.id, "approve", 0)).status).toBe(200);
  const issued = await pdf(`${path}/pdf`);
  expect(issued.headers["content-disposition"]).toMatch(/^attachment;/);
  expect(issued.headers["cache-control"]).toBe("no-store");
  expect(issued.headers["x-content-type-options"]).toBe("nosniff");
  expect(issued.headers["content-security-policy"]).toContain("sandbox");
  expect(issued.body.equals(preview.body)).toBe(false);
  expect((await call("patch", path).send({ revision: 1, notes: "changed" })).status).toBe(409);
  await Employee.findByIdAndUpdate(employeeId, { name: "Changed Name" });
  const detail = await call("get", path);
  expect(detail.body.item).toMatchObject({
    revision: 1, employeeName: "Mira Example", status: "approved",
    issued: { sha256: sha(issued.body), bytes: issued.body.length, templateVersion: 1 },
  });
  expect(detail.body.item.issuedPdf).toBeUndefined();
  expect((await TeamOffer.findById(item.id))?.issuedPdf).toBeUndefined();
  expect((await pdf(`${path}/pdf`)).body.equals(issued.body)).toBe(true);
});

it("preserves a private historical original independently of draft and issued PDFs", async () => {
  const { id } = await draft();
  const originalPdf = (await pdf(`/${id}/pdf`)).body as Buffer;
  const notes = "Historical copy. Delivery and acceptance unconfirmed.";
  const historical = await createTeamOffer({
    employeeId, reference: "ms/2025/015", notes,
    terms: { ...terms, issueDate: "2025-10-20", startDate: "2025-11-08", endDate: "2026-01-07" },
  }, "owner@example.com", originalPdf);
  const path = `/${historical.id}`;
  const details = (await call("get", path)).body.item;
  expect(details).toMatchObject({
    status: "draft", reference: "MS/2025/015", notes, sentAt: null, acceptedAt: null, issued: null,
    terms: { issueDate: "2025-10-20", startDate: "2025-11-08", endDate: "2026-01-07" },
    original: { sha256: sha(originalPdf), bytes: originalPdf.length, by: "owner@example.com" },
    history: [{ action: "imported", actor: "owner@example.com" }],
  });
  expect(details.originalPdf).toBeUndefined();
  expect((await TeamOffer.findById(historical.id))?.originalPdf).toBeUndefined();
  const original = await pdf(`${path}/pdf?source=original`);
  expect(original.headers["content-disposition"]).toContain("-original.pdf");
  expect(original.body.equals(originalPdf)).toBe(true);
  expect((await pdf(`${path}/pdf`)).body.equals(originalPdf)).toBe(false);
  expect((await action(historical.id, "approve", 0)).status).toBe(200);
  expect((await pdf(`${path}/pdf?source=original`)).body.equals(originalPdf)).toBe(true);
  expect((await pdf(`${path}/pdf`)).body.equals(originalPdf)).toBe(false);
  const later = await draft({ terms: { ...terms, issueDate: "2025-12-31" } });
  expect(later.reference).toBe("MS/2025/016");
});

it("serializes a draft edit racing an approval at the same revision", async () => {
  const { id } = await draft();
  const results = await Promise.all([
    call("patch", `/${id}`).send({ revision: 0, terms: { title: "Edited title" } }),
    action(id, "approve", 0),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const item = (await call("get", `/${id}`)).body.item;
  expect(item.history).toHaveLength(2);
  expect(item.revision).toBe(1);
});

it("records delivery and staff acceptance separately from the private signed artifact and NDA", async () => {
  const { id } = await draft();
  const path = `/${id}`;
  expect((await action(id, "send", 0, { acceptanceDueAt: tomorrow() })).status).toBe(409);
  expect((await action(id, "approve", 0)).status).toBe(200);
  expect((await action(id, "send", 1)).status).toBe(400);
  const delivered = await action(id, "send", 1, { acceptanceDueAt: tomorrow() });
  expect(delivered.body.item).toMatchObject({ status: "sent", revision: 2 });
  expect(delivered.body.item.sentAt).toBeTruthy();
  expect((await action(id, "expire", 2)).status).toBe(409);
  expect((await action(id, "accept", 2, { verified: true, acceptedAt: today() })).status).toBe(409);

  const file = (await pdf(`${path}/pdf`)).body;
  expect((await signed(id, 2, file, "application/octet-stream")).status).toBe(415);
  expect((await signed(id, 2, Buffer.alloc(0))).status).toBe(400);
  expect((await signed(id, 2, Buffer.from("%PDF-1.4\nMalformed"))).status).toBe(400);
  expect((await signed(id, 2, Buffer.alloc(2 * 1024 * 1024 + 1))).status).toBe(413);
  const uploaded = await signed(id, 2, file);
  expect(uploaded.body.item).toMatchObject({ status: "sent", revision: 3, signed: { sha256: sha(file) } });
  expect((await TeamOffer.findById(id))?.signedPdf).toBeUndefined();
  expect((await signed(id, 3, file)).status).toBe(409);
  const returned = await pdf(`${path}/signed`);
  expect(returned.body.equals(file)).toBe(true);
  expect(returned.headers["content-disposition"]).toContain("-signed.pdf");
  expect(returned.headers["cache-control"]).toBe("no-store");

  expect((await action(id, "accept", 3, { verified: false, acceptedAt: today() })).status).toBe(400);
  const accepted = (await action(id, "accept", 3, { verified: true, acceptedAt: today() })).body.item;
  expect(accepted).toMatchObject({
    status: "accepted", acceptedAt: today(), acceptedBy: "admin@example.com",
    acceptanceSha256: sha(file), checklist: { offerAcceptance: { done: true }, ndaIp: { done: false } },
  });
  expect((await Employee.findById(employeeId))?.contractStatus).toBe("draft");
  const checklist = `${path}/checklist`;
  expect((await call("patch", checklist).send({ revision: 4, key: "offerAcceptance", done: false })).status).toBe(400);
  expect((await call("patch", checklist).send({ revision: 3, key: "ndaIp", done: true })).status).toBe(409);
  expect((await call("patch", checklist).send({ revision: 4, key: "ndaIp", done: true, note: "Checked copy" })).status).toBe(200);
  const undone = await call("patch", checklist).send({ revision: 5, key: "ndaIp", done: false, note: "Reopened" });
  expect(undone.body.item.checklist.ndaIp).toMatchObject({ done: false, note: "Reopened", actor: "admin@example.com" });
  expect(undone.body.item.history.slice(-2).map(({ action }: { action: string }) => action)).toEqual(["checklist_done", "checklist_reopened"]);
});

it("expires only after a recorded historical deadline and supports explicit decline or withdrawal", async () => {
  for (const end of ["expire", "decline", "withdraw"] as const) {
    const { id } = await draft();
    expect((await action(id, "approve", 0)).status).toBe(200);
    if (end !== "withdraw") {
      expect((await action(id, "send", 1, {
        sentAt: "2025-01-01T14:00:00Z", acceptanceDueAt: "2025-01-03T14:00:00Z",
      })).status).toBe(200);
    }
    const result = await action(id, end, end === "withdraw" ? 1 : 2);
    expect(result.body.item.status).toBe({ expire: "expired", decline: "declined", withdraw: "withdrawn" }[end]);
  }
});

it("rejects unsupported printable content before approval and exports synthetic layout previews on demand", async () => {
  const oversized = Array.from({ length: 5 }, () => ({ label: "Combined limit", body: "A".repeat(5999) }));
  expect((await create({ terms: { ...terms, paragraphs: oversized } })).status).toBe(400);
  const invalid = await draft({ terms: { ...terms, greetingName: "Example 🚀" } });
  expect((await action(invalid.id, "approve", 0)).status).toBe(400);
  const folder = process.env.OFFER_TEST_PREVIEWS;
  const sample = await draft();
  const long = await draft({
    terms: {
      ...terms,
      engagementType: "employment", compensationType: "paid", monthlyPaise: 4_550_075, endDate: null,
      education: "Advanced studies at the Example University of Engineering and Human Interfaces",
      title: "Senior Engineering Operations and Applied Software Documentation Specialist ".repeat(2).trim(),
      paragraphs: [{ label: "Long synthetic clause", body: "Engineering handover includes documenting decisions, checking shared work and reviewing implementation details. ".repeat(40).trim() }],
    },
  });
  const shortPdf = await pdf(`/${sample.id}/pdf`);
  const longPdf = await pdf(`/${long.id}/pdf`);
  expect(shortPdf.status).toBe(200);
  expect(longPdf.status).toBe(200);
  const longStructure = longPdf.body.toString("latin1");
  const pages = longStructure.match(/\/Type \/Page\b/g)?.length ?? 0;
  expect(pages).toBeGreaterThan(1);
  expect(longStructure.match(/^\/XObject <<$/gm)).toHaveLength(pages);
  if (folder) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(resolve(folder, "synthetic-internship.pdf"), shortPdf.body);
    writeFileSync(resolve(folder, "synthetic-employment-long.pdf"), longPdf.body);
  }
});

it("rejects approval above the PDF page limit without changing the draft or issuing bytes", async () => {
  const { id } = await draft({
    terms: { ...terms, paragraphs: [{ label: "Many lines", body: "Line\n".repeat(1150).trimEnd() }] },
  });
  const rejected = await action(id, "approve", 0);
  expect(rejected.status).toBe(400);
  expect(rejected.body.error).toMatch(/PDF page limit/);
  const unchanged = await call("get", `/${id}`);
  expect(unchanged.body.item).toMatchObject({ status: "draft", revision: 0, issued: null });
  const stored = await TeamOffer.findById(id).select("+issuedPdf");
  expect(stored?.issuedPdf).toBeUndefined();
});

describe("Offers BFF", () => {
  const origin = "http://localhost:3106";
  const maxBytes = 2 * 1024 * 1024;
  let server: Server;

  beforeAll(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    vi.stubEnv("GROWTH_API_ORIGIN", `http://127.0.0.1:${(server.address() as { port: number }).port}`);
    vi.stubEnv("MAPLE_PUBLIC_ORIGIN", origin);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("forwards an authorized JSON search and rejects a foreign cookie origin", async () => {
    const { id } = await draft();
    const path = { params: Promise.resolve({ path: ["team", "offers", "search"] }) };
    const search = (requestOrigin: string, term = "Mira") => new Request(`${origin}/api/v2/team/offers/search`, {
      method: "POST",
      headers: { origin: requestOrigin, cookie: `maple-session=${tokens.admin}`, "content-type": "application/json" },
      body: JSON.stringify({ search: term }),
    });
    const accepted = await proxyPost(search(origin), path);
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("cache-control")).toBe("no-store");
    expect(await accepted.json()).toMatchObject({ total: 1, items: [{ id }], counts: { draft: 1 } });
    const noMatch = await proxyPost(search(origin, "Nobody"), path);
    expect(noMatch.status).toBe(200);
    expect(await noMatch.json()).toMatchObject({ total: 0, items: [], counts: { draft: 0 } });

    const foreign = search("https://example.com");
    expect((await proxyPost(foreign, path)).status).toBe(403);
    expect(foreign.bodyUsed).toBe(false);
  });

  const signedPath = (id: string) => ({
    params: Promise.resolve({ path: ["team", "offers", id, "signed"] }),
  });
  const upload = (id: string, body: Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array>, extra = {}) =>
    new Request(`${origin}/api/v2/team/offers/${id}/signed?revision=1`, {
      method: "PUT",
      headers: { origin, cookie: `maple-session=${tokens.admin}`, "content-type": "application/pdf", ...extra },
      body,
      ...("getReader" in body ? { duplex: "half" } : {}),
    });

  it("rejects a foreign cookie upload before reading its body", async () => {
    const req = upload(employeeId, new Uint8Array(10), { origin: "https://example.com" });
    const denied = await proxyPut(req, signedPath(employeeId));
    expect(denied.status).toBe(403);
    expect(req.bodyUsed).toBe(false);
  });

  it.each([
    ["anonymous", 401],
    ["member", 403],
    ["legacy key", 403],
    ["invalid session", 401],
    ["downgraded admin", 403],
  ] as const)("rejects a signed upload from %s before reading its stream", async (credential, status) => {
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls++;
        controller.enqueue(new TextEncoder().encode("%PDF-1.7\n%%EOF"));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const req = upload(employeeId, body);
    const testEnv = env as { legacyAdminKey?: string };
    const previousLegacyKey = testEnv.legacyAdminKey;
    try {
      if (credential === "anonymous" || credential === "legacy key") req.headers.delete("cookie");
      if (credential === "member") req.headers.set("cookie", `maple-session=${tokens.member}`);
      if (credential === "invalid session") req.headers.set("cookie", "maple-session=invalid");
      if (credential === "downgraded admin") {
        await AdminUser.updateOne({ email: "admin@example.com" }, { $set: { role: "member", accessRoles:[] } });
      }
      if (credential === "legacy key") {
        testEnv.legacyAdminKey = "test-legacy-upload";
        req.headers.set("x-admin-key", testEnv.legacyAdminKey);
      }
      const denied = await proxyPut(req, signedPath(employeeId));
      expect({ status: denied.status, bodyUsed: req.bodyUsed, pulls }).toEqual({ status, bodyUsed: false, pulls: 0 });
    } finally {
      testEnv.legacyAdminKey = previousLegacyKey;
    }
  });

  it("rejects an over-limit length without reading the request body", async () => {
    const req = upload(employeeId, new Uint8Array(maxBytes + 1), {
      "content-length": String(maxBytes + 1),
    });
    const denied = await proxyPut(req, signedPath(employeeId));
    expect(denied.status).toBe(413);
    expect(req.bodyUsed).toBe(false);
  });

  it("cancels an over-limit stream before collecting its remaining chunks", async () => {
    let chunks = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks++;
        controller.enqueue(new Uint8Array(chunks === 1 ? maxBytes : 1));
        if (chunks === 3) controller.close();
      },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    const denied = await proxyPut(upload(employeeId, body), signedPath(employeeId));
    expect(denied.status).toBe(413);
    expect(chunks).toBe(2);
    expect(cancelled).toBe(true);
  });

  it.each(["cookie", "bearer"])("relays a signed PDF with %s auth and preserves private attachment headers and bytes", async (credential) => {
    const { id, reference } = await draft();
    expect((await action(id, "approve", 0)).status).toBe(200);
    const file = new Uint8Array(maxBytes).fill(0x20);
    const encoder = new TextEncoder();
    file.set(encoder.encode("%PDF-1.7\n"));
    file.set(encoder.encode("\n%%EOF"), maxBytes - 6);
    const req = upload(id, file);
    if (credential === "bearer") {
      req.headers.delete("cookie");
      req.headers.set("authorization", `Bearer ${tokens.owner}`);
    }
    const saved = await proxyPut(req, signedPath(id));
    expect(saved.status).toBe(200);
    expect((await saved.json()).item.signed.bytes).toBe(maxBytes);

    const result = await proxyGet(new Request(`${origin}/api/v2/team/offers/${id}/signed`, {
      headers: { cookie: `maple-session=${tokens.admin}` },
    }), signedPath(id));
    expect(result.status).toBe(200);
    expect(result.headers.get("content-type")).toBe("application/pdf");
    expect(result.headers.get("content-disposition")).toBe(`attachment; filename="${reference.replaceAll("/", "-")}-signed.pdf"`);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("x-content-type-options")).toBe("nosniff");
    expect(result.headers.get("content-security-policy")).toContain("sandbox");
    expect(result.headers.get("content-length")).toBe(String(maxBytes));
    expect(sha(Buffer.from(await result.arrayBuffer()))).toBe(sha(Buffer.from(file)));
  });
});
