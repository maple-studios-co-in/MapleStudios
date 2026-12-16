import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {https} from './workflow.js';
const key=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const uniqueIds=(rows:{id:string}[])=>new Set(rows.map(x=>x.id)).size===rows.length;
// A calendar day in UTC. One day of slack covers makers ahead of UTC; later dates are a typing mistake.
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s&&t<=Date.now()+86400000;},'Use a real date that is not in the future (YYYY-MM-DD).');
export const reelShotSchema=z.object({id:key,startMs:z.number().int().min(0).max(29999),description:z.string().max(500),startsOn:z.string().max(120).optional()}).strict();
export const claimStatuses=['unverified','verified','attributed','cut'] as const;
export const reelClaimSchema=z.object({id:key,text:z.string().trim().min(1).max(300),status:z.enum(claimStatuses),sourceUrl:https.optional(),readOn:day.optional(),attributedTo:z.string().trim().min(1).max(120).optional()}).strict().superRefine((c,ctx)=>{
 const issue=(message:string)=>ctx.addIssue({code:z.ZodIssueCode.custom,message});
 // A claim counts as checked only with the page it was read on and the day it was read.
 if(['verified','attributed'].includes(c.status)&&(!c.sourceUrl||!c.readOn))issue('A verified or attributed claim needs its source URL and the date it was read.');
 if(c.status==='attributed'&&!c.attributedTo)issue('Say whose claim an attributed claim is.');
});
export const reelSceneSchema=z.object({
 id:key,
 durationMs:z.number().int().min(500).max(30000),
 onScreenText:z.string().max(240),
 narration:z.string().max(2000),
 visualDirection:z.string().max(2000),
 beatId:key.optional(),
 startsOn:z.string().max(120).optional(),
 shots:z.array(reelShotSchema).max(12).refine(uniqueIds,'Shot IDs must be unique.').optional(),
 claims:z.array(reelClaimSchema).max(10).refine(uniqueIds,'Claim IDs must be unique.').optional(),
}).strict().refine(s=>(s.shots??[]).every(x=>x.startMs<s.durationMs),'Start each shot inside its scene.');
export const reelBeatsSchema=z.array(z.object({id:key,name:z.string().trim().min(1).max(80)}).strict()).max(20).refine(uniqueIds,'Beat IDs must be unique.');
export const reelScenesSchema=z.array(reelSceneSchema).min(1).max(20)
 .refine(s=>new Set(s.map(x=>x.id)).size===s.length,'Scene IDs must be unique.')
 .refine(s=>s.reduce((sum,x)=>sum+x.durationMs,0)<=180000,'Keep the reel within 180 seconds.');
export type ReelScene=z.infer<typeof reelSceneSchema>;
export type ReelBeat=z.infer<typeof reelBeatsSchema>[number];
export function checkBeats(scenes:ReelScene[],beats:ReelBeat[]){if(scenes.some(s=>s.beatId&&!beats.some(b=>b.id===s.beatId)))throw AppError.badRequest('Each scene must belong to a beat in this storyboard.');}
export const reelAssetsSchema=z.array(z.object({id:key,description:z.string().trim().min(1).max(200),sourceUrl:z.union([z.literal(''),https]),licence:z.string().trim().max(300),licenceCode:z.string().trim().max(40),credit:z.string().trim().max(300),sceneIds:z.array(key).max(20).refine(ids=>new Set(ids).size===ids.length,'List each scene once.')}).strict()).max(60).refine(uniqueIds,'Asset IDs must be unique.');
export type ReelAsset=z.infer<typeof reelAssetsSchema>[number];
export const cueBuses=['voice','music','sfx'] as const;
export const reelCuesSchema=z.array(z.object({timeMs:z.number().int().min(0).max(180000),name:z.string().trim().min(1).max(120),bus:z.enum(cueBuses).optional(),note:z.string().trim().min(1).max(240).optional()}).strict()).max(300);
export type ReelCue=z.infer<typeof reelCuesSchema>[number];
export const reelStyleNotesSchema=z.string().max(4000);
/**
 * How each scene becomes a clip. It sits in the production record beside the storyboard, so changing it does not make a new
 * storyboard revision or reopen the stills review. A scene with no entry is a silent clip of the scene's own length.
 * - silent: one clip with ambient sound only. Music and voice-over are added in the edit.
 * - talking: a presenter speaks the lines to camera. Up to three steps of at most 15 seconds each; every step after the first
 *   continues the one before it, to at most 30 seconds in all.
 * - none: no clip is generated (a text beat or an end card that Maple draws).
 */
export const clipKinds=['silent','talking','none'] as const;
export const clipSeconds={min:3,max:15,talkingTotal:30} as const;
/** The resolutions a clip can be asked for. One today; a cheaper draft resolution can be added here without a change of shape. */
export const clipResolutions=['720p'] as const;
export type ClipResolution=typeof clipResolutions[number];
const clipStepSchema=z.object({seconds:z.number().int().min(clipSeconds.min).max(clipSeconds.max),lines:z.array(z.string().trim().min(1).max(300)).min(1).max(6)}).strict();
export const reelClipSceneSchema=z.object({sceneId:key,kind:z.enum(clipKinds),seconds:z.number().int().min(clipSeconds.min).max(clipSeconds.max).optional(),motion:z.string().trim().max(600).optional(),voice:z.string().trim().max(300).optional(),steps:z.array(clipStepSchema).min(1).max(3).optional()}).strict().superRefine((c,ctx)=>{
 const issue=(message:string)=>ctx.addIssue({code:z.ZodIssueCode.custom,message});
 if(c.kind==='talking'){
  if(!c.steps?.length)issue('A talking clip needs the lines to be spoken.');
  else if(c.steps.reduce((sum,step)=>sum+step.seconds,0)>clipSeconds.talkingTotal)issue(`A talking clip is at most ${clipSeconds.talkingTotal} seconds in all.`);
  if(c.seconds!==undefined)issue('A talking clip takes its length from its steps.');
 }else if(c.steps||c.voice)issue('Only a talking clip has lines and a voice.');
 if(c.kind==='none'&&(c.seconds!==undefined||c.motion))issue('A scene with no clip has no length or movement to set.');
});
export const reelClipPlanSchema=z.object({look:z.string().trim().max(800).optional(),resolution:z.enum(clipResolutions).optional(),scenes:z.array(reelClipSceneSchema).max(20).refine(rows=>new Set(rows.map(r=>r.sceneId)).size===rows.length,'Plan each scene once.')}).strict();
export type ReelClipPlan=z.infer<typeof reelClipPlanSchema>;
export type ReelClipScene=z.infer<typeof reelClipSceneSchema>;
/** The plan a scene's clip is made to: its saved entry, or a silent clip of the scene's own length within what a clip can be. */
export function clipPlanFor(scene:ReelScene,plan?:ReelClipPlan):ReelClipScene{
 const saved=plan?.scenes.find(row=>row.sceneId===scene.id),own=Math.min(clipSeconds.max,Math.max(clipSeconds.min,Math.round(scene.durationMs/1000)));
 if(!saved)return {sceneId:scene.id,kind:'silent',seconds:own};
 return saved.kind==='silent'?{...saved,seconds:saved.seconds??own}:saved;
}
export const cueCsvSchema=z.string().min(1).max(60000);
const flat=(s:string)=>s.replace(/[\p{Cc}\s]+/gu,' ').trim();
/** Splits CSV text into rows of cells. Quoted cells may hold commas, doubled quotes and line breaks. */
function csvRows(text:string){
 const rows:{line:number;cells:string[]}[]=[];let cells:string[]=[],cell='',quoted=false,line=1,start=1,wasQuoted=false;
 const endCell=()=>{cells.push(cell);cell='';wasQuoted=false;},endRow=()=>{endCell();if(cells.some(c=>c.trim()))rows.push({line:start,cells});cells=[];};
 for(let i=0;i<text.length;i++){const ch=text[i]!;
  if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else{if(ch==='\n')line++;cell+=ch;}continue;}
  if(ch==='"'){if(cell.trim()||wasQuoted)throw AppError.badRequest(`Cue sheet line ${line}: a quote must open its cell and be doubled inside one.`);cell='';quoted=true;wasQuoted=true;}
  else if(ch===',')endCell();
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;endRow();line++;start=line;}
  else if(wasQuoted){if(ch.trim())throw AppError.badRequest(`Cue sheet line ${line}: nothing may follow a closing quote in its cell.`);}
  else cell+=ch;
 }
 if(quoted)throw AppError.badRequest(`Cue sheet line ${start}: a quoted cell is not closed.`);
 endRow();return rows;
}
function studioCues(rows:{line:number;cells:string[]}[],titles:string[]):ReelCue[]{
 if(!rows.length)throw AppError.badRequest('The cue sheet has no cues.');
 if(rows.length>300)throw AppError.badRequest('A cue sheet holds up to 300 cues.');
 const errors:string[]=[],cues=rows.flatMap((row):ReelCue[]=>{
  const value=(column:typeof studioColumns[number])=>flat(row.cells[titles.indexOf(column)]??''),time=value('time_s'),at=Number(time),note=[value('scene'),value('file')].filter(Boolean).join(' · ').slice(0,240);
  // A whoosh may begin just before the first frame. It is listed at the start.
  if(!/^-?\d{1,3}(\.\d{1,6})?$/.test(time)||at<-0.5||at>180){if(errors.length<10)errors.push(`Line ${row.line}: time must be seconds from 0 to 180.`);return [];}
  return [{timeMs:Math.max(0,Math.round(at*1000)),name:(value('event')||'Sound').slice(0,120),bus:'sfx',...(note?{note}:{})}];
 });
 if(errors.length)throw AppError.badRequest('Fix the cue sheet and import it again. '+errors.join(' '));
 return sortCues(cues);
}
const cueColumns:Record<string,'time'|'name'|'bus'|'note'>={time:'time',seconds:'time','time (s)':'time',time_s:'time',cue:'name',name:'name','cue name':'name',bus:'bus',track:'bus',note:'note',notes:'note'};
// The studio's own sound sheet, as its mixing script writes it. Every row is a sound effect; the gain, pan and filter columns are for the mixer.
const studioColumns=['time_s','scene','event','file'] as const;
/** Reads a cue sheet: time in seconds, cue name, optional bus, optional note. A header row is optional. The studio's own sheet is read as it is. */
export function parseCueCsv(input:string):ReelCue[]{
 const rows=csvRows(cueCsvSchema.parse(input).replace(/^\uFEFF/,''));
 if(!rows.length)throw AppError.badRequest('The cue sheet has no rows.');
 let order:('time'|'name'|'bus'|'note')[]=['time','name','bus','note'];
 if(!/^\s*\d/.test(rows[0]!.cells[0]??'')){
  const header=rows.shift()!,titles=header.cells.map(c=>flat(c).toLowerCase());
  if(studioColumns.every(c=>titles.includes(c)))return studioCues(rows,titles);
  const named=header.cells.map(c=>{const column=flat(c).toLowerCase();return Object.hasOwn(cueColumns,column)?cueColumns[column]:undefined;});
  if(named.some(c=>!c)||new Set(named).size!==named.length||!named.includes('time')||!named.includes('name'))throw AppError.badRequest('Cue sheet header: use the columns time, cue, bus and note. Time and cue are required.');
  order=named as typeof order;
 }
 if(!rows.length)throw AppError.badRequest('The cue sheet has no cues.');
 if(rows.length>300)throw AppError.badRequest('A cue sheet holds up to 300 cues.');
 const errors:string[]=[],cues:ReelCue[]=[];
 for(const row of rows){
  const fail=(message:string)=>{if(errors.length<10)errors.push(`Line ${row.line}: ${message}`);};
  if(row.cells.length>order.length&&row.cells.slice(order.length).some(c=>c.trim())){fail('too many columns.');continue;}
  const value=(column:'time'|'name'|'bus'|'note')=>{const index=order.indexOf(column);return index<0?'':flat(row.cells[index]??'');};
  const time=value('time'),name=value('name'),bus=value('bus').toLowerCase(),note=value('note');
  if(!/^\d{1,3}(\.\d{1,3})?$/.test(time)||Number(time)>180){fail('time must be seconds from 0 to 180, with up to three decimals.');continue;}
  if(!name||name.length>120){fail('the cue needs a name of up to 120 characters.');continue;}
  if(bus&&!(cueBuses as readonly string[]).includes(bus)){fail('bus must be voice, music or sfx.');continue;}
  if(note.length>240){fail('keep the note within 240 characters.');continue;}
  cues.push({timeMs:Math.round(Number(time)*1000),name,...(bus?{bus:bus as ReelCue['bus']}:{}),...(note?{note}:{})});
 }
 if(errors.length)throw AppError.badRequest('Fix the cue sheet and import it again. '+errors.join(' '));
 return sortCues(cues);
}
export const sortCues=(cues:ReelCue[])=>cues.map((cue,index)=>({cue,index})).sort((a,b)=>a.cue.timeMs-b.cue.timeMs||a.index-b.index).map(x=>x.cue);
/** One credits line and one caption block from the asset register. Returns nulls when nothing is registered. */
export function reelCredits(assets:ReelAsset[]){
 const seen=new Set<string>(),entries=assets.flatMap(a=>{const licence=flat(a.licenceCode)||flat(a.licence),text=(flat(a.credit)||flat(a.description))+(licence?` (${licence})`:'');if(seen.has(text))return [];seen.add(text);return [{text,sourceUrl:a.sourceUrl}];});
 if(!entries.length)return {line:null,block:null};
 return {line:'Credits: '+entries.map(e=>e.text).join('; '),block:'Credits\n'+entries.map(e=>'- '+e.text+(e.sourceUrl?' — '+e.sourceUrl:'')).join('\n')};
}
export type ReelFlag={code:'claim_unverified'|'asset_no_licence'|'asset_no_credit'|'asset_scene_missing'|'cue_after_end';message:string};
/** Open problems a reviewer must see. They are shown and recorded; they do not block a save. */
export function reelFlags(input:{scenes:ReelScene[];assets:ReelAsset[];cues:ReelCue[]}):ReelFlag[]{
 const flags:ReelFlag[]=[],total=input.scenes.reduce((sum,s)=>sum+s.durationMs,0);
 input.scenes.forEach((s,index)=>{for(const c of s.claims??[])if(c.status==='unverified')flags.push({code:'claim_unverified',message:`Scene ${index+1}: the claim "${flat(c.text).slice(0,80)}" is not verified. Verify it, show it as someone's own claim, or cut it.`});});
 for(const a of input.assets){
  const name=flat(a.description).slice(0,80);
  if(!flat(a.licence)&&!flat(a.licenceCode))flags.push({code:'asset_no_licence',message:`Asset "${name}" has no licence recorded.`});
  if(!flat(a.credit))flags.push({code:'asset_no_credit',message:`Asset "${name}" has no credit text; the credits use its description.`});
  if(a.sceneIds.some(id=>!input.scenes.some(s=>s.id===id)))flags.push({code:'asset_scene_missing',message:`Asset "${name}" is linked to a scene that is no longer in the storyboard.`});
 }
 const late=input.cues.filter(c=>c.timeMs>=total).length;
 if(late)flags.push({code:'cue_after_end',message:`${late} sound cue${late===1?' falls':'s fall'} after the end of the storyboard.`});
 return flags;
}
export function draftReel(script:string):ReelScene[]{
 const text=z.string().trim().min(1,'Save a script before creating scenes.').max(20000).parse(script);
 let parts=text.split(/\n\s*\n/).flatMap(p=>p.match(/[\s\S]{1,1000}/g)??[]);
 // Bound the number of editable scenes without silently dropping long scripts.
 if(parts.length>20)parts=text.match(/[\s\S]{1,1000}/g)!;
 return reelScenesSchema.parse(parts.map((narration,index)=>({id:'scene-'+(index+1),durationMs:Math.min(9000,Math.max(3000,Math.ceil(narration.trim().split(/\s+/).length/2.5)*1000)),onScreenText:'',narration,visualDirection:''})));
}
const time=(ms:number)=>`${String(Math.floor(ms/3600000)).padStart(2,'0')}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;
export type StillsStatus='none'|'requested'|'returned'|'approved'|'outdated';
export function reelProductionPackage(input:{itemId:string;channel:string;title:string;revision:number;scenes:ReelScene[];beats?:ReelBeat[];assets?:ReelAsset[];cues?:ReelCue[];styleNotes?:string;stills?:StillsStatus}){
 if(!input.scenes.length)throw AppError.badRequest('Save scenes before exporting a production package.');
 const scenes=reelScenesSchema.parse(input.scenes),beats=input.beats??[],assets=input.assets??[],cues=sortCues(input.cues??[]);let elapsed=0;
 // Cut claims stay in Maple's record only; the external pipeline must never put them on screen.
 const timeline=scenes.map(s=>{const startMs=elapsed;elapsed+=s.durationMs;return {...s,startMs,endMs:elapsed,shots:[...(s.shots??[])].sort((a,b)=>a.startMs-b.startMs).map(({startMs:offsetMs,...shot})=>({...shot,offsetMs,startMs:startMs+offsetMs})),claims:(s.claims??[]).filter(c=>c.status!=='cut')};});
 const captions=timeline.filter(s=>s.narration.trim()).map((s,index)=>`${index+1}\n${time(s.startMs)} --> ${time(s.endMs)}\n${s.narration.replace(/<[^>]*>/g,'').replace(/-->/g,'→').replace(/[\p{Cc}\s]+/gu,' ').trim()}`);
 const stills=input.stills??'none';
 return {package:{schemaVersion:2,outputKind:'production_plan',itemId:input.itemId,channel:input.channel,title:input.title,revision:input.revision,width:1080,height:1920,durationMs:elapsed,
  beats:beats.map(b=>{const own=timeline.filter(s=>s.beatId===b.id);return {...b,sceneIds:own.map(s=>s.id),startMs:own[0]?.startMs??null,endMs:own.at(-1)?.endMs??null};}),
  scenes:timeline,assets,credits:reelCredits(assets),
  cues:cues.map(c=>({...c,sceneId:timeline.find(s=>c.timeMs>=s.startMs&&c.timeMs<s.endMs)?.id??null})),
  styleNotes:input.styleNotes??'',stills:{status:stills}},
  captionsSrt:captions.length?captions.join('\n\n')+'\n':null,
  warnings:['Scene timing is editorial guidance. Check captions against the recorded narration before publishing.','This package contains a storyboard, not rendered video or recorded audio.',...(stills==='approved'?[]:['The stills strip for this storyboard is not approved.']),...reelFlags({scenes,assets,cues}).map(f=>f.message)]};
}
