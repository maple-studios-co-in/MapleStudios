import mongoose, { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from "mongoose";
import { checklistKeys, offerStatuses, type OfferChecklistKey, type OfferStatus, type OfferTerms } from "./offers.schema.js";

type OfferEvent = {
  action: string;
  actor: string;
  at: Date;
  key?: OfferChecklistKey;
  note?: string;
};

export type ChecklistItem = { done: boolean; note: string; actor?: string; at?: Date };
export type OfferFile = { sha256: string; bytes: number; at: Date; by: string };
export type IssuedOfferFile = OfferFile & { templateVersion: number };

interface OfferData {
  reference: string;
  employeeId: string;
  employeeName: string;
  workEmail: string;
  terms: OfferTerms;
  notes: string;
  status: OfferStatus;
  revision: number;
  history: OfferEvent[];
  checklist: Partial<Record<OfferChecklistKey, ChecklistItem>>;
  issued?: IssuedOfferFile;
  issuedPdf?: Buffer;
  original?: OfferFile;
  originalPdf?: Buffer;
  signed?: OfferFile;
  signedPdf?: Buffer;
  sentAt?: Date;
  acceptanceDueAt?: Date;
  acceptedAt?: string;
  acceptedBy?: string;
  acceptanceSha256?: string;
  createdAt: Date;
  updatedAt: Date;
}

const event = new Schema<OfferEvent>({
  action: { type: String, required: true },
  actor: { type: String, required: true },
  at: { type: Date, required: true },
  key: { type: String, enum: checklistKeys },
  note: String,
}, { _id: false });

const fileFields = {
  sha256: { type: String, required: true },
  bytes: { type: Number, required: true },
  at: { type: Date, required: true },
  by: { type: String, required: true },
};
const file = new Schema<OfferFile>(fileFields, { _id: false });
const issuedFile = new Schema<IssuedOfferFile>({
  ...fileFields,
  templateVersion: { type: Number, required: true },
}, { _id: false });
const checklistItem = new Schema<ChecklistItem>({
  done: { type: Boolean, required: true },
  note: String,
  actor: String,
  at: Date,
}, { _id: false });
const checklist = new Schema<OfferData["checklist"]>(
  Object.fromEntries(checklistKeys.map((key) => [key, checklistItem])),
  { _id: false, minimize: false },
);

const offer = new Schema<OfferData>({
  reference: { type: String, required: true, unique: true },
  employeeId: { type: String, required: true },
  employeeName: { type: String, required: true },
  workEmail: { type: String, required: true },
  terms: { type: Schema.Types.Mixed, required: true },
  notes: { type: String, default: "" },
  status: { type: String, enum: offerStatuses, default: "draft" },
  revision: { type: Number, default: 0 },
  history: { type: [event], default: [] },
  checklist: { type: checklist, default: () => ({}) },
  issued: issuedFile,
  issuedPdf: { type: Buffer, select: false },
  original: file,
  originalPdf: { type: Buffer, select: false },
  signed: file,
  signedPdf: { type: Buffer, select: false },
  sentAt: Date,
  acceptanceDueAt: Date,
  acceptedAt: String,
  acceptedBy: String,
  acceptanceSha256: String,
}, { timestamps: true, versionKey: false });
offer.index({ createdAt: -1, _id: -1 });
offer.index({ employeeId: 1, createdAt: -1, _id: -1 });
offer.index({ status: 1, createdAt: -1, _id: -1 });

export const TeamOffer = (mongoose.models.TeamOffer as Model<OfferData> | undefined) ||
  model<OfferData>("TeamOffer", offer);
export type TeamOfferDocument = HydratedDocument<OfferData>;

const counter = new Schema({
  _id: { type: String, required: true },
  sequence: { type: Number, required: true },
}, { versionKey: false });
type CounterData = InferSchemaType<typeof counter>;
export const TeamOfferCounter = (mongoose.models.TeamOfferCounter as Model<CounterData> | undefined) ||
  model<CounterData>("TeamOfferCounter", counter);
