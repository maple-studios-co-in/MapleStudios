import mongoose, {
  Schema,
  model,
  type InferSchemaType,
  type Model,
} from "mongoose";
export const businessOptions = {
  timestamps: true as const,
  toJSON: {
    versionKey: false,
    transform: (_doc: unknown, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      return ret;
    },
  },
};
const clientSchema = new Schema(
  {
    name: { type: String, required: true },
    contacts: {
      type: [
        new Schema(
          {
            name: String,
            role: String,
            email: String,
            phone: String,
            primary: Boolean,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    checklist: {
      type: [new Schema({ key: String, done: Boolean }, { _id: false })],
      default: [],
    },
    contactName: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    billingAddress: { type: String, default: "" },
    gstin: { type: String, default: "" },
    notes: { type: String, default: "" },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    deleted: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
    updatedBy: String,
  },
  businessOptions,
);
clientSchema.index({ name: 1, _id: 1 });
const projectSchema = new Schema(
  {
    kind: { type: String, enum: ["client", "internal"], default: "client" },
    clientId: { type: String, index: true },
    memberships: {
      type: [
        new Schema(
          {
            userId: { type: String, required: true },
            role: {
              type: String,
              enum: ["lead", "contributor", "viewer"],
              required: true,
            },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    repositories: {
      type: [
        new Schema(
          {
            id: String,
            name: String,
            url: String,
            provider: String,
            owner: String,
            defaultBranch: String,
            notes: String,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    environments: {
      type: [
        new Schema(
          {
            id: String,
            name: String,
            type: String,
            url: String,
            provider: String,
            service: String,
            notes: String,
            accountableId: String,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    title: { type: String, required: true },
    scope: { type: String, default: "" },
    scopeHistory: {
      type: [
        new Schema(
          {
            revision: { type: Number, required: true },
            actor: String,
            at: Date,
            previous: String,
            current: String,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    startDate: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    status: {
      type: String,
      enum: ["draft", "planned", "active", "on-hold", "completed", "archived"],
      default: "planned",
    },
    assigneeIds: { type: [String], default: [] },
    deleted: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
    updatedBy: String,
  },
  businessOptions,
);
projectSchema.index({ "memberships.userId": 1, dueDate: 1 });
projectSchema.index({ assigneeIds: 1, dueDate: 1 });
const eventSchema = new Schema(
  {
    action: { type: String, required: true },
    actor: { type: String, required: true },
    at: { type: Date, required: true },
    submissionVersion: Number,
    title: String,
    description: String,
    submissionReference: String,
    note: String,
    approverName: String,
    decisionDate: String,
    evidenceReference: String,
  },
  { _id: false },
);
const deliverableSchema = new Schema(
  {
    projectId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    assigneeId: { type: String, default: "" },
    dueDate: { type: String, required: true },
    status: {
      type: String,
      enum: [
        "planned",
        "in-progress",
        "in-review",
        "approved",
        "changes-requested",
      ],
      default: "planned",
    },
    submissionReference: { type: String, default: "" },
    note: { type: String, default: "" },
    submissionVersion: { type: Number, default: 0 },
    currentApproval: { type: eventSchema, default: null },
    history: { type: [eventSchema], default: [] },
    deleted: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
    updatedBy: String,
  },
  businessOptions,
);
export function registered<T>(name: string, schema: Schema<T>): Model<T> {
  return (
    (mongoose.models[name] as Model<T> | undefined) || model<T>(name, schema)
  );
}
export const Client = registered<InferSchemaType<typeof clientSchema>>(
  "BusinessClient",
  clientSchema,
);
export const Project = registered<InferSchemaType<typeof projectSchema>>(
  "BusinessProject",
  projectSchema,
);
const scopeArchiveSchema = new Schema({
  _id: { type: String, required: true },
  projectId: { type: String, required: true },
  revision: { type: Number, required: true },
  actor: String,
  at: Date,
  previous: String,
  current: String,
});
scopeArchiveSchema.index({ projectId: 1, revision: -1 });
export const ScopeArchive = registered<
  InferSchemaType<typeof scopeArchiveSchema>
>("BusinessScopeArchive", scopeArchiveSchema);
export const Deliverable = registered<
  InferSchemaType<typeof deliverableSchema>
>("BusinessDeliverable", deliverableSchema);
