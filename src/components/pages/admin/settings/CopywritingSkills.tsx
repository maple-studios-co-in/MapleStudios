"use client";
import {useEffect,useId,useState} from 'react';
import {BookOpen,Upload} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Badge} from '@/components/ui/badge';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {contentApi} from '../content/api';
import {validateSkillFile,type CopywritingSkill,type CopywritingSkills} from '../content/copywriting';
import {useCreativeDirty} from './creative-edit-context';
type Draft={name:string;filename:string;markdown:string};
const message=(e:unknown)=>e instanceof Error?e.message:'Could not update copywriting skills.';
export default function CopywritingSkills({projectId,readOnly=false}:{projectId:string;readOnly?:boolean}){
 const id=useId(),path=`/projects/${projectId}/copywriting/skills`;
 const [data,setData]=useState<CopywritingSkills>(),[queue,setQueue]=useState<Draft[]>([]),[editing,setEditing]=useState<{id:string;draft:Draft}>(),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useCreativeDirty('copywriting-skills',busy||queue.length>0||!!editing);
 useEffect(()=>{let live=true;void contentApi<CopywritingSkills>(path).then(d=>{if(live)setData(d);}).catch(e=>{if(live)setError(message(e));});return()=>{live=false;};},[path]);
 const propose=!!data?.capabilities.propose&&!readOnly&&!busy,activate=!!data?.capabilities.activate&&!readOnly&&!busy;
 async function loadFiles(files:File[]){
  setError('');setNotice('');setBusy(true);
  try{
   if(files.length+queue.length+(data?.skills.length??0)>24)throw Error('A project can have up to 24 copywriting skills.');
   for(const f of files)validateSkillFile(f.name,f.size);
   const drafts=await Promise.all(files.map(async f=>({name:f.name.replace(/\.md$/i,''),filename:f.name,markdown:await f.text()})));
   if(drafts.some(d=>!d.markdown.trim()||new TextEncoder().encode(d.markdown).length>16000))throw Error('Each skill must contain text and fit within 16,000 bytes.');
   setQueue(current=>[...current,...drafts]);
  }catch(e){setError(message(e));}finally{setBusy(false);}
 }
 async function importQueue(){
  if(!data)return;setBusy(true);setError('');setNotice('');let current=data;let count=0;
  try{for(const draft of queue){current=await contentApi<CopywritingSkills>(path,'POST',{revision:current.revision,...draft});setData(current);count++;setQueue(items=>items.slice(1));}setNotice(`${count} skill${count===1?'':'s'} imported for approval.`);}
  catch(e){setError(`${count?`${count} imported. Remaining files are still queued. `:''}${message(e)}`);}finally{setBusy(false);}
 }
 async function change(skill:CopywritingSkill,status?:'active'|'disabled'){
  if(!data)return;setBusy(true);setError('');setNotice('');
  try{setData(await contentApi<CopywritingSkills>(`${path}/${skill.id}${status?'/decision':''}`,status?'POST':'PUT',status?{revision:data.revision,status}:{revision:data.revision,...editing?.draft}));if(!status)setEditing(undefined);setNotice(status==='active'?'Skill approved and enabled.':status==='disabled'?'Skill disabled.':'New version saved for approval.');}catch(e){setError(message(e));}finally{setBusy(false);}
 }
 return <section className="space-y-5" aria-labelledby={`${id}-title`}>
  <div className="rounded-xl border bg-card p-5"><h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold"><BookOpen className="size-4"/>Copywriting skills</h3><p className="mt-2 text-sm text-muted-foreground">Add several Markdown playbooks for this project. Approved, enabled skills guide the script assistant alongside the brand and topic. They guide expression; they do not establish facts.</p><p className="mt-2 text-xs text-muted-foreground">New imports and edits need approval before use. Changes never rewrite existing scripts.</p></div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
  {!data&&!error&&<p role="status" className="text-sm text-muted-foreground">Loading project skills…</p>}
  {data&&<>
   {data.capabilities.propose&&!readOnly&&<div className="space-y-3 rounded-xl border p-4"><label htmlFor={`${id}-files`} className="flex items-center gap-2 text-sm font-medium"><Upload className="size-4"/>Import Markdown skills</label><Input id={`${id}-files`} type="file" multiple accept=".md,text/markdown" disabled={!propose||!!editing} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';if(files.length)void loadFiles(files);}}/><p className="text-xs text-muted-foreground">Select multiple .md files. Up to 24 skills per project, 16 KB per file. Review the text before importing.</p></div>}
   {queue.length>0&&<div className="space-y-3 rounded-xl border bg-muted/20 p-4"><h4 className="font-medium">Ready to import · {queue.length}</h4>{queue.map((draft,index)=><details key={`${draft.filename}-${index}`} className="rounded-lg border bg-background p-3"><summary className="cursor-pointer text-sm font-medium">{draft.filename}</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{draft.markdown}</pre><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>setQueue(items=>items.filter((_,i)=>i!==index))}>Remove from queue</Button></details>)}<div className="flex flex-wrap gap-2"><Button type="button" disabled={!propose} onClick={()=>void importQueue()}>Import {queue.length} for approval</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setQueue([])}>Discard queued files</Button></div></div>}
   {!data.skills.length&&<p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No copywriting skills yet. The assistant can still use the project brand and saved topic context.</p>}
   {data.skills.map(skill=><article key={skill.id} className="space-y-3 rounded-xl border bg-card p-4"><header className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-medium">{skill.name}</h4><p className="text-xs text-muted-foreground">{skill.filename} · Version {skill.version}</p></div><Badge variant={skill.status==='active'?'secondary':'outline'}>{skill.status==='active'?'Approved · enabled':skill.status==='proposed'?'Awaiting approval':'Disabled'}</Badge></header>
    {editing?.id===skill.id?<div className="space-y-3"><label className="grid gap-2 text-sm">Skill name<Input maxLength={100} value={editing.draft.name} disabled={busy} onChange={e=>setEditing({...editing,draft:{...editing.draft,name:e.target.value}})}/></label><label className="grid gap-2 text-sm">Markdown text<Textarea className="min-h-64 font-mono text-xs" value={editing.draft.markdown} maxLength={16000} disabled={busy} onChange={e=>setEditing({...editing,draft:{...editing.draft,markdown:e.target.value}})}/></label><p className="text-xs text-muted-foreground">Saving creates a new version and removes its current approval.</p><div className="flex flex-wrap gap-2"><Button type="button" disabled={!propose||!editing.draft.name.trim()||!editing.draft.markdown.trim()||new TextEncoder().encode(editing.draft.markdown).length>16000} onClick={()=>void change(skill)}>Save for approval</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>setEditing(undefined)}>Discard edits</Button></div></div>:<details><summary className="cursor-pointer text-sm">Preview Markdown</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-xs">{skill.markdown}</pre></details>}
    {skill.versions.length>0&&<details><summary className="cursor-pointer text-xs text-muted-foreground">Previous versions · {skill.versions.length}</summary>{skill.versions.map(version=><details key={version.version} className="mt-2 rounded-lg border p-3"><summary className="cursor-pointer text-xs">Version {version.version} · {version.status}</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{version.markdown}</pre></details>)}</details>}
    <div className="flex flex-wrap gap-2">{data.capabilities.propose&&!readOnly&&<Button type="button" size="sm" variant="outline" disabled={!propose||!!editing||queue.length>0} onClick={()=>setEditing({id:skill.id,draft:{name:skill.name,filename:skill.filename,markdown:skill.markdown}})}>Edit skill</Button>}{data.capabilities.activate&&!readOnly&&<>{skill.status!=='active'&&<Button type="button" size="sm" disabled={!activate||!!editing||queue.length>0} onClick={()=>void change(skill,'active')}>{skill.status==='proposed'?'Approve & enable':'Enable skill'}</Button>}{skill.status!=='disabled'&&<Button type="button" size="sm" variant="outline" disabled={!activate||!!editing||queue.length>0} onClick={()=>void change(skill,'disabled')}>Disable skill</Button>}</>}</div>
   </article>)}
   {!data.capabilities.propose&&<p className="text-xs text-muted-foreground">Your project access allows viewing skills. Ask a project manager to import or update them.</p>}
  </>}
 </section>;
}
