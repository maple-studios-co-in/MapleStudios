import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { Employee } from "./team.model.js";
import { TeamOffer, TeamOfferCounter, type ChecklistItem, type OfferFile, type TeamOfferDocument } from "./offers.model.js";
import { defaultOfferParagraphs, MAX_OFFER_PDF_BYTES, MAX_SIGNED_PDF_BYTES, OFFER_TEMPLATE_VERSION, renderOfferPdf } from "./offers.pdf.js";
import {
  checklistKeys, offerTerms, createOfferInput, offerStatuses, todayInIndia,
  type editOfferInput, type offerActionInput, type offerChecklistInput, type offerSearchInput,
} from "./offers.schema.js";

const maxHistory = 256;
const referenceAttempts = 8;
const isDuplicate = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === 11000;

function fileInfo(pdf: Buffer, by: string, at: Date): OfferFile {
  return { sha256: createHash("sha256").update(pdf).digest("hex"), bytes: pdf.length, at, by };
}

export function validatePdf(file: unknown, maxBytes: number, context: string): asserts file is Buffer {
  if (!Buffer.isBuffer(file) || file.length === 0)
    throw AppError.badRequest(`Provide a ${context} PDF file.`);
  if (file.length > maxBytes)
    throw new AppError(413, "PAYLOAD_TOO_LARGE", `The ${context} PDF exceeds 2 MiB.`);
  const header = file.subarray(0, 12).toString("latin1");
  const tail = file.subarray(-1024).toString("latin1");
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header) || !/[\r\n]%%EOF[\r\n\t ]*$/.test(tail))
    throw AppError.badRequest(`The ${context} file does not have valid PDF markers.`);
}

function fileDto(file?: OfferFile) {
  if (!file) return null;
  return { sha256: file.sha256, bytes: file.bytes, at: file.at, by: file.by };
}

function summary(offer: TeamOfferDocument) {
  return {
    id: offer.id as string,
    reference: offer.reference,
    employeeId: offer.employeeId,
    employeeName: offer.employeeName,
    title: offer.terms.title,
    engagementType: offer.terms.engagementType,
    issueDate: offer.terms.issueDate,
    startDate: offer.terms.startDate,
    status: offer.status,
    revision: offer.revision,
    hasOriginal: Boolean(offer.original),
    hasSigned: Boolean(offer.signed),
    createdAt: offer.createdAt,
    updatedAt: offer.updatedAt,
  };
}

export function offerDto(offer: TeamOfferDocument) {
  const manualChecklist = Object.fromEntries(checklistKeys.map((key) => {
    const value = offer.checklist[key];
    const item: ChecklistItem = value
      ? { done: value.done, note: value.note ?? "", actor: value.actor, at: value.at }
      : { done: false, note: "" };
    return [key, item];
  }));
  const accepted = offer.history.find((event) => event.action === "accepted");
  return {
    ...summary(offer),
    workEmail: offer.workEmail,
    terms: offer.terms,
    defaultParagraphs: offer.status === "draft" ? defaultOfferParagraphs(offer.terms) : [],
    notes: offer.notes,
    issued: offer.issued ? { ...fileDto(offer.issued)!, templateVersion: offer.issued.templateVersion } : null,
    original: fileDto(offer.original),
    signed: fileDto(offer.signed),
    sentAt: offer.sentAt ?? null,
    acceptanceDueAt: offer.acceptanceDueAt ?? null,
    acceptedAt: offer.acceptedAt ?? null,
    acceptedBy: offer.acceptedBy ?? null,
    acceptanceSha256: offer.acceptanceSha256 ?? null,
    checklist: {
      ...manualChecklist,
      offerAcceptance: { done: offer.status === "accepted", note: "", actor: accepted?.actor, at: accepted?.at },
    },
    history: offer.history.map(({ action, actor, at, key, note }) => ({ action, actor, at, key, note })),
  };
}

export async function listOffers({ page, limit, employeeId, status, search }: z.output<typeof offerSearchInput>, accessFilter:Record<string,unknown>={}) {
  const filters: Record<string, unknown> = {};
  if (employeeId) filters.employeeId = employeeId;
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(escaped, "i");
    filters.$or = [{ employeeName: match }, { reference: match }];
  }
  const scoped={$and:[filters,accessFilter]};
  const filtered = status ? { ...scoped, status } : scoped;
  const [records, total, grouped] = await Promise.all([
    TeamOffer.find(filtered)
      .select("reference employeeId employeeName terms.title terms.engagementType terms.issueDate terms.startDate status revision original.bytes signed.bytes createdAt updatedAt")
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    TeamOffer.countDocuments(filtered),
    TeamOffer.aggregate<{ _id: (typeof offerStatuses)[number]; count: number }>([
      { $match: scoped }, { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);
  const counts = Object.fromEntries(offerStatuses.map((key) => [key, 0]));
  for (const group of grouped) counts[group._id] = group.count;
  return { items: records.map(summary), total, page, limit, counts };
}

export async function getOffer(id: string) {
  const offer = await TeamOffer.findById(id);
  if (!offer) throw AppError.notFound("Offer not found.");
  return offer;
}

async function reserveReference(reference: string) {
  const match = /^MS\/(\d{4})\/(\d{1,9})$/.exec(reference);
  if (!match) return;
  const filter = { _id: match[1] };
  const update = { $max: { sequence: Number(match[2]) } };
  try {
    await TeamOfferCounter.updateOne(filter, update, { upsert: true });
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    await TeamOfferCounter.updateOne(filter, update);
  }
}

export async function createTeamOffer(raw: z.input<typeof createOfferInput>, actor: string, originalPdf?: Buffer) {
  const { employeeId, reference, terms, notes } = createOfferInput.parse(raw);
  const employee = await Employee.findById(employeeId).select("name email");
  if (!employee) throw AppError.notFound("Employee not found.");
  const snapshot = z.object({
    employeeName: z.string().trim().min(1).max(120),
    workEmail: z.string().trim().toLowerCase().max(120).email(),
  }).parse({ employeeName: employee.name, workEmail: employee.email });
  const now = new Date();
  const values = {
    employeeId: employee.id as string, ...snapshot, terms, notes,
    history: [{ action: originalPdf === undefined ? "created" : "imported", actor, at: now }],
  };
  if (originalPdf !== undefined) {
    if (!reference) throw AppError.badRequest("An original letter requires its reference.");
    validatePdf(originalPdf, MAX_OFFER_PDF_BYTES, "original");
  }
  if (reference) {
    await reserveReference(reference);
    return TeamOffer.create({
      ...values,
      reference,
      ...(originalPdf && { original: fileInfo(originalPdf, actor, now), originalPdf }),
    });
  }

  const year = terms.issueDate.slice(0, 4);
  for (let attempt = 0; attempt < referenceAttempts; attempt++) {
    try {
      const counter = await TeamOfferCounter.findOneAndUpdate(
        { _id: year }, { $inc: { sequence: 1 } }, { new: true, upsert: true },
      );
      const next = `MS/${year}/${String(counter.sequence).padStart(3, "0")}`;
      return await TeamOffer.create({ ...values, reference: next });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  throw AppError.conflict("Could not allocate an offer reference. Try again.");
}

function requireRevision(offer: TeamOfferDocument, revision: number) {
  if (offer.revision !== revision) throw AppError.conflict("The offer changed. Reload before trying again.");
  if (offer.history.length >= maxHistory) throw AppError.conflict("This offer has reached its audit history limit.");
}

async function updateOffer(
  offer: TeamOfferDocument, actor: string, action: string,
  fields: Record<string, unknown>, detail?: { key: string; note: string },
) {
  const item = await TeamOffer.findOneAndUpdate(
    { _id: offer._id, revision: offer.revision, status: offer.status },
    {
      $set: fields,
      $inc: { revision: 1 },
      $push: { history: { action, actor, at: new Date(), ...detail } },
    },
    { new: true },
  );
  if (!item) throw AppError.conflict("The offer changed. Reload before trying again.");
  return item;
}

export async function editOffer(id: string, input: z.output<typeof editOfferInput>, actor: string) {
  const offer = await getOffer(id);
  requireRevision(offer, input.revision);
  if (offer.status !== "draft") throw AppError.conflict("Only draft offers can be edited.");
  const terms = offerTerms.parse({ ...offer.terms, ...input.terms });
  return updateOffer(offer, actor, "edited", { terms, notes: input.notes ?? offer.notes });
}

export async function actOnOffer(id: string, input: z.output<typeof offerActionInput>, actor: string) {
  const offer = await getOffer(id);
  requireRevision(offer, input.revision);
  const now = new Date();
  const invalidTransition = () => AppError.conflict("This action is unavailable for the current offer status.");
  switch (input.action) {
    case "approve": {
      if (offer.status !== "draft") throw invalidTransition();
      const terms = offerTerms.parse(offer.terms);
      if (!terms.paragraphs.length) terms.paragraphs = defaultOfferParagraphs(terms);
      const issuedPdf = await renderOfferPdf({
        reference: offer.reference, employeeName: offer.employeeName, terms,
      }, false);
      return updateOffer(offer, actor, "approved", {
        status: "approved", terms, issuedPdf,
        issued: { ...fileInfo(issuedPdf, actor, now), templateVersion: OFFER_TEMPLATE_VERSION },
      });
    }
    case "send": {
      if (offer.status !== "approved") throw invalidTransition();
      const sentAt = input.sentAt ? new Date(input.sentAt) : now;
      const acceptanceDueAt = new Date(input.acceptanceDueAt);
      if (!Number.isFinite(sentAt.getTime()) || !Number.isFinite(acceptanceDueAt.getTime()) || sentAt > now || acceptanceDueAt <= sentAt)
        throw AppError.badRequest("Record a delivery time up to now and an acceptance deadline after delivery.");
      return updateOffer(offer, actor, "sent", { status: "sent", sentAt, acceptanceDueAt });
    }
    case "accept": {
      if (offer.status !== "sent" || !offer.signed || !offer.sentAt)
        throw AppError.conflict("Acceptance requires recorded delivery and a returned signed PDF.");
      if (input.acceptedAt < todayInIndia(offer.sentAt) || input.acceptedAt > todayInIndia(now))
        throw AppError.badRequest("Acceptance must be dated between the recorded delivery and today.");
      return updateOffer(offer, actor, "accepted", {
        status: "accepted", acceptedAt: input.acceptedAt, acceptedBy: actor, acceptanceSha256: offer.signed.sha256,
      });
    }
    case "withdraw":
      if (offer.status !== "approved" && offer.status !== "sent") throw invalidTransition();
      return updateOffer(offer, actor, "withdrawn", { status: "withdrawn" });
    case "decline":
      if (offer.status !== "sent") throw invalidTransition();
      return updateOffer(offer, actor, "declined", { status: "declined" });
    case "expire":
      if (offer.status !== "sent") throw invalidTransition();
      if (!offer.acceptanceDueAt || offer.acceptanceDueAt > now)
        throw AppError.conflict("The recorded acceptance deadline has not passed.");
      return updateOffer(offer, actor, "expired", { status: "expired" });
  }
}

export async function uploadSignedOffer(id: string, revision: number, file: unknown, actor: string) {
  validatePdf(file, MAX_SIGNED_PDF_BYTES, "signed");
  const offer = await getOffer(id);
  requireRevision(offer, revision);
  if (offer.status !== "approved" && offer.status !== "sent")
    throw AppError.conflict("Upload a returned PDF for an approved or sent offer.");
  if (offer.signed) throw AppError.conflict("A returned PDF has already been stored for this offer.");
  return updateOffer(offer, actor, "signed_uploaded", { signed: fileInfo(file, actor, new Date()), signedPdf: file });
}

export async function editOfferChecklist(id: string, input: z.output<typeof offerChecklistInput>, actor: string) {
  const offer = await getOffer(id);
  requireRevision(offer, input.revision);
  return updateOffer(offer, actor, input.done ? "checklist_done" : "checklist_reopened", {
    [`checklist.${input.key}`]: { done: input.done, note: input.note, actor, at: new Date() },
  }, { key: input.key, note: input.note });
}

export async function downloadOffer(id: string, source: "generated" | "original" | "signed") {
  const field = source === "signed" ? "signedPdf" : source === "original" ? "originalPdf" : "issuedPdf";
  const offer = await TeamOffer.findById(id).select(`+${field}`);
  if (!offer) throw AppError.notFound("Offer not found.");
  const subject = offer.reference.replace(/\//g, "-");
  const draft = source === "generated" && offer.status === "draft";
  if (draft) {
    return { pdf: await renderOfferPdf(offer, true), filename: `${subject}-draft.pdf` };
  }
  const pdf = offer[field];
  if (!pdf) throw AppError.notFound("This offer does not have that PDF.");
  return { pdf, filename: `${subject}${source === "generated" ? "" : `-${source}`}.pdf` };
}
