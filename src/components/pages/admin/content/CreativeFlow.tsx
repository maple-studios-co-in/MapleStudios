"use client";
import {ArrowRight,CheckCheck,FileText,Image,PenLine,Send} from 'lucide-react';
import type {CreativeStage} from './creative-flow';
export const creativeStages=[
 {id:'brief',label:'Brief',description:'Set the direction and references.',icon:FileText},
 {id:'script',label:'Script',description:'Shape the story for this platform.',icon:PenLine},
 {id:'design',label:'Design',description:'Create visuals or attach your finished work.',icon:Image},
 {id:'review',label:'Review',description:'Check the saved version and hand it off.',icon:CheckCheck},
 {id:'publish',label:'Publish',description:'Schedule approved content or record a live post.',icon:Send},
] as const;
export default function CreativeFlow({value,facts,onChange,disabled=false}:{value:CreativeStage|null;facts:Record<CreativeStage,string>;onChange:(stage:CreativeStage)=>void;disabled?:boolean}){
 return <nav aria-label="Creative stages" className="overflow-x-auto rounded-xl border bg-muted/25 p-2"><ol className="flex min-w-[620px] items-stretch gap-1">{creativeStages.map(({id,label,icon:Icon},index)=><li key={id} className="flex min-w-0 flex-1 items-center gap-1"><button type="button" disabled={disabled} onClick={()=>onChange(id)} aria-current={value===id?'step':undefined} className={`group flex h-full min-h-24 w-full flex-col items-start gap-2 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 ${value===id?'border-primary/35 bg-card shadow-sm':'border-transparent hover:bg-card/80'}`}><span className="flex items-center gap-2 text-sm font-semibold"><Icon aria-hidden="true" className={`size-4 ${value===id?'text-primary':'text-muted-foreground'}`}/>{label}</span><span className="text-[11px] leading-4 text-muted-foreground">{facts[id]}</span></button>{index<4&&<ArrowRight className="size-3 shrink-0 text-muted-foreground/40" aria-hidden="true"/>}</li>)}</ol></nav>;
}
