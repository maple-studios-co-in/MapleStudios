"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { Card } from "../cms/ui";
import { reportingTree, type ReportingNode } from "./reporting-tree";
import type { Employee } from "./api";

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();

function Person({ node, me }: { node: ReportingNode; me?: string }) {
  const [open, setOpen] = useState(true);
  const { person, reports } = node;
  const count = `${reports.length} ${reports.length === 1 ? "person reports" : "people report"} to them`;
  return (
    <li>
      <div className={`flex items-center gap-3 rounded-lg border p-3 ${person.left ? "border-dashed border-amber-600" : "border-border"}`}>
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{initials(person.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium">{person.name}{person.id === me ? " (you)" : ""}</span>
          <span className="block break-words text-sm text-muted-foreground">{person.title || "Job title not set"}</span>
          {person.left ? <span className="mt-1 block text-sm text-amber-900">No longer here. The people below need a new manager.</span> : null}
        </span>
        {reports.length ? (
          <button type="button" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} who reports to ${person.name}`} title={count} onClick={() => setOpen(!open)}
            className="flex h-10 shrink-0 items-center gap-1 rounded-md px-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            {reports.length}<ChevronRight aria-hidden="true" className={`size-4 transition-transform ${open ? "rotate-90" : ""}`} />
          </button>
        ) : null}
      </div>
      {reports.length && open ? (
        <ul className="ml-3 mt-2 space-y-2 border-l border-border pl-3 sm:ml-8 sm:pl-5" aria-label={`Reports to ${person.name}`}>
          {reports.map((child) => <Person key={child.person.id} node={child} me={me} />)}
        </ul>
      ) : null}
    </li>
  );
}

/** Names and titles only. Contract, pay and leave details never belong here. */
export default function OrgChart({ employees, me, canEdit }: { employees: Employee[]; me?: string; canEdit: boolean }) {
  const { trees, alone } = reportingTree(employees);
  return (
    <Card>
      {trees.length ? (
        <ul className="space-y-4" aria-label="Organisation chart">{trees.map((node) => <Person key={node.person.id} node={node} me={me} />)}</ul>
      ) : (
        <div>
          <h2 className="font-medium">No reporting lines yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">{canEdit ? "Go to People, press Edit record on someone, and choose who they report to." : "An administrator sets who reports to whom."}</p>
        </div>
      )}
      {trees.length && alone.length ? (
        <section className="mt-6 border-t border-border pt-5" aria-label="Not in the chart yet">
          <h2 className="text-sm font-medium">Not in the chart yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">{alone.map((e) => e.name).join(", ")}</p>
        </section>
      ) : null}
    </Card>
  );
}
