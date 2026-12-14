import { permissionsSummary } from "../access/policy.js";
import { forgetVideoConnection } from "../content/video-connection.js";
import { withAccessMutation } from "../access/mutations.js";
import {employeeSetupRoutes} from "./employee-setup.js";
import {passwordResetRoutes,withdrawReset,withdrawResetsMadeBy} from "./password-reset.js";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { Router } from "express";
import { validate, body } from "../../middleware/validate.js";
import { loginLimiter } from "../../middleware/rateLimit.js";
import {
  authenticate,
  requireAdmin,
  requireRole,
} from "../../middleware/auth.js";
import {
  AdminUser,
  adminWire,
  hashPassword,
  verifyPassword,
} from "./admin.model.js";
import {
  createAdminSchema,
  loginSchema,
  refreshSchema,
} from "./auth.schema.js";
import * as auth from "./auth.service.js";

export const authRoutes = Router();
authRoutes.use(employeeSetupRoutes);
authRoutes.use(passwordResetRoutes);

authRoutes.post(
  "/login",
  loginLimiter,
  validate({ body: loginSchema }),
  async (req, res) => {
    const { email, password } = body(req, loginSchema);
    res.json(await auth.login(email, password));
  },
);

authRoutes.post(
  "/refresh",
  validate({ body: refreshSchema }),
  async (req, res) => {
    const { refreshToken } = body(req, refreshSchema);
    res.json(await auth.refresh(refreshToken));
  },
);

authRoutes.get("/me", authenticate, async (req, res) => {
  if (req.admin?.legacy) {
    res.json({
      admin: { id: "legacy", name: "Legacy key", email: null, role: "owner" },
    });
    return;
  }
  const admin = await AdminUser.findById(req.admin?.id).exec();
  res.json({ admin: admin ? {...adminWire(admin), permissions:await permissionsSummary(req)} : null });
});

/** Owner-only: add another admin. */
authRoutes.post(
  "/admins",
  requireAdmin,
  requireRole("owner"),
  validate({ body: createAdminSchema }),
  async (req, res) => {
    const input=body(req,createAdminSchema);
    const created=await withAccessMutation(req,"account.create",input.email,async record=>{await record(null,{name:input.name,email:input.email,role:input.role});return auth.createAdmin(input);});
    res.status(201).json({ admin: adminWire(created) });
  },
);

authRoutes.get(
  "/admins",
  authenticate,
  requireRole("owner"),
  async (_req, res) => {
    res.json({
      items: (await AdminUser.find().sort({ name: 1 })).map(adminWire),
    });
  },
);
const updateAccount = z
  .object({
    active: z.boolean().optional(),
    role: z.enum(["owner", "admin", "member"]).optional(),
  })
  .strict();
authRoutes.patch(
  "/admins/:id",
  authenticate,
  requireRole("owner"),
  validate({ body: updateAccount }),
  async (req, res) => {
    const id = String(req.params.id);
    if (!/^[a-f0-9]{24}$/i.test(id))
      throw AppError.badRequest("Invalid account id.");
    if (id === req.admin?.id)
      throw AppError.conflict("Ask another owner to change your access.");
    const admin = await withAccessMutation(req, "account.update", id, async record => {
    const previous = await AdminUser.findById(id);
    if (!previous) throw AppError.notFound();
    const input = body(req, updateAccount);
    if (previous.role === "owner" && previous.active !== false && (input.active === false || (input.role && input.role !== "owner")) && await AdminUser.countDocuments({role:"owner",active:{$ne:false},setupPending:{$ne:true}}) <= 1)
      throw AppError.conflict("The final active Owner cannot be removed.");
    await record({role:previous.role,active:previous.active},input);
    if (previous.setupPending && (input.active === true || input.role))
      throw AppError.conflict("This employee must complete password setup before access can be changed.");
    const admin = await AdminUser.findOneAndUpdate(
      { _id: id, tokenVersion: previous.tokenVersion },
      { $set: input, $inc: { tokenVersion: 1 },
        // A change to someone's access also takes away a reset link that was waiting for them.
        $unset: { ...withdrawReset, ...(previous.setupPending ? { setupTokenHash: 1, setupExpiresAt: 1 } : {}) } },
      { new: true, runValidators: true },
    );
    if (!admin) throw AppError.conflict("Account changed. Reload and try again.");
    // Links this account made for other people go with the change: an owner who is disabled or no longer an owner
    // must not leave a way back in.
    await withdrawResetsMadeBy(id);
    // A deactivated person's own video key can never be used again, so it is removed. If the content store cannot be
    // written just now, the clip worker's sweep removes it.
    if (admin.active === false) await forgetVideoConnection(id).catch(() => {});
    return admin;
    });
    res.json({ admin: adminWire(admin) });
  },
);
authRoutes.post("/logout", authenticate, async (req, res) => {
  if (req.admin?.id !== "legacy")
    await AdminUser.updateOne(
      { _id: req.admin?.id },
      { $inc: { tokenVersion: 1 } },
    );
  res.json({ ok: true });
});
const changePassword = z.object({
  currentPassword: z.string().min(1),
  password: z.string().min(12).max(200),
});
authRoutes.post(
  "/password",
  authenticate,
  validate({ body: changePassword }),
  async (req, res) => {
    if (req.admin?.legacy)
      throw AppError.forbidden("Use an individual account.");
    const input = body(req, changePassword);
    const admin = await AdminUser.findById(req.admin?.id).select(
      "+passwordHash",
    );
    if (
      !admin ||
      !(await verifyPassword(input.currentPassword, admin.passwordHash))
    )
      throw AppError.unauthorized("Current password is incorrect.");
    admin.passwordHash = await hashPassword(input.password);
    admin.tokenVersion += 1;
    // They know their password after all, so a reset link waiting for them is withdrawn.
    admin.set({ resetTokenHash: undefined, resetExpiresAt: undefined, resetIssuedBy: undefined, resetIssuedById: undefined });
    await admin.save();
    // Links they made as an owner go too: a password is often changed because someone else may have known it.
    await withdrawResetsMadeBy(String(admin._id));
    res.json({ ok: true });
  },
);
