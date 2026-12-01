import { requirePermission, assertPermission, can } from "../access/policy.js";
import { Router } from "express";
import { validate, body, params, query } from "../../middleware/validate.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { authenticate } from "../../middleware/auth.js";
import { slotWire } from "./slot.model.js";
import {
  createBookingSchema,
  createSlotSchema,
  removeSlotQuery,
  slotIdParam,
} from "./slot.schema.js";
import * as slots from "./slot.service.js";

/** Public: what the booking widget on /contact talks to. */
export const publicSlotRoutes = Router();

publicSlotRoutes.get("/slots", async (_req, res) => {
  const open = await slots.listOpenSlots();
  // The widget only needs the identity of each open slot.
  const list = open.map((s) => ({
    id: `${s.date} ${s.time}`,
    date: s.date,
    time: s.time,
  }));
  res.json({ slots: list });
});

publicSlotRoutes.post(
  "/bookings",
  writeLimiter,
  validate({ body: createBookingSchema }),
  async (req, res) => {
    const input = body(req, createBookingSchema);
    const slot = await slots.claimSlot(input);
    res.status(201).json({
      booked: {
        id: `${slot.date} ${slot.time}`,
        date: slot.date,
        time: slot.time,
      },
    });
  },
);

/** Admin: the availability calendar. */
export const adminSlotRoutes = Router();
adminSlotRoutes.use(authenticate);

adminSlotRoutes.get("/slots", async (req, res) => {
  const showAvailability = await can(req, "availability", "read");
  const showBookings = await can(req, "bookings", "read");
  if (!showAvailability && !showBookings) await assertPermission(req, "availability", "read");
  const all = (await slots.listAllSlots()).filter(s => showAvailability || !!s.booking);
  res.json({ slots: all.map((s) => { const row = slotWire(s); return showBookings ? row : { ...row, booking: null, booked: !!s.booking }; }) });
});

adminSlotRoutes.post(
  "/slots", requirePermission("availability", "create"),
  validate({ body: createSlotSchema }),
  async (req, res) => {
    const { date, time } = body(req, createSlotSchema);
    const slot = await slots.addSlot(date, time);
    res.status(201).json({ slot: slotWire(slot) });
  },
);

adminSlotRoutes.delete(
  "/slots/:id",
  validate({ params: slotIdParam, query: removeSlotQuery }),
  async (req, res) => {
    const { id } = params(req, slotIdParam);
    const { force, free, expectedBooking } = query(req, removeSlotQuery);
    if (!free) await assertPermission(req, "availability", "delete");
    if (force || free) await assertPermission(req, "bookings", "cancel");
    await slots.removeSlot(id, force, free, expectedBooking);
    res.json({ ok: true });
  },
);

adminSlotRoutes.patch('/slots/:id', requirePermission('availability','update'), validate({params:slotIdParam,body:createSlotSchema}), async(req,res)=>{
  const {id}=params(req,slotIdParam);
  const {date,time}=body(req,createSlotSchema);
  res.json({slot:slotWire(await slots.updateSlot(id,date,time))});
});
