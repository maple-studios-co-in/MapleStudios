import { createHash, randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { getMailProvider, type MailProvider } from "../../lib/mail/provider.js";
import { logger } from "../../lib/logger.js";
import { recoveryLimiter } from "../../middleware/rateLimit.js";
import { AdminUser } from "./admin.model.js";
import { AccessAudit } from "../access/model.js";

const duration = 15 * 60_000;
const input = z
  .object({ email: z.string().trim().max(254).email().toLowerCase() })
  .strict();
export const withdrawRecovery = {
  recoveryTokenHash: 1,
  recoveryEmail: 1,
  recoveryExpiresAt: 1,
} as const;

export async function deliverRecovery(
  email: string,
  provider: MailProvider,
  sender: string,
) {
  const token = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(token).digest("hex");
  const now = new Date();
  // Across workers and IPs, at most one email per account while the link is valid.
  // A second request cannot invalidate a link already in the recipient's inbox.
  const user = await AdminUser.findOneAndUpdate(
    {
      email,
      active: { $ne: false },
      setupPending: { $ne: true },
      $or: [
        { recoveryExpiresAt: { $exists: false } },
        { recoveryExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        recoveryTokenHash: hash,
        recoveryEmail: email,
        recoveryExpiresAt: new Date(now.getTime() + duration),
      },
    },
  ).select("_id email");
  if (!user) return;
  const url = new URL("/account/reset", env.PUBLIC_BASE_URL);
  url.hash = token;
  const notice =
    "This link works once and expires in 15 minutes. If you didn’t request it, ignore this email. Your password will stay the same.";
  try {
    await provider.send({
      to: user.email,
      from: { name: "Maple Studios", email: sender },
      subject: "Reset your Maple Studios password",
      text:
        "Choose a new password for your Maple Studios account.\n\n" +
        url.href +
        "\n\n" +
        notice,
      html: `<h1>Reset your Maple Studios password</h1><p><a href="${url.href}">Choose a new password</a></p><p>${notice}</p>`,
    });
  } catch {
    // Provider errors can echo message contents. Do not log them. Back off before allowing a retry.
    await AdminUser.updateOne(
      { _id: user._id, recoveryTokenHash: hash },
      {
        $unset: { recoveryTokenHash: 1, recoveryEmail: 1 },
        $set: { recoveryExpiresAt: new Date(Date.now() + 60_000) },
      },
    );
    logger.warn("Password recovery email delivery failed");
    return;
  }
  await AccessAudit.create({
    actor: "system",
    operation: "account.recovery-email",
    target: user.id,
    status: "applied",
  });
}

const request: RequestHandler = (req, res) => {
  const { email } = input.parse(req.body);
  const provider = getMailProvider();
  const sender = env.MAIL_FROM_EMAIL;
  if (
    !sender ||
    provider.name === "dry-run" ||
    (env.isProd && new URL(env.PUBLIC_BASE_URL).protocol !== "https:")
  ) {
    res
      .status(503)
      .json({
        error:
          "Email recovery is unavailable. Ask another Maple Studios owner for a private reset link.",
      });
    return;
  }
  // No account-dependent work on the response path, including mail delivery.
  res.status(202).json({ ok: true });
  void deliverRecovery(email, provider, sender).catch(() =>
    logger.error("Password recovery request could not be processed"),
  );
};

export const requestRecovery: RequestHandler[] = [
  (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  },
  recoveryLimiter,
  request,
];
