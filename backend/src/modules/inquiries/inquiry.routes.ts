import {z} from 'zod';
import {linkedEnquiries} from './linked-enquiries.js';
import { requirePermission, requireAnyPermission, assertPermission, can } from "../access/policy.js";
import { Router } from "express";
import { validate, body, params, query } from "../../middleware/validate.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { authenticate } from "../../middleware/auth.js";
import { toCsv } from "../../lib/csv.js";
import { inquiryWire } from "./inquiry.model.js";
import {
  createInquirySchema,
  exportInquiriesQuery,
  inquiryIdParam,
  listInquiriesQuery,
  patchInquirySchema,
} from "./inquiry.schema.js";
import * as inquiries from "./inquiry.service.js";
import { linkInquiryToLead } from './inquiry-lead.js';

/** Public: the contact form. */
export const publicInquiryRoutes = Router();

publicInquiryRoutes.post(
  "/inquiries",
  writeLimiter,
  validate({ body: createInquirySchema }),
  async (req, res) => {
    const input = body(req, createInquirySchema);
    const created = await inquiries.createInquiry({
      ...input,
      ip: req.ip,
      userAgent: req.get("user-agent"),
    });
    // Matches the current route: the form only needs an ack and an id.
    res.status(201).json({ ok: true, id: String(created._id) });
  }
);

/** Admin: the inbox. */
export const adminInquiryRoutes = Router();
adminInquiryRoutes.use(authenticate);
adminInquiryRoutes.get('/leads/:id/enquiries',requireAnyPermission('leads','read'),async(req,res)=>{const id=inquiryIdParam.parse(req.params).id;const page=z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);res.set('Cache-Control','private, no-store').json(await linkedEnquiries(req,id,page));});

adminInquiryRoutes.get('/inquiries/link-capabilities', requirePermission('inquiries', 'read'), async (req, res) => {
  const grants = [['inquiries', 'update'], ['leads', 'read'], ['leads', 'update'], ['leads', 'create']] as const;
  res.json({ canLink: (await Promise.all(grants.map(([resource, action]) => can(req, resource, action)))).every(Boolean) });
});

adminInquiryRoutes.post('/inquiries/:id/lead',
  requirePermission('inquiries', 'read'), requirePermission('inquiries', 'update'),
  requirePermission('leads', 'read'), requirePermission('leads', 'update'), requirePermission('leads', 'create'),
  validate({ params: inquiryIdParam }), async (req, res) => {
    res.json(await linkInquiryToLead(params(req, inquiryIdParam).id, req.admin!));
  });

adminInquiryRoutes.get(
  "/inquiries", requirePermission("inquiries", "read"),
  validate({ query: listInquiriesQuery }),
  async (req, res) => {
    const opts = query(req, listInquiriesQuery);
    const { items, total, page, limit, pages } = await inquiries.listInquiries(opts);
    res.json({ inquiries: items.map((d) => inquiryWire(d)), meta: { total, page, limit, pages } });
  }
);

adminInquiryRoutes.get(
  "/inquiries.csv", requirePermission("inquiries", "export"), requirePermission("inquiries", "read"),
  validate({ query: exportInquiriesQuery }),
  async (req, res) => {
    const { status } = query(req, exportInquiriesQuery);
    const docs = await inquiries.listAllForExport(status);
    const rows = docs.map((d) => inquiryWire(d));
    const csv = toCsv(rows, [
      "at",
      "name",
      "email",
      "company",
      "service",
      "budget",
      "status",
      "message",
    ]);
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader("content-disposition", 'attachment; filename="maple-inquiries.csv"');
    res.send(csv);
  }
);

adminInquiryRoutes.patch(
  "/inquiries/:id", requirePermission("inquiries", "update"),
  validate({ params: inquiryIdParam, body: patchInquirySchema }),
  async (req, res) => {
    const { id } = params(req, inquiryIdParam);
    const { status } = body(req, patchInquirySchema);
    if (status === "replied") await assertPermission(req, "inquiries", "reply");
    if (status === "archived") await assertPermission(req, "inquiries", "archive");
    if (status !== "archived") {
      const current = await inquiries.getInquiry(id);
      if (current.status === "archived") await assertPermission(req, "inquiries", "restore");
    }
    const updated = await inquiries.setStatus(id, status);
    res.json({ inquiry: inquiryWire(updated) });
  }
);

adminInquiryRoutes.delete(
  "/inquiries/:id", requirePermission("inquiries", "delete"),
  validate({ params: inquiryIdParam }),
  async (req, res) => {
    const { id } = params(req, inquiryIdParam);
    await inquiries.deleteInquiry(id);
    res.json({ ok: true });
  }
);
