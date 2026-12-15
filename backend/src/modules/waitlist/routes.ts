import { createHash } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import consent from "./consent.json" with { type: "json" };

interface Signup {
  _id: string;
  email: string;
  makes?: string;
  joinedAt: Date;
  consent: string;
}

const entries = () => mongoose.connection.collection<Signup>("maple_waitlist");
const signup = z.object({
  email: z.string().trim().max(254).email().toLowerCase(),
  makes: z.string().trim().max(160).optional(),
  website: z.string().optional(),
}).strict();

const limit = rateLimit({
  windowMs: 10 * 60_000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Please try again later." },
});

export const waitlistRoutes = Router();

waitlistRoutes.post("/", limit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!req.is("application/json")) return res.sendStatus(415);
  // The app's JSON parser preserves the decoded bytes, including whitespace.
  const bytes = (req as typeof req & { rawBody?: Buffer }).rawBody?.length ?? 0;
  if (bytes > 2048) return res.sendStatus(413);
  const accepted = () => res.status(202).json({ ok: true });
  if (req.body?.website) return accepted();
  const parsed = signup.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check your email and optional answer." });

  const { email, makes } = parsed.data;
  // _id is unique even with production autoIndex off. Keep the first consent
  // and timestamp intact on retries, including simultaneous submissions.
  const _id = createHash("sha256").update(email).digest("hex");
  try {
    await entries().updateOne(
      { _id },
      { $setOnInsert: { email, ...(makes && { makes }), joinedAt: new Date(), consent: consent.wording } },
      { upsert: true },
    );
  } catch (error) {
    // Never pass a driver error containing the submitted record to the logger.
    if (!(error instanceof mongoose.mongo.MongoServerError && error.code === 11000))
      return res.status(503).json({ error: "Please try again later." });
  }
  return accepted();
});

// The central route gate requires a current individual owner session.
waitlistRoutes.get("/", async (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const signups = await entries().find({}, { projection: { _id: 0 } }).sort({ joinedAt: -1 }).toArray();
    return res.json({ signups });
  } catch {
    return res.sendStatus(503);
  }
});
