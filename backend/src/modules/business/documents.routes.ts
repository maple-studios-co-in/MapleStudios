import type { Request } from "express";
import { can, assertPermission, requirePermission, requireAnyPermission, scopeFilter } from "../access/policy.js";
import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import { AppError } from "../../lib/AppError.js";
import {
  noLegacy,
} from "./business.access.js";
import { id, revision, listQuery, literalSearch } from "./business.schema.js";
import {
  companyInput,
  templateInput,
  draftInput,
  draftEdit,
} from "./documents.schema.js";
import {
  BusinessCompany,
  BusinessTemplate,
  BusinessDraft,
} from "./documents.model.js";
import {
  companyProfile,
  generateDraft,
  unresolved,
  type DraftSnapshot,
} from "./documents.service.js";
import { calculateInvoice } from "./invoice.js";
import { renderDocx, renderHtml, type ExportDraft } from "./document-export.js";
async function draftWire(req:Request,item:InstanceType<typeof BusinessDraft>){const value=item.toJSON();delete (value as Partial<typeof value>).versions;return {...value,capabilities:Object.fromEntries(await Promise.all(["update","generate","export","delete","archive","restore"].map(async action=>[action,await can(req,"documents",action,{projectId:item.projectId})])))};}
export const documentRoutes = Router();
documentRoutes.use(authenticate, noLegacy);
documentRoutes.get("/company", requirePermission("company","read"), async (_req, res) => {
  const c = await companyProfile();
  res.json({ item: { ...c.profile, revision: c.revision } });
});
documentRoutes.patch("/company", requirePermission("company","update"), async (req, res) => {
  const { revision: rev, ...patch } = companyInput
    .partial()
    .extend({ revision })
    .strict()
    .parse(req.body);
  const current = await companyProfile();
  if (current.revision !== rev)
    throw AppError.conflict("Company details changed. Refresh before saving.");
  const profile = companyInput.parse({ ...current.profile, ...patch });
  const item = await BusinessCompany.findOneAndUpdate(
    { _id: "company", revision: rev },
    { $set: { profile, updatedBy: req.admin!.email }, $inc: { revision: 1 } },
    { new: true, upsert: rev === 0, setDefaultsOnInsert: true },
  );
  if (!item) throw AppError.conflict("Company details changed.");
  res.json({ item: { ...profile, revision: item.revision } });
});
documentRoutes.get("/templates", requirePermission("documentTemplates","read"), async (_req, res) =>
  res.json({
    items: await BusinessTemplate.find({deleted:{$ne:true}})
      .select("-versions")
      .sort({ name: 1, _id: 1 }),
  }),
);
documentRoutes.put("/templates", async (req, res) => {
  const {
    id: templateId,
    revision: rev,
    ...input
  } = templateInput.parse(req.body);
  await assertPermission(req,"documentTemplates",templateId?"update":"create");
  if(input.status === "published")await assertPermission(req,"documentTemplates","publish");
  if (!templateId) {
    if (rev !== 0)
      throw AppError.badRequest("A new template starts at revision zero.");
    return res.status(201).json({
      item: await BusinessTemplate.create({
        ...input,
        updatedBy: req.admin!.email,
      }),
    });
  }
  const current = await BusinessTemplate.findById(templateId);
  if (!current || current.deleted) throw AppError.notFound();
  if(current.archived)throw AppError.conflict("Restore this template before editing.");
  if(current.status==="published")await assertPermission(req,"documentTemplates","publish");
  if (current.versions.length >= 100)
    throw AppError.conflict(
      "Create a new template to continue; previous versions are retained.",
    );
  const previous = {
    revision: current.revision,
    name: current.name,
    kind: current.kind,
    subject: current.subject,
    body: current.body,
    status: current.status,
    updatedBy: current.updatedBy,
    updatedAt: current.updatedAt,
  };
  const item = await BusinessTemplate.findOneAndUpdate(
    { _id: templateId, revision: rev },
    {
      $set: { ...input, updatedBy: req.admin!.email },
      $inc: { revision: 1 },
      $push: { versions: previous },
    },
    { new: true },
  ).select("-versions");
  if (!item)
    throw AppError.conflict("Template changed. Refresh before saving.");
  res.json({ item });
});
documentRoutes.get("/drafts", requireAnyPermission("documents","read"), requirePermission("commercial","read"), async (req, res) => {
  const { q, page, limit } = listQuery.parse(req.query);
  const projectId = req.query.projectId
    ? id.parse(req.query.projectId)
    : undefined;
  const filter = {
    deleted:{$ne:true},
    ...await scopeFilter(req,"documents","read",{project:"projectId"}),
    ...(projectId ? { projectId } : {}),
    ...(q ? { title: literalSearch(q) } : {}),
  };
  const [items, total] = await Promise.all([
    BusinessDraft.find(filter)
      .select("-versions")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    BusinessDraft.countDocuments(filter),
  ]);
  res.json({
    items:await Promise.all(items.map(item=>draftWire(req,item))),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
});
documentRoutes.post("/drafts", async (req, res) => {
  const input=draftInput.parse(req.body);
  await assertPermission(req,"documents","create",{projectId:input.projectId});
  await assertPermission(req,"documents","generate",{projectId:input.projectId});
  const generated=await generateDraft(req,input);
  await assertPermission(req,"documents","create",{projectId:input.projectId});
  await assertPermission(req,"documents","generate",{projectId:input.projectId});
  const item = await BusinessDraft.create(generated);
  res.status(201).json({ item:await draftWire(req,item) });
});
async function findDraft(req:Request, value: unknown, action="read") {
  const item = await BusinessDraft.findOne({_id:id.parse(value),deleted:{$ne:true}});
  if (!item) throw AppError.notFound("Draft not found.");
  await assertPermission(req,"documents","read",{projectId:item.projectId});
  await assertPermission(req,"commercial","read");
  if(action!=="read" && item.archived)throw AppError.conflict("Restore this document before changing it.");
  if(action!=="read")await assertPermission(req,"documents",action,{projectId:item.projectId});
  return item;
}
documentRoutes.get("/drafts/:id", async (req, res) => {
  const item = await findDraft(req, req.params.id);
  const output = item.toJSON();
  delete (output as Partial<typeof output>).versions;
  res.json({ item: await draftWire(req,item) });
});
documentRoutes.patch("/drafts/:id", async (req, res) => {
  const current = await findDraft(req, req.params.id,"update");
  const { revision: rev, invoice, ...input } = draftEdit.parse(req.body);
  if (Object.keys(input).length === 0 && !invoice)
    throw AppError.badRequest("Nothing to update.");
  if (invoice && current.kind !== "invoice")
    throw AppError.badRequest("Line items are only allowed on invoice drafts.");
  if (current.versions.length >= 100)
    throw AppError.conflict(
      "Create a new draft to continue; previous versions are retained.",
    );
  const snapshot = current.snapshot as DraftSnapshot;
  const updatedSnapshot = invoice
    ? {
        ...snapshot,
        reference: invoice.reference,
        invoice: calculateInvoice(invoice),
      }
    : snapshot;
  const previous = {
    revision: current.revision,
    title: current.title,
    subject: current.subject,
    body: current.body,
    snapshot,
    updatedBy: current.updatedBy,
    updatedAt: current.updatedAt,
  };
  await findDraft(req,current._id.toString(),"update");
  const item = await BusinessDraft.findOneAndUpdate(
    { _id: current._id, revision: rev },
    {
      $set: {
        ...input,
        snapshot: updatedSnapshot,
        missing: unresolved(
          input.body ?? current.body,
          input.subject ?? current.subject,
        ),
        updatedBy: req.admin!.email,
      },
      $inc: { revision: 1 },
      $push: { versions: previous },
    },
    { new: true },
  ).select("-versions");
  if (!item) throw AppError.conflict("Draft changed. Refresh before saving.");
  res.json({ item:await draftWire(req,item) });
});
documentRoutes.post("/drafts/:id/regenerate", async (req, res) => {
  const current = await findDraft(req, req.params.id,"generate");
  const { revision: rev, ...options } = draftInput
    .omit({ projectId: true, kind: true })
    .extend({ revision, templateId: id.nullable().optional() })
    .strict()
    .parse(req.body);
  if (current.versions.length >= 100)
    throw AppError.conflict("Create a new draft; the version history is full.");
  const old = current.snapshot as DraftSnapshot;
  const generated = await generateDraft(
    req,
    draftInput.parse({
      projectId: current.projectId,
      kind: current.kind,
      invoice: old.invoice
        ? {
            reference: old.invoice.reference,
            issueDate: old.invoice.issueDate,
            dueDate: old.invoice.dueDate,
            poNumber: old.invoice.poNumber,
            placeOfSupply: old.invoice.placeOfSupply,
            taxMode: old.invoice.taxMode,
            notes: old.invoice.notes,
            lines: old.invoice.lines.map((l) => ({
              description: l.description,
              sac: l.sac,
              quantityHundredths: l.quantityHundredths,
              unitPrice: l.unitPrice,
              discount: l.discount,
              taxRateBps: l.taxRateBps,
            })),
          }
        : undefined,
      ...options,
      templateId:
        options.templateId === null
          ? undefined
          : (options.templateId ?? old.templateId),
    }),
  );
  const { createdBy: _createdBy, ...changes } = generated;
  void _createdBy;
  await findDraft(req,current._id.toString(),"generate");
  const item = await BusinessDraft.findOneAndUpdate(
    { _id: current._id, revision: rev },
    {
      $set: changes,
      $inc: { revision: 1 },
      $push: {
        versions: {
          revision: current.revision,
          title: current.title,
          subject: current.subject,
          body: current.body,
          snapshot: old,
          updatedBy: current.updatedBy,
          updatedAt: current.updatedAt,
        },
      },
    },
    { new: true },
  ).select("-versions");
  if (!item)
    throw AppError.conflict("Draft changed. Refresh before regenerating.");
  res.json({ item:await draftWire(req,item) });
});
documentRoutes.get("/drafts/:id/versions", async (req, res) => {
  const d = await findDraft(req, req.params.id);
  res.json({
    items: [
      {
        revision: d.revision,
        title: d.title,
        subject: d.subject,
        body: d.body,
        snapshot: d.snapshot,
        updatedBy: d.updatedBy,
        updatedAt: d.updatedAt,
      },
      ...d.versions.slice().reverse(),
    ],
  });
});
documentRoutes.get("/drafts/:id/export", async (req, res) => {
  const format = z.enum(["html", "docx", "txt"]).parse(req.query.format);
  const item = await findDraft(req, req.params.id,"export");
  if (item.missing.length)
    throw AppError.badRequest(
      "Fill these placeholders before exporting: " + item.missing.join(", "),
    );
  if (format === "txt" && !["onboarding", "update"].includes(item.kind))
    throw AppError.badRequest("Use Word or PDF for this document.");
  const d = item.toObject() as unknown as ExportDraft;
  res.setHeader("cache-control", "private, no-store");
  res.setHeader("x-content-type-options", "nosniff");
  const filename = `maple-${item.kind}-draft-${String(item._id).slice(-8)}-v${item.revision}.${format}`;
  res.setHeader("content-disposition", `attachment; filename="${filename}"`);
  const renderedDocx=format==="docx"?await renderDocx(d):undefined;
  await findDraft(req,item._id.toString(),"export");
  if (format === "html") res.type("html").send(renderHtml(d));
  else if (format === "docx")
    res
      .type(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      )
      .send(renderedDocx);
  else
    res
      .type("text/plain")
      .send(`${d.title}\nDRAFT FOR REVIEW\n\n${d.subject}\n\n${d.body}`);
});
