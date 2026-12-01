import { can, assertPermission, requirePermission, requireAnyPermission, scopeFilter } from "../access/policy.js";
import express, { Router, type Request, type Response } from "express";
import { AppError } from "../../lib/AppError.js";
import { authenticate } from "../../middleware/auth.js";
import { MAX_SIGNED_PDF_BYTES } from "./offers.pdf.js";
import {
  createOfferInput, editOfferInput, offerActionInput, offerChecklistInput, offerId,
  offerListInput, offerPdfInput, offerSearchInput, offerUploadInput,
} from "./offers.schema.js";
import {
  actOnOffer, createTeamOffer, downloadOffer, editOffer, editOfferChecklist, getOffer,
  listOffers, offerDto, uploadSignedOffer,
} from "./offers.service.js";

export const offersRoutes = Router();
offersRoutes.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
offersRoutes.use(authenticate);
offersRoutes.use((req, _res, next) => {
  if (req.admin?.legacy) return next(AppError.forbidden("Use an individual account for team offers."));
  next();
});


async function offerWire(req:Request,item:Awaited<ReturnType<typeof getOffer>>){return {...offerDto(item),capabilities:Object.fromEntries(await Promise.all(["read","update","delete","approve","issue","revoke","upload","download"].map(async action=>[action,await can(req,"offers",action,action==="read"||action==="download"?{employeeId:item.employeeId}:{})])))};}
async function readableOffer(req:Request){const item=await getOffer(offerId.parse(req.params.id));await assertPermission(req,"offers","read",{employeeId:item.employeeId});if(!await can(req,"offers","read")&&!['approved','sent','accepted'].includes(item.status))throw AppError.notFound();return item;}
async function offerScope(req:Request){return {$and:[await scopeFilter(req,"offers","read",{employee:"employeeId"}),await can(req,"offers","read")?{}:{status:{$in:['approved','sent','accepted']}}]};}
const actor = (req: Request) => req.admin!.email;
offersRoutes.get("/", requireAnyPermission("offers","read"), async (req, res) => {
  res.json(await listOffers(offerListInput.parse(req.query),await offerScope(req)));
});
offersRoutes.post("/search", requireAnyPermission("offers","read"), async (req, res) => {
  if (Object.keys(req.query).length) throw AppError.badRequest("Send search filters in the JSON body.");
  if (!req.is("application/json"))
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Use the application/json content type.");
  res.json(await listOffers(offerSearchInput.parse(req.body),await offerScope(req)));
});
offersRoutes.post("/", requirePermission("offers","create"), async (req, res) => {
  const item = await createTeamOffer(createOfferInput.parse(req.body), actor(req));
  res.status(201).json({ item: await offerWire(req,item) });
});
offersRoutes.get("/:id", async (req, res) => {
  res.json({ item: await offerWire(req,await readableOffer(req)) });
});
offersRoutes.patch("/:id", requirePermission("offers","update"), async (req, res) => {
  const item = await editOffer(offerId.parse(req.params.id), editOfferInput.parse(req.body), actor(req));
  res.json({ item: await offerWire(req,item) });
});
offersRoutes.post("/:id/actions", async (req, res) => {
  const input=offerActionInput.parse(req.body);
  await assertPermission(req,"offers",input.action==="approve"||input.action==="accept"?"approve":input.action==="send"?"issue":"revoke");
  const item = await actOnOffer(offerId.parse(req.params.id), input, actor(req));
  res.json({ item: await offerWire(req,item) });
});
offersRoutes.patch("/:id/checklist", requirePermission("offers","update"), async (req, res) => {
  const item = await editOfferChecklist(
    offerId.parse(req.params.id), offerChecklistInput.parse(req.body), actor(req),
  );
  res.json({ item: await offerWire(req,item) });
});

function sendPdf(res: Response, { filename, pdf }: { filename: string; pdf: Buffer }) {
  res.set({
    "Cache-Control": "no-store",
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Content-Length": String(pdf.length),
    "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
  }).end(pdf);
}
offersRoutes.get("/:id/pdf", async (req, res) => {
  const offer=await readableOffer(req);await assertPermission(req,"offers","download",{employeeId:offer.employeeId});
  const { source } = offerPdfInput.parse(req.query);
  const file=await downloadOffer(offerId.parse(req.params.id),source);await readableOffer(req);await assertPermission(req,"offers","download",{employeeId:offer.employeeId});sendPdf(res,file);
});
offersRoutes.get("/:id/signed", async (req, res) => {
  const offer=await readableOffer(req);await assertPermission(req,"offers","download",{employeeId:offer.employeeId});
  const file=await downloadOffer(offerId.parse(req.params.id),"signed");await readableOffer(req);await assertPermission(req,"offers","download",{employeeId:offer.employeeId});sendPdf(res,file);
});

const parsePdf = express.raw({ type: "application/pdf", inflate: false, limit: MAX_SIGNED_PDF_BYTES });
offersRoutes.put("/:id/signed", requirePermission("offers","read"), requirePermission("offers","upload"), (req, res, next) => {
  const type = req.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/pdf")
    return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Use the application/pdf content type."));
  parsePdf(req, res, (err?: { type?: string }) => {
    if (err?.type === "entity.too.large")
      return next(new AppError(413, "PAYLOAD_TOO_LARGE", "The signed PDF exceeds 2 MiB."));
    next(err);
  });
}, async (req, res) => {
  await assertPermission(req,"offers","read");await assertPermission(req,"offers","upload");
  const { revision } = offerUploadInput.parse(req.query);
  const item = await uploadSignedOffer(offerId.parse(req.params.id), revision, req.body, actor(req));
  res.json({ item: await offerWire(req,item) });
});

/** Draft-only withdrawal preserves the original terms and audit evidence. */
offersRoutes.delete('/:id',requirePermission('offers','delete'),async(req,res)=>{
 const {TeamOffer}=await import('./offers.model.js');
 const {AccessAudit}=await import('../access/model.js');
 const {z}=await import('zod');
 const rev=z.object({revision:z.number().int().nonnegative()}).strict().parse(req.body).revision;
 const existing=await getOffer(offerId.parse(req.params.id));
 if(existing.status!=='draft')throw AppError.conflict('Issued or signed offers cannot be deleted. Use their withdrawal workflow.');
 const audit=await AccessAudit.create({actor:req.admin!.id,operation:'offers.delete',target:String(existing._id),before:{status:'draft',revision:rev},after:{status:'withdrawn'},status:'pending'});
 await assertPermission(req,'offers','delete');
 const saved=await TeamOffer.findOneAndUpdate({_id:existing._id,status:'draft',revision:rev},{$set:{status:'withdrawn'},$inc:{revision:1},$push:{history:{action:'withdrawn',actor:actor(req),at:new Date(),note:'Draft withdrawn instead of erasing evidence.'}}},{new:true});
 if(!saved){await AccessAudit.updateOne({_id:audit._id},{$set:{status:'failed',error:'Revision conflict'}});throw AppError.conflict('Offer changed.');}
 await AccessAudit.updateOne({_id:audit._id},{$set:{status:'applied'}});res.json({item:offerDto(saved)});
});
