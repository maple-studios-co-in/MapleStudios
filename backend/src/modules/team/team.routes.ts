import { teamLifecycleRoutes } from "./lifecycle.routes.js";
import { can, canAny, assertPermission, requirePermission, requireAnyPermission, scopeFilter } from "../access/policy.js";
import type { Request } from "express";
import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../middleware/auth.js";
import { AppError } from "../../lib/AppError.js";
import { Employee, Attendance, Leave, Payroll } from "./team.model.js";
import { AccessAudit } from "../access/model.js";
import { checkManager, inLoop } from "./reporting.js";
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Invalid date.");
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const employeeInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email(),
    title: z.string().trim().max(160).default(""),
    managerId: z.union([id, z.literal("")]).default(""),
    contractStart: z.union([date,z.literal("")]).default(""),
    contractStatus: z.enum(["draft", "signed"]).default("draft"),
    contractReference: z.string().trim().max(500).default(""),
    status: z.enum(["onboarding", "active", "inactive"]).default("onboarding"),
  })
  .strict();
const money = z.number().int().min(0).max(1000000000);
const payFields = {
  base: money,
  allowances: money.default(0),
  adjustment: z.number().int().min(-1000000000).max(1000000000).default(0),
  deductions: money.default(0),
  leaveDeduction: money.default(0),
  notes: z.string().trim().max(2000).default(""),
};
const payInput = z
  .object({
    employeeId: id,
    period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    ...payFields,
  })
  .strict();
const payEdit = z.object(payFields).strict();
const netPay = (p: z.infer<typeof payEdit>) => {
  const n =
    p.base + p.allowances + p.adjustment - p.deductions - p.leaveDeduction;
  if (n < 0 || !Number.isSafeInteger(n))
    throw AppError.badRequest("Net pay cannot be negative.");
  return n;
};
export const teamRoutes = Router();
teamRoutes.use(authenticate);
teamRoutes.use(teamLifecycleRoutes);
teamRoutes.use((req, _res, next) => {
  if (req.admin?.legacy)
    return next(
      AppError.forbidden("Use an individual account for team records."),
    );
  next();
});
async function recordCapabilities(req:Request,resource:string,employeeId:string){return Object.fromEntries(await Promise.all(["update","delete","archive","restore","approve","finalize","void"].map(async action=>[action,await can(req,resource,action,{employeeId})])));}
async function employeeWire(req:Request,e:InstanceType<typeof Employee>){
 const value={...e.toJSON(),capabilities:await recordCapabilities(req,"employees",String(e._id))};if(!await can(req,"employees","read",{employeeId:String(e._id)}))return {id:String(e._id),revision:e.revision};if(await can(req,"contracts","read",{employeeId:String(e._id)}))return value;
 const {contractStart:_start,contractStatus:_status,contractReference:_ref,...rest}=value;return rest;
}
teamRoutes.get("/employees", async (req,res)=>{
  const directory=await can(req,"directory","read");
  if(!directory && !await canAny(req,"employees","read"))throw AppError.forbidden("Missing permission: directory.read or employees.read.");
  const employees=await Employee.find({$and:[{deleted:{$ne:true}},directory?{}:await scopeFilter(req,"employees","read",{employee:"_id"})]}).sort({name:1});
  const items=await Promise.all(employees.map(async e=>{
    const ctx={employeeId:String(e._id)};
    const attendanceAccess={create:await can(req,"attendance","create",ctx),update:await can(req,"attendance","update",ctx)};
    // Names, titles and reporting lines are the directory; contract, pay and leave details are not.
    const line={managerId:e.managerId||"",left:e.status==="inactive"};
    if(!await can(req,"employees","read",ctx))return {id:String(e._id),name:e.name,email:e.email,title:e.title,...line,attendanceAccess};
    return {...await employeeWire(req,e),...line,attendanceAccess};
  }));res.json({items,capabilities:{directory,setManager:await can(req,"employees","update")}});
});
teamRoutes.post("/employees", requirePermission("employees","create"), async (req, res) => {
  const input = employeeInput.parse(req.body);
  if(["contractStart","contractStatus","contractReference"].some(k=>k in req.body))await assertPermission(req,"contracts","update");
  if (input.contractStatus === "signed" && !input.contractStart)
    throw AppError.badRequest("Confirm the signed contract start date.");
  if(input.managerId){await assertPermission(req,"employees","update");await checkManager(input.managerId);}
  res
    .status(201)
    .json({
      item: await employeeWire(req,await Employee.create({ ...input, updatedBy: req.admin?.email })),
    });
});
teamRoutes.patch("/employees/:id", async (req, res) => {
  await assertPermission(req,"employees","update",{employeeId:id.parse(req.params.id)});
  if(["contractStart","contractStatus","contractReference"].some(k=>k in req.body))await assertPermission(req,"contracts","update",{employeeId:String(req.params.id)});
  const input = employeeInput.omit({ email: true }).partial().parse(req.body);
  const previous=await Employee.findOne({_id:id.parse(req.params.id),deleted:{$ne:true}});
  if(!previous)throw AppError.notFound();
  if(input.status==="inactive"&&previous.status!=="inactive")await assertPermission(req,"employees","archive",{employeeId:String(previous._id)});
  if(previous.status==="inactive"&&input.status&&input.status!=="inactive")await assertPermission(req,"employees","restore",{employeeId:String(previous._id)});
  const merged={...previous.toObject(),...input};
  if (merged.contractStatus === "signed" && !merged.contractStart)
    throw AppError.badRequest("Confirm the signed contract start date.");
  // A manager can review their people's tasks, so nobody sets their own: this needs the right to update every employee.
  const employeeId=String(previous._id),managerChanged=input.managerId!==undefined&&input.managerId!==(previous.managerId||"");
  if(managerChanged){await assertPermission(req,"employees","update");await checkManager(input.managerId!,employeeId);}
  const item = await Employee.findOneAndUpdate(
    {_id:previous._id,revision:previous.revision},
    { $set: { ...input, updatedBy: req.admin?.email },$inc:{revision:1} },
    { new: true },
  );
  if (!item) throw managerChanged ? AppError.conflict("This employee changed. Refresh before saving.") : AppError.notFound();
  if(managerChanged){
    if(await inLoop(employeeId)){
      await Employee.updateOne({_id:previous._id},{$set:{managerId:previous.managerId||""},$inc:{revision:1}});
      throw AppError.conflict("Another reporting change was saved at the same time. Refresh and try again.");
    }
    await AccessAudit.create({actor:req.admin!.id,operation:"employees.manager",target:employeeId,before:{managerId:previous.managerId||""},after:{managerId:input.managerId},status:"applied"});
  }
  res.json({ item:await employeeWire(req,item) });
});
async function myEmployee(email?: string) {
  const employee = await Employee.findOne({
    email,
    status: { $ne: "inactive" },
  });
  if (!employee)
    throw AppError.forbidden(
      "Your employee record has not been activated. Ask an administrator.",
    );
  return employee;
}
teamRoutes.get("/attendance", requireAnyPermission("attendance","read"), async (req, res) => {
  const period = z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .parse(req.query.period);
  const filter: Record<string, unknown> = { deleted:{$ne:true}, date: { $regex: `^${period}-` } };
  Object.assign(filter,await scopeFilter(req,"attendance","read",{employee:"employeeId"}));
  res.json({ items: await Promise.all((await Attendance.find(filter).sort({ date: -1 })).map(async row=>({...row.toJSON(),capabilities:await recordCapabilities(req,"attendance",row.employeeId)}))) });
});
teamRoutes.post("/attendance", async (req, res) => {
  const input = z
    .object({
      employeeId: id,
      date,
      status: z.enum(["present", "remote", "half-day", "absent", "leave"]),
      note: z.string().max(500).default(""),
    })
    .strict()
    .parse(req.body);
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
  if (input.date > today)
    throw AppError.badRequest("Attendance cannot be recorded in advance.");
  const existingAttendance=await Attendance.findOne({employeeId:input.employeeId,date:input.date});
  await assertPermission(req,"attendance",existingAttendance?"update":"create",{employeeId:input.employeeId});
  if (!await can(req,"attendance","update")) {
    if (String((await myEmployee(req.admin!.email))._id) !== input.employeeId)
      throw AppError.forbidden();
    if (input.date !== today)
      throw AppError.forbidden(
        "Ask an administrator to correct past attendance.",
      );
  }
  if (
    !(await Employee.exists({
      _id: input.employeeId,
      status: { $ne: "inactive" },
    }))
  )
    throw AppError.notFound("Active employee not found.");
  const item = await Attendance.findOneAndUpdate(
    { employeeId: input.employeeId, date: input.date },
    { $set: { ...input, deleted:false, updatedBy: req.admin?.email },$inc:{revision:1} },
    { new: true, upsert: true, runValidators: true },
  );
  res.json({ item });
});
teamRoutes.get("/leave", requireAnyPermission("leave","read"), async (req, res) => {
  const filter = {deleted:{$ne:true},...await scopeFilter(req,"leave","read",{employee:"employeeId"})};
  res.json({ items: await Promise.all((await Leave.find(filter).sort({ createdAt: -1 })).map(async row=>({...row.toJSON(),capabilities:await recordCapabilities(req,"leave",row.employeeId)}))) });
});
teamRoutes.post("/leave", async (req, res) => {
  const input = z
    .object({
      start: date,
      end: date,
      days: z.number().positive().max(90).multipleOf(0.5),
      reason: z.string().trim().min(1).max(1000),
    })
    .strict()
    .parse(req.body);
  if (
    input.start > input.end ||
    input.days >
      (Date.parse(input.end) - Date.parse(input.start)) / 86400000 + 1
  )
    throw AppError.badRequest("Check the dates and number of working days.");
  const employee = await myEmployee(req.admin?.email);
  await assertPermission(req,"leave","create",{employeeId:String(employee._id)});
  res
    .status(201)
    .json({
      item: await Leave.create({
        ...input,
        employeeId: String(employee._id),
        requestedBy: req.admin?.email,
      }),
    });
});
teamRoutes.post("/leave/:id/review", async (req, res) => {
  const leaveId = id.parse(req.params.id);
  const { status } = z
    .object({ status: z.enum(["approved", "rejected"]) })
    .parse(req.body);
  const existing = await Leave.findById(leaveId);
  if (!existing) throw AppError.notFound();
  await assertPermission(req,"leave","approve",{employeeId:existing.employeeId});
  if (existing.requestedBy === req.admin?.email)
    throw AppError.forbidden("Another administrator must review your leave.");
  const item = await Leave.findOneAndUpdate(
    { _id: leaveId, status: "pending" },
    { $set: { status, reviewedBy: req.admin?.email, reviewedAt: new Date() } },
    { new: true },
  );
  if (!item) throw AppError.conflict("This request has already been reviewed.");
  res.json({ item });
});
teamRoutes.get("/payroll", requireAnyPermission("payroll","read"), async (req, res) => {
  const filter = req.query.period
    ? {
        period: z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .parse(req.query.period),
      }
    : {};
  res.json({
    items: await Promise.all((await Payroll.find({deleted:{$ne:true},$and:[filter,await scopeFilter(req,"payroll","read",{employee:"employeeId"})]}).sort({ period: -1, employeeName: 1 })).map(async row=>({...row.toJSON(),capabilities:await recordCapabilities(req,"payroll",row.employeeId)}))),
  });
});
teamRoutes.post("/payroll", async (req, res) => {
  const input = payInput.parse(req.body);
  await assertPermission(req,"payroll","create",{employeeId:input.employeeId});
  const employee = await Employee.findById(input.employeeId);
  if (!employee) throw AppError.notFound("Employee not found.");
  if (!employee.contractStart) throw AppError.badRequest("Confirm the contract start before preparing payroll.");
  if (input.period < String(employee.contractStart).slice(0, 7))
    throw AppError.badRequest("Payroll period precedes the contract start.");
  res
    .status(201)
    .json({
      item: await Payroll.create({
        ...input,
        employeeName: employee.name,
        net: netPay(input),
        history: [
          { action: "created", actor: req.admin?.email, at: new Date() },
        ],
      }),
    });
});
teamRoutes.patch("/payroll/:id", async (req, res) => {
  const payrollId = id.parse(req.params.id);
  const existing = await Payroll.findById(payrollId);
  if (!existing) throw AppError.notFound();
  await assertPermission(req,"payroll","read",{employeeId:existing.employeeId});
  await assertPermission(req,"payroll","update",{employeeId:existing.employeeId});
  if (existing.status !== "draft")
    throw AppError.conflict("Approved payroll is locked.");
  const { revision, ...input } = payEdit
    .extend({ revision: z.number().int().nonnegative() })
    .parse(req.body);
  const item = await Payroll.findOneAndUpdate(
    { _id: payrollId, status: "draft", revision },
    {
      $set: { ...input, net: netPay(input) },
      $inc: { revision: 1 },
      $push: {
        history: { action: "updated", actor: req.admin?.email, at: new Date() },
      },
    },
    { new: true },
  );
  if (!item)
    throw AppError.conflict(
      "This draft changed or was approved. Refresh before continuing.",
    );
  res.json({ item });
});
teamRoutes.post("/payroll/:id/:action", async (req, res) => {
  const payrollId = id.parse(req.params.id);
  const action = z.enum(["approve", "paid"]).parse(req.params.action);
  const existing=await Payroll.findById(payrollId);
  if(!existing)throw AppError.notFound();
  await assertPermission(req,"payroll","read",{employeeId:existing.employeeId});
  await assertPermission(req,"payroll",action==="paid"?"finalize":"approve",{employeeId:existing.employeeId});
  const revision =
    action === "approve"
      ? z.object({ revision: z.number().int().nonnegative() }).parse(req.body)
          .revision
      : undefined;
  const reference =
    action === "paid"
      ? z
          .object({ reference: z.string().trim().min(1).max(200) })
          .parse(req.body).reference
      : undefined;
  const item = await Payroll.findOneAndUpdate(
    {
      _id: payrollId,
      status: action === "approve" ? "draft" : "approved",
      ...(revision !== undefined ? { revision } : {}),
    },
    {
      $set: {
        status: action === "approve" ? "approved" : "paid",
        ...(reference ? { paymentReference: reference } : {}),
      },
      $push: { history: { action, actor: req.admin?.email, at: new Date() } },
    },
    { new: true },
  );
  if (!item)
    throw AppError.conflict(
      "Payroll is no longer in the required state. Refresh and review it.",
    );
  res.json({ item });
});
