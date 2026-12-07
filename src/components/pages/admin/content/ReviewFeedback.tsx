"use client";
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {contentApi,type Item,type Variant} from './api';
import {checkboxClass} from './studio/types';
const choices={shorter:'Shorter',clearer:'Clearer',less_hype:'Less hype',stronger_sources:'Stronger sources',more_practical:'More practical',avoid_repetition:'Avoid repetition'};
export default function ReviewFeedback({item,variant}:{item:Item;variant:Variant}){
 const [tags,setTags]=useState<string[]>([]),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 return <form className="space-y-3 rounded-md border p-3" onSubmit={async e=>{e.preventDefault();setBusy(true);setNotice('');try{await contentApi(`/projects/${item.projectId}/editorial/feedback`,'POST',{eventId:crypto.randomUUID(),itemId:item.id,itemRevision:item.revision,channel:variant.channel,version:variant.snapshot?.version??variant.revision,outcome:['approved','published'].includes(variant.status)?'approved':'changes_requested',tags,reason});setNotice('Review feedback recorded for this exact version.');setTags([]);setReason('');}catch(e){setNotice(e instanceof Error?e.message:'Could not save feedback.');}finally{setBusy(false);}}}><h4 className="font-medium">Review feedback</h4><p className="text-xs text-muted-foreground">Record editorial feedback for version {variant.snapshot?.version??variant.revision}. Learning rule activation remains a separate action in Settings.</p><div className="flex flex-wrap gap-3">{Object.entries(choices).map(([key,label])=><label className="flex items-center gap-2 text-sm" key={key}><input type="checkbox" className={checkboxClass} checked={tags.includes(key)} onChange={e=>setTags(v=>e.target.checked?[...v,key]:v.filter(t=>t!==key))}/>{label}</label>)}</div><Textarea aria-label="Feedback reason" value={reason} maxLength={2000} onChange={e=>setReason(e.target.value)} placeholder="What should be retained or changed?"/><Button type="submit" disabled={busy||(!reason.trim()&&!tags.length)}>Save review feedback</Button>{notice?<p role="status" className="text-sm">{notice}</p>:null}</form>;
}
