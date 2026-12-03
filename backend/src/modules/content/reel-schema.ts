import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
export const reelSceneSchema=z.object({
 id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
 durationMs:z.number().int().min(500).max(30000),
 onScreenText:z.string().max(240),
 narration:z.string().max(2000),
 visualDirection:z.string().max(2000),
}).strict();
export const reelScenesSchema=z.array(reelSceneSchema).min(1).max(20)
 .refine(s=>new Set(s.map(x=>x.id)).size===s.length,'Scene IDs must be unique.')
 .refine(s=>s.reduce((sum,x)=>sum+x.durationMs,0)<=180000,'Keep the reel within 180 seconds.');
export type ReelScene=z.infer<typeof reelSceneSchema>;
export function draftReel(script:string):ReelScene[]{
 const text=z.string().trim().min(1,'Save a script before creating scenes.').max(20000).parse(script);
 let parts=text.split(/\n\s*\n/).flatMap(p=>p.match(/[\s\S]{1,1000}/g)??[]);
 // Bound the number of editable scenes without silently dropping long scripts.
 if(parts.length>20)parts=text.match(/[\s\S]{1,1000}/g)!;
 return reelScenesSchema.parse(parts.map((narration,index)=>({id:'scene-'+(index+1),durationMs:Math.min(9000,Math.max(3000,Math.ceil(narration.trim().split(/\s+/).length/2.5)*1000)),onScreenText:'',narration,visualDirection:''})));
}
const time=(ms:number)=>`${String(Math.floor(ms/3600000)).padStart(2,'0')}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;
export function reelProductionPackage(input:{itemId:string;channel:string;title:string;revision:number;scenes:ReelScene[]}){
 if(!input.scenes.length)throw AppError.badRequest('Save scenes before exporting a production package.');
 const scenes=reelScenesSchema.parse(input.scenes);let elapsed=0;
 const timeline=scenes.map(s=>{const startMs=elapsed;elapsed+=s.durationMs;return {...s,startMs,endMs:elapsed};});
 const cues=timeline.filter(s=>s.narration.trim()).map((s,index)=>`${index+1}\n${time(s.startMs)} --> ${time(s.endMs)}\n${s.narration.replace(/<[^>]*>/g,'').replace(/-->/g,'→').replace(/[\p{Cc}\s]+/gu,' ').trim()}`);
 return {package:{schemaVersion:1,outputKind:'production_plan',itemId:input.itemId,channel:input.channel,title:input.title,revision:input.revision,width:1080,height:1920,durationMs:elapsed,scenes:timeline},captionsSrt:cues.length?cues.join('\n\n')+'\n':null,warnings:['Scene timing is editorial guidance. Check captions against the recorded narration before publishing.','This package contains a storyboard, not rendered video or recorded audio.']};
}
