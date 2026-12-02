import { can } from "../access/policy.js";
import type { Request, RequestHandler } from "express";
import { AppError } from "../../lib/AppError.js";
import { AdminUser } from "../auth/admin.model.js";
import { Employee } from "../team/team.model.js";
import { Project } from "./business.model.js";
import { id } from "./business.schema.js";
export const isManager = (req: Request) =>
  req.admin?.role === "owner" || req.admin?.role === "admin";
export const requireBusinessManager: RequestHandler = (req, _res, next) =>
  isManager(req) ? next() : next(AppError.forbidden());
export const requireBusinessOwner: RequestHandler = (req, _res, next) =>
  req.admin?.role === "owner" ? next() : next(AppError.forbidden());
export const noLegacy: RequestHandler = (req, _res, next) =>
  req.admin?.legacy
    ? next(AppError.forbidden("Use your individual account."))
    : next();
export async function eligiblePeople() {
  const employees = await Employee.find({ status: "active" }).select("email");
  return AdminUser.find({
    active: { $ne: false },
    email: { $in: employees.map((e) => e.email) },
  })
    .select("name email role")
    .sort({ name: 1, _id: 1 });
}
export async function validateAssignments(ids: string[]) {
  const allowed = new Set((await eligiblePeople()).map((p) => String(p._id)));
  if (ids.some((i) => !allowed.has(i)))
    throw AppError.badRequest("Choose active teammates with employee records.");
}
export async function memberActive(req: Request) {
  return !!(await Employee.exists({
    email: req.admin?.email,
    status: "active",
  }));
}
type ProjectRecord = {
  memberships?: readonly { userId: string; role: string }[] | null;
  assigneeIds: readonly string[];
};
export type ProjectRole = "lead" | "contributor" | "viewer";
export function projectMemberships(project: ProjectRecord) {
  return project.memberships === undefined
    ? project.assigneeIds.map((userId) => ({ userId, role: "contributor" }))
    : (project.memberships ?? []);
}
export function projectMembershipFilter(userId: string) {
  return {
    $or: [
      { "memberships.userId": userId },
      { memberships: { $exists: false }, assigneeIds: userId },
    ],
  };
}
export async function projectRole(req: Request, project: ProjectRecord & {_id?:unknown}): Promise<ProjectRole> {
  const projectId=String(project._id);
  if(await can(req,"content","review",{projectId}) || await can(req,"projects","update",{projectId})) return "lead";
  if(await can(req,"content","update",{projectId,ownerId:req.admin?.id}))return "contributor";
  if(await can(req,"projects","read",{projectId}) || await can(req,"content","read",{projectId}))return "viewer";
  throw AppError.forbidden("Missing permission for this project.");
}
export async function projectCapabilities(req: Request, project: ProjectRecord & {_id?:unknown}) {
  const ctx={projectId:String(project._id)};
  return {
    archive:await can(req,"projects","archive",ctx),restore:await can(req,"projects","restore",ctx),delete:await can(req,"projects","delete",ctx),
    updateProject: await can(req,"projects","update",ctx),
    scope: await can(req,"projects","scope",ctx),
    assignContent: await can(req,"content","assign",ctx),
    tasksRead: await can(req,"tasks","read",{...ctx,ownerId:req.admin?.id}),
    tasksCreate: await can(req,"tasks","create",ctx),
    tasksAssign: await can(req,"tasks","assign",ctx),
    milestonesRead: await can(req,"milestones","read",ctx),
    milestonesCreate: await can(req,"milestones","create",ctx),
    deliverablesRead: await can(req,"deliverables","read",{...ctx,ownerId:req.admin?.id}),
    deliverablesCreate: await can(req,"deliverables","create",ctx),
    deliverablesAssign: await can(req,"deliverables","assign",ctx),
    documentsRead: await can(req,"documents","read",ctx),
    updateInfrastructure: await can(req,"infrastructure","update",ctx),
    managePlan: await can(req,"tasks","create",ctx),
    createContent: await can(req,"content","create",ctx),
    contribute: await can(req,"content","update",{...ctx,ownerId:req.admin?.id}),
    reviewContent: await can(req,"content","review",ctx),
    manageMembers: await can(req,"projects","members",ctx),
    viewInfrastructure: await can(req,"infrastructure","read",ctx),
  };
}
export async function projectFor(req: Request, projectId: string, resource="projects", action="read") {
  const project = await Project.findOne({_id:id.parse(projectId),deleted:{$ne:true}});
  if (!project || req.admin?.legacy) throw AppError.notFound("Project not found.");
  if(!await can(req,resource,action,{projectId:String(project._id)}))throw AppError.notFound("Project not found.");
  return project;
}
