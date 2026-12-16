import mongoose, {
  Schema,
  model,
  type HydratedDocument,
  type Model,
} from "mongoose";
import bcrypt from "bcryptjs";

export type AdminRole = "owner" | "admin" | "member";

export interface IAdmin {
  email: string;
  name: string;
  passwordHash: string;
  role: AdminRole;
  /** Bumped to invalidate every issued refresh token for this account. */
  tokenVersion: number;
  accessVersion?: number;
  accessRoles?: {roleId:string;projectIds:string[] | null}[];
  active: boolean;
  setupPending?: boolean;
  setupTokenHash?: string;
  setupExpiresAt?: Date;
  setupIssuedBy?: string;
  setupCompletedAt?: Date;
  /** Self-service recovery is independent of a private link issued by an owner. */
  recoveryTokenHash?: string;
  recoveryExpiresAt?: Date;
  recoveryEmail?: string;
  /** A reset link an owner made for this account: its digest, when it stops working, and who made it. */
  resetTokenHash?: string;
  resetExpiresAt?: Date;
  resetIssuedBy?: string;
  resetIssuedById?: string;
  passwordResetAt?: Date;
  lastLoginAt?: Date;
  /** False when this person has turned off emails about their own work. */
  notificationEmail?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Never includes passwordHash. */
export function adminWire(a: IAdmin & { _id: unknown }) {
  return {
    id: String(a._id),
    email: a.email,
    name: a.name,
    role: a.role,
    active: a.active !== false,
    setupPending: a.setupPending === true,
    lastLoginAt: a.lastLoginAt ? new Date(a.lastLoginAt).toISOString() : null,
  };
}

const AdminSchema = new Schema<IAdmin>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ["owner", "admin", "member"],
      default: "member",
    },
    active: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 },
    accessVersion: { type: Number, default: 0 },
    accessRoles: {type: [{roleId:String,projectIds:{type:[String],default:null}}],default:[]},
    setupPending: { type: Boolean, default: false },
    setupTokenHash: { type: String, select: false, index: true },
    setupExpiresAt: Date,
    setupIssuedBy: String,
    setupCompletedAt: Date,
    // Not indexed: there are few accounts, and a link is looked up only when someone uses one.
    recoveryTokenHash: { type: String, select: false },
    recoveryExpiresAt: { type: Date, select: false },
    recoveryEmail: { type: String, select: false },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: Date,
    resetIssuedBy: String,
    resetIssuedById: String,
    passwordResetAt: Date,
    lastLoginAt: { type: Date },
    notificationEmail: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret) =>
        adminWire(ret as unknown as IAdmin & { _id: unknown }),
    },
  },
);

export type AdminDoc = HydratedDocument<IAdmin>;
// Reuse an already-compiled model. Vitest keeps one process across test
// files, so this module can be evaluated twice; a bare model() call would
// then throw OverwriteModelError.
export const AdminUser: Model<IAdmin> =
  (mongoose.models.AdminUser as Model<IAdmin> | undefined) ??
  model<IAdmin>("AdminUser", AdminSchema);

export const hashPassword = (plain: string) => bcrypt.hash(plain, 12);
export const verifyPassword = (plain: string, hash: string) =>
  bcrypt.compare(plain, hash);
