"use client";

import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Project } from "./api";
import { projectReadiness } from "./project-setup-readiness";

export default function ProjectReadiness({project,onNavigate}:{project:Project;onNavigate:(tab:string,field?:string)=>void}) {
  if (["completed", "archived"].includes(project.status)) return null;
  const checks=projectReadiness(project),missing=checks.filter(check=>!check.done);
  if(project.status==="active"&&!missing.length)return null;
  const canEdit=project.capabilities.updateProject;
  return <section aria-label="Project setup" className="mb-5 rounded-lg border bg-muted/20 px-4 py-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-medium">{missing.length?`${missing.length} setup details remaining`:"Ready to start"}</p>
      {!missing.length&&canEdit&&<Button size="sm" variant="outline" onClick={()=>onNavigate("overview","project-status")}>Set project status</Button>}
      {!!missing.length&&<div className="flex flex-wrap gap-2">{missing.map(check=>{
        const editable=canEdit&&(check.key==="scope"?project.capabilities.scope:check.key==="lead"?project.capabilities.manageMembers:true);
        const label=check.key==="scope"?"Add scope":check.key==="lead"?"Assign lead":check.key==="startDate"?"Set start date":"Set due date";
        return editable?<Button key={check.key} size="sm" variant="outline" onClick={()=>onNavigate("overview",check.field)}>{label}</Button>:<span key={check.key} className="rounded-md border px-2 py-1 text-xs text-muted-foreground">{label}</span>;
      })}</div>}
    </div>
    <details className="mt-2"><summary className="cursor-pointer text-xs text-muted-foreground">Setup checklist · {checks.length-missing.length}/{checks.length}</summary><ul className="mt-3 grid gap-2 sm:grid-cols-2">{checks.map(check=>{const Icon=check.done?Check:Circle;return <li key={check.key} className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-3.5" aria-hidden="true"/>{check.label}<span className="sr-only">{check.done?": complete":": needs confirmation"}</span></li>;})}</ul></details>
  </section>;
}
