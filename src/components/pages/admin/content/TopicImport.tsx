"use client";
import { useState, type ReactNode } from "react";
import { FileText, Link2, PenLine, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { sessionFetch } from "@/lib/admin/session-client";
import { requireTeamSuccess } from "../team/api";
import { message } from "../business/api";
import { contentApi } from "./api";
import {selectClass,checkboxClass} from "./studio/types";

export type ImportedSource={_id:string;revision:number;name:string;kind:string;url?:string;owner:string;purpose:string;rightsDeclaration:string;sha256:string;parserVersion:string;sections:{id:string;locator:string;text:string}[];referenceOnly:true;asset?:{id:string;mime:string;size:number}};
export const sourcePurposes=[['factual_evidence','Factual evidence'],['visual_inspiration','Visual inspiration'],['brand_rules','Brand rules'],['licensed_material','Licensed material']] as const;
export async function sourceUpload(root:string,path:string,file:File,metadata:{owner:string;purpose:string;rightsDeclaration:string},revision?:number){
 const suffix=file.name.split('.').pop()?.toLowerCase();
 const mime=revision===undefined?({pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',md:'text/markdown',markdown:'text/markdown'}[suffix??'']):file.type;
 if(!mime)throw Error('Choose a supported file type.');
 const limit=(revision===undefined?10:25)*1024*1024;
 if(file.size<1||file.size>limit)throw Error(`Choose a file smaller than ${revision===undefined?10:25} MiB.`);
 const response=await sessionFetch('/api/v2/content'+root+path,{method:'POST',headers:{'content-type':revision===undefined?'application/octet-stream':mime,'X-Source-Mime':mime,'X-Source-Name':encodeURIComponent(file.name),'X-Source-Metadata':encodeURIComponent(JSON.stringify(metadata)),...(revision===undefined?{}:{'X-Topic-Revision':String(revision)})},body:file});
 await requireTeamSuccess(response);return response.json();
}
export default function TopicImport({root,write,onCreated,onBusyChange,writeOnly=false}:{writeOnly?:boolean;root:string;write:ReactNode;onCreated:()=>Promise<void>|void;onBusyChange:(value:boolean)=>void}){
 const [mode,setMode]=useState<'write'|'upload'|'url'>('write'),[file,setFile]=useState<File>(),[url,setUrl]=useState('');
 const [owner,setOwner]=useState(''),[purpose,setPurpose]=useState('factual_evidence'),[rights,setRights]=useState('');
 const [source,setSource]=useState<ImportedSource>(),[title,setTitle]=useState(''),[angle,setAngle]=useState(''),[share,setShare]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const working=(value:boolean)=>{setBusy(value);onBusyChange(value);};
 async function extract(){
  working(true);setError('');
  try{const metadata={owner,purpose,rightsDeclaration:rights};const result=mode==='upload'?await sourceUpload(root,'/source-imports/file',file!,metadata):await contentApi<{source:ImportedSource}>(root+'/source-imports/url','POST',{url,...metadata});
   const parsed=result.source as ImportedSource;setSource(parsed);setTitle(parsed.name.replace(/\.(pdf|docx|txt|md|markdown)$/i,'').slice(0,240));setAngle(parsed.sections.map(s=>s.text).join('\n\n').slice(0,2000));setShare(false);
  }catch(e){setError(message(e));}finally{working(false);}
 }
 return <div className="space-y-4">
  {!writeOnly&&<div className="studio-segments flex gap-1 rounded-lg p-1" aria-label="Topic entry method">{([{value:'write',label:'Write',Icon:PenLine},{value:'upload',label:'Upload document',Icon:Upload},{value:'url',label:'Paste URL',Icon:Link2}] as const).map(({value,label,Icon})=><Button key={value} type="button" size="sm" variant={mode===value?'secondary':'ghost'} aria-pressed={mode===value} disabled={busy} className="flex-1" onClick={()=>{setMode(value);setSource(undefined);setError('');}}><Icon className="size-4"/><span>{label}</span></Button>)}</div>}
  {mode==='write'?write:<>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   {!source?<form className="space-y-4" onSubmit={e=>{e.preventDefault();void extract();}}>
    {mode==='upload'?<label className="grid gap-2 text-sm">Source document<Input type="file" required disabled={busy} accept=".pdf,.docx,.txt,.md,.markdown" onChange={e=>setFile(e.target.files?.[0])}/><span className="text-xs leading-5 text-muted-foreground">PDF, DOCX, TXT or Markdown · up to 10 MiB. Text-based PDFs only; scanned pages need OCR before upload.</span></label>:<label className="grid gap-2 text-sm">Public source URL<Input type="url" required maxLength={2000} value={url} disabled={busy} placeholder="https://example.com/article" onChange={e=>setUrl(e.target.value)}/><span className="text-xs leading-5 text-muted-foreground">Use a public web page. Export private Google documents and upload the file.</span></label>}
    <SourceRights owner={owner} onOwner={setOwner} purpose={purpose} onPurpose={setPurpose} rights={rights} onRights={setRights} disabled={busy}/>
    <p className="text-xs leading-5 text-muted-foreground">Review the extracted text before creating a topic. The original document is not retained; the extraction stays private to you until you confirm.</p>
    <Button className="w-full" disabled={busy||(mode==='upload'&&!file)}><FileText className="size-4"/>{busy?'Extracting source…':'Preview source'}</Button>
   </form>:<form className="space-y-4" onSubmit={async e=>{e.preventDefault();working(true);setError('');try{await contentApi(root+`/source-imports/${source._id}/confirm`,'POST',{revision:source.revision,title,angle,shareWithProject:share});await onCreated();}catch(err){setError(message(err));}finally{working(false);}}}>
    <div className="space-y-2"><h3 className="text-sm font-semibold">Source preview</h3><p className="break-words text-xs text-muted-foreground">{source.name} · {source.sections.length} sections · {source.owner}</p><div className="max-h-52 space-y-4 overflow-y-auto rounded-lg border bg-muted/20 p-3" tabIndex={0} aria-label="Extracted source text">{source.sections.map(section=><div key={section.id}><p className="mb-1 text-xs font-medium text-muted-foreground">{section.locator}</p><p className="whitespace-pre-wrap break-words text-sm leading-6">{section.text}</p></div>)}</div></div>
    <label className="grid gap-2 text-sm">Topic title<Input required maxLength={240} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="grid gap-2 text-sm">Confirmed brief / angle<Textarea required maxLength={2000} className="min-h-32" value={angle} disabled={busy} onChange={e=>setAngle(e.target.value)}/><span className="text-xs text-muted-foreground">Edit the extraction into the brief you want the team to use. Source claims still need review.</span></label>
    <label className="flex items-start gap-2 text-sm leading-5"><input type="checkbox" className={checkboxClass+" mt-0.5"} required checked={share} disabled={busy} onChange={e=>setShare(e.target.checked)}/><span>Share this source and confirmed brief with people who can access topics in this project.</span></label>
    <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setSource(undefined)}>Choose another source</Button><Button disabled={busy||!share}>{busy?'Creating topic…':'Confirm & create topic'}</Button></div>
   </form>}
  </>}
 </div>;
}
export function SourceRights({owner,onOwner,purpose,onPurpose,rights,onRights,disabled}:{owner:string;onOwner:(value:string)=>void;purpose:string;onPurpose:(value:string)=>void;rights:string;onRights:(value:string)=>void;disabled:boolean}){
 return <><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-sm">Source owner<Input required maxLength={240} value={owner} disabled={disabled} placeholder="Person or organization" onChange={e=>onOwner(e.target.value)}/></label><label className="grid gap-2 text-sm">Reference purpose<select required className={selectClass+" w-auto max-w-full"} value={purpose} disabled={disabled} onChange={e=>onPurpose(e.target.value)}>{sourcePurposes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></div><label className="grid gap-2 text-sm">Rights / permission notes<Textarea required maxLength={1000} value={rights} disabled={disabled} placeholder="For example: our own material, or reference only with no permission to republish." onChange={e=>onRights(e.target.value)}/></label></>;
}
