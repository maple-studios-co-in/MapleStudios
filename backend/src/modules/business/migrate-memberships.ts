import { Project } from "./business.model.js";
export async function migrateMemberships(apply: boolean) {
  let scanned = 0,
    changed = 0;
  for await (const row of Project.collection.find(
    { memberships: { $exists: false } },
    { projection: { assigneeIds: 1 } },
  )) {
    scanned++;
    const memberships = [...new Set<string>(row.assigneeIds ?? [])].map(
      (userId) => ({ userId, role: "contributor" }),
    );
    if (apply) {
      const result = await Project.collection.updateOne(
        {
          _id: row._id,
          memberships: { $exists: false },
          assigneeIds: row.assigneeIds ?? { $exists: false },
        },
        { $set: { memberships }, $inc: { revision: 1 } },
      );
      changed += result.modifiedCount;
    }
  }
  return { mode: apply ? "apply" : "dry-run", eligible: scanned, changed };
}
