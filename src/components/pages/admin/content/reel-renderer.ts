export type RenderScene={id:string;durationMs:number;onScreenText:string;narration:string;visualDirection:string};
export function validateRenderScenes(scenes:RenderScene[]){
 if(!scenes.length||scenes.length>20||scenes.some(s=>!Number.isSafeInteger(s.durationMs)||s.durationMs<500||s.durationMs>30000||!s.onScreenText.trim()||s.onScreenText.length>240)||scenes.reduce((sum,s)=>sum+s.durationMs,0)>180000)throw Error('Add on-screen text to every scene and use 0.5–30 seconds per scene, up to 180 seconds total.');
}
export function reelFrameAt(scenes:RenderScene[],elapsed:number){let end=0;for(let i=0;i<scenes.length;i++){end+=scenes[i].durationMs;if(elapsed<end)return i;}return Math.max(0,scenes.length-1);}
export function mp4Mime(supported:(type:string)=>boolean){return ['video/mp4;codecs=avc1.42E01E','video/mp4'].find(supported)??null;}
export function fitReelText(text:string,measure:(text:string,size:number)=>number,width:number,height:number){
 for(let fontSize=86;fontSize>=24;fontSize-=2){
  const lines:string[]=[];
  for(const paragraph of text.split('\n')){
   let line='';
   for(const word of paragraph.split(/\s+/)){
    const candidate=line?line+' '+word:word;
    if(measure(candidate,fontSize)<=width){line=candidate;continue;}
    if(line){lines.push(line);line='';}
    for(const character of word){if(line&&measure(line+character,fontSize)>width){lines.push(line);line='';}line+=character;}
   }
   lines.push(line);
  }
  if(lines.length*fontSize*1.2<=height)return {fontSize,lines};
 }
 throw Error('This scene text does not fit. Shorten the on-screen copy.');
}
export function drawReelFrame(ctx:CanvasRenderingContext2D,scene:RenderScene,index:number,total:number){
 ctx.fillStyle='#200906';ctx.fillRect(0,0,1080,1920);
 ctx.fillStyle='#741A14';ctx.fillRect(0,0,1080,28);
 ctx.fillStyle='#D6847E';ctx.beginPath();ctx.arc(1040,360,210,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#321713';ctx.beginPath();ctx.arc(0,1670,270,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#FFF3D3';ctx.textBaseline='top';ctx.font='500 28px sans-serif';ctx.fillText(`MAPLE STUDIOS  /  ${String(index+1).padStart(2,'0')}`,96,170);
 const fit=fitReelText(scene.onScreenText,(text,size)=>{ctx.font=`700 ${size}px sans-serif`;return ctx.measureText(text).width;},888,1050);
 ctx.fillStyle='#FFF3D3';ctx.font=`700 ${fit.fontSize}px sans-serif`;
 const top=Math.max(500,(1920-fit.lines.length*fit.fontSize*1.2)/2);
 fit.lines.forEach((line,i)=>ctx.fillText(line,96,top+i*fit.fontSize*1.2));
 ctx.fillStyle='#D6847E';ctx.fillRect(96,1690,888*((index+1)/total),6);
 ctx.font='400 28px sans-serif';ctx.fillStyle='#FFF3D3';ctx.fillText('maplestudios.ai',96,1740);
}

export function drawReelPreview(ctx:CanvasRenderingContext2D,scene:RenderScene,index:number,total:number):string|null{
 try{drawReelFrame(ctx,scene,index,total);return null;}catch(error){return error instanceof Error?error.message:'Could not preview this scene. Shorten the on-screen copy.';}
}

/** Fixed template only: no external media, dynamic scripts, URLs or server work. */
export async function renderReelMp4(scenes:RenderScene[],signal:AbortSignal,onProgress:(fraction:number)=>void):Promise<Blob>{
 validateRenderScenes(scenes);
 if(signal.aborted)throw new DOMException('Render cancelled.','AbortError');
 if(typeof MediaRecorder==='undefined')throw Error('This browser cannot record MP4. Export the production package instead.');
 const mime=mp4Mime(type=>MediaRecorder.isTypeSupported(type));
 if(!mime)throw Error('MP4 recording is unavailable in this browser. Export the production package instead.');
 if(document.hidden)throw Error('Keep this tab visible while rendering.');
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
 const ctx=canvas.getContext('2d');if(!ctx||typeof canvas.captureStream!=='function')throw Error('Canvas recording is unavailable in this browser.');
 drawReelFrame(ctx,scenes[0],0,scenes.length);
 const stream=canvas.captureStream(24);
 let recorder:MediaRecorder;
 try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4000000});}catch(error){stream.getTracks().forEach(t=>t.stop());throw error;}
 const duration=scenes.reduce((sum,s)=>sum+s.durationMs,0);
 return new Promise<Blob>((resolve,reject)=>{
  let chunks:Blob[]=[],bytes=0,frame=0,timer=0,settled=false,complete=false;
  const cleanup=()=>{cancelAnimationFrame(frame);window.clearTimeout(timer);signal.removeEventListener('abort',abort);document.removeEventListener('visibilitychange',visibility);stream.getTracks().forEach(t=>t.stop());};
  const fail=(error:Error)=>{if(settled)return;settled=true;cleanup();chunks=[];if(recorder.state!=='inactive')recorder.stop();reject(error);};
  const abort=()=>fail(new DOMException('Render cancelled.','AbortError'));
  const visibility=()=>{if(document.hidden)fail(Error('Rendering stopped because the tab was hidden. Keep the tab visible and retry.'));};
  recorder.ondataavailable=event=>{if(settled)return;bytes+=event.data.size;if(bytes>100*1024*1024){fail(Error('Rendered video exceeded 100 MiB. Shorten the reel and retry.'));return;}if(event.data.size)chunks.push(event.data);};
  recorder.onerror=()=>fail(Error('The browser could not encode this MP4. Export the production package instead.'));
  recorder.onstop=()=>{if(settled)return;if(!complete||!bytes){fail(Error('Video recording ended before completion.'));return;}settled=true;cleanup();const blob=new Blob(chunks,{type:'video/mp4'});chunks=[];onProgress(1);resolve(blob);};
  signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',visibility);
  timer=window.setTimeout(()=>fail(Error('Rendering timed out. Try a shorter reel.')),duration+15000);
  try{recorder.start(1000);}catch(error){fail(error instanceof Error?error:Error('MP4 recording failed.'));return;}
  const started=performance.now();
  const tick=()=>{if(settled)return;const elapsed=performance.now()-started;
   if(elapsed>=duration){complete=true;recorder.stop();return;}
   try{const index=reelFrameAt(scenes,elapsed);drawReelFrame(ctx,scenes[index],index,scenes.length);onProgress(elapsed/duration);frame=requestAnimationFrame(tick);}catch(error){fail(error instanceof Error?error:Error('Could not draw the scene.'));}
  };
  frame=requestAnimationFrame(tick);
 });
}
