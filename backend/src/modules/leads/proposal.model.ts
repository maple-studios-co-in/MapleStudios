import mongoose, { Schema, model, type HydratedDocument, type Model } from 'mongoose';

export interface ProposalText { title: string; scope: string; commercialTerms: string }
export interface ProposalVersion extends ProposalText {
  version: number;
  issuedFromRevision: number;
  recipient: { name: string; company: string; email: string; phone: string };
  source: { leadId: string; source: string; sourceUrl: string; enquiryRefs: string[] };
  issuedAt: string;
  issuedBy: string;
  contentHash: string;
}
export interface ProposalAcceptance {
  version: number;
  evidence: string;
  acceptedAt: string;
  recordedAt: string;
  recordedBy: string;
  requestKey: string;
}
export interface ISalesProposal {
  leadId: string;
  draft: ProposalText;
  status: 'draft' | 'issued' | 'accepted';
  revision: number;
  versions: ProposalVersion[];
  acceptance?: ProposalAcceptance | null;
  createdBy: string;
  updatedBy: string;
  createdAt?: Date;
  updatedAt?: Date;
}
const textFields = {
  title: { type: String, required: true, maxlength: 200 },
  scope: { type: String, default: '', maxlength: 2000 },
  commercialTerms: { type: String, default: '', maxlength: 1500 },
};
const versionSchema = new Schema({
  ...textFields, version: Number, issuedFromRevision: Number,
  recipient: { type: new Schema({ name: String, company: String, email: String, phone: String }, { _id: false }), required: true },
  source: { type: new Schema({ leadId: String, source: String, sourceUrl: String, enquiryRefs: [String] }, { _id: false }), required: true },
  issuedAt: String, issuedBy: String, contentHash: String,
}, { _id: false });
const schema = new Schema<ISalesProposal>({
  leadId: { type: String, required: true },
  draft: { type: new Schema(textFields, { _id: false }), required: true },
  status: { type: String, enum: ['draft','issued','accepted'], default: 'draft' },
  revision: { type: Number, default: 0 },
  versions: { type: [versionSchema], default: [] },
  acceptance: { type: new Schema({ version: Number, evidence: String, acceptedAt: String, recordedAt: String, recordedBy: String, requestKey: String }, { _id: false }), default: null },
  createdBy: { type: String, required: true }, updatedBy: { type: String, required: true },
}, { timestamps: true, collection: 'sales_proposals' });
schema.index({ leadId: 1, createdAt: -1, _id: -1 });
export type SalesProposalDoc = HydratedDocument<ISalesProposal>;
export const SalesProposal: Model<ISalesProposal> = (mongoose.models.SalesProposal as Model<ISalesProposal> | undefined) ?? model<ISalesProposal>('SalesProposal', schema);
