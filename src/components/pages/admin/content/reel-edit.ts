/** Shapes and pure rules for putting a reel together. The server decides; this says it in words and draws the text. */
import {fitReelText} from './reel-renderer';
export type EditSource={kind:'take';takeId:string}|{kind:'image';assetId:string};
export type EditCut={id:string;source:EditSource;inMs:number;outMs:number;speed:number;overlay?:{assetId:string;fadeMs:number;enter?:'fade'|'rise';text?:string};join:'cut'|'dissolve';joinMs?:number;look?:string;motion?:string;sceneId?:string};
export type EditSound={kind:'none'}|{kind:'asset';assetId:string;startMs:number};
export type EditTake={id:string;sceneId:string;position:number|null;kind:'silent'|'talking';seconds:number;durationMs:number;audio:boolean;chosen:boolean;assetId:string;mime:string;size:number;standIn?:boolean};
/** A sound track of the item: an MP3 or M4A, shown as a named file with its length, with whether someone has said they may use it and its beat when that was found. */
export type EditTrack={assetId:string;name:string;mime:string;size:number;durationMs:number;approximate:boolean;standIn?:boolean;role?:'music'|'voice'|'effect';sceneId?:string;words?:string;rights:{confirmed:true;at:string;mine:boolean}|{confirmed:false};beats?:{found:true;bpm:number;offsetMs:number;confidence:number;steady:boolean}|{found:false;reason:string}};
export type EditRender={id:string;state:'queued'|'running'|'rendered'|'failed';editRevision:number;seconds:number;cuts:number;assetId?:string;mime?:string;size?:number;error?:string;createdAt:string;finishedAt?:string};
export type EditView={revision:number;storyboardRevision:number|null;tools:{available:true;dissolve:boolean;motion?:boolean;captions?:boolean;mix?:boolean}|{available:false;reason:string};
 limits:{cuts:number;totalSeconds:number;cutMinSeconds:number;cutMaxSeconds:number;width:number;height:number;fps:number;outputBytes:number;rendersKept?:number};
 edit:{revision:number;cuts:EditCut[];sound:EditSound;updatedAt:string;/** What the reel workspace adds: timed captions, voice lines, effects and levels. */captions?:{y:number;items:{id:string;assetId:string;startMs:number;endMs:number;text:string;sceneId?:string}[]};voice?:{id:string;assetId:string;atMs:number;gainDb?:number;sceneId?:string}[];effects?:{id:string;assetId:string;atMs:number}[];soundGainDb?:number;duck?:boolean}|null;takes:EditTake[];images:{assetId:string;mime:string;size:number}[];tracks?:EditTrack[];renders:EditRender[];/** Older finished videos whose files could not be removed yet. */waiting?:{count:number;bytes:number;remote:boolean};capabilities:{edit:boolean;render:boolean};
 /** The cut list of the template the reel was started from, when it was started from one. */
 template?:import('./reel-template').Recipe|null};
export const editSpeeds=[0.5,1,1.5,2,3,4] as const;
const plural=(count:number,word:string)=>`${count} ${word}${count===1?'':'s'}`;
const list=(numbers:number[])=>numbers.length<2?String(numbers[0]??''):numbers.slice(0,-1).join(', ')+' and '+numbers.at(-1);
/** How long a cut lasts on screen, in milliseconds: its span of the source at its speed. An image is held for its span. */
export const cutMs=(cut:Pick<EditCut,'inMs'|'outMs'|'speed'|'source'>)=>Math.round((cut.outMs-cut.inMs)/(cut.source.kind==='image'?1:cut.speed));
/** How long the whole edit lasts: the cuts, less the time each dissolve shares between two of them. */
export const editMs=(cuts:EditCut[],dissolve=true)=>cuts.reduce((sum,cut,index)=>sum+cutMs(cut)-(index>0&&dissolve&&cut.join==='dissolve'?cut.joinMs??500:0),0);
/**
 * A first edit: the take chosen for each scene, in storyboard order, each used whole at its own speed, with hard cuts.
 * Scenes with no chosen take are named, so the person knows what the edit leaves out.
 */
export function editFromChosen(takes:EditTake[],newId:()=>string):{cuts:EditCut[];sound:EditSound;missing:number[];talking?:EditTake}{
 const chosen=takes.filter(take=>take.chosen&&take.position!==null).sort((a,b)=>a.position!-b.position!),positions=new Set(chosen.map(take=>take.position!));
 const all=[...new Set(takes.map(take=>take.position).filter((value):value is number=>value!==null))].sort((a,b)=>a-b);
 const talking=chosen.find(take=>take.kind==='talking'&&take.audio);
 return {cuts:chosen.map(take=>({id:newId(),source:{kind:'take' as const,takeId:take.id},inMs:0,outMs:take.durationMs,speed:1,join:'cut' as const})),sound:{kind:'none'},missing:all.filter(position=>!positions.has(position)),...(talking?{talking}:{})};
}
/** What a cut's source is, in a few words. */
export function sourceLine(cut:EditCut,takes:EditTake[]):string{
 if(cut.source.kind==='image')return 'A card or image, held';
 const id=cut.source.takeId,take=takes.find(one=>one.id===id);
 return take?`Scene ${take.position??'removed'}, ${take.kind==='talking'?'talking take':'take'} of ${(take.durationMs/1000).toFixed(1)} s`:'A take that is no longer stored';
}
/** What is wrong with an edit before it is sent, in words, or nothing. The server checks again. */
export function editProblems(cuts:EditCut[],takes:EditTake[],limits:EditView['limits'],dissolve:boolean):string[]{
 const problems:string[]=[];
 if(!cuts.length)return ['Add at least one cut.'];
 if(cuts.length>limits.cuts)problems.push(`An edit holds up to ${limits.cuts} cuts.`);
 cuts.forEach((cut,index)=>{
  const n=index+1,length=cutMs(cut)/1000,take=cut.source.kind==='take'?takes.find(one=>one.id===(cut.source as {takeId:string}).takeId):undefined;
  if(cut.source.kind==='take'&&!take)problems.push(`Cut ${n} uses a take that is no longer stored.`);
  if(!(cut.outMs>cut.inMs))problems.push(`Cut ${n} ends before it begins.`);
  else if(take&&cut.outMs>take.durationMs+100)problems.push(`Cut ${n} runs past the end of its take (${(take.durationMs/1000).toFixed(1)} s).`);
  else if(length<limits.cutMinSeconds||length>limits.cutMaxSeconds)problems.push(`Cut ${n} would last ${length.toFixed(length<1?2:1)} s on screen. A cut lasts ${limits.cutMinSeconds} to ${limits.cutMaxSeconds} s.`);
  if(cut.overlay&&cut.overlay.fadeMs*2>cutMs(cut))problems.push(`The text on cut ${n} fades for longer than the cut lasts.`);
  if(index>0&&dissolve&&cut.join==='dissolve'){const ms=cut.joinMs??500;if(ms*2>cutMs(cut)||ms*2>cutMs(cuts[index-1]!))problems.push(`The dissolve into cut ${n} is longer than half of the cuts it joins.`);}
 });
 const total=editMs(cuts,dissolve)/1000;
 if(total>limits.totalSeconds)problems.push(`This edit would last ${total.toFixed(1)} s. A reel is put together up to ${limits.totalSeconds} s.`);
 return problems;
}
/** The edit as the server expects it. Dissolve times are sent only for dissolves, and the first cut always starts with a hard cut. */
export function editBody(cuts:EditCut[],sound:EditSound){
 return {cuts:cuts.map((cut,index)=>{const join=index===0?'cut' as const:cut.join;return {id:cut.id,source:cut.source,inMs:cut.source.kind==='image'?0:Math.round(cut.inMs),outMs:Math.round(cut.outMs),speed:cut.source.kind==='image'?1:cut.speed,...(cut.overlay?{overlay:cut.overlay}:{}),join,...(join==='dissolve'?{joinMs:cut.joinMs??500}:{})};}),sound};
}
/** One line on where a render stands. */
export function renderLine(render:EditRender):string{
 const made=`${render.seconds.toFixed(1)} s from ${plural(render.cuts,'cut')}`;
 if(render.state==='queued')return `Waiting to start: ${made}. One video is put together at a time on the server.`;
 if(render.state==='running')return `Putting the video together: ${made}. This takes about as long as the video itself; you can leave this page.`;
 if(render.state==='rendered')return `Ready: ${made}${render.size?`, ${(render.size/1048576).toFixed(1)} MB`:''}.`;
 return `The video was not made. ${render.error??'Render again.'}`;
}
/** Whether attaching a finished video still waits for the tick: the stills are not approved and the person has not said to attach anyway. */
export const attachNeedsTick=(stillsApproved:boolean,acknowledged:boolean)=>!stillsApproved&&!acknowledged;
export const activeRender=(view:Pick<EditView,'renders'>)=>view.renders.find(render=>render.state==='queued'||render.state==='running');
/** Whether the saved edit has a finished render, so it can be attached without rendering again. */
export const readyRender=(view:Pick<EditView,'renders'|'edit'>)=>view.renders.find(render=>render.state==='rendered'&&render.assetId&&render.editRevision===view.edit?.revision);
export function missingLine(missing:number[]):string{return missing.length?`${missing.length===1?'Scene':'Scenes'} ${list(missing)} ${missing.length===1?'has':'have'} no chosen take and ${missing.length===1?'is':'are'} left out.`:'';}
// ---- Text is drawn here, by Maple, and sent to the server as an image. The server never draws text.
type Draw=Pick<CanvasRenderingContext2D,'clearRect'|'fillRect'|'fillText'|'measureText'|'font'|'fillStyle'|'textBaseline'|'textAlign'>&{drawImage?:(image:CanvasImageSource,x:number,y:number,width:number,height:number)=>void};
/** A logo to set above a card's text: the picture and its own size in pixels. */
export type CardLogo={image:CanvasImageSource;width:number;height:number};
export const overlayPlaces=[{id:'lower',label:'Lower third'},{id:'upper',label:'Upper third'},{id:'centre',label:'Centre'}] as const;
export type OverlayPlace=typeof overlayPlaces[number]['id'];
/**
 * Draws text over a clear frame of the reel's size: a soft dark plate with light text on it, in the lower third, the upper
 * third or the centre, inside the margins a phone keeps clear. Throws when the text does not fit.
 */
export function drawOverlay(ctx:Draw,text:string,place:OverlayPlace,size={width:1080,height:1920}){
 const margin=96,width=size.width-margin*2,band=Math.round(size.height*0.24);
 ctx.clearRect(0,0,size.width,size.height);
 const fit=fitReelText(text.trim(),(value,fontSize)=>{ctx.font=`700 ${fontSize}px sans-serif`;return ctx.measureText(value).width;},width-48,band-48);
 const block=fit.lines.length*fit.fontSize*1.2,top=place==='upper'?Math.round(size.height*0.14):place==='centre'?Math.round((size.height-block)/2):Math.round(size.height*0.80-block);
 ctx.fillStyle='rgba(20,9,6,0.62)';ctx.fillRect(margin,top-24,width,block+48);
 ctx.fillStyle='#FFF3D3';ctx.textBaseline='top';ctx.textAlign='left';ctx.font=`700 ${fit.fontSize}px sans-serif`;
 fit.lines.forEach((line,index)=>ctx.fillText(line,margin+24,top+index*fit.fontSize*1.2));
 return {lines:fit.lines.length,fontSize:fit.fontSize,top};
}
/**
 * Draws a text card: a full frame in Maple's dark ground with the text set large in the middle. Throws when the text does
 * not fit. With a logo, the stored picture is set above the text at its own proportions, inside a box of 480 by 320 and
 * never enlarged past one and a half times its size; logo and text are centred together. The logo is the file a person
 * put in the product's library, placed as it is: it is never generated and never redrawn.
 */
export function drawCard(ctx:Draw,text:string,size={width:1080,height:1920},logo?:CardLogo){
 const margin=96,width=size.width-margin*2;
 ctx.fillStyle='#200906';ctx.fillRect(0,0,size.width,size.height);
 const fit=fitReelText(text.trim(),(value,fontSize)=>{ctx.font=`700 ${fontSize}px sans-serif`;return ctx.measureText(value).width;},width,Math.round(size.height*0.5));
 const placed=logo&&ctx.drawImage&&logo.width>0&&logo.height>0?(()=>{const scale=Math.min(480/logo.width,320/logo.height,1.5);return {width:Math.round(logo.width*scale),height:Math.round(logo.height*scale)};})():undefined,gap=placed?56:0;
 const block=fit.lines.length*fit.fontSize*1.2,start=Math.round((size.height-block-gap-(placed?.height??0))/2),top=start+(placed?.height??0)+gap;
 if(placed)ctx.drawImage!(logo!.image,margin,start,placed.width,placed.height);
 ctx.fillStyle='#FFF3D3';ctx.textBaseline='top';ctx.textAlign='left';ctx.font=`700 ${fit.fontSize}px sans-serif`;
 fit.lines.forEach((line,index)=>ctx.fillText(line,margin,top+index*fit.fontSize*1.2));
 return {lines:fit.lines.length,fontSize:fit.fontSize,top,...(placed?{logo:{x:margin,y:start,...placed}}:{})};
}
// ---- Sound tracks.
export const trackBytes=20*1024*1024;
/** The type a sound file is sent as: MP3 or M4A, from its own type or, where a browser gives none it knows, its ending. The server reads the bytes and decides. */
export function trackMime(file:{name:string;type:string}):'audio/mpeg'|'audio/mp4'|null{
 const type=file.type.toLowerCase(),name=file.name.toLowerCase();
 if(type==='audio/mpeg'||type==='audio/mp3'||(!type&&name.endsWith('.mp3')))return 'audio/mpeg';
 if(['audio/mp4','audio/x-m4a','audio/m4a','audio/aac'].includes(type)&&name.endsWith('.m4a')||(!type&&name.endsWith('.m4a'))||type==='audio/mp4')return 'audio/mp4';
 return null;
}
/** Why a chosen file cannot be a sound track, in words, or nothing. */
export function trackProblem(file:{name:string;type:string;size:number}):string{
 if(!trackMime(file))return 'Choose an MP3 or M4A file.';
 if(!Number.isSafeInteger(file.size)||file.size<1||file.size>trackBytes)return 'Choose a sound track of up to 20 MiB.';
 return '';
}
const clock=(ms:number)=>{const total=Math.round(ms/1000);return `${Math.floor(total/60)}:${String(total%60).padStart(2,'0')}`;};
/** A track as a named file with its length, which is all a track is ever shown as. */
export function trackLine(track:EditTrack):string{
 return `${track.name} · ${track.approximate?'about ':''}${clock(track.durationMs)} · ${track.mime==='audio/mpeg'?'MP3':'M4A'}, ${(track.size/1048576).toFixed(1)} MB`;
}
/** What is known about a track's beat, in words. */
export function beatLine(track:EditTrack):string{
 if(!track.beats)return '';
 if(!track.beats.found)return track.beats.reason;
 return track.beats.steady?`Its beat is steady at ${track.beats.bpm.toFixed(1)} beats a minute, so cuts can be snapped to it.`:`Its beat was estimated at ${track.beats.bpm.toFixed(1)} beats a minute, but not steadily enough to snap cuts to.`;
}
/**
 * Moves the end of each cut to the nearest beat of the track, where that leaves the cut a usable length and inside its
 * source. Each cut is placed after the ones before it have moved, so the whole edit falls on the grid. `maxOutMs` says
 * how far a cut's out point may go. A cut that no beat suits is left as it is. Nothing is changed unless a person asks.
 */
export function snapToBeat(cuts:EditCut[],beat:{bpm:number;offsetMs:number},soundStartMs:number,maxOutMs:(cut:EditCut)=>number,limits:{cutMinSeconds:number;cutMaxSeconds:number},dissolve=true):{cuts:EditCut[];moved:number}{
 const period=60000/beat.bpm,first=beat.offsetMs-soundStartMs;let start=0,moved=0;
 const next=cuts.map((cut,index)=>{
  const overlap=index>0&&dissolve&&cut.join==='dissolve'?cut.joinMs??500:0,speed=cut.source.kind==='image'?1:cut.speed,length=cutMs(cut),begins=start-overlap,end=begins+length;
  // The beats nearest the cut's end, nearest first.
  const nearest=Math.round((end-first)/period),candidates=[0,-1,1,-2,2].map(step=>first+(nearest+step)*period);
  let chosen=cut;
  for(const target of candidates){
   const wanted=target-begins,outMs=Math.round(cut.inMs+wanted*speed);
   if(wanted<limits.cutMinSeconds*1000||wanted>limits.cutMaxSeconds*1000||outMs>maxOutMs(cut)||outMs<=cut.inMs)continue;
   chosen={...cut,outMs};break;
  }
  if(chosen.outMs!==cut.outMs)moved++;
  start=begins+cutMs(chosen);
  return chosen;
 });
 return {cuts:next,moved};
}
