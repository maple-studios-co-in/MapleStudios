import mongoose, { Schema, model, type HydratedDocument, type Model } from "mongoose";

export const APPLICATION_STATUSES = ["new", "reviewing", "shortlisted", "interview", "rejected", "hired"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

type ApplicationEvent = { at: Date; by: string; status: ApplicationStatus; note?: string };
export interface IJobApplication {
  /** The vacancy as it was when the person applied; the website's copy may be edited or removed later. */
  jobId: string;
  jobSlug: string;
  jobTitle: string;
  name: string;
  email: string;
  phone: string;
  portfolioUrl: string;
  message: string;
  /** The role's own questions, worded as the person read them, and what they answered. Questions left empty are not kept. */
  answers: { question: string; answer: string }[];
  consentAt: Date;
  resumeBytes: number;
  resumeSha256: string;
  /** Never selected by default, so no list or update can return it by accident. */
  resume?: Buffer;
  status: ApplicationStatus;
  revision: number;
  history: ApplicationEvent[];
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IJobApplication>(
  {
    jobId: { type: String, required: true, maxlength: 60 },
    jobSlug: { type: String, required: true, maxlength: 120 },
    jobTitle: { type: String, required: true, maxlength: 200 },
    name: { type: String, required: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, maxlength: 200 },
    phone: { type: String, required: true, maxlength: 30 },
    portfolioUrl: { type: String, default: "", maxlength: 500 },
    message: { type: String, default: "", maxlength: 3000 },
    answers: { type: [new Schema({ question: { type: String, maxlength: 300 }, answer: { type: String, maxlength: 2000 } }, { _id: false })], default: [] },
    consentAt: { type: Date, required: true },
    resumeBytes: { type: Number, required: true },
    resumeSha256: { type: String, required: true },
    resume: { type: Buffer, required: true, select: false },
    status: { type: String, enum: APPLICATION_STATUSES, default: "new" },
    revision: { type: Number, default: 0 },
    history: {
      type: [new Schema<ApplicationEvent>({ at: Date, by: String, status: String, note: String }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true },
);
schema.index({ createdAt: -1, _id: -1 });
schema.index({ jobId: 1, createdAt: -1 });

export type JobApplicationDoc = HydratedDocument<IJobApplication>;
export const JobApplication: Model<IJobApplication> =
  (mongoose.models.JobApplication as Model<IJobApplication> | undefined) ??
  model<IJobApplication>("JobApplication", schema);

export const applicationWire = (a: JobApplicationDoc) => ({
  id: String(a._id),
  jobId: a.jobId,
  jobSlug: a.jobSlug,
  jobTitle: a.jobTitle,
  name: a.name,
  email: a.email,
  phone: a.phone,
  portfolioUrl: a.portfolioUrl,
  message: a.message,
  answers: a.answers.map(({ question, answer }) => ({ question, answer })),
  resumeBytes: a.resumeBytes,
  status: a.status,
  revision: a.revision,
  history: a.history.map((h) => ({ at: h.at, by: h.by, status: h.status, note: h.note ?? "" })),
  appliedAt: a.createdAt,
});
