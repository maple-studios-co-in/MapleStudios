"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { canAccess } from "@/lib/admin/permissions";
import { useAdmin } from "../AdminShell";
import { message } from "../business/api";
import { contentApi, formatInstant } from "../content/api";

type Example = {itemId:string;channel:string;version:number;title:string;format:string;script:string;caption:string;excluded:boolean};
type Feedback = {_id:string;createdAt:string;outcome:string;reason:string;tags:string[];ideaId?:string;itemId?:string};
export default function LearningEvidence({root,refreshKey,onChanged}:{root:string;refreshKey:string;onChanged:()=>Promise<void>}) {
  const {account}=useAdmin();
  const [examples,setExamples]=useState<Example[]>([]),[feedback,setFeedback]=useState<Feedback[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const read=canAccess(account,"learning","read"),contentRead=canAccess(account,"content","read"),edit=canAccess(account,"learning","activate");
  const load=useCallback(async()=>{
    if(!read)return;
    const requests=[contentApi<{feedback:Feedback[]}>(root+"/feedback").then(value=>setFeedback(value.feedback))];
    if(contentRead)requests.push(contentApi<{examples:Example[]}>(root+"/examples").then(value=>setExamples(value.examples)));
    const results=await Promise.allSettled(requests),failed=results.find(result=>result.status==='rejected');
    if(failed?.status==='rejected')throw failed.reason;
  },[root,read,contentRead]);
  useEffect(()=>{setError("");void load().catch(error=>setError(message(error)));},[load,refreshKey]);
  async function toggle(example:Example){setBusy(true);setError("");try{await contentApi(`${root}/examples/${example.itemId}/${example.channel}/${example.version}`,"POST",{excluded:!example.excluded});await load();await onChanged();}catch(error){setError(message(error));}finally{setBusy(false);}}
  if(!read)return null;
  return <div className="space-y-5">
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {contentRead&&<Card><CardContent className="space-y-3"><h3 className="font-semibold">Approved examples</h3><p className="text-sm text-muted-foreground">Eligible examples guide style when learning is enabled. Current generation settings limit how many are used. Excluding an example also suspends preferences derived from it.</p>
      {examples.map(example=><article key={`${example.itemId}:${example.channel}:${example.version}`} className="space-y-2 rounded-md border p-3"><div className="flex flex-wrap justify-between gap-2"><h4 className="text-sm font-medium">{example.title}</h4><span className="text-xs text-muted-foreground">{example.channel} · {example.format} · version {example.version} · {example.excluded?"Excluded":"Eligible"}</span></div><details className="text-sm"><summary className="cursor-pointer">Read approved excerpt</summary><p className="mt-2 whitespace-pre-wrap">{example.script}</p><p className="mt-2 whitespace-pre-wrap text-muted-foreground">{example.caption}</p></details>{edit&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void toggle(example)}>{example.excluded?"Include in future learning":"Exclude from learning"}</Button>}</article>)}
      {!examples.length&&<p className="text-sm text-muted-foreground">Approved content will appear here.</p>}
    </CardContent></Card>}
    <Card><CardContent className="space-y-3"><h3 className="font-semibold">Feedback history</h3><p className="text-sm text-muted-foreground">Recent feedback stays attached to the topic or reviewed version it describes.</p>{feedback.map(entry=><article className="space-y-1 rounded-md border p-3 text-sm" key={entry._id}><div className="flex flex-wrap justify-between gap-2"><strong className="font-medium">{entry.outcome.replaceAll('_',' ')}</strong><time className="text-xs text-muted-foreground" dateTime={entry.createdAt}>{formatInstant(entry.createdAt)}</time></div>{entry.reason&&<p>{entry.reason}</p>}{entry.tags.length>0&&<p className="text-xs text-muted-foreground">{entry.tags.map(tag=>tag.replaceAll('_',' ')).join(' · ')}</p>}<details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Feedback reference</summary><p className="break-all">{entry._id}</p></details></article>)}{!feedback.length&&<p className="text-sm text-muted-foreground">No editorial feedback yet.</p>}</CardContent></Card>
  </div>;
}
