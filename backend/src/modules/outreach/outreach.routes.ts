import { requirePermission, assertPermission } from "../access/policy.js";
import { Router } from "express";
import { validate, body, params, query } from "../../middleware/validate.js";
import { authenticate } from "../../middleware/auth.js";
import { outreachWire } from "./outreach.model.js";
import {
  advanceSchema,
  createTargetSchema,
  idParam,
  listTargetsQuery,
  noteSchema,
  patchTargetSchema,
  renderSchema,
} from "./outreach.schema.js";
import * as outreach from "./outreach.service.js";

/** Nothing public: LinkedIn outreach is operator-only. Exported so routes.ts mounts every module the same way. */
export const publicOutreachRoutes = Router();

export const adminOutreachRoutes = Router();
adminOutreachRoutes.use(authenticate);

adminOutreachRoutes.get("/outreach", requirePermission("outreach", "read"), validate({ query: listTargetsQuery }), async (req, res) => {
  const { items, total, page, limit, pages } = await outreach.listTargets(query(req, listTargetsQuery));
  res.json({ items: items.map((t) => outreachWire(t)), meta: { total, page, limit, pages } });
});

// Before /outreach/:id, or "due" would be rejected as a malformed id.
adminOutreachRoutes.get("/outreach/due", requirePermission("outreach", "read"), async (_req, res) => {
  const items = await outreach.listDue();
  res.json({ items: items.map((t) => outreachWire(t)) });
});

adminOutreachRoutes.post("/outreach", requirePermission("outreach", "create"), validate({ body: createTargetSchema }), async (req, res) => {
  if (req.body.leadId) await assertPermission(req, "leads", "read");
  if (req.body.templateId) await assertPermission(req, "templates", "read");
  if (req.body.stage && req.body.stage !== "identified") await assertPermission(req, "outreach", "advance");
  if (req.body.nextActionAt) await assertPermission(req, "outreach", "schedule");
  const created = await outreach.createTarget(body(req, createTargetSchema));
  res.status(201).json({ item: outreachWire(created) });
});

adminOutreachRoutes.get("/outreach/:id", requirePermission("outreach", "read"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  res.json({ item: outreachWire(await outreach.getTarget(id)) });
});

adminOutreachRoutes.patch(
  "/outreach/:id", requirePermission("outreach", "update"),
  validate({ params: idParam, body: patchTargetSchema }),
  async (req, res) => {
    const { id } = params(req, idParam);
    if (req.body.leadId) await assertPermission(req, "leads", "read");
    if (req.body.templateId) await assertPermission(req, "templates", "read");
    if (req.body.nextActionAt !== undefined) await assertPermission(req, "outreach", "schedule");
    res.json({ item: outreachWire(await outreach.updateTarget(id, body(req, patchTargetSchema))) });
  }
);

adminOutreachRoutes.delete("/outreach/:id", requirePermission("outreach", "delete"), validate({ params: idParam }), async (req, res) => {
  const { id } = params(req, idParam);
  await outreach.deleteTarget(id);
  res.json({ ok: true });
});

adminOutreachRoutes.post(
  "/outreach/:id/advance", requirePermission("outreach", "advance"),
  validate({ params: idParam, body: advanceSchema }),
  async (req, res) => {
    const { id } = params(req, idParam);
    if (req.body.nextActionAt !== undefined) await assertPermission(req, "outreach", "schedule");
    // Outreach is still a global workspace; linked lead writes require global update.
    if ((await outreach.getTarget(id)).leadId) await assertPermission(req, "leads", "update");
    res.json({ item: outreachWire(await outreach.advanceTarget(id, body(req, advanceSchema))) });
  }
);

adminOutreachRoutes.post(
  "/outreach/:id/render", requirePermission("outreach", "read"),
  validate({ params: idParam, body: renderSchema }),
  async (req, res) => {
    const { id } = params(req, idParam);
    const { templateId } = body(req, renderSchema);
    await assertPermission(req, "templates", "read");
    await assertPermission(req, "leads", "read");
    res.json(await outreach.renderForTarget(id, templateId));
  }
);

adminOutreachRoutes.post(
  "/outreach/:id/notes", requirePermission("outreach", "update"),
  validate({ params: idParam, body: noteSchema }),
  async (req, res) => {
    const { id } = params(req, idParam);
    const { text } = body(req, noteSchema);
    const updated = await outreach.addNote(id, text, req.admin?.email ?? "admin");
    res.json({ item: outreachWire(updated) });
  }
);
