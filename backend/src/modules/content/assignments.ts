import { AppError } from "../../lib/AppError.js";
import { projectMemberships, validateAssignments } from "../business/business.access.js";

type Project = Parameters<typeof projectMemberships>[0];

/** The owner and the contributors of a post must be people who work on its project. */
export async function assignments(
  project: Project,
  owner?: string | null,
  contributors?: string[],
) {
  const ids = [...(owner ? [owner] : []), ...(contributors ?? [])];
  if (!ids.length) return;
  const members = new Set(
    projectMemberships(project)
      .filter((m) => m.role !== "viewer")
      .map((m) => m.userId),
  );
  if (ids.some((i) => !members.has(i)))
    throw AppError.badRequest("Choose project leads or contributors.");
  await validateAssignments(ids);
}
/** Whoever makes a post owns it, unless an owner was named or left out on purpose. Someone who cannot hold work here leaves it unassigned. */
export async function creatorAsOwner(project: Project, maker: string) {
  return assignments(project, maker).then(() => maker, (error) => { if (error instanceof AppError) return null; throw error; });
}
