/** These are the existing API requirements for moving a project to active. */
export function projectReadiness(project: {
  scope: string;
  startDate: string;
  dueDate: string;
  memberships: readonly { role: string }[];
}) {
  return [
    {
      key: "scope",
      label: "Scope confirmed",
      done: !!project.scope.trim(),
      field: "project-scope",
    },
    {
      key: "lead",
      label: "Project lead assigned",
      done: project.memberships.some((member) => member.role === "lead"),
      field: "project-team",
    },
    {
      key: "startDate",
      label: "Start date confirmed",
      done: !!project.startDate,
      field: "project-startDate",
    },
    {
      key: "dueDate",
      label: "Due date confirmed",
      done:
        !!project.dueDate &&
        (!project.startDate || project.dueDate >= project.startDate),
      field: "project-dueDate",
    },
  ];
}
