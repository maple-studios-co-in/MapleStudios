import { z } from "zod";

export const offerId = z.string().toLowerCase().regex(/^[a-f0-9]{24}$/, "Invalid record ID.");
export const offerStatuses = ["draft", "approved", "sent", "accepted", "withdrawn", "declined", "expired"] as const;
export const checklistKeys = ["ndaIp", "policies", "access", "managerIntroduction", "joining"] as const;

export const offerDate = z.string().regex(/^(?!0000)\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Enter a real calendar date.");
export const todayInIndia = (date = new Date()) =>
  date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const line = (max: number) => z.string().trim().min(1).max(max).refine(
  (value) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value),
  "Enter text on a single line without control characters.",
);
const multiline = (max: number) => z.string().max(max).transform((value) =>
  value.replace(/\r\n?/g, "\n").trim(),
).refine(
  (value) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value.replace(/[\n\t]/g, "")),
  "Text cannot contain control characters.",
);
const email = z.string().trim().toLowerCase().max(120).email();
export const offerReference = z.string().trim().toUpperCase().regex(
  /^[A-Z0-9][A-Z0-9/-]{0,47}$/,
  "Use up to 48 characters with letters, numbers, slashes or hyphens.",
);
export const offerCompany = z.object({
  name: line(100),
  website: line(180),
  address: line(180),
  phone: line(42),
  email,
  signatoryName: line(120),
  signatoryTitle: line(120),
}).strict();

export const defaultOfferCompany: z.input<typeof offerCompany> = {
  name: "Maple Studios",
  website: "www.maplestudios.ai",
  address: "A-2/56, W.H.S, Kirti Nagar, New Delhi",
  phone: "+91 92110 79534",
  email: "contact@maplestudios.ai",
  signatoryName: "Aditya Agrawal",
  signatoryTitle: "Founder & CEO",
};

const paragraph = z.object({ label: line(120).or(z.literal("")), body: multiline(6000).refine(Boolean, "Enter clause text.") }).strict();
const termsInput = z.object({
  engagementType: z.enum(["internship", "employment"]),
  title: line(180),
  greetingName: line(120),
  deliveryEmail: email,
  education: multiline(500).default(""),
  issueDate: offerDate.default(() => todayInIndia()),
  managerName: line(120),
  managerTitle: line(120),
  startDate: offerDate,
  endDate: offerDate.nullable().default(null),
  compensationType: z.enum(["paid", "unpaid"]),
  monthlyPaise: z.number().int().min(0).max(1_000_000_000).default(0),
  location: line(300),
  workingSchedule: line(300),
  leaveAllowance: line(400),
  notice: line(400),
  acceptanceHours: z.number().int().min(1).max(720).default(48),
  company: offerCompany.default(defaultOfferCompany),
  paragraphs: z.array(paragraph).max(24).default([]),
}).strict();
export const offerTerms = termsInput.superRefine((terms, ctx) => {
  const issue = (field: string, message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
  if (terms.engagementType === "internship" && !terms.endDate)
    issue("endDate", "An internship requires an end date.");
  if (terms.endDate && terms.endDate < terms.startDate)
    issue("endDate", "End date cannot precede the start date.");
  if (terms.engagementType === "employment" && terms.compensationType !== "paid")
    issue("compensationType", "Employment must be paid.");
  if (terms.compensationType === "paid" ? terms.monthlyPaise <= 0 : terms.monthlyPaise !== 0)
    issue("monthlyPaise", "Enter positive monthly paise for paid offers or zero for unpaid offers.");
  if (terms.paragraphs.reduce((total, p) => total + p.label.length + p.body.length, 0) > 28_000)
    issue("paragraphs", "The letter clauses exceed the combined size limit.");
});

const notes = multiline(3000);
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const createOfferInput = z.object({
  employeeId: offerId,
  reference: offerReference.optional(),
  terms: offerTerms,
  notes: notes.default(""),
}).strict();
export const editOfferInput = z.object({
  revision,
  terms: termsInput.partial().optional(),
  notes: notes.optional(),
}).strict().refine((value) => Object.keys(value.terms ?? {}).length > 0 || value.notes !== undefined,
  "Enter a draft change.");
const datetime = z.string().datetime({ offset: true });
export const offerActionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), revision }).strict(),
  z.object({ action: z.literal("send"), revision, sentAt: datetime.optional(), acceptanceDueAt: datetime }).strict(),
  z.object({ action: z.literal("accept"), revision, verified: z.literal(true), acceptedAt: offerDate }).strict(),
  z.object({ action: z.literal("withdraw"), revision }).strict(),
  z.object({ action: z.literal("decline"), revision }).strict(),
  z.object({ action: z.literal("expire"), revision }).strict(),
]);
export const offerChecklistInput = z.object({
  revision, key: z.enum(checklistKeys), done: z.boolean(), note: multiline(500).default(""),
}).strict();

const queryInteger = z.string().regex(/^\d+$/).transform(Number);
const offerPage = z.number().int().min(1).max(100_000);
const offerPageSize = z.number().int().min(1).max(100);
const offerFilters = z.object({
  employeeId: offerId.optional(),
  status: z.enum(offerStatuses).optional(),
}).strict();
export const offerListInput = offerFilters.extend({
  page: queryInteger.pipe(offerPage).default("1"),
  limit: queryInteger.pipe(offerPageSize).default("25"),
});
export const offerSearchInput = offerFilters.extend({
  page: offerPage.default(1),
  limit: offerPageSize.default(25),
  search: z.string().trim().max(120).optional(),
});
export const offerUploadInput = z.object({ revision: queryInteger.pipe(revision) }).strict();
export const offerPdfInput = z.object({ source: z.enum(["original", "generated"]).optional().default("generated") }).strict();

export type OfferStatus = (typeof offerStatuses)[number];
export type OfferChecklistKey = (typeof checklistKeys)[number];
export type OfferTerms = z.output<typeof offerTerms>;
export type OfferParagraph = z.output<typeof paragraph>;
