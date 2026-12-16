import { AppError } from "../../lib/AppError.js";
import { AdminUser } from "../auth/admin.model.js";
import { Employee } from "./team.model.js";

/**
 * Who reports to whom. Each employee names at most one manager; everyone above that manager counts as above the employee.
 * A line here never opens a record by itself: callers still require the permissions a person already holds.
 */
type Line = { email: string; managerId?: string | null; status?: string | null };
async function lines() {
  const rows = await Employee.find({ deleted: { $ne: true } }).select("email managerId status").lean<(Line & { _id: unknown })[]>();
  return new Map(rows.map((row) => [String(row._id), row as Line]));
}
/** Nearest manager first. A loop cannot be saved, but reading one must still end. */
function above(id: string, all: Map<string, Line>) {
  const chain: string[] = [];
  let next = all.get(id)?.managerId;
  while (next && next !== id && all.has(next) && !chain.includes(next)) {
    chain.push(next);
    next = all.get(next)!.managerId;
  }
  return chain;
}

async function employeeOf(accountId: string | null | undefined, all: Map<string, Line>) {
  if (!accountId || !/^[a-f0-9]{24}$/i.test(accountId)) return undefined;
  const email = (await AdminUser.findById(accountId).select("email"))?.email;
  return email ? [...all].find(([, line]) => line.email === email)?.[0] : undefined;
}

/** Work emails of the active people above an account's employee, nearest first. Someone who has left is skipped, not those above them. */
export async function managerEmails(accountId: string | null | undefined) {
  const all = await lines();
  const employee = await employeeOf(accountId, all);
  return employee ? above(employee, all).map((id) => all.get(id)!).filter((line) => line.status === "active").map((line) => line.email) : [];
}

/** Accounts of the people who report straight to this person. */
export async function directReportAccounts(email: string | undefined) {
  const manager = email && await Employee.findOne({ email, status: "active", deleted: { $ne: true } }).select("_id");
  if (!manager) return [];
  const reports = await Employee.find({ managerId: String(manager._id), deleted: { $ne: true } }).select("email");
  return (await AdminUser.find({ email: { $in: reports.map((r) => r.email) } }).select("_id")).map((a) => a.id as string);
}

export async function checkManager(managerId: string, employeeId?: string) {
  if (!managerId) return;
  if (managerId === employeeId) throw AppError.badRequest("A person cannot report to themselves.");
  const all = await lines();
  const manager = all.get(managerId);
  if (!manager || manager.status === "inactive") throw AppError.badRequest("Choose a manager who still works here.");
  if (employeeId && above(managerId, all).includes(employeeId))
    throw AppError.badRequest("That person already reports to this employee, directly or through someone else. Change their manager first.");
}

/** Two changes saved at the same moment can each be fine and still close a circle together. */
export async function inLoop(employeeId: string) {
  const all = await lines();
  const seen = new Set<string>();
  for (let next = all.get(employeeId)?.managerId; next && !seen.has(next); next = all.get(next)?.managerId) {
    if (next === employeeId) return true;
    seen.add(next);
  }
  return false;
}
