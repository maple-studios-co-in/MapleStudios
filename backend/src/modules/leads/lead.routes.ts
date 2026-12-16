import { requirePermission, requireAnyPermission, scopeFilter, assertPermission } from "../access/policy.js";
import { Router } from "express";
import { validate, body, params, query } from "../../middleware/validate.js";
import { authenticate } from "../../middleware/auth.js";
import { toCsv } from "../../lib/csv.js";
import { leadWire } from "./lead.model.js";
import { segmentWire } from "./segment.model.js";
import {
  bulkLeadsSchema,
  followUpSchema,
  convertLeadSchema,
  createLeadSchema,
  createSegmentSchema,
  csvBody,
  exportLeadsQuery,
  importQuery,
  leadIdParam,
  listLeadsQuery,
  noteSchema,
  patchLeadSchema,
  patchSegmentSchema,
  segmentIdParam,
} from "./lead.schema.js";
import * as leads from "./lead.service.js";
import { offerRoutes } from "./offers.js";
import { proposalRoutes } from "./proposal.routes.js";
import { logFollowUp, convertLead } from "./lead.handoff.js";

/**
 * Nothing public in Phase 1 - the unsubscribe page belongs to campaigns.
 * Exported anyway so routes.ts mounts every module the same way.
 */
export const publicLeadRoutes = Router();

/** Admin: the lead book, CSV import/export and saved segments. */
export const adminLeadRoutes = Router();
adminLeadRoutes.use(authenticate);
adminLeadRoutes.use(proposalRoutes);
// Before "/leads/:id", so "offers" is never read as an id.
adminLeadRoutes.use(offerRoutes);

adminLeadRoutes.get("/leads", requireAnyPermission("leads", "read"), validate({ query: listLeadsQuery }), async (req, res) => {
  const { items, total, page, limit, pages } = await leads.listLeads(query(req, listLeadsQuery), await scopeFilter(req, "leads", "read", { owner: "ownerId" }));
  res.json({ items: items.map((d) => leadWire(d)), meta: { total, page, limit, pages } });
});

const CSV_COLUMNS = [
  "id", "ownerId", "firstName", "lastName", "email", "phone", "company", "role", "website", "industry",
  "city", "segment", "tags", "source", "stage", "owner", "nextActionAt", "lastContactedAt",
  "unsubscribedAt", "suppressed", "importBatchId", "createdAt", "updatedAt",
];

adminLeadRoutes.get("/leads.csv", requirePermission("leads", "export"), requirePermission("leads", "read"), validate({ query: exportLeadsQuery }), async (req, res) => {
  const docs = await leads.exportLeads(query(req, exportLeadsQuery));
  // Custom fields become "custom:<name>" columns, which the importer maps straight back.
  const customKeys = [...new Set(docs.flatMap((d) => [...d.custom.keys()]))].sort();
  const rows = docs.map((d) => {
    const w = leadWire(d);
    const row: Record<string, unknown> = { ...w, tags: w.tags.join(", "), nextActionAt: w.nextAction?.at ?? "" };
    for (const k of customKeys) row[`custom:${k}`] = d.custom.get(k) ?? "";
    return row;
  });
  const csv = toCsv(rows, [...CSV_COLUMNS, ...customKeys.map((k) => `custom:${k}`)]);
  res.setHeader("content-type", "text/csv; charset=utf-8");
  res.setHeader("content-disposition", 'attachment; filename="maple-leads.csv"');
  res.send(csv);
});

adminLeadRoutes.post("/leads", requirePermission("leads", "create"), validate({ body: createLeadSchema }), async (req, res) => {
  if (req.body.suppressed !== undefined || req.body.stage === "unsubscribed") await assertPermission(req, "leads", "consent");
  if (req.body.owner !== undefined || req.body.ownerId !== undefined) await assertPermission(req, "leads", "assign");
  const created = await leads.createLead(body(req, createLeadSchema));
  res.status(201).json({ item: leadWire(created) });
});

// Fixed paths before "/leads/:id" so "bulk" and "import" are never read as ids.
adminLeadRoutes.post("/leads/bulk", requireAnyPermission("leads", "update"), validate({ body: bulkLeadsSchema }), async (req, res) => {
  if (req.body.set?.stage === "unsubscribed") await assertPermission(req, "leads", "consent");
  if (req.body.set?.owner !== undefined || req.body.set?.ownerId !== undefined) await assertPermission(req, "leads", "assign");
  const updated = await leads.bulkUpdateLeads(body(req, bulkLeadsSchema), await scopeFilter(req, "leads", "update", { owner: "ownerId" }));
  res.json({ ok: true, updated });
});

adminLeadRoutes.post("/leads/import/preview", requirePermission("leads", "read"), validate({ body: csvBody }), (req, res) => {
  res.json(leads.previewImport(body(req, csvBody)));
});

adminLeadRoutes.post(
  "/leads/import", requirePermission("leads", "import"),
  validate({ body: csvBody, query: importQuery }),
  async (req, res) => {
    await assertPermission(req, "leads", "create");
    if (query(req, importQuery).dedupe === "update") await assertPermission(req, "leads", "update");
    const mapping = query(req, importQuery).mapping ?? leads.previewImport(body(req, csvBody)).mapping;
    if (Object.values(mapping).includes("owner") || query(req, importQuery).ownerId) await assertPermission(req, "leads", "assign");
    const result = await leads.importLeads(body(req, csvBody), query(req, importQuery));
    res.json({ ok: true, ...result });
  }
);

adminLeadRoutes.get("/leads/assignees", requirePermission("leads", "assign"), async (_req, res) => {
  res.json({ items: await leads.listLeadAssignees() });
});

adminLeadRoutes.get("/leads/:id", requireAnyPermission("leads", "read"), validate({ params: leadIdParam }), async (req, res) => {
  const { id } = params(req, leadIdParam);
  res.json({ item: leadWire(await leads.getLead(id, await scopeFilter(req, "leads", "read", { owner: "ownerId" }))) });
});

adminLeadRoutes.patch(
  "/leads/:id", requireAnyPermission("leads", "update"),
  validate({ params: leadIdParam, body: patchLeadSchema }),
  async (req, res) => {
    const { id } = params(req, leadIdParam);
    if (req.body.suppressed !== undefined || req.body.unsubscribedAt !== undefined || req.body.stage === "unsubscribed") await assertPermission(req, "leads", "consent");
    if (req.body.owner !== undefined || req.body.ownerId !== undefined) await assertPermission(req, "leads", "assign");
    const updated = await leads.patchLead(id, body(req, patchLeadSchema), await scopeFilter(req, "leads", "update", { owner: "ownerId" }));
    res.json({ item: leadWire(updated) });
  }
);

adminLeadRoutes.delete("/leads/:id", requirePermission("leads", "delete"), validate({ params: leadIdParam }), async (req, res) => {
  const { id } = params(req, leadIdParam);
  await leads.deleteLead(id);
  res.json({ ok: true });
});

adminLeadRoutes.post(
  "/leads/:id/notes", requireAnyPermission("leads", "update"),
  validate({ params: leadIdParam, body: noteSchema }),
  async (req, res) => {
    const { id } = params(req, leadIdParam);
    const { text } = body(req, noteSchema);
    const updated = await leads.addNote(id, text, req.admin?.email ?? "admin", await scopeFilter(req, "leads", "update", { owner: "ownerId" }));
    res.json({ item: leadWire(updated) });
  }
);

adminLeadRoutes.post("/leads/:id/follow-ups", requireAnyPermission("leads", "update"), validate({ params: leadIdParam, body: followUpSchema }), async (req, res) => {
  res.json({ item: leadWire(await logFollowUp(req, params(req, leadIdParam).id, body(req, followUpSchema))) });
});

adminLeadRoutes.post("/leads/:id/convert", requirePermission("leads", "convert"), validate({ params: leadIdParam, body: convertLeadSchema }), async (req, res) => {
  res.json({ item: leadWire(await convertLead(req, params(req, leadIdParam).id, body(req, convertLeadSchema))) });
});

/* ---- segments: saved filters ---- */

adminLeadRoutes.get("/segments", requirePermission("segments", "read"), async (_req, res) => {
  const items = await leads.listSegments();
  res.json({ items: items.map((s) => segmentWire(s)) });
});

adminLeadRoutes.post("/segments", requirePermission("segments", "create"), validate({ body: createSegmentSchema }), async (req, res) => {
  const created = await leads.createSegment(body(req, createSegmentSchema));
  res.status(201).json({ item: segmentWire(created) });
});

adminLeadRoutes.patch(
  "/segments/:id", requirePermission("segments", "update"),
  validate({ params: segmentIdParam, body: patchSegmentSchema }),
  async (req, res) => {
    const { id } = params(req, segmentIdParam);
    const updated = await leads.patchSegment(id, body(req, patchSegmentSchema));
    res.json({ item: segmentWire(updated) });
  }
);

adminLeadRoutes.delete("/segments/:id", requirePermission("segments", "delete"), validate({ params: segmentIdParam }), async (req, res) => {
  const { id } = params(req, segmentIdParam);
  await leads.deleteSegment(id);
  res.json({ ok: true });
});

adminLeadRoutes.get("/segments/:id/count", requirePermission("segments", "read"), requirePermission("leads", "read"), validate({ params: segmentIdParam }), async (req, res) => {
  const { id } = params(req, segmentIdParam);
  res.json({ count: await leads.countSegment(id) });
});
