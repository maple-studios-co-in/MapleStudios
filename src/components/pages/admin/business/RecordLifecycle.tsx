"use client";
import { useState } from "react";
import { teamRequest } from "../team/api";
import { api, message } from "./api";
import { Btn } from "./WorkspaceForm";
import { Confirm } from "../cms/ui";
export default function RecordLifecycle({path,revision,archived,capabilities,reload,voidable}:{path:string;revision:number;archived?:boolean;capabilities?:Record<string,boolean|undefined>;reload:()=>void;voidable?:boolean}) {
  const [action,setAction]=useState<string>(), [error,setError]=useState(""), [busy,setBusy]=useState(false), [reason,setReason]=useState("");
  async function save() {
    if(!action)return;
    setBusy(true); setError("");
    try {
      await (path.startsWith("/team/")?teamRequest:api)(path+(action==="delete"?"":"/"+action),action==="delete"?"DELETE":"POST",{revision,...(action==="void"?{reason}:{})});
      setAction(undefined); reload();
    } catch(e) { setError(message(e)); setAction(undefined); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap items-center gap-2">
    {voidable&&capabilities?.void?<><input className="rounded border p-2 text-sm" aria-label="Reason for voiding payroll" placeholder="Reason for voiding" value={reason} onChange={e=>setReason(e.target.value)}/><Btn type="button" disabled={busy||!reason.trim()} onClick={()=>setAction("void")}>Void unpaid payroll</Btn></>:null}
    {capabilities?.[archived?"restore":"archive"]?<Btn type="button" disabled={busy} onClick={()=>setAction(archived?"restore":"archive")}>{archived?"Restore":"Archive"}</Btn>:null}
    {capabilities?.delete?<Btn type="button" disabled={busy} onClick={()=>setAction("delete")}>Delete</Btn>:null}
    {error?<p role="alert" className="text-sm text-red-800">{error}</p>:null}
    {action?<Confirm confirmLabel={action.charAt(0).toUpperCase()+action.slice(1)} title={action.charAt(0).toUpperCase()+action.slice(1)+" this record?"} body={action==="delete"?"Dependent or finalized records cannot be deleted. Retained history remains protected.":"The record and its history will be retained."} onCancel={()=>setAction(undefined)} onConfirm={save}/>:null}
  </div>;
}
