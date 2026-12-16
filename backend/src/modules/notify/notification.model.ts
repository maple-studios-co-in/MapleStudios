import mongoose, { Schema, model, type HydratedDocument, type Model } from "mongoose";

export const NOTICE_KINDS = ["assigned", "review", "returned", "approved", "comment", "blocked", "application"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
/** What someone must still be able to open for the notice to be shown to them. */
export type NoticeArea = "tasks" | "content" | "applications";

export interface INotification {
  userId: string;
  kind: NoticeKind;
  area: NoticeArea;
  projectId: string;
  /** The thing it is about, such as task:<id>. Unread notices of one kind about one thing are kept as a single line. */
  about: string;
  title: string;
  body: string;
  href: string;
  actorId: string;
  actorName: string;
  count: number;
  at: Date;
  readAt: Date | null;
  /** none: not to be emailed. A queued one is dropped if it is read first. */
  email: "none" | "queued" | "sending" | "sent" | "failed";
}
const schema = new Schema<INotification>({
  userId: { type: String, required: true },
  kind: { type: String, enum: NOTICE_KINDS, required: true },
  area: { type: String, required: true },
  projectId: { type: String, default: "" },
  about: { type: String, required: true },
  title: { type: String, required: true, maxlength: 300 },
  body: { type: String, default: "", maxlength: 400 },
  href: { type: String, required: true },
  actorId: { type: String, default: "" },
  actorName: { type: String, default: "" },
  count: { type: Number, default: 1 },
  at: { type: Date, required: true },
  readAt: { type: Date, default: null },
  email: { type: String, default: "none" },
});
schema.index({ userId: 1, at: -1 });
schema.index({ about: 1, readAt: 1 });
schema.index({ email: 1, at: 1 });
export type NotificationDoc = HydratedDocument<INotification>;
export const Notification: Model<INotification> =
  (mongoose.models.StaffNotification as Model<INotification> | undefined) ?? model<INotification>("StaffNotification", schema);
