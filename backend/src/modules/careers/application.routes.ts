import { createHash } from "node:crypto";
import express, { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/AppError.js";
import { authenticate } from "../../middleware/auth.js";
import { AccessAudit } from "../access/model.js";
import { can, requirePermission } from "../access/policy.js";
import { notify, peopleWho } from "../notify/notify.js";
import { APPLICATION_STATUSES, JobApplication, applicationWire } from "./application.model.js";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
/** Stops a flood from many addresses filling the disk; far above any real day. */
const DAILY_LIMIT = 300;

const id = z.string().regex(/^[a-f\d]{24}$/i, "Malformed application id.");
const webAddress = z.string().trim().max(500).url().refine((v) => /^https?:\/\//i.test(v), "Use a web address.");
const applicationInput = z
  .object({
    jobId: z.string().regex(/^[a-z0-9-]{1,60}$/i),
    jobSlug: z.string().regex(/^[a-z0-9-]{1,120}$/),
    jobTitle: z.string().trim().min(1).max(200),
    name: z.string().trim().min(1, "Please enter your name.").max(120),
    email: z.string().trim().toLowerCase().email("That email address does not look right.").max(200),
    phone: z.string().trim().regex(/^[+\d][\d\s()-]{6,28}$/, "That phone number does not look right."),
    portfolioUrl: z.union([z.literal(""), webAddress]).default(""),
    message: z.string().trim().max(3000).default(""),
    answers: z.array(z.object({ question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1).max(2000) }).strict()).max(25).default([]),
    consent: z.literal(true),
    // Base64. Not matched against a pattern: on several megabytes that can exhaust the engine. The decoded file is checked instead.
    resume: z.string().min(1),
  })
  .strict();

function readResume(encoded: string) {
  const file = Buffer.from(encoded, "base64");
  if (file.length > MAX_RESUME_BYTES) throw new AppError(413, "PAYLOAD_TOO_LARGE", "The resume is larger than 5 MB.");
  // Real-world PDFs vary after the marker and may carry trailing bytes, so only the essentials are checked.
  if (!/^%PDF-[12]\.\d/.test(file.subarray(0, 8).toString("latin1")) || !file.subarray(-2048).includes("%%EOF"))
    throw AppError.badRequest("The resume must be a complete PDF file.");
  return file;
}

/** A college or an office shares one address, so this is looser than the enquiry form. */
const applicationLimiter = rateLimit({
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => env.isTest,
  windowMs: 60 * 60_000,
  limit: 10,
  message: { error: "Too many applications from this connection. Please try again in an hour.", code: "RATE_LIMITED" },
});

/** Public. The website calls this after checking that the vacancy is open; its general API proxy refuses this path. */
export const publicApplicationRoutes = Router();
publicApplicationRoutes.post(
  "/careers/applications",
  applicationLimiter,
  express.json({ limit: "7mb" }),
  async (req, res) => {
    const { resume: encoded, consent: _consent, ...input } = applicationInput.parse(req.body);
    const resume = readResume(encoded);
    if ((await JobApplication.countDocuments({ createdAt: { $gt: new Date(Date.now() - 86_400_000) } })) >= DAILY_LIMIT)
      throw AppError.unavailable("We are receiving a lot of applications. Please try again tomorrow.");
    await JobApplication.create({
      ...input,
      consentAt: new Date(),
      resume,
      resumeBytes: resume.length,
      resumeSha256: createHash("sha256").update(resume).digest("hex"),
    });
    // No name here: a notice outlives a deleted application, and the list is the place for the person's details.
    await notify(await peopleWho("applications", "read").catch(() => []), null, {
      kind: "application", area: "applications", about: `job:${input.jobId}`, href: "/admin/careers?view=applicants",
      title: `New application for ${input.jobTitle}`, many: (n) => `${n} new applications for ${input.jobTitle}`,
    });
    res.status(201).json({ ok: true });
  },
);

export const adminApplicationRoutes = Router();
adminApplicationRoutes.use("/applications", authenticate, (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

const listQuery = z.object({
  jobId: z.string().max(60).default(""),
  status: z.enum(APPLICATION_STATUSES).or(z.literal("")).default(""),
  q: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
adminApplicationRoutes.get("/applications", requirePermission("applications", "read"), async (req, res) => {
  const { jobId, status, q, page, limit } = listQuery.parse(req.query);
  const text = q && { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const filter = {
    ...(jobId ? { jobId } : {}),
    ...(status ? { status } : {}),
    ...(text ? { $or: [{ name: text }, { email: text }, { phone: text }] } : {}),
  };
  const [rows, total, jobs, ...allowed] = await Promise.all([
    JobApplication.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    JobApplication.countDocuments(filter),
    JobApplication.aggregate<{ _id: string; title: string; total: number; fresh: number }>([
      { $sort: { createdAt: 1 } },
      { $group: { _id: "$jobId", title: { $last: "$jobTitle" }, total: { $sum: 1 }, fresh: { $sum: { $cond: [{ $eq: ["$status", "new"] }, 1, 0] } } } },
      { $sort: { title: 1 } },
    ]),
    ...(["update", "download", "delete"] as const).map((action) => can(req, "applications", action)),
  ]);
  res.json({
    items: rows.map(applicationWire),
    jobs: jobs.map(({ _id, ...job }) => ({ id: _id, ...job })),
    capabilities: { update: allowed[0], download: allowed[1], delete: allowed[2] },
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
});

adminApplicationRoutes.get("/applications/:id/resume", requirePermission("applications", "read"), requirePermission("applications", "download"), async (req, res) => {
  const row = await JobApplication.findById(id.parse(req.params.id)).select("+resume name");
  if (!row?.resume) throw AppError.notFound("That application no longer exists.");
  const name = row.name.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "applicant";
  // A stranger's file: always a download, never rendered as part of this site.
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="resume-${name}.pdf"`,
    "Content-Length": String(row.resume.length),
    "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
  }).end(row.resume);
});

const changeInput = z
  .object({
    revision: z.number().int().nonnegative(),
    status: z.enum(APPLICATION_STATUSES).optional(),
    note: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
adminApplicationRoutes.patch("/applications/:id", requirePermission("applications", "read"), requirePermission("applications", "update"), async (req, res) => {
  const target = id.parse(req.params.id);
  const { revision, status, note } = changeInput.parse(req.body);
  const current = await JobApplication.findById(target);
  if (!current) throw AppError.notFound("That application no longer exists.");
  if ((!status || status === current.status) && !note) throw AppError.badRequest("Change the status or add a note.");
  if (current.history.length >= 200) throw AppError.conflict("This application has reached its history limit.");
  const item = await JobApplication.findOneAndUpdate(
    { _id: target, revision },
    {
      ...(status ? { $set: { status } } : {}),
      $inc: { revision: 1 },
      $push: { history: { at: new Date(), by: req.admin!.email, status: status ?? current.status, ...(note ? { note } : {}) } },
    },
    { new: true, runValidators: true },
  );
  if (!item) throw AppError.conflict("Someone else changed this application. Refresh before saving.");
  res.json({ item: applicationWire(item) });
});

/** Removes the person's details and resume for good. The audit keeps who did it, and nothing about the applicant. */
adminApplicationRoutes.delete("/applications/:id", requirePermission("applications", "delete"), async (req, res) => {
  const target = id.parse(req.params.id);
  const removed = await JobApplication.findByIdAndDelete(target);
  if (!removed) throw AppError.notFound("That application no longer exists.");
  await AccessAudit.create({ actor: req.admin!.id, operation: "applications.delete", target, before: { jobTitle: removed.jobTitle, status: removed.status }, after: { deleted: true }, status: "applied" });
  res.json({ ok: true });
});
