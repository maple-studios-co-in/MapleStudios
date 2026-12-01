import {sha256} from '@noble/hashes/sha256';
export const maxUploadBytes=(mime:string)=>mime==='video/mp4'?250*1024*1024:25*1024*1024;
export const uploadMimeTypes=['image/jpeg','image/png','image/webp','video/mp4','application/pdf'];
export type UploadAsset={id:string;mime:string;size:number};
export type UploadProgress={phase:'hashing'|'uploading'|'completing';loaded:number;total:number;remainingBytes?:number};
export type UploadResume={eventId:string;id?:string;sha256?:string;storageKey?:string};
export type UploadSession={id:string;status:'open'|'completing'|'complete'|'cancelled';chunkSize:number;totalChunks:number;received:{index:number;size:number;sha256:string}[];size:number;mime:string;sha256:string;expiresAt:string;error?:string;retryAfter?:string;asset?:UploadAsset};
export type UploadReply={upload:UploadSession;remainingBytes?:number};
export class UploadPendingError extends Error{constructor(){super("The server is still checking this video. Check its status to continue.");this.name="UploadPendingError";}}
export type UploadTransport={json:(path:string,method:string,body?:unknown,signal?:AbortSignal)=>Promise<UploadReply>;chunk:(path:string,blob:Blob,hash:string,signal:AbortSignal|undefined,onBytes:(loaded:number)=>void)=>Promise<UploadReply>};
export function validateUploadFile(file:Pick<File,'size'|'type'>){
 if(!uploadMimeTypes.includes(file.type))throw Error('Choose a JPEG, PNG, WebP, MP4, or PDF.');
 if(!Number.isSafeInteger(file.size)||file.size<1||file.size>maxUploadBytes(file.type))throw Error(file.type==='video/mp4'?'Choose a non-empty MP4 up to 250 MiB.':'Choose a non-empty image or PDF up to 25 MiB.');
}
const hex=(value:Uint8Array)=>Array.from(value,b=>b.toString(16).padStart(2,'0')).join('');
const aborted=(signal?:AbortSignal)=>{if(signal?.aborted)throw new DOMException('Upload paused.','AbortError');};
export async function hashUploadFile(file:Blob,signal?:AbortSignal,onProgress?:(value:UploadProgress)=>void){
 const hash=sha256.create(),step=1024*1024;
 for(let offset=0;offset<file.size;offset+=step){aborted(signal);const block=new Uint8Array(await file.slice(offset,Math.min(file.size,offset+step)).arrayBuffer());aborted(signal);hash.update(block);onProgress?.({phase:'hashing',loaded:Math.min(file.size,offset+step),total:file.size});}
 aborted(signal);return hex(hash.digest());
}
function session(value:UploadSession,file:File,hash:string){
 if(!value||typeof value.id!=='string'||!value.id||value.id.length>200||value.mime!==file.type||value.size!==file.size||value.sha256!==hash||!['open','completing','complete','cancelled'].includes(value.status)||value.chunkSize!==8*1024*1024||value.totalChunks!==Math.ceil(file.size/value.chunkSize)||!Array.isArray(value.received))throw Error('The upload session does not match this file.');
 const indices=new Set<number>();
 for(const part of value.received){const expected=Math.min(value.chunkSize,file.size-part.index*value.chunkSize);if(!Number.isSafeInteger(part.index)||part.index<0||part.index>=value.totalChunks||indices.has(part.index)||part.size!==expected||!/^[a-f0-9]{64}$/.test(part.sha256))throw Error('The server returned an invalid upload checkpoint.');indices.add(part.index);}
 return value;
}
function complete(value:UploadSession,file:File):UploadAsset{
 const asset=value.asset;
 if(value.status!=='complete')throw Error(value.error??'The server has not confirmed a complete review asset.');
 if(!asset||!/^[a-f0-9]{24}$/i.test(asset.id)||asset.mime!==file.type||asset.size!==file.size)throw Error('The server has not confirmed a complete review asset.');
 return asset;
}
function remember(resume:UploadResume,storage?:Storage){try{if(resume.storageKey)storage?.setItem(resume.storageKey,JSON.stringify(resume));}catch{/* In-memory resume remains available if browser storage is full. */}}
function forget(resume:UploadResume,storage?:Storage){try{if(resume.storageKey)storage?.removeItem(resume.storageKey);}catch{/* An old checkpoint can be reconciled by its idempotent event. */}}
const status=(error:unknown)=>(error as {status?:number}|null)?.status;
async function waitForCompletion(path:string,current:UploadSession,file:File,hash:string,transport:UploadTransport,signal?:AbortSignal){
 let value=current;const deadline=Date.now()+120000;
 while(value.status==='completing'&&Date.now()<deadline){
  aborted(signal);
  await new Promise<void>((resolve,reject)=>{const stop=()=>{clearTimeout(timer);reject(new DOMException('Upload paused.','AbortError'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},2000);signal?.addEventListener('abort',stop,{once:true});});
  value=session((await transport.json(path,'GET',undefined,signal)).upload,file,hash);
 }
 if(value.status==='completing')throw new UploadPendingError();
 return value;
}
export async function transferUpload(path:string,file:File,resume:UploadResume,progress:(value:UploadProgress)=>void,transport:UploadTransport,signal?:AbortSignal,storage?:Storage,scope=''){
 validateUploadFile(file);
 let remainingBytes:number|undefined,last:UploadProgress={phase:'hashing',loaded:0,total:file.size};
 const emit=(value:UploadProgress)=>{last={...value,...(remainingBytes!==undefined?{remainingBytes}:{})};progress(last);};
 const note=(value:UploadReply)=>{if(Number.isSafeInteger(value.remainingBytes)&&(value.remainingBytes??-1)>=0){remainingBytes=value.remainingBytes;emit(last);}return value;};
 const io:UploadTransport={json:async(...args)=>note(await transport.json(...args)),chunk:async(...args)=>note(await transport.chunk(...args))};
 const hash=await hashUploadFile(file,signal,emit);
 if(resume.sha256&&resume.sha256!==hash)throw Error('Choose the same file to resume this upload.');
 const storageKey='maple-upload-v1:'+hex(sha256(new TextEncoder().encode(scope+':'+path+':'+file.type+':'+file.size+':'+hash)));
 if(!resume.sha256){try{const stored=JSON.parse(storage?.getItem(storageKey)??'null') as UploadResume|null;if(stored?.sha256===hash&&/^[a-f0-9-]{36}$/i.test(stored.eventId)&&(!stored.id||typeof stored.id==='string'))Object.assign(resume,stored);}catch{/* Ignore invalid browser checkpoints. */}}
 Object.assign(resume,{sha256:hash,storageKey});remember(resume,storage);aborted(signal);
 const base=path+'/uploads';
 let value:UploadSession;
 try{value=session((await io.json(resume.id?base+'/'+encodeURIComponent(resume.id):base,resume.id?'GET':'POST',resume.id?undefined:{eventId:resume.eventId,mime:file.type,size:file.size,sha256:hash},signal)).upload,file,hash);}
 catch(error){if(resume.id&&(status(error)===404||status(error)===410||status(error)===409&&/expired|cancelled/i.test((error as Error).message))){forget(resume,storage);throw Error('The saved upload expired or is no longer available. Select the file again to start fresh.');}throw error;}
 resume.id=value.id;remember(resume,storage);
 const currentPath=base+'/'+encodeURIComponent(value.id);
 if(value.status==='cancelled'){forget(resume,storage);throw Error('This upload was cancelled. Select the file again to start a new upload.');}
 if(value.status==='complete'){const asset=complete(value,file);forget(resume,storage);return asset;}
 let acknowledged=value.received.reduce((sum,p)=>sum+p.size,0);
 emit({phase:value.status==='completing'?'completing':'uploading',loaded:acknowledged,total:file.size});
 if(value.status==='completing'&&value.retryAfter&&Date.parse(value.retryAfter)<=Date.now())value=session((await io.json(currentPath+'/complete','POST',{},signal)).upload,file,hash);
 if(value.status==='open'){
  for(let index=0;index<value.totalChunks;index++){
   aborted(signal);const start=index*value.chunkSize,blob=file.slice(start,Math.min(file.size,start+value.chunkSize)),hash=hex(sha256(new Uint8Array(await blob.arrayBuffer())));aborted(signal);
   const received=value.received.find(part=>part.index===index);
   if(received){if(received.sha256!==hash)throw Error('A saved part differs from this file. Cancel this upload and select the original file.');continue;}
   value=session((await io.chunk(currentPath+'/chunks/'+index,blob,hash,signal,loaded=>emit({phase:'uploading',loaded:Math.min(file.size,acknowledged+loaded),total:file.size}))).upload,file,resume.sha256!);
   if(!value.received.some(part=>part.index===index&&part.sha256===hash))throw Error('The server did not confirm the uploaded part. Resume to reconcile it.');
   acknowledged=value.received.reduce((sum,p)=>sum+p.size,0);emit({phase:'uploading',loaded:acknowledged,total:file.size});
  }
  aborted(signal);emit({phase:'completing',loaded:file.size,total:file.size});
  try{value=session((await io.json(currentPath+'/complete','POST',{},signal)).upload,file,hash);}
  catch(error){if(status(error)!==409)throw error;value=session((await io.json(currentPath,'GET',undefined,signal)).upload,file,hash);}
 }
 value=await waitForCompletion(currentPath,value,file,hash,io,signal);
 const asset=complete(value,file);forget(resume,storage);return asset;
}
export async function cancelTransfer(path:string,file:File,resume:UploadResume,transport:UploadTransport,storage?:Storage):Promise<UploadAsset|null>{
 if(!resume.sha256){forget(resume,storage);return null;}
 const base=path+'/uploads';
 if(!resume.id){const value=session((await transport.json(base,'POST',{eventId:resume.eventId,mime:file.type,size:file.size,sha256:resume.sha256})).upload,file,resume.sha256);resume.id=value.id;remember(resume,storage);}
 const url=base+'/'+encodeURIComponent(resume.id);
 try{const value=session((await transport.json(url,'DELETE',{})).upload,file,resume.sha256);if(value.status==='complete'){const asset=complete(value,file);forget(resume,storage);return asset;}if(value.status!=='cancelled')throw Error('Cancellation has not been confirmed.');forget(resume,storage);return null;}
 catch(error){if(status(error)===404){forget(resume,storage);return null;}if(status(error)!==409)throw error;let value=session((await transport.json(url,'GET')).upload,file,resume.sha256);if(value.status==='cancelled'){forget(resume,storage);return null;}value=await waitForCompletion(url,value,file,resume.sha256,transport);const asset=complete(value,file);forget(resume,storage);return asset;}
}
