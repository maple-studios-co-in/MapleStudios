"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { FileText, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { sessionFetch } from "@/lib/admin/session-client";
import { requireTeamSuccess } from "../team/api";
import { message } from "../business/api";
import { contentApi } from "./api";
import { SourceRights, sourceUpload, sourcePurposes, type ImportedSource } from "./TopicImport";

export default function TopicReferences({root,ideaId,revision,canEdit,onUpdated}:{root:string;ideaId:string;revision:number;canEdit:boolean;onUpdated:()=>Promise<void>|void}){
 const [references,setReferences]=useState<ImportedSource[]>([]),[page,setPage]=useState(1),[pages,setPages]=useState(1),[loading,setLoading]=useState(true);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[showUpload,setShowUpload]=useState(false),[file,setFile]=useState<File>();
 const [owner,setOwner]=useState(''),[purpose,setPurpose]=useState('visual_inspiration'),[rights,setRights]=useState('');
 const [preview,setPreview]=useState<{source:ImportedSource;url?:string}>();
 const path=`/ideas/${encodeURIComponent(ideaId)}/references`;
 useEffect(()=>{let active=true;setLoading(true);contentApi<{references:ImportedSource[];meta:{pages:number}}>(root+path+`?page=${page}`).then(result=>{if(active){setReferences(result.references);setPages(result.meta.pages);setError('');}}).catch(e=>{if(active)setError(message(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[root,path,page,revision]);
 useEffect(()=>()=>{if(preview?.url)URL.revokeObjectURL(preview.url);},[preview]);
 async function open(source:ImportedSource){setBusy(true);setError('');try{if(source.asset){const response=await sessionFetch(`/api/v2/content${root}/source-imports/${source._id}/asset`);await requireTeamSuccess(response);const blob=await response.blob();setPreview({source,url:URL.createObjectURL(blob)});}else{const result=await contentApi<{source:ImportedSource}>(root+`/source-imports/${source._id}`);setPreview({source:result.source});}}catch(e){setError(message(e));}finally{setBusy(false);}}
 return <section className="space-y-3" aria-label="Topic references"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">References</h3>{canEdit&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>setShowUpload(!showUpload)}><ImagePlus className="size-4"/>{showUpload?'Close upload':'Add visual'}</Button>}</div>
  <p className="text-xs leading-5 text-muted-foreground">Sources and initial visuals stay reference-only. Adding a reference does not publish it or send it to an AI provider.</p>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {loading?<p role="status" className="text-sm text-muted-foreground">Loading references…</p>:references.length?<ul className="divide-y rounded-lg border px-3">{references.map(source=><li key={source._id} className="space-y-2 py-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-words text-sm font-medium">{source.name}</p><p className="mt-1 text-xs text-muted-foreground">{sourcePurposes.find(([key])=>key===source.purpose)?.[1]} · {source.owner}</p></div><Badge variant="outline" className="shrink-0">Reference only</Badge></div><p className="break-words text-xs leading-5 text-muted-foreground">{source.rightsDeclaration}</p><Button size="sm" variant="ghost" disabled={busy} onClick={()=>void open(source)}><FileText className="size-4"/>View {source.asset?'visual':'extraction'}</Button></li>)}</ul>:<p className="text-sm text-muted-foreground">No imported sources or visual references yet.</p>}
  {pages>1&&<div className="flex items-center justify-between"><Button size="sm" variant="outline" disabled={page===1||loading} onClick={()=>setPage(p=>p-1)}>Previous</Button><span className="text-xs text-muted-foreground">Page {page} of {pages}</span><Button size="sm" variant="outline" disabled={page===pages||loading} onClick={()=>setPage(p=>p+1)}>Next</Button></div>}
  {preview&&<div className="space-y-3 rounded-lg border bg-muted/20 p-3"><div className="flex items-center justify-between gap-3"><p className="break-words text-sm font-medium">{preview.source.name}</p><Button type="button" size="sm" variant="ghost" onClick={()=>setPreview(undefined)}>Close preview</Button></div>{preview.url?preview.source.asset?.mime==='video/mp4'?<video src={preview.url} controls preload="metadata" className="max-h-80 w-full rounded-md"/>:<Image unoptimized width={800} height={600} src={preview.url} alt={preview.source.name} className="max-h-80 w-full rounded-md object-contain"/>:<div className="max-h-64 space-y-3 overflow-y-auto" tabIndex={0}>{preview.source.sections.map(section=><div key={section.id}><p className="text-xs font-medium text-muted-foreground">{section.locator}</p><p className="whitespace-pre-wrap break-words text-sm leading-6">{section.text}</p></div>)}</div>}</div>}
  {showUpload&&<form className="space-y-4 rounded-lg border p-3" onSubmit={async e=>{e.preventDefault();if(!file)return;setBusy(true);setError('');try{await sourceUpload(root,path,file,{owner,purpose,rightsDeclaration:rights},revision);setShowUpload(false);setFile(undefined);await onUpdated();}catch(err){setError(message(err));}finally{setBusy(false);}}}><label className="grid gap-2 text-sm">Initial image or video<Input type="file" required accept="image/jpeg,image/png,image/webp,video/mp4" disabled={busy} onChange={e=>setFile(e.target.files?.[0])}/><span className="text-xs text-muted-foreground">JPEG, PNG, WebP or MP4 · up to 25 MiB · 10 visuals per topic</span></label><SourceRights owner={owner} onOwner={setOwner} purpose={purpose} onPurpose={setPurpose} rights={rights} onRights={setRights} disabled={busy}/><Button disabled={busy||!file} className="w-full">{busy?'Uploading reference…':'Add reference-only visual'}</Button></form>}
 </section>;
}
