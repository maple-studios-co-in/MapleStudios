import {spawn} from 'node:child_process';
import {access,constants,writeFile} from 'node:fs/promises';
import {setPriority} from 'node:os';
import {isAbsolute} from 'node:path';
/**
 * The video tool on the server, found and asked what it can do before anything relies on it.
 *
 * Assembly needs ffmpeg. It may not be installed, and a build may lack a filter or an encoder, so nothing here assumes
 * either: the tool is looked for at a short list of fixed places, asked once for its real encoders and filters, and what
 * it answers decides what assembly offers. When the tool is missing, or lacks something assembly cannot do without,
 * assembly says so in plain words and the rest of Maple is unaffected.
 *
 * It is always run as a child process with a list of arguments, never through a shell, and never looked up through PATH.
 */
export type VideoTools={available:true;path:string;version:string;dissolve:boolean;/** Camera movement on a still picture. */motion?:boolean;/** A caption track laid over the whole video. */captions?:boolean;/** Voice, effects and music mixed and levelled together. */mix?:boolean}|{available:false;reason:string;path?:string;version?:string;missing?:string[];/** The tool did not answer this time. That is not an answer about what it can do, so it is asked again. */transient?:true};
/** What assembly cannot do without: two encoders and the plain filters. */
export const requiredEncoders=['libx264','aac'] as const;
export const requiredFilters=['trim','setpts','scale','crop','setsar','fps','format','overlay','fade','concat','atrim','asetpts','aresample','afade'] as const;
/**
 * Every input is opened as the one kind of file Maple has already read it to be, never by letting the tool guess from its
 * contents: a take or an M4A track as MP4, an MP3 track as MP3, a card or an overlay as PNG or JPEG.
 */
export const requiredDemuxers=['mov','mp3','png_pipe','jpeg_pipe'] as const;
/** What is used when it is there and left out when it is not. */
export const optionalFilters={dissolve:'xfade'} as const;
export const motionFilters=['zoompan'] as const,captionFilters=['color'] as const,mixFilters=['amix','adelay','volume','apad','asplit','aformat','sidechaincompress','loudnorm'] as const;
const places=()=>[process.env.CONTENT_FFMPEG_PATH,'/usr/bin/ffmpeg','/usr/local/bin/ffmpeg','/opt/homebrew/bin/ffmpeg'].filter((path):path is string=>typeof path==='string'&&isAbsolute(path)&&!/[\0\n\r]/.test(path));
export type RunResult={code:number|null;signal:NodeJS.Signals|null;stdout:string;stderr:string;timedOut:boolean};
export type RunOptions={timeoutMs:number;cwd?:string;lowPriority?:boolean;keep?:number};
export type Runner=(file:string,args:string[],options:RunOptions)=>Promise<RunResult>;
/** What a child process is told about its surroundings: nothing of the server's own environment, which holds its secrets. */
const childEnvironment={PATH:'/usr/bin:/bin',LANG:'C'};
/**
 * Runs one program with a list of arguments. No shell is involved, so no argument is ever interpreted. The output kept is
 * bounded, the process is killed when its time is up, and it never reads from standard input.
 */
export const runProgram:Runner=(file,args,options)=>new Promise(resolve=>{
 const keep=options.keep??256*1024,child=spawn(file,args,{cwd:options.cwd,shell:false,stdio:['ignore','pipe','pipe'],windowsHide:true,env:childEnvironment});
 let stdout='',stderr='',timedOut=false,done=false;
 // The end of each stream is what says how a run went, so that is the part kept.
 const add=(text:string,more:Buffer)=>(text+more.toString('utf8')).slice(-keep);
 child.stdout.on('data',(part:Buffer)=>{stdout=add(stdout,part);});child.stderr.on('data',(part:Buffer)=>{stderr=add(stderr,part);});
 if(options.lowPriority&&child.pid!==undefined){try{setPriority(child.pid,10);}catch{/* a priority that cannot be lowered does not stop the run */}}
 // Where the system has one, the child is marked as the first process to stop if memory runs short, so that a render
 // that asks for too much is what goes, and not the services beside it. Raising one's own child's mark needs no rights.
 if(options.lowPriority&&child.pid!==undefined)void writeFile(`/proc/${child.pid}/oom_score_adj`,'1000').catch(()=>{/* no such file on this system, or not allowed: the run goes on */});
 const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},options.timeoutMs);
 const finish=(code:number|null,signal:NodeJS.Signals|null)=>{if(done)return;done=true;clearTimeout(timer);resolve({code,signal,stdout,stderr,timedOut});};
 child.on('error',()=>finish(null,null));child.on('close',finish);
});
/** The names in the first word after the flags of each line of `ffmpeg -encoders` or `-filters`. */
const names=(listing:string)=>new Set(listing.split('\n').map(line=>/^\s*[A-Z.|]{2,8}\s+([A-Za-z0-9_]+)\s/.exec(line)?.[1]).filter((name):name is string=>!!name));
/** The names `ffmpeg -demuxers` lists. One line can name several, separated by commas. */
const demuxerNames=(listing:string)=>new Set(listing.split('\n').flatMap(line=>/^\s*D[E.d ]{0,2}\s+([A-Za-z0-9_,]+)\s/.exec(line)?.[1]?.split(',')??[]));
/** Asks the tool at one place what it is and what it can do. */
export async function inspectTools(path:string,run:Runner=runProgram):Promise<VideoTools>{
 const ask=(flag:string)=>run(path,['-hide_banner',flag],{timeoutMs:10000,keep:512*1024});
 const version=await ask('-version');
 if(version.code!==0)return {available:false,path,transient:true,reason:'The video tool on this server did not answer when it was asked for its version.'};
 const label=/^ffmpeg version (\S{1,60})/m.exec(version.stdout)?.[1];
 if(!label)return {available:false,path,reason:'The program found where the video tool should be is not ffmpeg.'};
 const [encoders,filters,demuxers]=await Promise.all([ask('-encoders'),ask('-filters'),ask('-demuxers')]);
 if(encoders.code!==0||filters.code!==0||demuxers.code!==0)return {available:false,path,version:label,transient:true,reason:'The video tool on this server did not list what it can do.'};
 const has={encoders:names(encoders.stdout),filters:names(filters.stdout),demuxers:demuxerNames(demuxers.stdout)};
 const missing=[...requiredEncoders.filter(name=>!has.encoders.has(name)).map(name=>'the '+name+' encoder'),...requiredFilters.filter(name=>!has.filters.has(name)).map(name=>'the '+name+' filter'),...requiredDemuxers.filter(name=>!has.demuxers.has(name)).map(name=>'the '+name+' reader')];
 if(missing.length)return {available:false,path,version:label,missing,reason:`The video tool on this server (ffmpeg ${label}) lacks ${missing.length===1?missing[0]:missing.slice(0,-1).join(', ')+' and '+missing.at(-1)}, which putting a video together needs.`};
 return {available:true,path,version:label,dissolve:has.filters.has(optionalFilters.dissolve),...(motionFilters.every(name=>has.filters.has(name))?{motion:true}:{}),...(captionFilters.every(name=>has.filters.has(name))?{captions:true}:{}),...(mixFilters.every(name=>has.filters.has(name))?{mix:true}:{})};
}
let found:Promise<VideoTools>|undefined,askedAt=0;
/**
 * The video tool of this server, looked for once. The answer is kept for the life of the process: a tool installed later
 * is seen after a restart, which is when a release happens anyway. A tool that did not answer is not an answer: one slow
 * start must not switch rendering off until the next restart, so it is asked again after a minute.
 */
export async function videoTools(run:Runner=runProgram):Promise<VideoTools>{
 if(found&&askedAt&&Date.now()-askedAt>toolsTiming.retryMs){const known=await found;if(!known.available&&known.transient)found=undefined;}
 if(!found)askedAt=Date.now();
 found??=(async()=>{
  for(const path of places()){
   try{await access(path,constants.X_OK);}catch{continue;}
   return inspectTools(path,run);
  }
  return {available:false,reason:'No video tool (ffmpeg) is installed on this server, so a video cannot be put together here yet. Everything else works as before.'};
 })();
 return found;
}
/** Forgets what was found, so the next question looks again. For tests, and for nothing else. */
export const forgetVideoTools=()=>{found=undefined;askedAt=0;};
/** How long an unanswered question stands before it is asked again. Tests shorten it. */
export const toolsTiming={retryMs:60000};
/** Replaces what is known about the tool. For tests that stand in for the process. */
export const assumeVideoTools=(tools:VideoTools)=>{found=Promise.resolve(tools);askedAt=0;};
