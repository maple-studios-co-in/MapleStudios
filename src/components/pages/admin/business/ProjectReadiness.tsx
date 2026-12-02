"use client";

import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Project } from "./api";
import { projectReadiness } from "./project-setup-readiness";

export default function ProjectReadiness({
  project,
  onNavigate,
}: {
  project: Project;
  onNavigate: (tab: string, field?: string) => void;
}) {
  if (["completed", "archived"].includes(project.status)) return null;
  const checks = projectReadiness(project);
  const missing = checks.filter((check) => !check.done);
  if (project.status === "active" && !missing.length) return null;
  const canEdit = project.capabilities.updateProject;
  const hasActions =
    (!missing.length && canEdit) ||
    project.capabilities.tasksRead ||
    project.capabilities.milestonesRead ||
    project.capabilities.deliverablesRead ||
    (project.capabilities.documentsRead && project.kind !== "internal") ||
    project.capabilities.viewInfrastructure;

  return (
    <section
      aria-labelledby="project-setup-heading"
      className="mb-6 rounded-xl border border-border p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="project-setup-heading" className="font-semibold">
            {missing.length ? "Finish project setup" : "Ready to start"}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {missing.length
              ? project.status === "active"
                ? "Some setup details still need confirmation. Review them with the project lead."
                : "Confirm these details before moving the project to active. Missing information can stay in draft."
              : "Scope, lead and dates are in place. Move to active when the team is ready."}
          </p>
        </div>
        <span className="text-sm text-muted-foreground">
          {checks.length - missing.length} of {checks.length} ready
        </span>
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {checks.map((check) => {
          const editable =
            canEdit &&
            (check.key === "scope"
              ? project.capabilities.scope
              : check.key === "lead"
                ? project.capabilities.manageMembers
                : true);
          const Icon = check.done ? Check : Circle;
          return (
            <li
              key={check.key}
              className="flex min-h-9 items-center gap-2 text-sm"
            >
              <Icon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
              {editable && !check.done ? (
                <button
                  type="button"
                  className="rounded-sm text-left underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                  onClick={() => onNavigate("overview", check.field)}
                >
                  {check.key === "scope"
                    ? "Add scope"
                    : check.key === "lead"
                      ? "Assign a project lead"
                      : check.key === "startDate"
                        ? "Set start date"
                        : "Confirm due date"}
                </button>
              ) : (
                <span>
                  {check.done
                    ? check.label
                    : check.key === "lead"
                      ? "Project lead not assigned"
                      : check.key === "scope"
                        ? "Scope not confirmed"
                        : check.key === "startDate"
                          ? "Start date not confirmed"
                          : "Due date needs confirmation"}
                  <span className="sr-only">
                    {check.done
                      ? ": complete"
                      : ": needs confirmation by a project manager"}
                  </span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {hasActions && (
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
          {!missing.length && canEdit && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("overview", "project-status")}
            >
              Review project status
            </Button>
          )}
          {(project.capabilities.tasksRead ||
            project.capabilities.milestonesRead) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("work-board")}
            >
              Plan work
            </Button>
          )}
          {project.capabilities.deliverablesRead && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("deliverables")}
            >
              Review deliverables
            </Button>
          )}
          {project.capabilities.documentsRead &&
            project.kind !== "internal" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigate("client-drafts")}
              >
                Client documents
              </Button>
            )}
          {project.capabilities.viewInfrastructure && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("inventory")}
            >
              Review inventory
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
