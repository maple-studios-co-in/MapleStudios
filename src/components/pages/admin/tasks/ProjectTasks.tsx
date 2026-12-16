"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { all, type Person, type Project } from "../business/api";
import type { Task } from "./task-logic";
import TaskWorkspace from "./TaskWorkspace";
import { contextOf, useTasks, type Milestone } from "./useTasks";

/** A project's tasks. Every page is read, so a board never hides work that did not fit on the first one. */
export default function ProjectTasks({ project, people, userId, initialTaskId, initialCreateTask, onInitialTaskOpened }: { project: Project; people: Person[]; userId?: string; initialTaskId?: string; initialCreateTask?: boolean; onInitialTaskOpened?: () => void }) {
  const { tasksRead, milestonesRead } = project.capabilities;
  const store = useTasks(useCallback(() => (tasksRead ? all<Task>(`/projects/${project.id}/tasks`) : Promise.resolve([])), [project.id, tasksRead]));
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const loadMilestones = useCallback(() => { if (milestonesRead) void all<Milestone>(`/projects/${project.id}/milestones`).then(setMilestones).catch(() => {}); }, [project.id, milestonesRead]);
  useEffect(loadMilestones, [loadMilestones]);
  // Read once: the address says which task to open, and the person moves on from there.
  const [first] = useState({ task: initialTaskId, create: !!initialCreateTask && !!project.capabilities.tasksCreate });
  useEffect(() => { if (first.task || first.create) onInitialTaskOpened?.(); }, [first, onInitialTaskOpened]);
  const context = useMemo(() => contextOf(project, people, milestones), [project, people, milestones]);
  return <TaskWorkspace store={store} me={userId} people={people} context={context} memory={`maple-tasks:${project.id}`} start={{ view: "board", by: "status" }} openAtStart={first.task} newAtStart={first.create} onMilestones={loadMilestones} />;
}
