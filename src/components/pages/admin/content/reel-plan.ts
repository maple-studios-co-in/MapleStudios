/** Shapes and pure rules for the reel plan shown in Reel studio. The server enforces the same rules on save. */
import type {Asset,Channel} from './api';
export type Shot={id:string;startMs:number;description:string;startsOn?:string};
export const claimStatuses={unverified:'Not verified yet',verified:'Verified in the source',attributed:"Shown as someone's own claim",cut:'Cut from the reel'} as const;
export type ClaimStatus=keyof typeof claimStatuses;
export type Claim={id:string;text:string;status:ClaimStatus;sourceUrl?:string;readOn?:string;attributedTo?:string};
export type Scene={id:string;durationMs:number;onScreenText:string;narration:string;visualDirection:string;beatId?:string;startsOn?:string;shots?:Shot[];claims?:Claim[]};
export type Beat={id:string;name:string};
export type RegisterAsset={id:string;description:string;sourceUrl:string;licence:string;licenceCode:string;credit:string;sceneIds:string[]};
export type Cue={timeMs:number;name:string;bus?:'voice'|'music'|'sfx';note?:string};
export type StillsStatus='none'|'requested'|'returned'|'approved'|'outdated';
export type StillsRound={round:number;storyboardRevision:number;assetId:string;status:'requested'|'approved'|'returned';requestedBy:string;requestedAt:string;flags:string[];decidedBy?:string;decidedAt?:string;notes?:string};
export type StillsOverride={storyboardRevision:number;assetId:string;stills:StillsStatus;by:string;at:string};
export type SavedVersion={revision:number;scenes:Scene[];updatedAt:string};
export type Reel={schemaVersion:1;itemId:string;channel:Channel;title:string;revision:number;storyboardRevision:number|null;scenes:Scene[];beats:Beat[];versions:SavedVersion[];sourceChanged:boolean;assets:RegisterAsset[];cues:Cue[];styleNotes:string;credits:{line:string|null;block:string|null};flags:{code:string;message:string}[];stills:{status:StillsStatus;rounds:StillsRound[];assets:Asset[]};finalMp4:{assetId:string|null;stillsApproved:boolean;overrideRecorded:boolean;overrides:StillsOverride[]};
 /** The template the reel was last started from, with its blanks as they were filled. */
 template?:{id:string;name:string;productId:string;productName:string;characterId?:string;setting:string;wording:Record<string,string>;appliedAt:string}};
export type ReelWire={reel:Reel;viewerId:string;/** What the server has switched on. */features?:{videoClips:boolean;/** The reel team's workspace. */team?:boolean};capabilities:{edit:boolean;export:boolean;review:boolean;upload:boolean}};
export const stillsLabels:Record<StillsStatus,string>={none:'No stills strip has been sent for this storyboard.',requested:'A stills strip is waiting for review.',returned:'The last stills strip was returned with notes.',approved:'The stills for this storyboard are approved.',outdated:'The storyboard changed after the last stills strip. Send a new strip.'};
export const maxCueSheetBytes=60000;
const text=(value:string|undefined)=>value?.trim()??'';
const httpsUrl=(value:string)=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}};
// A calendar day (YYYY-MM-DD) no later than tomorrow in UTC, the same rule the server applies.
const pastDay=(value:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const t=Date.parse(value+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value&&t<=Date.now()+86400000;};
/** What stops a save, in the words shown under the storyboard. Empty when the plan can be saved. */
export function planProblems(scenes:Scene[],beats:Beat[]):string[]{
 const problems:string[]=[];
 if(beats.some(b=>!text(b.name)))problems.push('Name every beat.');
 scenes.forEach((scene,index)=>{
  const label=`Scene ${index+1}`;
  if(scene.beatId&&!beats.some(b=>b.id===scene.beatId))problems.push(`${label}: choose a beat from this storyboard.`);
  if((scene.shots??[]).some(shot=>!Number.isSafeInteger(shot.startMs)||shot.startMs<0||shot.startMs>=scene.durationMs))problems.push(`${label}: start each shot inside the scene.`);
  for(const claim of scene.claims??[]){
   if(!text(claim.text)){problems.push(`${label}: write each claim, or remove the empty one.`);continue;}
   // The server checks a link and a date on every claim that carries one, whatever its status.
   if(text(claim.sourceUrl)&&!httpsUrl(text(claim.sourceUrl)))problems.push(`${label}: a source link must start with https://.`);
   if(text(claim.readOn)&&!pastDay(text(claim.readOn)))problems.push(`${label}: the date a source was read must be a real date that is not in the future.`);
   if(claim.status==='unverified'||claim.status==='cut')continue;
   if(!httpsUrl(text(claim.sourceUrl))||!text(claim.readOn))problems.push(`${label}: a verified or attributed claim needs an https source link and the date it was read.`);
   if(claim.status==='attributed'&&!text(claim.attributedTo))problems.push(`${label}: say whose claim an attributed claim is.`);
  }
 });
 return [...new Set(problems)];
}
/** The storyboard as the server accepts it: blank optional fields and empty lists are left out. */
export function cleanScenes(scenes:Scene[]):Scene[]{
 return scenes.map(({id,durationMs,onScreenText,narration,visualDirection,beatId,startsOn,shots,claims})=>({id,durationMs,onScreenText,narration,visualDirection,
  ...(beatId?{beatId}:{}),...(text(startsOn)?{startsOn:text(startsOn)}:{}),
  ...(shots?.length?{shots:shots.map(shot=>({id:shot.id,startMs:shot.startMs,description:shot.description,...(text(shot.startsOn)?{startsOn:text(shot.startsOn)}:{})}))}:{}),
  ...(claims?.length?{claims:claims.map(claim=>({id:claim.id,text:text(claim.text),status:claim.status,...(text(claim.sourceUrl)?{sourceUrl:text(claim.sourceUrl)}:{}),...(text(claim.readOn)?{readOn:text(claim.readOn)}:{}),...(claim.status==='attributed'&&text(claim.attributedTo)?{attributedTo:text(claim.attributedTo)}:{})}))}:{})}));
}
/** Cues grouped under the scene they fall in. Cues after the last scene come back in `after`. */
export function cuesByScene(scenes:Scene[],cues:Cue[]){
 let elapsed=0;
 const groups=scenes.map((scene,index)=>{const startMs=elapsed;elapsed+=scene.durationMs;return {sceneId:scene.id,index,startMs,endMs:elapsed,cues:[] as Cue[]};}),after:Cue[]=[];
 for(const cue of cues){const group=groups.find(g=>cue.timeMs>=g.startMs&&cue.timeMs<g.endMs);(group?group.cues:after).push(cue);}
 return {groups,after};
}
export const seconds=(ms:number)=>(ms/1000).toFixed(2).replace(/\.?0+$/,'')+' s';
/** The register as the server accepts it: links to scenes that no longer exist are dropped. */
export function cleanRegister(assets:RegisterAsset[],scenes:Scene[]):RegisterAsset[]{
 return assets.map(asset=>({id:asset.id,description:text(asset.description),sourceUrl:text(asset.sourceUrl),licence:text(asset.licence),licenceCode:text(asset.licenceCode),credit:text(asset.credit),sceneIds:asset.sceneIds.filter(id=>scenes.some(scene=>scene.id===id))}));
}
export function registerProblems(assets:RegisterAsset[]):string[]{
 const problems:string[]=[];
 if(assets.some(asset=>!text(asset.description)))problems.push('Say what each asset is.');
 if(assets.some(asset=>text(asset.sourceUrl)&&!httpsUrl(text(asset.sourceUrl))))problems.push('Use https links for asset sources, or leave the link empty.');
 return problems;
}
/** Refuses spreadsheet files before reading them: the cue sheet is read as CSV text only. */
export function cueSheetProblem(file:{name:string;size:number}):string|null{
 if(/\.(xlsx|xlsm|xls|numbers|ods)$/i.test(file.name))return 'Spreadsheet files are not read. Export the sheet as CSV, then import that file.';
 if(!/\.(csv|txt)$/i.test(file.name))return 'Choose a .csv file.';
 if(file.size<1||file.size>maxCueSheetBytes)return 'Choose a CSV of up to 60 KB (300 cues).';
 return null;
}
