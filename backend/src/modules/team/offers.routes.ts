import express, { Router, type Request, type Response } from "express";
import { AppError } from "../../lib/AppError.js";
import { authenticate, requireRole } from "../../middleware/auth.js";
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
offersRoutes.use(requireRole("owner", "admin"));

const actor = (req: Request) => req.admin!.email;
offersRoutes.get("/", async (req, res) => {
  res.json(await listOffers(offerListInput.parse(req.query)));
});
offersRoutes.post("/search", async (req, res) => {
  if (Object.keys(req.query).length) throw AppError.badRequest("Send search filters in the JSON body.");
  if (!req.is("application/json"))
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Use the application/json content type.");
  res.json(await listOffers(offerSearchInput.parse(req.body)));
});
offersRoutes.post("/", async (req, res) => {
  const item = await createTeamOffer(createOfferInput.parse(req.body), actor(req));
  res.status(201).json({ item: offerDto(item) });
});
offersRoutes.get("/:id", async (req, res) => {
  res.json({ item: offerDto(await getOffer(offerId.parse(req.params.id))) });
});
offersRoutes.patch("/:id", async (req, res) => {
  const item = await editOffer(offerId.parse(req.params.id), editOfferInput.parse(req.body), actor(req));
  res.json({ item: offerDto(item) });
});
offersRoutes.post("/:id/actions", async (req, res) => {
  const item = await actOnOffer(offerId.parse(req.params.id), offerActionInput.parse(req.body), actor(req));
  res.json({ item: offerDto(item) });
});
offersRoutes.patch("/:id/checklist", async (req, res) => {
  const item = await editOfferChecklist(
    offerId.parse(req.params.id), offerChecklistInput.parse(req.body), actor(req),
  );
  res.json({ item: offerDto(item) });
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
  const { source } = offerPdfInput.parse(req.query);
  sendPdf(res, await downloadOffer(offerId.parse(req.params.id), source));
});
offersRoutes.get("/:id/signed", async (req, res) => {
  sendPdf(res, await downloadOffer(offerId.parse(req.params.id), "signed"));
});

const parsePdf = express.raw({ type: "application/pdf", inflate: false, limit: MAX_SIGNED_PDF_BYTES });
offersRoutes.put("/:id/signed", (req, res, next) => {
  const type = req.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/pdf")
    return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Use the application/pdf content type."));
  parsePdf(req, res, (err?: { type?: string }) => {
    if (err?.type === "entity.too.large")
      return next(new AppError(413, "PAYLOAD_TOO_LARGE", "The signed PDF exceeds 2 MiB."));
    next(err);
  });
}, async (req, res) => {
  const { revision } = offerUploadInput.parse(req.query);
  const item = await uploadSignedOffer(offerId.parse(req.params.id), revision, req.body, actor(req));
  res.json({ item: offerDto(item) });
});
