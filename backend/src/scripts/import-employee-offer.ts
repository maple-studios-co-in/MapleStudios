import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../lib/AppError.js";
import { TeamOffer, type TeamOfferDocument } from "../modules/team/offers.model.js";
import { MAX_OFFER_PDF_BYTES } from "../modules/team/offers.pdf.js";
import { createOfferInput, offerDate, offerReference, offerTerms, type OfferStatus } from "../modules/team/offers.schema.js";
import { createTeamOffer, validatePdf } from "../modules/team/offers.service.js";
import { Employee } from "../modules/team/team.model.js";

const actor = "operator:staff-offer-import";
const historicalNote = "Historical import. Delivery and acceptance unconfirmed.";
const usage = "Usage: node dist/scripts/import-employee-offer.js [--dry-run | --apply] /private/input.json";
const directoryText = (max: number) => z.string().trim().min(1).max(max)
  .refine((value) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value));
const importInput = z.object({
  employee: z.object({
    name: directoryText(120),
    email: z.string().trim().toLowerCase().max(120).email(),
    title: directoryText(160),
    contractStart: offerDate,
  }).strict(),
  offer: createOfferInput.omit({ employeeId: true }).extend({
    reference: offerReference,
    terms: z.object({ issueDate: offerDate }).passthrough().pipe(offerTerms),
    notes: createOfferInput.shape.notes.transform((notes) => {
      if (!notes) return historicalNote;
      if (notes.split("\n").includes(historicalNote)) return notes;
      return `${notes}\n\n${historicalNote}`;
    }).pipe(createOfferInput.shape.notes),
  }),
  sourcePdfPath: z.string().min(1).max(4096).refine((value) => !value.includes("\0")),
}).strict().superRefine(({ employee, offer }, ctx) => {
  if (employee.title !== offer.terms.title) {
    ctx.addIssue({ code: "custom", path: ["employee", "title"], message: "Use the offer title." });
  }
  if (employee.contractStart !== offer.terms.startDate) {
    ctx.addIssue({ code: "custom", path: ["employee", "contractStart"], message: "Use the offer start date." });
  }
});

type ImportMode = "dry-run" | "apply";
type ImportChange = "would-create" | "created" | "unchanged";
interface ImportResult {
  mode: ImportMode;
  employee: ImportChange;
  offer: ImportChange;
  status: OfferStatus;
  sourceSha256: string;
  sourceBytes: number;
}

async function readLocalFile(path: string, label: string, limit: number) {
  const unreadable = () => AppError.badRequest(`Provide a readable regular file for the ${label}.`);
  const tooLarge = () => new AppError(413, "PAYLOAD_TOO_LARGE", `The ${label} exceeds its size limit.`);
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK).catch(() => { throw unreadable(); });
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw unreadable();
    if (stat.size > limit) throw tooLarge();
    const bytes = Buffer.allocUnsafe(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > limit) throw tooLarge();
    return bytes.subarray(0, length);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw unreadable();
  } finally {
    await handle.close();
  }
}

async function prepareImport(path: string) {
  const bytes = await readLocalFile(path, "input JSON", 512 * 1024);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw AppError.badRequest("The input must be valid UTF-8 JSON.");
  }
  const parsed = importInput.safeParse(json);
  if (!parsed.success) {
    const fields = new Set(parsed.error.issues.map(({ path }) => path.join(".") || "input"));
    throw AppError.badRequest(`Check the import fields: ${[...fields].join(", ")}.`);
  }
  const { sourcePdfPath, ...input } = parsed.data;
  const originalPdf = await readLocalFile(resolve(dirname(path), sourcePdfPath), "original PDF", MAX_OFFER_PDF_BYTES);
  validatePdf(originalPdf, MAX_OFFER_PDF_BYTES, "original");
  const sourceSha256 = createHash("sha256").update(originalPdf).digest("hex");
  return { ...input, originalPdf, sourceSha256 };
}

type PreparedImport = Awaited<ReturnType<typeof prepareImport>>;
const isDuplicateKey = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === 11000;

async function findEmployee(employee: PreparedImport["employee"]) {
  const existing = await Employee.findOne({ email: employee.email });
  if (existing && (existing.name !== employee.name || existing.title !== employee.title
    || existing.contractStart !== employee.contractStart)) {
    throw AppError.conflict("The work email belongs to a directory record with different name, title or start date.");
  }
  return existing;
}

function matchOffer(existing: TeamOfferDocument, employeeId: string | undefined, input: PreparedImport) {
  const matchesSource = existing.employeeId === employeeId
    && existing.workEmail === input.employee.email
    && existing.employeeName === input.employee.name
    && existing.original?.sha256 === input.sourceSha256
    && existing.original.bytes === input.originalPdf.length
    && existing.originalPdf?.equals(input.originalPdf);
  // After staff edits or lifecycle changes, the original file identifies the import.
  const unchangedTerms = existing.revision !== 0
    || (isDeepStrictEqual(existing.terms, input.offer.terms) && existing.notes === input.offer.notes);
  if (!matchesSource || !unchangedTerms) {
    throw AppError.conflict("The offer reference already exists with different import data.");
  }
}

async function importPrepared(input: PreparedImport, mode: ImportMode): Promise<ImportResult> {
  const findOffer = () => TeamOffer.findOne({ reference: input.offer.reference }).select("+originalPdf");
  let [employee, existingOffer] = await Promise.all([findEmployee(input.employee), findOffer()]);
  const result = { mode, sourceSha256: input.sourceSha256, sourceBytes: input.originalPdf.length };
  if (existingOffer) {
    matchOffer(existingOffer, employee?.id, input);
    return { ...result, employee: "unchanged", offer: "unchanged", status: existingOffer.status };
  }
  if (mode === "dry-run") {
    return { ...result, employee: employee ? "unchanged" : "would-create", offer: "would-create", status: "draft" };
  }

  await Promise.all([Employee.createIndexes(), TeamOffer.createIndexes()]);
  let employeeChange: ImportChange = "unchanged";
  if (!employee) {
    try {
      employee = await Employee.create({ ...input.employee, updatedBy: actor });
      employeeChange = "created";
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      employee = await findEmployee(input.employee);
      if (!employee) throw error;
    }
  }

  try {
    const offer = await createTeamOffer({ ...input.offer, employeeId: employee.id }, actor, input.originalPdf);
    return { ...result, employee: employeeChange, offer: "created", status: offer.status };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    existingOffer = await findOffer();
    if (!existingOffer) throw error;
    matchOffer(existingOffer, employee.id, input);
    return { ...result, employee: employeeChange, offer: "unchanged", status: existingOffer.status };
  }
}

export async function importEmployeeOffer(path: string, mode: ImportMode = "dry-run") {
  return importPrepared(await prepareImport(path), mode);
}

async function main() {
  const { values, positionals } = (() => {
    try {
      return parseArgs({
        options: { "dry-run": { type: "boolean" }, apply: { type: "boolean" } },
        allowPositionals: true,
      });
    } catch {
      throw AppError.badRequest(usage);
    }
  })();
  const [path] = positionals;
  if (!path || positionals.length !== 1 || (values["dry-run"] && values.apply)) {
    throw AppError.badRequest(usage);
  }
  const input = await prepareImport(path);
  const { env } = await import("../config/env.js");
  try {
    await mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB,
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 8_000,
    });
    const result = await importPrepared(input, values.apply ? "apply" : "dry-run");
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error: unknown) => {
    const message = error instanceof AppError
      ? error.message
      : "Import failed. Check the database connection and rerun the same private input to inspect progress.";
    console.error(message);
    process.exitCode = 1;
  });
}
