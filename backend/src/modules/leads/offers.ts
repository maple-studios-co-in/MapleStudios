import crypto from "node:crypto";
import { Router } from "express";
import mongoose, { Schema, model, type FilterQuery, type Model } from "mongoose";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { assertPermission, requireAnyPermission, requirePermission, scopeFilter } from "../access/policy.js";
import { Lead, type ILead } from "./lead.model.js";
import { Segment } from "./segment.model.js";

/**
 * What Maple can offer a lead. On a lead each one is an ordinary tag holding the offer's name, so filters, segments, import
 * and export need nothing new. This list only says which tags are offers, and in what order to show them.
 */
interface Offer { _id: string; name: string; group: "product" | "ai" | "service"; active: boolean; position: number }
const OfferSchema = new Schema<Offer>({ _id: String, name: { type: String, required: true }, group: { type: String, enum: ["product", "ai", "service"], required: true }, active: { type: Boolean, default: true }, position: { type: Number, default: 0 } }, { timestamps: true, collection: "lead_offers" });
export const LeadOffer = (mongoose.models.LeadOffer as Model<Offer> | undefined) ?? model<Offer>("LeadOffer", OfferSchema);

const START: [Offer["group"], string[]][] = [
  ["product", ["Keeri", "Shoku", "Dundies", "Content Engine"]],
  ["ai", ["Voice agent", "Marketing agents", "AI automation", "Dubbing and translation", "Fabrication intelligence", "Custom system"]],
  ["service", ["Website", "Online store", "Branding", "Marketing", "AI ads", "Video and content"]],
];
/** The first reader fills the list. Fixed ids let two first readers at once agree rather than fill it twice. */
async function list() {
  if (!await LeadOffer.exists({})) {
    const rows = START.flatMap(([group, names]) => names.map((name) => ({ group, name }))).map((o, position) => ({ ...o, _id: o.name.toLowerCase().replace(/ /g, "-"), active: true, position }));
    await LeadOffer.insertMany(rows, { ordered: false }).catch((err: { code?: number }) => { if (err.code !== 11000) throw err; });
  }
  return LeadOffer.find().sort({ position: 1, _id: 1 });
}
const wire = (o: Offer) => ({ id: o._id, name: o.name, group: o.group, active: o.active });
const same = (name: string) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");

// Import splits tags on these, so a name that held one would come back as two.
const name = z.string().trim().min(2).max(40).regex(/^[^,;|]+$/, "Leave out commas, semicolons and bars.").transform((v) => v.replace(/\s+/g, " "));
const group = z.enum(["product", "ai", "service"]);
async function free(wanted: string, except?: string) {
  const taken = (await list()).find((o) => o._id !== except && same(wanted).test(o.name));
  if (taken) throw AppError.conflict(taken.active ? `${taken.name} is already on the list.` : `${taken.name} was removed earlier. Bring it back instead.`);
}

export const offerRoutes = Router();
offerRoutes.get("/leads/offers", requireAnyPermission("leads", "read"), async (req, res) => {
  const scope = await scopeFilter(req, "leads", "read", { owner: "ownerId" }) as FilterQuery<ILead>;
  const [offers, used] = await Promise.all([list(), Lead.aggregate<{ _id: string; n: number }>([{ $match: scope }, { $unwind: "$tags" }, { $group: { _id: { $toLower: "$tags" }, n: { $sum: 1 } } }])]);
  const counts = new Map(used.map((u) => [u._id, u.n]));
  res.json({ items: offers.map((o) => ({ ...wire(o), leads: counts.get(o.name.toLowerCase()) ?? 0 })) });
});
// Changing the list changes it for everyone, so it takes the same right as deciding who works which lead.
offerRoutes.post("/leads/offers", requirePermission("leads", "assign"), async (req, res) => {
  const input = z.object({ name, group }).strict().parse(req.body);
  await free(input.name);
  const last = (await list()).reduce((n, o) => Math.max(n, o.position), 0);
  res.status(201).json({ item: wire(await LeadOffer.create({ ...input, _id: crypto.randomUUID(), active: true, position: last + 1 })) });
});
offerRoutes.patch("/leads/offers/:offerId", requirePermission("leads", "assign"), async (req, res) => {
  const input = z.object({ name: name.optional(), group: group.optional(), active: z.boolean().optional() }).strict().parse(req.body);
  await list();
  const offer = await LeadOffer.findById(String(req.params.offerId));
  if (!offer) throw AppError.notFound();
  const before = offer.name;
  if (input.name && input.name !== before) {
    await assertPermission(req, "leads", "update");
    await free(input.name, offer._id);
  }
  offer.set(input);
  await offer.save();
  if (offer.name !== before) {
    // Leads and saved segments follow the new name. Added first and taken away second, so a stop halfway loses nothing.
    const old = { $regex: same(before), $ne: offer.name };
    for (const [items, path] of [[Lead, "tags"], [Segment, "filter.tags"]] as [Model<unknown>, string][]) {
      await items.updateMany({ [path]: { $elemMatch: old } }, { $addToSet: { [path]: offer.name } }, { timestamps: false });
      await items.updateMany({ [path]: { $elemMatch: old } }, { $pull: { [path]: old } }, { timestamps: false });
    }
  }
  res.json({ item: wire(offer) });
});
