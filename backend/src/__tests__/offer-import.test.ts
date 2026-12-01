import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdminUser } from "../modules/auth/admin.model.js";
import { TeamOffer, TeamOfferCounter } from "../modules/team/offers.model.js";
import { actOnOffer, editOffer } from "../modules/team/offers.service.js";
import { Employee, Payroll } from "../modules/team/team.model.js";
import { importEmployeeOffer } from "../scripts/import-employee-offer.js";

const original = Buffer.from("%PDF-1.7\nsynthetic original\n%%EOF\n");
const sourceSha256 = createHash("sha256").update(original).digest("hex");
const historicalNote = "Historical import. Delivery and acceptance unconfirmed.";
const employee = {
  name: "Jordan Example",
  email: "jordan.work@example.com",
  title: "Intern Developer",
  contractStart: "2025-11-08",
};
const terms = {
  engagementType: "internship",
  title: employee.title,
  greetingName: "Jordan",
  deliveryEmail: "jordan.personal@example.com",
  issueDate: "2025-10-20",
  managerName: "Rina Example",
  managerTitle: "Engineering Manager",
  startDate: employee.contractStart,
  endDate: "2026-01-07",
  compensationType: "unpaid",
  location: "Studio",
  workingSchedule: "Weekdays",
  leaveAllowance: "2 days",
  notice: "One week",
};
const offer = {
  reference: "ms/2025/015",
  terms,
  notes: "Retain the formatting in the original attachment.",
};
const source = { employee, offer, sourcePdfPath: "original.pdf" };
let directory: string;
let inputPath: string;
let pdfPath: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "employee-offer-"));
  inputPath = join(directory, "input.json");
  pdfPath = join(directory, source.sourcePdfPath);
  await Promise.all([
    writeFile(inputPath, JSON.stringify(source), { mode: 0o600 }),
    writeFile(pdfPath, original, { mode: 0o600 }),
  ]);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

it("keeps the CLI dry-run read-only and creates the required indexes on explicit apply", async () => {
  const dbName = "offer_import_dry_run";
  const db = mongoose.connection.getClient().db(dbName);
  const backend = fileURLToPath(new URL("../../", import.meta.url));
  const script = "src/scripts/import-employee-offer.ts";
  const run = (...args: string[]) => promisify(execFile)(
    process.execPath, ["--import", "tsx", script, ...args],
    { cwd: backend, env: {
      ...process.env,
      NODE_ENV: "test",
      MONGODB_URI: `mongodb://${mongoose.connection.host}:${mongoose.connection.port}`,
      MONGODB_DB: dbName,
    } },
  );
  try {
    const { stdout, stderr } = await run(inputPath);
    expect(stderr).toBe("");
    expect(JSON.parse(stdout)).toEqual({
      mode: "dry-run", employee: "would-create", offer: "would-create",
      status: "draft", sourceSha256, sourceBytes: original.length,
    });
    expect(await db.listCollections().toArray()).toEqual([]);
    await expect(run(inputPath, "--apply", "--dry-run")).rejects.toMatchObject({ code: 1 });
    expect(await db.listCollections().toArray()).toEqual([]);
    const applied = await run("--apply", inputPath);
    expect(applied.stderr).toBe("");
    expect(JSON.parse(applied.stdout)).toEqual({
      mode: "apply", employee: "created", offer: "created",
      status: "draft", sourceSha256, sourceBytes: original.length,
    });
    expect(await db.collection(Employee.collection.name).indexes()).toContainEqual(
      expect.objectContaining({ key: { email: 1 }, unique: true }),
    );
    expect(await db.collection(TeamOffer.collection.name).indexes()).toContainEqual(
      expect.objectContaining({ key: { reference: 1 }, unique: true }),
    );
  } finally {
    await db.dropDatabase();
  }
});

it("creates a draft with the original bytes and reserves its reference once", async () => {
  expect(await importEmployeeOffer(inputPath, "apply")).toEqual({
    mode: "apply", employee: "created", offer: "created",
    status: "draft", sourceSha256, sourceBytes: original.length,
  });
  const person = await Employee.findOne({ email: employee.email }).orFail();
  expect(person.toObject()).toMatchObject({
    ...employee, status: "onboarding", contractStatus: "draft",
    contractReference: "", updatedBy: "operator:staff-offer-import",
  });
  const record = await TeamOffer.findOne({ reference: "MS/2025/015" }).select("+originalPdf").orFail();
  expect(record).toMatchObject({
    employeeId: person.id, status: "draft", revision: 0, terms,
    notes: `${offer.notes}\n\n${historicalNote}`,
    original: { sha256: sourceSha256, bytes: original.length, by: "operator:staff-offer-import" },
    history: [{ action: "imported", actor: "operator:staff-offer-import" }],
  });
  expect(record.originalPdf?.equals(original)).toBe(true);
  expect(record.issued).toBeUndefined();
  expect(record.signed).toBeUndefined();
  expect(record.sentAt).toBeUndefined();
  expect(record.acceptedAt).toBeUndefined();
  expect(record.checklist.toObject()).toEqual({});
  expect((await TeamOfferCounter.findById("2025"))?.sequence).toBe(15);
  expect(await AdminUser.countDocuments()).toBe(0);
  expect(await Payroll.countDocuments()).toBe(0);

  expect(await importEmployeeOffer(inputPath, "apply")).toMatchObject({
    employee: "unchanged", offer: "unchanged", status: "draft",
  });
  expect(await Employee.countDocuments()).toBe(1);
  expect(await TeamOffer.countDocuments()).toBe(1);
  expect((await TeamOffer.findById(record.id).select("+originalPdf"))?.toObject()).toEqual(record.toObject());
  expect((await TeamOfferCounter.findById("2025"))?.sequence).toBe(15);
});

it.each([
  ["omitted", undefined],
  ["blank", " \r\n "],
])("stores the caveat when custom notes are %s", async (_, notes) => {
  await writeFile(inputPath, JSON.stringify({ ...source, offer: { ...offer, notes } }));
  await importEmployeeOffer(inputPath, "apply");
  expect((await TeamOffer.findOne())?.notes).toBe(historicalNote);
});

it("includes the historical caveat once and accepts a combined note of exactly 3,000 characters", async () => {
  const custom = "x".repeat(3000 - historicalNote.length - 2);
  const combined = `${custom}\n\n${historicalNote}`;
  await writeFile(inputPath, JSON.stringify({ ...source, offer: { ...offer, notes: custom } }));
  await importEmployeeOffer(inputPath, "apply");
  expect((await TeamOffer.findOne())?.notes).toBe(combined);
  await writeFile(inputPath, JSON.stringify({ ...source, offer: { ...offer, notes: combined } }));
  expect(await importEmployeeOffer(inputPath, "apply")).toMatchObject({ offer: "unchanged" });
  expect((await TeamOffer.findOne())?.notes).toBe(combined);
});

it("refuses a combined note above 3,000 characters before writing records or counters", async () => {
  const notes = "x".repeat(3000 - historicalNote.length - 1);
  await writeFile(inputPath, JSON.stringify({ ...source, offer: { ...offer, notes } }));
  await expect(importEmployeeOffer(inputPath, "apply")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await Employee.countDocuments()).toBe(0);
  expect(await TeamOffer.countDocuments()).toBe(0);
  expect(await TeamOfferCounter.countDocuments()).toBe(0);
});

it("leaves an existing employee's active and signed contract fields intact", async () => {
  const existing = await Employee.create({
    ...employee, status: "active", contractStatus: "signed",
    contractReference: "Existing agreement", updatedBy: "manager@example.com",
  });
  expect(await importEmployeeOffer(inputPath, "apply")).toMatchObject({
    employee: "unchanged", offer: "created",
  });
  expect((await TeamOffer.findOne())?.employeeId).toBe(existing.id);
  expect((await Employee.findById(existing.id))?.toObject()).toEqual(existing.toObject());
});

it("preserves staff edits and approval when the original import is retried", async () => {
  await importEmployeeOffer(inputPath, "apply");
  const historical = await TeamOffer.findOne().orFail();
  const edited = await editOffer(historical.id, {
    revision: 0, notes: "Staff reviewed the source after importing it.",
    terms: { title: "Intern Software Developer" },
  }, "manager@example.com");
  await actOnOffer(historical.id, { action: "approve", revision: edited.revision }, "manager@example.com");
  const approved = await TeamOffer.findById(historical.id).select("+issuedPdf +originalPdf").orFail();
  expect(await importEmployeeOffer(inputPath, "apply")).toMatchObject({
    employee: "unchanged", offer: "unchanged", status: "approved",
  });
  expect((await TeamOffer.findById(historical.id).select("+issuedPdf +originalPdf"))?.toObject()).toEqual(approved.toObject());
});

it("resumes after employee creation when writing the offer failed", async () => {
  vi.spyOn(TeamOffer, "create").mockRejectedValueOnce(new Error("simulated write failure"));
  await expect(importEmployeeOffer(inputPath, "apply")).rejects.toThrow("simulated write failure");
  const existing = await Employee.findOne().orFail();
  expect(await TeamOffer.countDocuments()).toBe(0);
  expect(await importEmployeeOffer(inputPath, "apply")).toMatchObject({
    employee: "unchanged", offer: "created",
  });
  expect(await Employee.countDocuments()).toBe(1);
  expect((await TeamOffer.findOne())?.employeeId).toBe(existing.id);
  expect((await TeamOfferCounter.findById("2025"))?.sequence).toBe(15);
});

it("converges when two operators apply identical input concurrently", async () => {
  const results = await Promise.all([
    importEmployeeOffer(inputPath, "apply"), importEmployeeOffer(inputPath, "apply"),
  ]);
  expect(results.map((result) => result.employee).sort()).toEqual(["created", "unchanged"]);
  expect(results.map((result) => result.offer).sort()).toEqual(["created", "unchanged"]);
  expect(await Employee.countDocuments()).toBe(1);
  expect(await TeamOffer.countDocuments()).toBe(1);
  expect((await TeamOffer.findOne())?.history).toHaveLength(1);
  expect((await TeamOfferCounter.findById("2025"))?.sequence).toBe(15);
});

it("rejects a directory mismatch without changing the employee or reserving the offer reference", async () => {
  const existing = await Employee.create({ ...employee, title: "Another title" });
  await expect(importEmployeeOffer(inputPath, "apply")).rejects.toMatchObject({ code: "CONFLICT" });
  expect((await Employee.findById(existing.id))?.toObject()).toEqual(existing.toObject());
  expect(await TeamOffer.countDocuments()).toBe(0);
  expect(await TeamOfferCounter.countDocuments()).toBe(0);
});

it.each([
  ["another employee", { ...source, employee: { ...employee, email: "other.work@example.com" } }, original],
  ["changed PDF bytes", source, Buffer.from("%PDF-1.7\ndifferent original\n%%EOF\n")],
  ["changed terms", { ...source, offer: { ...offer, terms: { ...terms, notice: "Two weeks" } } }, original],
])("refuses an existing reference with %s before inserting or changing records", async (_, input, bytes) => {
  await importEmployeeOffer(inputPath, "apply");
  const before = await TeamOffer.findOne().select("+originalPdf").orFail();
  await Promise.all([
    writeFile(inputPath, JSON.stringify(input)),
    writeFile(pdfPath, bytes),
  ]);
  await expect(importEmployeeOffer(inputPath, "apply")).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await Employee.countDocuments()).toBe(1);
  expect(await TeamOffer.countDocuments()).toBe(1);
  expect((await TeamOffer.findById(before.id).select("+originalPdf"))?.toObject()).toEqual(before.toObject());
  expect((await TeamOfferCounter.findById("2025"))?.sequence).toBe(15);
});

it.each([
  ["missing issue date", { ...source, offer: { ...offer, terms: { ...terms, issueDate: undefined } } }],
  ["missing reference", { ...source, offer: { ...offer, reference: undefined } }],
  ["invalid reference", { ...source, offer: { ...offer, reference: "MS_2025..." } }],
  ["nonexistent calendar date", { ...source, offer: { ...offer, terms: { ...terms, issueDate: "2025-02-29" } } }],
  ["different start dates", { ...source, employee: { ...employee, contractStart: "2025-11-09" } }],
  ["different titles", { ...source, employee: { ...employee, title: "Another title" } }],
  ["unknown employee field", { ...source, employee: { ...employee, contractStatus: "signed" } }],
  ["missing source file", { ...source, sourcePdfPath: "missing.pdf" }],
])("rejects %s before writing records or counters", async (_, input) => {
  await writeFile(inputPath, JSON.stringify(input));
  await expect(importEmployeeOffer(inputPath, "apply")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(await Employee.countDocuments()).toBe(0);
  expect(await TeamOffer.countDocuments()).toBe(0);
  expect(await TeamOfferCounter.countDocuments()).toBe(0);
});

it.each([
  ["malformed PDF", Buffer.from("not a PDF"), "BAD_REQUEST"],
  ["oversized PDF", Buffer.alloc(2 * 1024 * 1024 + 1), "PAYLOAD_TOO_LARGE"],
])("rejects a %s before writing records or counters", async (_, bytes, code) => {
  await writeFile(pdfPath, bytes);
  await expect(importEmployeeOffer(inputPath, "apply")).rejects.toMatchObject({ code });
  expect(await Employee.countDocuments()).toBe(0);
  expect(await TeamOffer.countDocuments()).toBe(0);
  expect(await TeamOfferCounter.countDocuments()).toBe(0);
});
