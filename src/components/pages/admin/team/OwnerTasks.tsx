"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHead, Field, Input, Select } from "../business/WorkspaceForm";
import { ErrorBox } from "../business/shared";
import { today } from "../business/api";
import { teamRequest } from "./api";

type Task = {id:string;title:string;projectId:string;assigneeId?:string;status:string;dueDate:string;priority:string;archived?:boolean};
type TaskPage = {items:Task[];projects:{id:string;title:string;status:string}[];people:{id:string;name:string}[];meta:{page:number;pages:number;total:number;limit:number}};
const statuses = ["backlog","ready","in-progress","blocked","in-review","done"];

export default function OwnerTasks() {
  const [data,setData] = useState<TaskPage>();
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);
  const [page,setPage] = useState(1);
  const [refresh,setRefresh] = useState(0);
  const [project,setProject] = useState("");
  const [assignee,setAssignee] = useState("");
  const [status,setStatus] = useState("all");
  const [query,setQuery] = useState("");

  useEffect(()=>{
    let current=true;
    setLoading(true); setError("");
    const params = new URLSearchParams({page:String(page),status,q:query});
    if(project) params.set("projectId",project);
    if(assignee) params.set("assigneeId",assignee);
    teamRequest<TaskPage>(`/team/tasks?${params}`).then(result=>{if(current)setData(result);}).catch((e:unknown)=>{if(current){setData(undefined);setError(e instanceof Error?e.message:"Could not load tasks.");}}).finally(()=>{if(current)setLoading(false);});
    return ()=>{current=false;};
  },[page,project,assignee,status,query,refresh]);

  const projects = new Map(data?.projects.map(p=>[p.id,p]));
  const people = new Map(data?.people.map(p=>[p.id,p.name]));
  function reset() {setProject("");setAssignee("");setStatus("all");setQuery("");setPage(1);}
  return <div className="maple-workspace space-y-5 text-foreground">
    <PageHead title="All tasks" sub="Every teammate’s work across all projects, including unassigned and completed tasks."
      action={<Button variant="outline" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>{loading?"Refreshing…":"Refresh tasks"}</Button>} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="Search tasks"><Input type="search" value={query} placeholder="Search task titles" onChange={e=>{setQuery(e.target.value);setPage(1);}} /></Field>
      <Field label="Project"><Select value={project} onChange={e=>{setProject(e.target.value);setPage(1);}} options={[{value:"",label:"All projects"},...(data?.projects??[]).map(p=>({value:p.id,label:p.title}))]} /></Field>
      <Field label="Assignee"><Select value={assignee} onChange={e=>{setAssignee(e.target.value);setPage(1);}} options={[{value:"",label:"Everyone"},{value:"unassigned",label:"Unassigned"},...(data?.people??[]).map(p=>({value:p.id,label:p.name}))]} /></Field>
      <Field label="Status"><Select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}} options={[{value:"all",label:"All statuses"},{value:"open",label:"Open tasks"},...statuses.map(value=>({value,label:value.replaceAll("-"," ")}))]} /></Field>
    </div>
    {project && !["archived","completed"].includes(projects.get(project)?.status??"") && <Button asChild><Link href={`/admin/projects/${project}?tab=work-board&newTask=1`}>Create task in this project</Link></Button>}
    {(project||assignee||status!=="all"||query) && <Button variant="ghost" onClick={reset}>Clear filters</Button>}
    <ErrorBox error={error} />
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading project tasks…</p> : data && <>
      <p role="status" className="text-sm text-muted-foreground">{data.meta.total} tasks · Page {data.meta.page} of {data.meta.pages}</p>
      {data.items.length ? <ul className="divide-y rounded-xl border border-border">
        {data.items.map(task=>{
          const overdue=!!task.dueDate && task.dueDate<today() && task.status!=="done";
          return <li key={task.id} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1"><Link className="break-words font-medium underline decoration-border underline-offset-4 hover:decoration-foreground" href={`/admin/projects/${task.projectId}?tab=work-board&task=${task.id}`}>{task.title}</Link>
                <p className="mt-1 text-sm text-muted-foreground">{projects.get(task.projectId)?.title??"Project unavailable"}</p></div>
              <div className="flex gap-2"><Badge variant={task.status==="blocked"?"outline":"secondary"} className="capitalize">{task.status.replaceAll("-"," ")}</Badge>{task.archived&&<Badge variant="outline">Archived</Badge>}</div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span>{task.assigneeId?(people.get(task.assigneeId)??"Former teammate"):"Unassigned"}</span>
              <span className={overdue?"font-medium text-destructive":undefined}>{task.dueDate?`${overdue?"Overdue · ":"Due "}${new Date(`${task.dueDate}T00:00:00Z`).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})}`:"No due date set"}</span>
              <span className="capitalize">{task.priority} priority</span>
            </div>
          </li>;
        })}
      </ul> : <div className="rounded-xl border border-border p-6"><h2 className="font-medium">No tasks match this view</h2><p className="mt-2 text-sm text-muted-foreground">Clear the filters to see all project tasks.</p></div>}
      <div className="flex items-center justify-between"><Button variant="outline" disabled={page<=1} onClick={()=>setPage(n=>n-1)}>Previous</Button><span className="text-sm text-muted-foreground">{data.meta.page} / {data.meta.pages}</span><Button variant="outline" disabled={page>=data.meta.pages} onClick={()=>setPage(n=>n+1)}>Next</Button></div>
    </>}
  </div>;
}
