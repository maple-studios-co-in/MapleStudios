import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdtemp,readdir,readFile,rm,writeFile,mkdir,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import type {Request} from 'express';
import mongoose from 'mongoose';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {items,assets,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {marketingProject} from '../modules/content/automation.js';
import {upload,download,assetBytes,saveAssetTo,holdForAttach,attachHoldMs,releaseArchiveClaim} from '../modules/content/assets.js';
import {saveDeck} from '../modules/content/studio.js';
import {archivedInUse} from '../../../operations/content/media.mjs';
import {saveReel,attachFinalMp4} from '../modules/content/reel.js';
import {reelEditWire,saveReelEdit,queueReelRender,rendersPerDay,processReelRender,recoverReelRenders,sweepRenderFolders,assetInUse,repairArchives,archiveTiming,renderArguments,openOptions,workFormat,type WorkFile,cutLengthMs,editLimits,renderTiming,reelEditSchema,addReelTrack,confirmReelTrackRights,findReelTrackBeats,imageProblem,imageEnd,shapeProblem,cutImageProblem,renderTicket} from '../modules/content/reel-edit.js';
import {readAudio} from '../modules/content/audio-lite.js';
import {estimateBeats} from '../modules/content/beat-lite.js';
import request from 'supertest';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';
import {assumeVideoTools,forgetVideoTools,inspectTools,videoTools,runProgram,requiredFilters,toolsTiming,type Runner,type RunOptions,type VideoTools} from '../modules/content/video-tools.js';
import {readMp4} from '../modules/content/mp4-lite.js';
import {encodePng,type Picture} from '../modules/content/png-lite.js';
import type {ReelScene} from '../modules/content/reel-schema.js';
import type {PolicyRequest} from '../modules/access/policy.js';
import {mp4} from './mp4-fixture.js';

/**
 * Putting a reel together: the saved edit, what a render runs and within what limits, and what is left behind.
 * The video tool is a stand-in in every test but the last, which runs a real render when ffmpeg is on this machine.
 */
const owner='100000000000000000000001',maker='100000000000000000000002',channel='instagram' as const;
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const member:PolicyRequest={admin:{id:maker,email:'maker@test.com',role:'member',tokenVersion:0}};
const scene=(n:number):ReelScene=>({id:'scene-'+n,durationMs:4000,onScreenText:'',narration:'',visualDirection:'A tidy shelf '+n});
const tools:VideoTools={available:true,path:'/usr/bin/ffmpeg',version:'6.1.1',dissolve:true};
let itemId:string,staging:string;
const put=async(bytes:Buffer,mime:string)=>{const body=Readable.from([bytes]) as unknown as Request;body.get=((name:string)=>name==='content-type'?mime:name==='content-length'?String(bytes.length):undefined) as Request['get'];return (await upload(body,marketingProject,itemId,async()=>{},{readAsMp4:true})).id;};
/** A stored take of a scene: an MP4 of the item and its record, as the clip runner leaves one. */
async function take(sceneId:string,seconds:number,over:{audio?:boolean;bytes?:Buffer}={}){
 const audio=over.audio??true,assetId=await put(over.bytes??mp4({seconds,audio,fill:512+Math.floor(Math.random()*64)}),'video/mp4'),_id=new mongoose.mongo.ObjectId();
 await db().collection('content_reel_clips').insertOne({_id,kind:'take',projectId:marketingProject,itemId,channel,sceneId,assetId,storyboardRevision:1,clipHash:'a'.repeat(64),runId:'r',requestId:randomUUID(),provider:'gemini-omni-flash',model:'m',clipKind:'silent',seconds,totalSeconds:seconds,step:0,
  video:{durationMs:seconds*1000,width:720,height:1280,audio},checks:{shape:true,length:true},references:{product:[]},createdBy:owner,createdAt:new Date().toISOString()} as never);
 return {id:_id.toHexString(),assetId};
}
const image=()=>put(encodePng({width:108,height:192,data:new Uint8Array(108*192*3).fill(120)} as Picture),'image/png');
const cut=(n:number,source:Record<string,unknown>,over:Record<string,unknown>={})=>({id:'cut-'+n,source,inMs:0,outMs:2000,speed:1,join:'cut',...over});
const save=(edit:unknown,revision=0,as=req)=>saveReelEdit(as,marketingProject,itemId,channel,{revision,edit});
const queue=(revision:number,as=req)=>queueReelRender(as,marketingProject,itemId,channel,{eventId:randomUUID(),revision});
const renderOf=async(id:string)=>(await db().collection('content_reel_renders').findOne({_id:id as never}))!;
const wire=(as=req)=>reelEditWire(as,marketingProject,itemId,channel);
/** A stand-in for the video tool: records how it was run, and writes what the tool would have written. */
function standIn(result:{code?:number;timedOut?:boolean;output?:(seconds:number)=>Buffer|null;undecodable?:boolean}={}){
 const calls:{file:string;args:string[];options:RunOptions;folder:string[]}[]=[],probes:string[][]=[];
 const run:Runner=async(file,args,options)=>{
  // Before a render each image is decoded once on its own: those runs write nothing and are kept apart from the render's.
  if(args.at(-1)==='-'){probes.push(args);return {code:result.undecodable?1:0,signal:null,stdout:'',stderr:'',timedOut:false};}
  calls.push({file,args,options,folder:await readdir(options.cwd!)});
  const seconds=Number(args[args.indexOf('-t',args.indexOf('-filter_complex'))+1]),bytes=result.output?result.output(seconds):mp4({seconds,width:1080,height:1920,fill:4096});
  if(bytes&&!result.timedOut&&!result.code)await writeFile(args.at(-1)!,bytes);
  return {code:result.timedOut?null:result.code??0,signal:result.timedOut?'SIGKILL':null,stdout:'',stderr:result.code?'Error opening input file /tmp/secret-looking-path':'',timedOut:!!result.timedOut};
 };
 return {run,calls,probes};
}
const leftovers=async()=>(await readdir(staging)).filter(name=>name.startsWith('maple-render-'));
const timing={...renderTiming};
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 staging=await mkdtemp(join(tmpdir(),'reel-edit-staging-'));vi.stubEnv('CONTENT_STAGING_PATH',staging);assumeVideoTools(tools);Object.assign(renderTiming,{gateTries:3,gatePollMs:20});
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:maker,name:'Maker',email:'maker@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'}]);
 itemId=(await items().insertOne(createItem(marketingProject,{title:'A vase for a small room',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
 await saveReel(req,marketingProject,itemId,channel,0,{scenes:[scene(1),scene(2),scene(3)]});
});
afterEach(async()=>{vi.unstubAllEnvs();vi.restoreAllMocks();forgetVideoTools();Object.assign(renderTiming,timing);await rm(staging,{recursive:true,force:true});});

describe('the video tool is found and asked, never assumed',()=>{
 const listing=(encoders:string[],filters:string[],demuxers:string[]=['mov,mp4,m4a,3gp,3g2,mj2','mp3','png_pipe','jpeg_pipe','webp_pipe']):Runner=>async(_file,args)=>({code:0,signal:null,timedOut:false,stderr:'',
  stdout:args.includes('-version')?'ffmpeg version 6.1.1-3ubuntu5 Copyright (c) 2000-2023 the FFmpeg developers\nbuilt with gcc 13':args.includes('-encoders')?'Encoders:\n V..... = Video\n ------\n'+encoders.map(name=>` V....D ${name}              some encoder`).join('\n'):args.includes('-demuxers')?'File formats:\n D. = Demuxing supported\n .E = Muxing supported\n --\n'+demuxers.map(name=>` D  ${name}             some format`).join('\n'):'Filters:\n  T.. = Timeline support\n'+filters.map(name=>` TS ${name}             V->V       does something`).join('\n')});
 it('reads the real encoders and filters once, with a list of arguments and no shell',async()=>{
  const seen:string[][]=[],run:Runner=async(file,args,options)=>{seen.push([file,...args]);return listing(['libx264','aac','mpeg4'],[...requiredFilters,'xfade'])(file,args,options);};
  expect(await inspectTools('/usr/bin/ffmpeg',run)).toEqual({available:true,path:'/usr/bin/ffmpeg',version:'6.1.1-3ubuntu5',dissolve:true});
  expect(seen).toEqual([['/usr/bin/ffmpeg','-hide_banner','-version'],['/usr/bin/ffmpeg','-hide_banner','-encoders'],['/usr/bin/ffmpeg','-hide_banner','-filters'],['/usr/bin/ffmpeg','-hide_banner','-demuxers']]);
  // A build without the dissolve filter is still usable; it joins with hard cuts.
  expect(await inspectTools('/usr/bin/ffmpeg',listing(['libx264','aac'],[...requiredFilters]))).toMatchObject({available:true,dissolve:false});
 });
 it('says in plain words what a build lacks, and that a program which is not ffmpeg is not it',async()=>{
  expect(await inspectTools('/usr/bin/ffmpeg',listing(['aac'],requiredFilters.filter(name=>name!=='overlay')))).toEqual({available:false,path:'/usr/bin/ffmpeg',version:'6.1.1-3ubuntu5',missing:['the libx264 encoder','the overlay filter'],
   reason:'The video tool on this server (ffmpeg 6.1.1-3ubuntu5) lacks the libx264 encoder and the overlay filter, which putting a video together needs.'});
  // Every input is opened by the reader for its kind, so a build without one of those readers cannot be used either. The newer listing has a third column.
  expect(await inspectTools('/usr/bin/ffmpeg',listing(['libx264','aac'],[...requiredFilters],['mov,mp4,m4a,3gp,3g2,mj2','png_pipe']))).toMatchObject({available:false,missing:['the mp3 reader','the jpeg_pipe reader']});
  expect(await inspectTools('/usr/bin/ffmpeg',async(_file,args)=>args.includes('-demuxers')?{code:0,signal:null,timedOut:false,stderr:'',stdout:' D   jpeg_pipe       piped jpeg sequence\n D   mov,mp4,m4a,3gp,3g2,mj2 QuickTime / MOV\n D   mp3             MP2/3\n D   png_pipe        piped png sequence\n  E  mp4             MP4'}:listing(['libx264','aac'],[...requiredFilters])(_file,args,{timeoutMs:1}))).toMatchObject({available:true});
  expect(await inspectTools('/usr/bin/ffmpeg',async()=>({code:0,signal:null,timedOut:false,stdout:'something else 1.0',stderr:''}))).toMatchObject({available:false,reason:'The program found where the video tool should be is not ffmpeg.'});
  expect(await inspectTools('/usr/bin/ffmpeg',async()=>({code:null,signal:null,timedOut:false,stdout:'',stderr:''}))).toMatchObject({available:false,transient:true,reason:expect.stringMatching(/did not answer/)});
 });
 it('asks again after a tool that did not answer, and keeps an answer about what it can do',async()=>{
  forgetVideoTools();vi.stubEnv('CONTENT_FFMPEG_PATH',process.execPath);
  const retry=toolsTiming.retryMs;let slow=true,asked=0;
  const run:Runner=async(file,args,options)=>{asked++;return slow?{code:null,signal:null,timedOut:true,stdout:'',stderr:''}:listing(['libx264','aac'],[...requiredFilters,'xfade'])(file,args,options);};
  try{
   expect(await videoTools(run)).toMatchObject({available:false,transient:true});
   // Within the minute the same answer stands and the tool is not asked again.
   expect(await videoTools(run)).toMatchObject({available:false});expect(asked).toBe(1);
   toolsTiming.retryMs=-1;slow=false;
   expect(await videoTools(run)).toMatchObject({available:true,dissolve:true});
   // A real answer is kept: it is not asked for again, however long passes.
   const before=asked;expect(await videoTools(run)).toMatchObject({available:true});expect(asked).toBe(before);
  }finally{toolsTiming.retryMs=retry;}
 });
 it('tells a child process nothing of the server\'s own environment',async()=>{
  vi.stubEnv('MAPLE_TEST_SECRET','not-for-a-child');
  const told=await runProgram('/usr/bin/env',[],{timeoutMs:10000});
  expect(told.code).toBe(0);expect(told.stdout).not.toContain('MAPLE_TEST_SECRET');expect(told.stdout.trim().split('\n').map(line=>line.split('=')[0]).sort()).toEqual(['LANG','PATH']);
 });
 it('says so when no tool is installed, and everything else about the edit still works',async()=>{
  forgetVideoTools();vi.stubEnv('CONTENT_FFMPEG_PATH','relative/ffmpeg');
  // A path that is not absolute is never tried, and nothing is looked up through PATH.
  // On a machine that has the tool at one of the fixed places it is found there; where it has none, the answer is the plain one.
  const none=await videoTools(async()=>({code:null,signal:null,timedOut:false,stdout:'',stderr:''}));
  if(!existsSync('/usr/bin/ffmpeg')&&!existsSync('/usr/local/bin/ffmpeg')&&!existsSync('/opt/homebrew/bin/ffmpeg'))expect(none).toEqual({available:false,reason:'No video tool (ffmpeg) is installed on this server, so a video cannot be put together here yet. Everything else works as before.'});
  assumeVideoTools({available:false,reason:'No video tool (ffmpeg) is installed on this server, so a video cannot be put together here yet. Everything else works as before.'});
  const a=await take('scene-1',4);
  expect((await wire()).tools).toEqual({available:false,reason:expect.stringMatching(/No video tool \(ffmpeg\) is installed/)});
  // The edit can still be made and saved; only the render is refused, with the reason.
  const saved=await save({cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'none'}});
  await expect(queue(saved.edit.revision)).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/No video tool \(ffmpeg\) is installed/)});
  expect(await db().collection('content_reel_renders').countDocuments()).toBe(0);
 });
 it('runs a program with its arguments as given, bounded in time and output',async()=>{
  const echo=await runProgram(process.execPath,['-e','process.stdout.write(process.argv.slice(1).join("|"))','a b','$(touch nothing)',';ls','`id`'],{timeoutMs:5000});
  expect(echo).toMatchObject({code:0,timedOut:false,stdout:'a b|$(touch nothing)|;ls|`id`'});
  const slow=await runProgram(process.execPath,['-e','setTimeout(()=>{},30000)'],{timeoutMs:200});
  expect(slow).toMatchObject({timedOut:true,signal:'SIGKILL'});
  const loud=await runProgram(process.execPath,['-e','process.stdout.write("x".repeat(100000))'],{timeoutMs:5000,keep:1000});
  expect(loud.stdout).toHaveLength(1000);
  expect(await runProgram('/nonexistent/program',[],{timeoutMs:1000})).toMatchObject({code:null,timedOut:false});
 });
});

describe('the saved edit',()=>{
 it('is held to takes of this reel and files of this item, within the limits, and saved with a revision',async()=>{
  const a=await take('scene-1',4),b=await take('scene-2',6),card=await image();
  const edit={cuts:[cut(1,{kind:'take',takeId:a.id},{inMs:500,outMs:3500,speed:2}),cut(2,{kind:'image',assetId:card},{outMs:1500,join:'dissolve',joinMs:400}),cut(3,{kind:'take',takeId:b.id},{outMs:6000,overlay:{assetId:card,fadeMs:300}})],sound:{kind:'asset',assetId:b.assetId,startMs:0}};
  const saved=await save(edit);
  expect(saved.edit).toMatchObject({revision:1,cuts:edit.cuts,sound:edit.sound});
  await expect(save(edit)).rejects.toMatchObject({statusCode:409,message:'This edit changed. Reload before saving.'});
  expect((await save({...edit,sound:{kind:'none'}},1)).edit.revision).toBe(2);
  expect(cutLengthMs(edit.cuts[0] as never)).toBe(1500);expect(cutLengthMs(edit.cuts[1] as never)).toBe(1500);
  const view=await wire();
  expect(view.edit).toMatchObject({revision:2,sound:{kind:'none'}});expect(view.takes.map(t=>[t.sceneId,t.position,t.durationMs,t.audio])).toEqual([['scene-1',1,4000,true],['scene-2',2,6000,true]]);
  expect(view.images.map(i=>i.assetId)).toEqual([card]);expect(view.limits).toMatchObject({cuts:60,totalSeconds:180,width:1080,height:1920,fps:30});expect(view.capabilities).toEqual({edit:true,render:true});
 });
 it('refuses what is not there, what runs past its source and what does not fit',async()=>{
  const a=await take('scene-1',4),card=await image(),other=(await items().insertOne(createItem(marketingProject,{title:'Another reel',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  const elsewhere=new mongoose.mongo.ObjectId();await assets().insertOne({_id:elsewhere,projectId:marketingProject,itemId:other,mime:'image/png',size:10,sha256:'0'.repeat(64),createdAt:new Date()});
  const base=cut(1,{kind:'take',takeId:a.id});
  const cases:[unknown,RegExp][]=[
   [{cuts:[cut(1,{kind:'take',takeId:'f'.repeat(24)})],sound:{kind:'none'}},/Cut 1 uses a take that is not one of this reel's stored takes/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{outMs:5000})],sound:{kind:'none'}},/Cut 1 runs past the end of its take, which lasts 4\.0 seconds/],
   [{cuts:[cut(1,{kind:'image',assetId:elsewhere.toHexString()})],sound:{kind:'none'}},/Cut 1 uses an image that is not one of this item's PNG or JPEG images/],
   [{cuts:[cut(1,{kind:'image',assetId:a.assetId})],sound:{kind:'none'}},/not one of this item's PNG or JPEG images/],
   // A sliver of an image cannot be a card: covering the frame would scale it to many times the frame.
   [{cuts:[cut(1,{kind:'image',assetId:await put(encodePng({width:1080,height:4,data:new Uint8Array(1080*4*3)} as Picture),'image/png')})],sound:{kind:'none'}},/The image of cut 1 cannot be used: it is 1080×4, too far from the reel's upright shape/],
   // Two images in one file: the second is never measured, so the file is refused.
   [{cuts:[cut(1,{kind:'image',assetId:await put(Buffer.concat([encodePng({width:108,height:192,data:new Uint8Array(108*192*3)} as Picture),encodePng({width:108,height:192,data:new Uint8Array(108*192*3)} as Picture)]),'image/png')})],sound:{kind:'none'}},/The image of cut 1 cannot be used: it holds other data after the image/],
   // A WebP is not laid into a video: its header and its picture can disagree about its size.
   [{cuts:[cut(1,{kind:'image',assetId:await put(Buffer.concat([Buffer.from('RIFF'),Buffer.from([40,0,0,0]),Buffer.from('WEBPVP8X'),Buffer.alloc(36,1)]),'image/webp')})],sound:{kind:'none'}},/not one of this item's PNG or JPEG images/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{outMs:200})],sound:{kind:'none'}},/would last 0\.2 seconds on screen\. A cut lasts 0\.3 to 30 seconds/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{speed:4,outMs:1000})],sound:{kind:'none'}},/would last 0\.3 seconds|A cut lasts/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:a.assetId,fadeMs:0}})],sound:{kind:'none'}},/The overlay of cut 1 is not a PNG image of this item/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:card,fadeMs:1200}})],sound:{kind:'none'}},/fades for longer than the cut lasts/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{join:'dissolve'})],sound:{kind:'none'}},/The first cut has nothing before it/],
   [{cuts:[base,cut(2,{kind:'take',takeId:a.id},{join:'dissolve',joinMs:1500})],sound:{kind:'none'}},/dissolve into cut 2 is longer than half of the cuts it joins/],
   [{cuts:[base],sound:{kind:'asset',assetId:card,startMs:0}},/The sound must be a take of this reel or a sound track added to this item/],
   [{cuts:Array.from({length:61},(_,n)=>cut(n,{kind:'take',takeId:a.id})),sound:{kind:'none'}},/./],
   [{cuts:[base,{...base}],sound:{kind:'none'}},/./],
   [{cuts:[{...base,title:'<script>'}],sound:{kind:'none'}},/./]];
  for(const [edit,words] of cases)await expect(save(edit),JSON.stringify(edit).slice(0,120)).rejects.toThrow(words);
  // 91 two-second cuts would be over the cut limit; sixty four-second ones are over the length limit.
  const long=await take('scene-3',4);
  await expect(save({cuts:Array.from({length:60},(_,n)=>cut(n,{kind:'take',takeId:long.id},{outMs:4000})),sound:{kind:'none'}})).rejects.toThrow(/would last 240\.0 seconds\. A reel is put together up to 180 seconds/);
  expect(await db().collection('content_reel_edits').countDocuments()).toBe(0);
  // An edit holds IDs and numbers only: there is nowhere for a person's words to be.
  expect(reelEditSchema.safeParse({cuts:[{...base,source:{kind:'take',takeId:'../../etc/passwd'}}],sound:{kind:'none'}}).success).toBe(false);
 });
 it('needs the right to change the item to save, and to add files to it to render; a reader sees it',async()=>{
  const grant=(names:string[])=>names.map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}));
  const role=await AccessRole.create({name:'Reader',grants:grant(['content.read','content.download'])});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  const a=await take('scene-1',4),edit={cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'none'}};
  expect((await wire(member)).capabilities).toEqual({edit:false,render:false});
  await expect(save(edit,0,member)).rejects.toMatchObject({statusCode:403});
  await AccessRole.updateOne({_id:role._id},{$set:{grants:grant(['content.read','content.update','content.download'])}});
  expect((await save(edit,0,member)).edit.revision).toBe(1);expect((await wire(member)).capabilities).toEqual({edit:true,render:false});
  await expect(queue(1,member)).rejects.toMatchObject({statusCode:403});
  // No generation right is needed: a render sends nothing to a provider and spends nothing.
  await AccessRole.updateOne({_id:role._id},{$set:{grants:grant(['content.read','content.update','content.upload','content.download'])}});
  expect((await queue(1,member)).state).toBe('queued');
 });
});

describe('what the video tool is given',()=>{
 it('builds its arguments from IDs and numbers only, with file names made by position',()=>{
  const files=new Map<string,WorkFile>([['A',{path:'/work/source-0',format:'mov'}],['B',{path:'/work/source-1',format:'jpeg_pipe'}],['O',{path:'/work/source-2',format:'png_pipe'}]]);
  const video=['-protocol_whitelist','file','-f','mov','-max_pixels',String(4160*4160),'-threads','1'],still=(format:string)=>['-protocol_whitelist','file','-f',format,'-max_pixels',String(1144*1984),'-threads','1'];
  const args=renderArguments({cuts:[{id:'1',kind:'take',assetId:'A',inMs:500,outMs:3500,speed:2,lengthMs:1500,join:'cut',joinMs:0},{id:'2',kind:'image',assetId:'B',inMs:0,outMs:2000,speed:1,lengthMs:2000,overlay:{assetId:'O',fadeMs:300},join:'dissolve',joinMs:400},{id:'3',kind:'take',assetId:'A',inMs:0,outMs:1000,speed:1,lengthMs:1000,join:'cut',joinMs:0}],sound:{assetId:'A',startMs:250},totalMs:4100,inputBytes:1},files,'/work/output.mp4');
  // Every input is opened from a local file, by the reader for its kind, with a ceiling on its pixels and one decoding thread.
  expect(args).toEqual(['-nostdin','-hide_banner','-loglevel','error','-y','-filter_complex_threads','2',
   '-ss','0.500','-t','3.000',...video,'-i','/work/source-0','-loop','1','-framerate','30','-t','2.000',...still('jpeg_pipe'),'-i','/work/source-1','-loop','1','-framerate','30','-t','2.000',...still('png_pipe'),'-i','/work/source-2','-ss','0.000','-t','1.000',...video,'-i','/work/source-0','-ss','0.250','-t','4.100',...video,'-i','/work/source-0',
   '-filter_complex',[
    '[0:v]setpts=(PTS-STARTPTS)/2.000,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p,trim=duration=1.500,setpts=PTS-STARTPTS[c0]',
    '[1:v]setpts=(PTS-STARTPTS)/1.000,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p,trim=duration=2.000,setpts=PTS-STARTPTS[c1]',
    '[2:v]scale=1080:1920,format=rgba,fade=t=in:st=0:d=0.300:alpha=1,fade=t=out:st=1.700:d=0.300:alpha=1[o1]','[c1][o1]overlay=0:0:shortest=1,format=yuv420p,fps=30[c1o]',
    '[3:v]setpts=(PTS-STARTPTS)/1.000,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p,trim=duration=1.000,setpts=PTS-STARTPTS[c2]',
    '[c0][c1o]xfade=transition=fade:duration=0.400:offset=1.100[j1]','[j1][c2]concat=n=2:v=1:a=0,fps=30[j2]',
    '[4:a]atrim=duration=4.100,asetpts=PTS-STARTPTS,aresample=48000,afade=t=out:st=3.800:d=0.300[sound]'].join(';'),
   // The encoder's thread limit is among the output options, where it limits the encoder.
   '-map','[j2]','-map','[sound]','-threads','2','-c:v','libx264','-preset','veryfast','-crf','21','-maxrate','6000k','-bufsize','12000k','-pix_fmt','yuv420p','-r','30','-c:a','aac','-b:a','160k','-ar','48000','-ac','2',
   '-movflags','+faststart','-t','4.100','-fs',String(25*1024*1024),'-f','mp4','/work/output.mp4']);
  // A long edit gets a lower ceiling, so the file stays under what one stored asset may be; an edit without sound has no sound stream.
  const silent=renderArguments({cuts:[{id:'1',kind:'take',assetId:'A',inMs:0,outMs:30000,speed:1,lengthMs:30000,join:'cut',joinMs:0}],totalMs:170000,inputBytes:1},files,'/work/output.mp4');
  // An MP3 track is opened as MP3 and has no picture to put a ceiling on.
  expect(openOptions({path:'/work/x',format:'mp3'})).toEqual(['-protocol_whitelist','file','-f','mp3','-threads','1']);expect(['video/mp4','audio/mp4','audio/mpeg','image/png','image/jpeg','image/webp','text/plain'].map(workFormat)).toEqual(['mov','mov','mp3','png_pipe','jpeg_pipe',null,null]);
  expect(silent).toContain('-an');expect(silent[silent.indexOf('-maxrate')+1]).toBe('1048k');expect(silent).not.toContain('-c:a');
 });
});

describe('a render',()=>{
 async function ready(){
  const a=await take('scene-1',4),b=await take('scene-2',6),card=await image();
  const saved=await save({cuts:[cut(1,{kind:'take',takeId:a.id},{outMs:3000}),cut(2,{kind:'image',assetId:card},{outMs:1500,overlay:{assetId:card,fadeMs:200}}),cut(3,{kind:'take',takeId:b.id},{outMs:2000,join:'dissolve',joinMs:500})],sound:{kind:'asset',assetId:b.assetId,startMs:0}});
  return {a,b,card,revision:saved.edit.revision};
 }
 it('runs the tool once as a child process in a folder of its own, stores the result as a file of the item and leaves nothing behind',async()=>{
  const {revision}=await ready(),{run,calls}=standIn();
  const queued=await queue(revision);
  expect(queued).toMatchObject({state:'queued',editRevision:1,actor:owner});expect(queued.plan.totalMs).toBe(6000);
  let active:unknown;const watched:Runner=async(file,args,options)=>{active=(await db().collection('content_control').findOne({_id:'gate' as never}))?.active;return run(file,args,options);};
  await processReelRender(queued._id,{run:watched});
  const done=await renderOf(queued._id);
  expect(done).toMatchObject({state:'rendered',video:{durationMs:6000,width:1080,height:1920}});expect(done.error).toBeUndefined();
  const file=await assets().findOne({_id:new mongoose.mongo.ObjectId(done.assetId)});
  expect(file).toMatchObject({projectId:marketingProject,itemId,mime:'video/mp4',size:done.size});
  // One run, of the tool that was found, with a list of arguments; low priority, two threads, a time limit, inside the staging path.
  expect(calls).toHaveLength(1);
  const [call]=calls;
  expect(call!.file).toBe('/usr/bin/ffmpeg');expect(call!.options).toMatchObject({timeoutMs:600000,lowPriority:true});expect(call!.options.cwd!.startsWith(staging+'/maple-render-')).toBe(true);
  expect(call!.args.slice(0,7)).toEqual(['-nostdin','-hide_banner','-loglevel','error','-y','-filter_complex_threads','2']);expect(call!.args).not.toContain('-xerror');expect(call!.args.filter(arg=>arg==='-i').length).toBe(call!.args.filter(arg=>arg==='-protocol_whitelist').length);expect(call!.args.at(-1)).toBe(join(call!.options.cwd!,'output.mp4'));
  // Three distinct files were copied in, named by position: nothing from the item's title or anyone's words.
  expect(call!.folder.sort()).toEqual(['source-0','source-1','source-2']);
  expect(call!.args.filter(arg=>arg.startsWith('/')).every(arg=>/\/maple-render-[a-f0-9]{24}\/(source-\d+|output\.mp4)$/.test(arg))).toBe(true);
  expect(call!.args.join(' ')).not.toMatch(/vase|small room|A tidy shelf/);
  // The write gate was not held while the tool ran, and the working folder and the quota hold are gone afterwards.
  expect(active).toEqual([]);expect(await leftovers()).toEqual([]);
  expect((await db().collection('content_control').findOne({_id:'quota' as never}))?.reservations??{}).toEqual({});
  expect((await wire()).renders[0]).toMatchObject({state:'rendered',assetId:done.assetId,seconds:6,cuts:3,mime:'video/mp4'});
  // Nothing was sent anywhere and nothing was charged.
  expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
 });
 it('says plainly why a render failed, keeps the tool\'s own output out of the record, and leaves nothing behind',async()=>{
  const {revision,a}=await ready();
  const attempt=async(result:Parameters<typeof standIn>[0])=>{await db().collection('content_reel_renders').deleteMany({});const queued=await queue(revision),{run}=standIn(result);await processReelRender(queued._id,{run});return renderOf(queued._id);};
  const cases:[Parameters<typeof standIn>[0],RegExp][]=[
   [{code:1},/^The video tool could not put this edit together\.$/],
   [{timedOut:true},/took longer than 10 minutes and was stopped\. Shorten the edit\./],
   [{output:()=>Buffer.from('not a video')},/did not produce a video Maple can read/],
   [{output:seconds=>mp4({seconds,width:720,height:1280})},/is not the size or length of the edit, so it was not kept/],
   [{output:seconds=>mp4({seconds:seconds+3,width:1080,height:1920})},/is not the size or length of the edit/],
   [{output:()=>null},/./]];
  const before=await assets().countDocuments();
  for(const [result,words] of cases){
   const done=await attempt(result);
   expect(done.state).toBe('failed');expect(done.error).toMatch(words);expect(done.error).not.toMatch(/secret-looking-path|\/tmp|maple-render/);expect(done.assetId).toBeUndefined();
   expect(await leftovers()).toEqual([]);expect((await db().collection('content_control').findOne({_id:'quota' as never}))?.reservations??{}).toEqual({});
  }
  expect(await assets().countDocuments()).toBe(before);
  // A take with no sound in it cannot be chosen for the sound at all.
  const mute=await take('scene-3',6,{audio:false});
  await expect(save({cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'asset',assetId:mute.assetId,startMs:0}},revision)).rejects.toThrow('The take chosen for the sound has no sound in it.');
  // And a file whose record says it has sound, but whose bytes do not, is refused on its copy before the tool is run.
  const liar=await take('scene-3',6,{bytes:mp4({seconds:6,audio:false,fill:700})});
  const saved=await save({cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'asset',assetId:liar.assetId,startMs:0}},revision);
  await db().collection('content_reel_renders').deleteMany({});
  const queued=await queue(saved.edit.revision),{run,calls}=standIn();await processReelRender(queued._id,{run});
  expect(await renderOf(queued._id)).toMatchObject({state:'failed',error:'The file chosen for the sound has no sound in it. Choose another, or render without sound.'});expect(calls).toHaveLength(0);expect(await leftovers()).toEqual([]);
 });
 it('lets one reel start twenty renders in any 24 hours, not counting failed ones or another reel\'s',async()=>{
  const {revision}=await ready();
  expect(rendersPerDay).toBe(20);
  const at=(minutesAgo:number)=>new Date(Date.now()-minutesAgo*60000).toISOString();
  const row=(n:number,over:Record<string,unknown>={})=>({_id:'reel-render:limit:'+n,projectId:marketingProject,itemId,channel,actor:'limit',editRevision:revision,editHash:'x',plan:{},state:'rendered',createdAt:at(n+1),...over});
  const rows=db().collection('content_reel_renders');
  // Nineteen in the window, one older than a day, one failed, one of another reel: there is room for one more.
  await rows.insertMany([...Array.from({length:19},(_,n)=>row(n)),row(100,{createdAt:at(24*60+5)}),row(101,{state:'failed'}),row(102,{itemId:'another-reel'})] as never[]);
  const first=await queue(revision);
  expect(first.state).toBe('queued');
  // The waiting one is the twentieth, so the next is refused, whoever asks, with nothing written.
  await rows.updateOne({_id:first._id as never},{$set:{state:'rendered'}});
  const before=await rows.countDocuments({});
  await expect(queue(revision)).rejects.toMatchObject({statusCode:429,message:'This reel has been rendered 20 times in the last 24 hours. Try again later.'});
  expect(await rows.countDocuments({})).toBe(before);
  // The same request again is still answered with its render, not refused.
  expect((await queueReelRender(req,marketingProject,itemId,channel,{eventId:first._id.split(':').at(-1),revision}))._id).toBe(first._id);
  // When one of the twenty is more than a day old there is room again.
  await rows.updateOne({_id:'reel-render:limit:0' as never},{$set:{createdAt:at(24*60+1)}});
  expect((await queue(revision)).state).toBe('queued');
 });
 it('renders the edit as it was saved, one render per reel and one at a time for the whole server',async()=>{
  const {revision,a}=await ready();
  await expect(queue(revision+1)).rejects.toMatchObject({statusCode:409,message:'The edit changed. Reload before rendering.'});
  const first=await queue(revision);
  await expect(queue(revision)).rejects.toThrow(/already being rendered/);
  // The same request again is the same render.
  expect((await queueReelRender(req,marketingProject,itemId,channel,{eventId:first._id.split(':').at(-1),revision}))._id).toBe(first._id);
  // Another reel's render waits while one is running anywhere on the server.
  const otherItem=(await items().insertOne(createItem(marketingProject,{title:'Another reel',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  await db().collection('content_reel_renders').insertOne({_id:'reel-render:other' as never,projectId:marketingProject,itemId:otherItem,channel,actor:owner,editRevision:1,editHash:'x',plan:first.plan,state:'running',startedAt:new Date().toISOString(),createdAt:new Date().toISOString()});
  const {run,calls}=standIn();await processReelRender(first._id,{run});
  expect((await renderOf(first._id)).state).toBe('queued');expect(calls).toHaveLength(0);
  await db().collection('content_reel_renders').deleteOne({_id:'reel-render:other' as never});
  // A take removed after the render was queued: the render fails plainly, and the tool is not run.
  await assets().deleteOne({_id:new mongoose.mongo.ObjectId(a.assetId)});
  await processReelRender(first._id,{run});
  expect(await renderOf(first._id)).toMatchObject({state:'failed',error:'A file this edit uses is no longer stored. Save the edit again, then render.'});expect(calls).toHaveLength(0);expect(await leftovers()).toEqual([]);
 });
 it('decodes each image once on its own before the render, and does not start a render with one the tool cannot decode',async()=>{
  const {revision}=await ready(),good=standIn(),first=await queue(revision);
  await processReelRender(first._id,{run:good.run});
  expect((await renderOf(first._id)).state).toBe('rendered');
  // One image in this edit (used as a card and as an overlay): one probe, of one frame, with the same reader and ceiling, stopping at the first error.
  expect(good.probes).toHaveLength(1);
  expect(good.probes[0]!.slice(0,5)).toEqual(['-nostdin','-hide_banner','-loglevel','error','-xerror']);expect(good.probes[0]!.join(' ')).toMatch(/-protocol_whitelist file -f png_pipe -max_pixels \d+ -threads 1 -i \S+\/source-\d+ -frames:v 1 -f null -$/);expect(good.probes[0]).not.toContain('-loop');
  const bad=standIn({undecodable:true}),second=await queue(revision);
  await processReelRender(second._id,{run:bad.run});
  expect(await renderOf(second._id)).toMatchObject({state:'failed',error:'An image this edit uses could not be decoded by the video tool, so the video was not started. Save the edit again, then render.'});
  expect(bad.calls).toHaveLength(0);expect(await leftovers()).toEqual([]);expect((await db().collection('content_control').findOne({_id:'quota' as never}))?.reservations??{}).toEqual({});
 });
 it('keeps the three newest finished videos of a reel and any that is attached, and deletes older ones, file and quota and all',async()=>{
  const {revision}=await ready(),{run}=standIn(),made:string[]=[],files:string[]=[];
  const quota=async()=>(await db().collection<{_id:string;bytes:number;reservations?:Record<string,number>}>('content_control').findOne({_id:'quota'}))!,stored=async()=>(await assets().find({itemId}).toArray()).reduce((sum,asset)=>sum+asset.size,0);
  for(let n=0;n<5;n++){const queued=await queue(revision);await processReelRender(queued._id,{run});made.push(queued._id);const done=await renderOf(queued._id);expect(done.state).toBe('rendered');files.push(done.assetId);
   // The second one is attached to the channel draft as its final MP4 straight after it is made.
   if(n===1)await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.assets':[{id:done.assetId,mime:'video/mp4',size:1}]}});
   await new Promise(resolve=>setTimeout(resolve,5));}
  const left=(await db().collection('content_reel_renders').find({itemId}).sort({createdAt:1}).toArray()).map(row=>String(row._id));
  // The first is gone; the second stays because it is attached; the newest three stay.
  expect(left).toEqual([made[1],made[2],made[3],made[4]]);expect((await wire()).limits.rendersKept).toBe(3);
  // Its file is gone with it: the record, the bytes and its share of the quota, so the storage holds what the reel still has and no more.
  expect(await assets().findOne({_id:new mongoose.mongo.ObjectId(files[0]!)})).toBeNull();expect(await db().collection('content_media.files').findOne({_id:new mongoose.mongo.ObjectId(files[0]!)})).toBeNull();expect(await db().collection('content_media.chunks').countDocuments({files_id:new mongoose.mongo.ObjectId(files[0]!)})).toBe(0);
  expect(await assets().countDocuments({mime:'video/mp4',itemId})).toBe(2+4);expect(await quota()).toMatchObject({bytes:await stored()});expect((await quota()).reservations??{}).toEqual({});expect((await wire()).waiting).toEqual({count:0,bytes:0,remote:false});
  // A file with a copy in remote storage is not taken away here: its render stays, marked as waiting, with its size, where a person can see it.
  await assets().updateOne({_id:new mongoose.mongo.ObjectId(files[2]!)},{$set:{r2:{key:'media/somewhere'}}});
  const sixth=await queue(revision);await processReelRender(sixth._id,{run});
  expect(await renderOf(made[2]!)).toMatchObject({state:'rendered',removal:{waiting:true,reason:'remote',size:expect.any(Number)}});expect(await assets().countDocuments({_id:new mongoose.mongo.ObjectId(files[2]!)})).toBe(1);
  const view=await wire();expect(view.waiting).toEqual({count:1,bytes:(await renderOf(made[2]!)).size,remote:true});expect(view.renders.map(r=>r.id)).not.toContain(made[2]);
  // Once the remote copy is gone (an operator's doing), the next render takes the rest away.
  await assets().updateOne({_id:new mongoose.mongo.ObjectId(files[2]!)},{$unset:{r2:''}});
  const seventh=await queue(revision);await processReelRender(seventh._id,{run});
  expect(await db().collection('content_reel_renders').findOne({_id:made[2] as never})).toBeNull();expect((await wire()).waiting).toEqual({count:0,bytes:0,remote:false});expect(await quota()).toMatchObject({bytes:await stored()});
  // Records of failed renders are kept to the newest ten.
  await db().collection('content_reel_renders').insertMany(Array.from({length:14},(_,n)=>({_id:'failed:'+n as never,projectId:marketingProject,itemId,channel,actor:owner,editRevision:1,editHash:'x',plan:{cuts:[],totalMs:1,inputBytes:1},state:'failed',error:'x',createdAt:new Date(Date.now()-100000+n).toISOString()})));
  const last=await queue(revision);await processReelRender(last._id,{run});
  expect(await db().collection('content_reel_renders').countDocuments({itemId,state:'failed'})).toBe(10);expect(await db().collection('content_reel_renders').countDocuments({itemId,state:'rendered'})).toBe(4);
 });
 /** Renders held in remote storage, as production stores them: the file's record names its remote copies and Maple's own database holds no bytes. */
 function remoteRenders(revision:number){
  const {run}=standIn(),made:string[]=[],files:string[]=[],oid=(value:string)=>new mongoose.mongo.ObjectId(value);
  const quota=async()=>(await db().collection<{_id:string;bytes:number;reservations?:Record<string,number>;archiving?:Record<string,number>}>('content_control').findOne({_id:'quota'}))!;
  const sizes=async(filter:Record<string,unknown>={})=>(await assets().find({itemId,...filter}).toArray()).reduce((sum,asset)=>sum+asset.size,0);
  const render=async(remote=true)=>{
   const queued=await queue(revision);await processReelRender(queued._id,{run});const done=await renderOf(queued._id);expect(done.state).toBe('rendered');made.push(queued._id);files.push(done.assetId);
   if(remote){
    await assets().updateOne({_id:oid(done.assetId)},{$set:{storage:'r2',r2:{key:'assets/'+done.assetId,bucket:'private',endpoint:'https://remote.test'},r2Recovery:{key:'backups/media/'+done.assetId+'.enc',bucket:'private',endpoint:'https://remote.test',size:done.size+36,sha256:'0'.repeat(64)}}});
    await db().collection('content_media.chunks').deleteMany({files_id:oid(done.assetId)});await db().collection('content_media.files').deleteOne({_id:oid(done.assetId)});
   }
   await new Promise(resolve=>setTimeout(resolve,5));return done;
  };
  return {made,files,oid,quota,sizes,render,file:(n:number)=>assets().findOne({_id:oid(files[n]!)})};
 }
 it('archives an older finished video held in remote storage: its file and recovery copy stay, and it is no longer counted, offered, served or attachable',async()=>{
  vi.stubEnv('CONTENT_WORKSPACE_ENABLED','true');
  const {revision}=await ready(),{made,files,quota,sizes,render,file}=remoteRenders(revision);
  for(let n=0;n<3;n++)await render();
  expect(await quota()).toMatchObject({bytes:await sizes()});expect((await wire()).renders.map(r=>r.id)).toEqual([made[2],made[1],made[0]]);
  // The fourth render drops the first. Its record and its file's record are kept and marked; nothing remote is touched.
  await render();
  const first=await renderOf(made[0]!);
  expect(first).toMatchObject({state:'rendered',assetId:files[0],archived:{at:expect.any(String),size:first.size}});expect(first).not.toHaveProperty('archiving');expect(first).not.toHaveProperty('removal');
  expect(await file(0)).toMatchObject({storage:'r2',r2:{key:'assets/'+files[0]},r2Recovery:{key:'backups/media/'+files[0]+'.enc'},archivedRender:{renderId:made[0],n:expect.stringMatching(/^[a-f0-9-]{36}$/),at:expect.any(Date)}});
  // The quota is every stored byte of the item but that video's, exactly, with nothing held and no step left open.
  expect(first.size).toBeGreaterThan(0);expect((await quota()).bytes).toBe(await sizes()-first.size);expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));
  expect((await quota()).reservations??{}).toEqual({});expect((await quota()).archiving??{}).toEqual({});
  // It is not offered as a render, and nothing is said to be waiting.
  const view=await wire();expect(view.renders.map(r=>r.id)).toEqual([made[3],made[2],made[1]]);expect(view.waiting).toEqual({count:0,bytes:0,remote:false});
  // It is not served.
  const token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}),app=createApp();
  expect((await request(app).get(`/api/v1/content/projects/${marketingProject}/assets/${files[0]}`).auth(token,{type:'bearer'})).status).toBe(404);
  // It cannot be attached as the final video, or put on the draft with other files.
  const item=(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!;
  await expect(attachFinalMp4(req,marketingProject,itemId,channel,item.revision,{assetId:files[0]!,acknowledgeUnapprovedStills:true})).rejects.toMatchObject({statusCode:404,message:'Choose an MP4 uploaded to this creative.'});
  const refused=await request(app).put(`/api/v1/content/projects/${marketingProject}/items/${itemId}/variants/${channel}`).auth(token,{type:'bearer'}).send({revision:item.revision,variantRevision:item.variants[0]!.revision,assets:[files[0]]});
  expect([refused.status,refused.body.error??refused.body.message],JSON.stringify(refused.body)).toEqual([400,'Choose assets uploaded to this item.']);
  expect((await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.variants[0]!.assets).toEqual([]);
  // One that is kept can be attached, and an attached one is never archived however many renders follow.
  await attachFinalMp4(req,marketingProject,itemId,channel,item.revision,{assetId:files[1]!,acknowledgeUnapprovedStills:true});
  await render();await render();
  expect(await renderOf(made[1]!)).not.toHaveProperty('archived');expect(await file(1)).not.toHaveProperty('archivedRender');
  // The third went the way of the first, and the first was not taken off the quota a second time.
  const third=await renderOf(made[2]!);expect(third).toMatchObject({archived:{size:third.size}});
  expect((await quota()).bytes).toBe(await sizes()-first.size-third.size);expect(await db().collection('content_reel_renders').countDocuments({itemId,archived:{$exists:true}})).toBe(2);
  expect((await wire()).renders.map(r=>r.id)).toEqual([made[5],made[4],made[3],made[1]]);
  // Nothing about it changes when the server looks for unfinished work.
  const before=await quota();await recoverReelRenders();expect(await quota()).toEqual(before);expect(await renderOf(made[0]!)).toEqual(first);
 });
 it('does not archive a video that a save is about to attach, and deletes rather than archives one stored in its own database',async()=>{
  const {revision}=await ready(),{made,files,oid,quota,sizes,render,file}=remoteRenders(revision);
  for(let n=0;n<3;n++)await render();
  // A save has just taken hold of the first video. The fourth render leaves it exactly as it is: kept, counted and offered.
  expect(await holdForAttach(marketingProject,itemId,[files[0]!])).toBe(true);
  await render();
  expect(await renderOf(made[0]!)).not.toHaveProperty('archived');expect(await renderOf(made[0]!)).not.toHaveProperty('archiving');expect(await file(0)).not.toHaveProperty('archivedRender');
  expect((await quota()).bytes).toBe(await sizes());expect((await quota()).archiving??{}).toEqual({});
  // The hold runs out and nothing attached it: the next render archives it, with the second.
  await assets().updateOne({_id:oid(files[0]!)},{$set:{attachHeldAt:new Date(Date.now()-attachHoldMs-1000)}});
  await render();
  const first=await renderOf(made[0]!),second=await renderOf(made[1]!);
  expect(first).toMatchObject({archived:{size:first.size}});expect(second).toMatchObject({archived:{size:second.size}});expect((await quota()).bytes).toBe(await sizes()-first.size-second.size);
  // An archived file is not held again, so nothing can attach it.
  expect(await holdForAttach(marketingProject,itemId,[files[0]!])).toBe(false);expect(await holdForAttach(marketingProject,itemId,[files[4]!,files[0]!])).toBe(false);
  // A render whose bytes are in Maple's own database is deleted when it is dropped, as before: nothing local is ever left uncounted.
  await render(false);await render();await render();await render();
  expect(await renderOf(made[5]!)).toBeNull();expect(await file(5)).toBeNull();
  expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));expect(await assets().countDocuments({itemId,archivedRender:{$exists:true},storage:{$ne:'r2'}})).toBe(0);
 });
 it('finishes archiving that was interrupted at any step, takes the bytes off once whoever finishes it, and undoes it for a video found in use',async()=>{
  const {revision}=await ready(),{made,files,oid,quota,sizes,render,file}=remoteRenders(revision);
  for(let n=0;n<4;n++)await render();
  // The fourth render archived the first. The other three are set up as archiving that stopped part-way.
  const control=db().collection<{_id:string}>('content_control'),total=await sizes(),size=async(n:number)=>(await renderOf(made[n]!)).size as number;
  const mark=(n:number,under:string)=>assets().updateOne({_id:oid(files[n]!)},{$set:{archivedRender:{renderId:made[n]!,n:under,at:new Date()}}});
  const note=async(n:number,phase:string)=>{const value=randomUUID();await control.updateOne({_id:'quota'},{$set:{['archiving.'+files[n]]:{phase,n:value,size:await size(n),renderId:made[n]}}});return value;};
  // Stopped after the note was written: the video is not marked yet, and nothing is off the quota.
  await note(1,'claimed');
  // Stopped after the video was marked.
  await mark(2,await note(2,'claimed'));
  // Stopped after the bytes came off the quota.
  await mark(3,await note(3,'uncharged'));await control.updateOne({_id:'quota'},{$inc:{bytes:-await size(3)}});
  // Several workers find the unfinished work in the same moment. The bytes of each video come off exactly once.
  await Promise.all([recoverReelRenders(),recoverReelRenders(),recoverReelRenders(),recoverReelRenders()]);
  for(const n of [0,1,2,3]){expect(await renderOf(made[n]!)).toMatchObject({state:'rendered',archived:{size:await size(n)}});expect(await file(n)).toMatchObject({archivedRender:{renderId:made[n]}});}
  expect((await quota()).bytes).toBe(total-await size(0)-await size(1)-await size(2)-await size(3));expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));expect((await quota()).archiving).toEqual({});
  // A second look changes nothing.
  const settled=await quota();await recoverReelRenders();expect(await quota()).toEqual(settled);
  // Stopped after the render was marked archived: only the note is left, and it goes.
  await note(3,'uncharged');await recoverReelRenders();expect(await quota()).toEqual(settled);
  // A worker that was held up begins again for a render that is archived already. Nothing comes off a second time.
  await note(2,'claimed');
  await Promise.all([recoverReelRenders(),recoverReelRenders()]);
  expect(await quota()).toEqual(settled);expect(await file(2)).toMatchObject({archivedRender:{renderId:made[2]}});
  // A video that was marked and then found on a draft is given back: counted, unmarked, its render as it was.
  await render();const fifth=await renderOf(made[4]!);
  await mark(4,await note(4,'claimed'));
  await items().updateOne({_id:oid(itemId)},{$set:{'variants.0.assets':[{id:files[4],mime:'video/mp4',size:fifth.size}]}});
  const charged=(await quota()).bytes;await Promise.all([recoverReelRenders(),recoverReelRenders()]);
  expect(await renderOf(made[4]!)).toEqual(fifth);expect(await file(4)).not.toHaveProperty('archivedRender');expect((await quota()).bytes).toBe(charged);expect((await quota()).archiving).toEqual({});
  // Stopped while giving one up: the mark comes off, and the bytes were never taken.
  await mark(4,await note(4,'aborting'));await recoverReelRenders();
  expect(await file(4)).not.toHaveProperty('archivedRender');expect((await quota()).bytes).toBe(charged);expect((await quota()).archiving).toEqual({});expect(charged).toBe(await sizes({archivedRender:{$exists:false}}));
  // A note for a render that is gone is given up too.
  await control.updateOne({_id:'quota'},{$set:{['archiving.'+files[4]]:{phase:'claimed',n:randomUUID(),size:fifth.size,renderId:'reel-render:gone'}}});await recoverReelRenders();
  expect((await quota()).bytes).toBe(charged);expect((await quota()).archiving).toEqual({});expect(await file(4)).not.toHaveProperty('archivedRender');
 });
 it('takes a mark off a file only by the note it was made under, and clears one that no note explains',async()=>{
  const {revision}=await ready(),{made,files,oid,quota,sizes,render,file}=remoteRenders(revision);
  for(let n=0;n<4;n++)await render();
  const control=db().collection<{_id:string}>('content_control'),settled=await quota(),under=(await file(0))!.archivedRender!.n;
  // A worker that was held up while giving up an earlier attempt comes back after the archive was finished under a later
  // note. Its write names the earlier note, so the finished archive keeps its mark.
  await releaseArchiveClaim(files[0]!,randomUUID());
  expect(await file(0)).toMatchObject({archivedRender:{renderId:made[0],n:under}});expect(await quota()).toEqual(settled);
  // A worker marked a file after its note had been given up and removed: a mark with no note and no archived render.
  // Nothing came off the quota under it. It is found when the archived renders are next looked over, and taken off.
  const stale=randomUUID();await assets().updateOne({_id:oid(files[1]!)},{$set:{archivedRender:{renderId:made[1]!,n:stale,at:new Date()}}});
  await repairArchives();
  expect(await file(1)).not.toHaveProperty('archivedRender');expect(await file(0)).toMatchObject({archivedRender:{n:under}});expect(await quota()).toEqual(settled);
  // While such a mark is still there, a new attempt for the same render does not adopt it: it gives up, the mark is
  // cleared, and the attempt after that goes through. The bytes come off once.
  await assets().updateOne({_id:oid(files[1]!)},{$set:{archivedRender:{renderId:made[1]!,n:stale,at:new Date()}}});
  await control.updateOne({_id:'quota'},{$set:{['archiving.'+files[1]]:{phase:'claimed',n:randomUUID(),size:(await renderOf(made[1]!)).size,renderId:made[1]}}});
  Object.assign(archiveTiming,{repairMs:0});
  try{
   await recoverReelRenders();
   expect(await file(1)).not.toHaveProperty('archivedRender');expect(await renderOf(made[1]!)).not.toHaveProperty('archived');expect(await quota()).toEqual(settled);
   // An archived render that a version of Maple from before archiving marked as waiting to be removed waits for nothing again.
   await db().collection('content_reel_renders').updateOne({_id:made[0] as never},{$set:{removal:{waiting:true,size:1,reason:'remote',since:new Date().toISOString()}}});
   await recoverReelRenders();
   expect(await renderOf(made[0]!)).not.toHaveProperty('removal');expect(await renderOf(made[0]!)).toMatchObject({archived:{size:(await renderOf(made[0]!)).size}});
  }finally{Object.assign(archiveTiming,{repairMs:10*60000});}
  expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));
  // A mark with no value at all, as a build before marks had one wrote it, is cleared the same way when nothing explains it.
  // Asking to take a mark off with no value takes nothing off, a finished archive's least of all.
  await assets().updateOne({_id:oid(files[2]!)},{$set:{archivedRender:{renderId:made[2]!,at:new Date()}}} as never);
  await releaseArchiveClaim(files[0]!,undefined as never);await releaseArchiveClaim(files[2]!,undefined as never);
  expect(await file(0)).toMatchObject({archivedRender:{n:under}});expect(await file(2)).toHaveProperty('archivedRender');
  await repairArchives();
  expect(await file(2)).not.toHaveProperty('archivedRender');expect(await file(0)).toMatchObject({archivedRender:{n:under}});expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));
 });
 it('archives, at the first look after a deploy, a render the version before left waiting because its file is in remote storage',async()=>{
  const {revision}=await ready(),{made,files,quota,sizes,render,file}=remoteRenders(revision);
  for(let n=0;n<3;n++)await render();
  // As the version before left them: two renders past the newest three, waiting, still counted. One of them is on the draft.
  const renders=db().collection('content_reel_renders'),waiting={removal:{waiting:true,size:1,reason:'remote',since:new Date().toISOString()}};
  for(const n of [0,1])await renders.updateOne({_id:made[n] as never},{$set:{...waiting,createdAt:new Date(Date.now()-86400000+n).toISOString()}});
  await items().updateOne({_id:new mongoose.mongo.ObjectId(itemId)},{$set:{'variants.0.assets':[{id:files[1],mime:'video/mp4',size:1}]}});
  // One that waits because its removal failed, not because it is remote, is left for the next render of its reel.
  await renders.updateOne({_id:made[2] as never},{$set:{removal:{...waiting.removal,reason:'failed'}}});
  expect((await quota()).bytes).toBe(await sizes());
  await repairArchives();
  const first=await renderOf(made[0]!);
  expect(first).toMatchObject({archived:{size:first.size}});expect(first).not.toHaveProperty('removal');expect(await file(0)).toMatchObject({archivedRender:{renderId:made[0]}});
  // The one on the draft is in use: it is not archived, and it no longer waits.
  expect(await renderOf(made[1]!)).not.toHaveProperty('archived');expect(await renderOf(made[1]!)).not.toHaveProperty('removal');expect(await file(1)).not.toHaveProperty('archivedRender');
  expect(await renderOf(made[2]!)).toMatchObject({removal:{reason:'failed'}});expect(await renderOf(made[2]!)).not.toHaveProperty('archived');
  expect((await quota()).bytes).toBe(await sizes()-first.size);expect((await quota()).archiving??{}).toEqual({});
  // A second look changes nothing.
  const settled=await quota();await repairArchives();expect(await quota()).toEqual(settled);
 });
 it('never archives a video that a slide of the item\'s deck shows, and never lets a slide show an archived one',async()=>{
  const {revision}=await ready(),{made,files,quota,sizes,render,file}=remoteRenders(revision);
  await render();
  const plain={heading:'The finished video',body:'',visualPrompt:'',background:'#101010',textColor:'#ffffff',locked:false,sourceIds:[]},slide=(assetId:string)=>[{id:'s1',type:'video' as const,...plain,assetId},{id:'s2',type:'image' as const,...plain}];
  // The first render's video is put on a slide of the deck. Three more renders follow: it is in use, so it stays.
  let deck=await saveDeck(req,marketingProject,itemId,(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.revision,slide(files[0]!));
  for(let n=0;n<3;n++)await render();
  expect(await renderOf(made[0]!)).not.toHaveProperty('archived');expect(await file(0)).not.toHaveProperty('archivedRender');expect((await quota()).bytes).toBe(await sizes());expect((await quota()).archiving??{}).toEqual({});
  // The slide is changed to another render's video. The first is still shown by the deck's kept earlier version, so it still stays.
  deck=await saveDeck(req,marketingProject,itemId,deck.deck.revision,slide(files[3]!));
  await render();
  expect(await renderOf(made[0]!)).not.toHaveProperty('archived');expect(await assetInUse(marketingProject,itemId,files[0]!,made[0])).toBe(true);
  // The second render was on no slide and no draft: it was archived, and it cannot be put on a slide now.
  expect(await renderOf(made[1]!)).toMatchObject({archived:{size:(await renderOf(made[1]!)).size}});
  await expect(saveDeck(req,marketingProject,itemId,deck.deck.revision,slide(files[1]!))).rejects.toMatchObject({statusCode:404,message:'Choose an asset uploaded to this creative.'});
  expect((await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.revision).toBe(deck.deck.revision);
  expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));
  // Putting a video on a slide takes hold of it, as attaching it does.
  expect((await file(3))!.attachHeldAt).toBeInstanceOf(Date);
 });
 it('agrees with the backup tooling, place by place, on what it means for a stored video to be in use',async()=>{
  const {revision}=await ready(),{made,files,render}=remoteRenders(revision);
  await render();
  const assetId=files[0]!,_id=new mongoose.mongo.ObjectId(itemId),ref={id:assetId,mime:'video/mp4',size:1},scope={projectId:marketingProject,itemId},other=new mongoose.mongo.ObjectId().toHexString();
  const record=async()=>({...(await assets().findOne({_id:new mongoose.mongo.ObjectId(assetId)}))!,archivedRender:{renderId:made[0]!,n:'n',at:new Date()}});
  const both=async()=>[await assetInUse(marketingProject,itemId,assetId,made[0]),await archivedInUse(db(),await record())];
  const item=(set:Record<string,unknown>)=>[()=>items().updateOne({_id},{$set:set} as never),()=>items().updateOne({_id},{$unset:Object.fromEntries(Object.keys(set).map(key=>[key,'']))} as never)] as const;
  const row=(name:string,doc:Record<string,unknown>)=>[()=>db().collection(name).insertOne({...scope,...doc} as never),()=>db().collection(name).deleteMany({marker:'parity'})] as const;
  const variantsBefore=(await items().findOne({_id}))!.variants,restore=()=>items().updateOne({_id},{$set:{variants:variantsBefore}} as never);
  const places:[string,()=>Promise<unknown>,()=>Promise<unknown>][]=[
   ['a channel draft',()=>items().updateOne({_id},{$set:{'variants.0.assets':[ref]}} as never),restore],
   ['a version sent for review',()=>items().updateOne({_id},{$set:{'variants.0.snapshot':{assets:[ref]}}} as never),restore],
   ['a publication',()=>items().updateOne({_id},{$set:{'variants.0.publications':[{snapshot:{assets:[ref]}}]}} as never),restore],
   ['a history entry',()=>items().updateOne({_id},{$push:{history:{action:'submit',snapshot:{assets:[ref]}}}} as never),()=>items().updateOne({_id},{$pull:{history:{action:'submit'}}} as never)],
   ['a slide of the deck',...item({studio:{slides:[{id:'s',type:'video',assetId}],versions:[]}})],
   ['a slide of a kept version of the deck',...item({studio:{slides:[],versions:[{revision:1,slides:[{id:'s',type:'video',assetId}]}]}})],
   ['the result of a generation job',...row('content_studio_jobs',{marker:'parity',result:[{id:'s',assetId}]})],
   ['the photos of the template a reel was started from',...item({'reels.instagram.template':{productAssetIds:[assetId]}})],
   ['the logo of that template',...item({'reels.instagram.template':{productAssetIds:[],logo:{assetId}}})],
   ['a still',...row('content_reel_stills',{marker:'parity',kind:'still',assetId})],
   ['a strip',...row('content_reel_stills',{marker:'parity',kind:'strip',assetId:other,stills:[{sceneId:'scene-1',assetId}]})],
   ['a product picture a still was made with',...row('content_reel_stills',{marker:'parity',kind:'still',assetId:other,references:{product:[assetId]}})],
   ['an image a stills run stored',...row('content_reel_still_runs',{marker:'parity',stills:[{assetId}]})],
   ['a product picture of a stills run',...row('content_reel_still_runs',{marker:'parity',productAssetIds:[assetId]})],
   ['a take',...row('content_reel_clips',{marker:'parity',kind:'take',assetId})],
   ['a product picture a take was made with',...row('content_reel_clips',{marker:'parity',kind:'take',assetId:other,references:{product:[assetId]}})],
   ['the still a take opened on',...row('content_reel_clips',{marker:'parity',kind:'take',assetId:other,references:{product:[],still:assetId}})],
   ['a clip a run stored',...row('content_reel_clip_runs',{marker:'parity',entries:[{assetId}]})],
   ['a product picture of a clip run',...row('content_reel_clip_runs',{marker:'parity',productAssetIds:[assetId]})],
   ['another render',...row('content_reel_renders',{_id:'reel-render:parity',marker:'parity',state:'rendered',assetId})],
   ['a sound track',...row('content_reel_tracks',{_id:assetId,marker:'parity'})],
   ['the sound of a saved edit',...row('content_reel_edits',{_id:'parity-edit',marker:'parity',cuts:[],sound:{kind:'asset',assetId}})],
   ['a card of a saved edit',...row('content_reel_edits',{_id:'parity-edit',marker:'parity',cuts:[{source:{kind:'image',assetId}}],sound:{kind:'none'}})],
   ['an overlay of a saved edit',...row('content_reel_edits',{_id:'parity-edit',marker:'parity',cuts:[{source:{kind:'take',takeId:other},overlay:{assetId}}],sound:{kind:'none'}})],
  ];
  // Named by nothing but its own render, it is in use for neither.
  await db().collection('content_reel_edits').deleteMany({});
  expect(await both()).toEqual([false,false]);
  for(const [what,name,forget] of places){
   await name();expect(await both(),what).toEqual([true,true]);
   await forget();expect(await both(),what+', taken away again').toEqual([false,false]);
  }
  // A file of an item that cannot be found is never archived.
  expect(await assetInUse(marketingProject,other,assetId,made[0])).toBe(true);
 });
 it('lets a save and the archiving of the same video run at once, and never leaves an archived video on a draft',async()=>{
  const {revision}=await ready(),{files,quota,sizes,render,file}=remoteRenders(revision);
  for(const wait of [0,3,12,40]){
   // Three renders more, so the oldest unarchived one is due to be dropped by the next. That next render and a request to
   // attach the oldest start together, the request a little later each round.
   for(let n=0;n<3;n++)await render();
   const oldest=files.length-3,item=(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!;
   const attach=new Promise(resolve=>setTimeout(resolve,wait)).then(()=>attachFinalMp4(req,marketingProject,itemId,channel,item.revision,{assetId:files[oldest]!,acknowledgeUnapprovedStills:true})).then(()=>'attached' as const,(error:{statusCode?:number})=>error.statusCode);
   const [answer]=await Promise.all([attach,render()]);
   const attached=(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!.variants[0]!.assets.some(asset=>asset.id===files[oldest]),archivedNow=!!(await file(oldest))!.archivedRender;
   // One or the other, and the answer the person got says which.
   expect([attached,archivedNow],'wait '+wait).not.toEqual([true,true]);expect(attached).toBe(answer==='attached');if(archivedNow)expect(answer).toBe(404);
   expect((await quota()).bytes).toBe(await sizes({archivedRender:{$exists:false}}));expect((await quota()).archiving??{}).toEqual({});
  }
 });
 it('does not hand over an archived file by any way a stored file is read',async()=>{
  const {revision}=await ready(),{made,files,render}=remoteRenders(revision);
  for(let n=0;n<4;n++)await render();
  expect(await renderOf(made[0]!)).toHaveProperty('archived');
  // Every route that serves a stored file (an item's, a product's, a character's, a source's, and the delivery to a
  // publishing service) hands it over through one function, and the server's own reads go through two more.
  const res={set:vi.fn()} as never;
  await expect(download(res,marketingProject,files[0]!)).rejects.toMatchObject({statusCode:404});
  expect(await assetBytes(marketingProject,itemId,files[0]!,30*1024*1024,['video/mp4'])).toBeNull();
  expect(await saveAssetTo(marketingProject,itemId,files[0]!,join(staging,'never-written'),30*1024*1024,['video/mp4'])).toBeNull();expect(existsSync(join(staging,'never-written'))).toBe(false);
 });
 it('falls back to a hard cut when the build has no dissolve filter, and says so by what it renders',async()=>{
  assumeVideoTools({...tools,dissolve:false} as VideoTools);
  const {revision}=await ready(),queued=await queue(revision),{run,calls}=standIn();
  expect(queued.plan.cuts.map((c:{join:string})=>c.join)).toEqual(['cut','cut','cut']);expect(queued.plan.totalMs).toBe(6500);
  await processReelRender(queued._id,{run});
  expect(calls[0]!.args.join(' ')).not.toContain('xfade');expect((await renderOf(queued._id)).state).toBe('rendered');expect((await wire()).tools).toEqual({available:true,dissolve:false});
 });
 it('does nothing while a backup or restore holds the gate, closes a render nobody is working on, and sweeps only its own old folders',async()=>{
  const {revision}=await ready(),queued=await queue(revision),{run,calls}=standIn();
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'in_progress'}},{upsert:true});
  await processReelRender(queued._id,{run});expect(calls).toHaveLength(0);expect((await renderOf(queued._id)).state).toBe('queued');
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'reconciled'}});
  await db().collection('content_reel_renders').updateOne({_id:queued._id as never},{$set:{state:'running',startedAt:new Date(Date.now()-25*60000).toISOString()}});
  // Its worker was killed while it held room for the finished video. Closing the render gives that room back, by the ticket made from its ID.
  const quota=async()=>(await db().collection<{_id:string;bytes:number;reservations?:Record<string,number>}>('content_control').findOne({_id:'quota'}))!,stored=(await quota()).bytes;
  await db().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:editLimits.outputBytes},$set:{['reservations.'+renderTicket(queued._id)]:editLimits.outputBytes}});
  await recoverReelRenders();
  expect(await renderOf(queued._id)).toMatchObject({state:'failed',error:'This render stopped before it finished. Render again.'});
  expect(await quota()).toMatchObject({bytes:stored,reservations:{}});
  // A folder left by a process that was killed is removed once it is older than any render; a fresh one and anything else are left.
  const old=join(staging,'maple-render-'+'a'.repeat(24)),fresh=join(staging,'maple-render-'+'b'.repeat(24)),foreign=join(staging,'someone-elses-folder');
  for(const path of [old,fresh,foreign]){await mkdir(path);await writeFile(join(path,'file'),'x');}
  const longAgo=new Date(Date.now()-60*60000);await utimes(old,longAgo,longAgo);await utimes(foreign,longAgo,longAgo);
  expect(await sweepRenderFolders()).toBe(1);
  expect((await readdir(staging)).sort()).toEqual(['maple-render-'+'b'.repeat(24),'someone-elses-folder']);
 });
});

/** An MP3 as its own bytes describe one: an optional tag, then Layer III frames of 128 kbit/s at 44.1 kHz, with a frame count when asked. */
function mp3(seconds:number,over:{tag?:boolean;frames?:boolean}={}){
 const count=Math.round(seconds*44100/1152),frame=Buffer.alloc(417);frame.set([0xff,0xfb,0x90,0x00]);
 const body=Buffer.concat(Array.from({length:count},()=>frame));
 if(over.frames){body.write('Xing',36,'latin1');body.writeUInt32BE(1,40);body.writeUInt32BE(count,44);}
 return over.tag===false?body:Buffer.concat([Buffer.from([0x49,0x44,0x33,4,0,0,0,0,0,20]),Buffer.alloc(20),body]);
}
const m4a=(seconds:number)=>mp4({seconds,video:false,audio:true,brand:'M4A ',fill:900});
const track=async(bytes:Buffer,mime:string,name='summer-track.mp3')=>{const assetId=await put(bytes,mime);return {assetId,added:await addReelTrack(req,marketingProject,itemId,channel,{assetId,name})};};
/** Mono 16-bit samples of a click on every beat, as the video tool would hand them over. */
function clicks(bpm:number,seconds:number,offset=0.1,rate=11025){
 const out=new Int16Array(rate*seconds);
 for(let t=offset;t<seconds;t+=60/bpm){const at=Math.floor(t*rate);for(let i=0;i<400&&at+i<out.length;i++)out[at+i]=Math.round(20000*Math.exp(-i/80)*Math.sin(i*0.9));}
 return out;
}

describe('images are checked like any upload before the video tool opens them',()=>{
 it('holds an overlay and a card to the reel\'s frame and to their own bytes, when the edit is saved',async()=>{
  const a=await take('scene-1',4);
  const big=await put(encodePng({width:1200,height:1920,data:new Uint8Array(1200*1920*3)} as Picture),'image/png'),fits=await put(encodePng({width:1080,height:1920,data:new Uint8Array(1080*1920*3)} as Picture),'image/png');
  await expect(save({cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:big,fadeMs:0}})],sound:{kind:'none'}})).rejects.toThrow('The overlay of cut 1 cannot be used: it is 1200×1920, larger than the reel\'s frame of 1080×1920.');
  await expect(save({cuts:[cut(1,{kind:'image',assetId:big})],sound:{kind:'none'}})).rejects.toThrow(/The image of cut 1 cannot be used: it is 1200×1920/);
  expect((await save({cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:fits,fadeMs:0}}),cut(2,{kind:'image',assetId:fits})],sound:{kind:'none'}})).edit.revision).toBe(1);
  expect(imageProblem('image/png',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('it is not the kind of image it claims to be');
  expect(imageProblem('image/svg+xml',Buffer.from('<svg/>'))).toBe('it is not the kind of image it claims to be');
  expect(imageProblem('image/png',encodePng({width:108,height:192,data:new Uint8Array(108*192*3)} as Picture))).toBeNull();
  // One image and nothing more: the tool reads an image file as a run of images, so what follows the one Maple measured could have any shape.
  const whole=encodePng({width:108,height:192,data:new Uint8Array(108*192*3)} as Picture);
  expect(imageEnd('image/png',whole)).toBe(whole.length);
  expect(imageProblem('image/png',Buffer.concat([whole,whole]))).toBe('it holds other data after the image');expect(imageProblem('image/png',Buffer.concat([whole,Buffer.from('x')]))).toBe('it holds other data after the image');
  expect(imageProblem('image/png',whole.subarray(0,whole.length-6))).toBe('it is not a complete image');
  // A JPEG ends at its end marker. Segments, a scan with stuffed bytes and restart markers, then the end; a thumbnail's own markers sit inside a segment and are not the end.
  const segment=(marker:number,body:number[])=>[0xff,marker,(body.length+2)>>8,(body.length+2)&255,...body];
  const jpeg=Buffer.from([0xff,0xd8,...segment(0xe1,[0xff,0xd8,0xff,0xd9,1,2]),...segment(0xc0,[8,0,192,0,108,1,1,0x11,0]),...segment(0xda,[1,1,0,0,63,0]),0x12,0xff,0x00,0x34,0xff,0xd0,0x56,0xff,0xd9]);
  expect(imageEnd('image/jpeg',jpeg)).toBe(jpeg.length);expect(imageProblem('image/jpeg',jpeg)).toBeNull();
  expect(imageProblem('image/jpeg',Buffer.concat([jpeg,jpeg]))).toBe('it holds other data after the image');expect(imageProblem('image/jpeg',jpeg.subarray(0,jpeg.length-2))).toBe('it is not a complete image');
  // A cut is scaled until it covers the frame, then cropped. A sliver would be scaled to hundreds of thousands of pixels wide first.
  expect(shapeProblem(1080,1920)).toBeNull();expect(shapeProblem(720,1280)).toBeNull();expect(shapeProblem(1080,1080)).toBeNull();expect(shapeProblem(1920,1080)).toBeNull();
  expect(shapeProblem(1080,4)).toMatch(/too far from the reel's upright shape/);expect(shapeProblem(4,1920)).toMatch(/too far/);expect(shapeProblem(2560,1080)).toMatch(/too far/);
  const sliver=encodePng({width:1080,height:4,data:new Uint8Array(1080*4*3)} as Picture);
  expect(imageProblem('image/png',sliver)).toBeNull();expect(cutImageProblem('image/png',sliver)).toMatch(/1080×4, too far from the reel's upright shape/);
 });
 it('refuses, on the copy in the working folder, a source whose bytes are not what its record says, and never runs the tool',async()=>{
  const a=await take('scene-1',4),card=await image();
  const saved=await save({cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:card,fadeMs:0}})],sound:{kind:'none'}});
  // The stored image is swapped for something else after the edit was saved, with its record made to agree.
  const swap=async(assetId:string,bytes:Buffer)=>{const _id=new mongoose.mongo.ObjectId(assetId),bucket=new mongoose.mongo.GridFSBucket(db(),{bucketName:'content_media'});await bucket.delete(_id);await new Promise<void>((resolve,reject)=>{const out=bucket.openUploadStreamWithId(_id,assetId);out.on('finish',()=>resolve());out.on('error',reject);out.end(bytes);});
   const {createHash}=await import('node:crypto');await assets().updateOne({_id},{$set:{size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}});};
  const queued=await queue(saved.edit.revision),{run,calls}=standIn();
  await swap(card,Buffer.from('#!/bin/sh\necho this is not an image\n'));
  // Saving or queueing would refuse it too; the render's own check is what stands between a stored file and the tool.
  await expect(queueReelRender(req,marketingProject,itemId,channel,{eventId:randomUUID(),revision:saved.edit.revision})).rejects.toThrow(/cannot be used: it is not the kind of image it claims to be/);
  await processReelRender(queued._id,{run});
  expect(await renderOf(queued._id)).toMatchObject({state:'failed',error:'A file this edit uses did not pass Maple\'s checks (it is not the kind of image it claims to be), so nothing was given to the video tool. Save the edit again, then render.'});
  expect(calls).toHaveLength(0);expect(await leftovers()).toEqual([]);
  // The same for a take whose file is no longer a video.
  await db().collection('content_reel_renders').deleteMany({});
  const plain=await save({cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'none'}},saved.edit.revision);
  const again=await queue(plain.edit.revision);
  await swap(a.assetId,Buffer.concat([Buffer.from('....ftypmp42....'),Buffer.alloc(64)]));
  await processReelRender(again._id,{run});
  expect((await renderOf(again._id)).error).toMatch(/did not pass Maple's checks \(a video could not be read\)/);expect(calls).toHaveLength(0);
 });
});

describe('a sound track',()=>{
 it('is an MP3 or an M4A by its own bytes, with its length read and its name kept only for showing',async()=>{
  // Without a frame count the length is worked out from the size and the bit rate; with one it is exact.
  expect(readAudio('audio/mpeg',mp3(30))).toEqual({durationMs:29920,approximate:true});
  expect(readAudio('audio/mpeg',mp3(30,{frames:true,tag:false}))).toEqual({durationMs:29989,approximate:false});
  expect(readAudio('audio/mp4',m4a(42))).toEqual({durationMs:42000,approximate:false});
  for(const [mime,bytes,words] of [['audio/mpeg',Buffer.from('ID3 but nothing that is sound follows this tag at all'),/damaged|not an MP3/],['audio/mp4',mp4({seconds:4}),/is a video, not a sound track/],['audio/mp4',mp4({seconds:4,audio:false,video:false,brand:'M4A '}),/no sound in it/],['audio/wav',Buffer.from('RIFF....WAVE'),/MP3 or M4A/]] as const)expect(()=>readAudio(mime,bytes)).toThrow(words);
  const one=await track(mp3(30),'audio/mpeg','../../etc/My  Summer\u0000Track (final).mp3'),two=await track(m4a(42),'audio/mp4','theme.m4a');
  expect(one.added.track).toEqual({assetId:one.assetId,name:'.. .. etc My Summer Track (final).mp3',mime:'audio/mpeg',size:mp3(30).length,durationMs:29920,approximate:true,rights:{confirmed:false}});
  expect(two.added.track).toMatchObject({name:'theme.m4a',mime:'audio/mp4',durationMs:42000,approximate:false});
  // Adding the same file again keeps the first record.
  expect((await addReelTrack(req,marketingProject,itemId,channel,{assetId:one.assetId,name:'renamed.mp3'})).track.name).toBe('.. .. etc My Summer Track (final).mp3');
  expect((await wire()).tracks.map(t=>t.name)).toEqual(['.. .. etc My Summer Track (final).mp3','theme.m4a']);
  // A file that is not sound cannot be added, whatever it is called, and neither can one that is too short.
  const picture=await image();
  await expect(addReelTrack(req,marketingProject,itemId,channel,{assetId:picture,name:'song.mp3'})).rejects.toThrow(/Choose an MP3 or M4A file/);
  await expect(track(mp3(0.5),'audio/mpeg')).rejects.toThrow(/between one second and ten minutes/);
 });
 it('is refused by the upload itself when its bytes are not sound, or it is over the size cap, and is handed over as a file to save',async()=>{
  await expect(put(Buffer.from('<html><script>alert(1)</script></html>'),'audio/mpeg')).rejects.toThrow(/signature does not match/);
  await expect(put(mp4({seconds:4}),'audio/mp4')).resolves.toBeTruthy();
  await expect(put(Buffer.from('RIFF0000WAVEfmt '),'audio/wav')).rejects.toMatchObject({statusCode:415});
  const huge=Readable.from([Buffer.alloc(1)]) as unknown as Request;huge.get=((name:string)=>name==='content-type'?'audio/mpeg':name==='content-length'?String(21*1024*1024):undefined) as Request['get'];
  await expect(upload(huge,marketingProject,itemId,async()=>{})).rejects.toMatchObject({statusCode:413,message:'A sound track must be between one second and 20 MiB.'.replace('one second','one byte')});
  // Served as a file to save, with a type a browser does not run, and never sniffed.
  vi.stubEnv('CONTENT_WORKSPACE_ENABLED','true');
  const one=await track(mp3(30),'audio/mpeg'),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0});
  const got=await request(createApp()).get(`/api/v1/content/projects/${marketingProject}/assets/${one.assetId}`).auth(token,{type:'bearer'});
  expect(got.status).toBe(200);expect(got.headers['content-type']).toBe('audio/mpeg');expect(got.headers['content-disposition']).toMatch(/^attachment; filename="[a-f0-9]{24}\.mp3"$/);expect(got.headers['x-content-type-options']).toBe('nosniff');expect(got.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
 });
 it('can be the sound of an edit only after a person has said they may use it, and that is recorded',async()=>{
  const a=await take('scene-1',4),one=await track(mp3(30),'audio/mpeg');
  const edit={cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'asset',assetId:one.assetId,startMs:1000}};
  await expect(save(edit)).rejects.toThrow('Confirm that you own this track or have licensed it before using it in an edit.');
  await expect(confirmReelTrackRights(req,marketingProject,itemId,channel,{assetId:one.assetId,confirmed:false})).rejects.toThrow();
  const confirmed=await confirmReelTrackRights(req,marketingProject,itemId,channel,{assetId:one.assetId,confirmed:true});
  expect(confirmed.track.rights).toEqual({confirmed:true,at:expect.any(String),mine:true});
  expect(await db().collection('content_reel_tracks').findOne({_id:one.assetId as never})).toMatchObject({rights:{by:owner,at:confirmed.track.rights.at},uploadedBy:owner});
  // A second confirmation does not overwrite who vouched first.
  await db().collection('content_reel_tracks').updateOne({_id:one.assetId as never},{$set:{'rights.by':maker}});
  expect((await confirmReelTrackRights(req,marketingProject,itemId,channel,{assetId:one.assetId,confirmed:true})).track.rights).toMatchObject({confirmed:true,mine:false});
  const saved=await save(edit);
  await expect(save({...edit,sound:{kind:'asset',assetId:one.assetId,startMs:31000}},1)).rejects.toThrow('The sound starts after its track ends.');
  // The render copies the track in under a name of its own and gives it to the tool as the sound.
  const queued=await queue(saved.edit.revision),{run,calls}=standIn();await processReelRender(queued._id,{run});
  expect((await renderOf(queued._id)).state).toBe('rendered');
  expect(calls[0]!.folder.sort()).toEqual(['source-0','source-1']);expect(calls[0]!.args.join(' ')).toMatch(/-ss 1\.000 -t 2\.000 -protocol_whitelist file -f mp3 -threads 1 -i \S+\/source-1 /);expect(calls[0]!.args.join(' ')).not.toMatch(/summer|\.mp3/);
 });
 it('is never a review attachment of a draft',async()=>{
  vi.stubEnv('CONTENT_WORKSPACE_ENABLED','true');
  const one=await track(mp3(30),'audio/mpeg'),picture=await image(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0});
  const item=await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}),variant=item!.variants[0]!;
  const attach=(ids:string[])=>request(createApp()).put(`/api/v1/content/projects/${marketingProject}/items/${itemId}/variants/${channel}`).auth(token,{type:'bearer'}).send({revision:item!.revision,variantRevision:variant.revision,assets:ids});
  const refused=await attach([picture,one.assetId]);
  expect([refused.status,refused.body.error??refused.body.message],JSON.stringify(refused.body)).toEqual([400,'A sound track is used in a reel\'s edit and cannot be attached to a draft.']);
 });
});

describe('the beat of a track',()=>{
 it('is estimated from loudness alone, and called steady only when one grid fits the whole track',()=>{
  const steady=estimateBeats(clicks(120,40),11025)!;
  expect(steady.steady).toBe(true);expect(Math.abs(steady.bpm-120)).toBeLessThan(0.3);expect(Math.abs(steady.offsetMs-100)).toBeLessThanOrEqual(25);
  const other=estimateBeats(clicks(128,60,0.27),11025)!;expect(other.steady).toBe(true);expect(Math.abs(other.bpm-128)).toBeLessThan(0.3);expect(Math.abs(other.offsetMs-270)).toBeLessThanOrEqual(25);
  // A tempo that changes half way, noise, and too little sound are not steady or give nothing.
  const changing=new Int16Array(11025*40);changing.set(clicks(100,20));changing.set(clicks(140,20),11025*20);
  expect(estimateBeats(changing,11025)!.steady).toBe(false);
  let seed=7;const noise=Int16Array.from({length:11025*30},()=>{seed=(seed*1103515245+12345)&0x7fffffff;return Math.round((seed/0x7fffffff-0.5)*12000);});
  expect(estimateBeats(noise,11025)!.steady).toBe(false);
  expect(estimateBeats(clicks(120,8),11025)).toBeNull();expect(estimateBeats(new Int16Array(11025*20),11025)).toBeNull();
 });
 it('is found on the server by turning the track into samples in a working folder that is then removed',async()=>{
  const one=await track(mp3(30),'audio/mpeg'),seen:{args:string[];options:RunOptions}[]=[];
  const run:Runner=async(_file,args,options)=>{seen.push({args,options});const samples=clicks(120,30);await writeFile(args.at(-1)!,Buffer.from(samples.buffer,samples.byteOffset,samples.byteLength));return {code:0,signal:null,stdout:'',stderr:'',timedOut:false};};
  const found=await findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run});
  expect(found.track.beats).toMatchObject({found:true,steady:true});expect(Math.abs((found.track.beats as {bpm:number}).bpm-120)).toBeLessThan(0.3);
  expect(seen).toHaveLength(1);expect(seen[0]!.options).toMatchObject({timeoutMs:60000,lowPriority:true});
  expect(seen[0]!.args.slice(0,11)).toEqual(['-nostdin','-hide_banner','-loglevel','error','-y','-protocol_whitelist','file','-f','mp3','-threads','1']);expect(seen[0]!.args).not.toContain('-xerror');expect(seen[0]!.args.slice(11,12)).toEqual(['-i']);expect(seen[0]!.args.slice(13,-1)).toEqual(['-vn','-ac','1','-ar','11025','-t','180','-threads','1','-f','s16le']);
  expect(seen[0]!.args.filter(arg=>arg.startsWith('/')).every(arg=>/\/maple-render-[a-f0-9]{24}\/(source-0|samples\.pcm)$/.test(arg))).toBe(true);
  expect(await leftovers()).toEqual([]);
  // One beat is looked for at a time in a process: a second request while one runs is refused, and can be made again afterwards.
  let release=()=>{};const waiting:Runner=async(file,args,options)=>{await new Promise<void>(resolve=>{release=resolve;});return run(file,args,options);};
  const first=findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run:waiting});
  await new Promise(resolve=>setTimeout(resolve,50));
  await expect(findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run})).rejects.toMatchObject({statusCode:409,message:'The beat of another track is being found. Try again in a moment.'});
  release();expect((await first).track.beats).toMatchObject({found:true});
  expect((await findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run})).track.beats).toMatchObject({found:true});
  expect(await leftovers()).toEqual([]);
  // A track with no beat in it says so, and so does a tool that could not read it; neither is called steady.
  const quiet:Runner=async(_file,args)=>{await writeFile(args.at(-1)!,Buffer.alloc(11025*2*20));return {code:0,signal:null,stdout:'',stderr:'',timedOut:false};};
  expect((await findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run:quiet})).track.beats).toEqual({found:false,reason:'No beat was found in this track.'});
  const broken:Runner=async()=>({code:1,signal:null,stdout:'',stderr:'/tmp/secret',timedOut:false});
  expect((await findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run:broken})).track.beats).toEqual({found:false,reason:'The video tool could not read this track.'});
  expect(await leftovers()).toEqual([]);
  assumeVideoTools({available:false,reason:'No video tool (ffmpeg) is installed on this server, so a video cannot be put together here yet. Everything else works as before.'});
  await expect(findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:one.assetId},{run})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/No video tool/)});
 });
});

// A real render, when ffmpeg is on this machine. It is skipped where it is not, such as a server without the tool.
const local=['/opt/homebrew/bin/ffmpeg','/usr/local/bin/ffmpeg','/usr/bin/ffmpeg'].find(path=>existsSync(path));
describe.skipIf(!local)('a real render with the ffmpeg on this machine',()=>{
 it('puts two clips, a card, an overlay, a dissolve and a sound track into one 1080×1920 MP4',async()=>{
  forgetVideoTools();vi.stubEnv('CONTENT_FFMPEG_PATH',local!);
  const found=await videoTools();
  expect(found.available,JSON.stringify(found)).toBe(true);
  // Two short clips with sound, a card and a half-transparent overlay, all made by the tool itself in a scratch folder.
  const scratch=await mkdtemp(join(tmpdir(),'reel-edit-real-'));
  try{
   const make=async(args:string[])=>{const done=await runProgram(local!,['-nostdin','-hide_banner','-loglevel','error','-y',...args],{timeoutMs:60000,cwd:scratch});expect(done.code,done.stderr).toBe(0);};
   await make(['-f','lavfi','-i','testsrc2=size=720x1280:rate=24:duration=3','-f','lavfi','-i','sine=frequency=440:duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest','one.mp4']);
   await make(['-f','lavfi','-i','smptebars=size=720x1280:rate=24:duration=4','-f','lavfi','-i','sine=frequency=660:duration=4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest','two.mp4']);
   await make(['-f','lavfi','-i','color=c=0x200906:size=1080x1920','-frames:v','1','card.png']);
   await make(['-f','lavfi','-i','color=c=white@0.6:size=1080x1920,format=rgba','-frames:v','1','over.png']);
   const one=await take('scene-1',3,{bytes:await readFile(join(scratch,'one.mp4'))}),two=await take('scene-2',4,{bytes:await readFile(join(scratch,'two.mp4'))});
   const card=await put(await readFile(join(scratch,'card.png')),'image/png'),over=await put(await readFile(join(scratch,'over.png')),'image/png');
   const saved=await save({cuts:[cut(1,{kind:'take',takeId:one.id},{inMs:500,outMs:2500,speed:2}),cut(2,{kind:'image',assetId:card},{outMs:1500,overlay:{assetId:over,fadeMs:300},join:'dissolve',joinMs:400}),cut(3,{kind:'take',takeId:two.id},{inMs:1000,outMs:3000,join:found.available&&found.dissolve?'dissolve':'cut',joinMs:400})],sound:{kind:'asset',assetId:two.assetId,startMs:0}});
   const queued=await queue(saved.edit.revision);
   await processReelRender(queued._id);
   const done=await renderOf(queued._id);
   expect(done.state,done.error).toBe('rendered');
   // A real M4A with a click on every beat at 120 a minute: added as a track, its beat found by the real tool, and used as the sound of a second render.
   await make(['-f','lavfi','-i',"aevalsrc=exprs='0.8*sin(2*PI*880*t)*lt(mod(t\\,0.5)\\,0.03)':s=44100:d=20",'-c:a','aac','-b:a','128k','beat.m4a']);
   const music=await put(await readFile(join(scratch,'beat.m4a')),'audio/mp4');
   const added=await addReelTrack(req,marketingProject,itemId,channel,{assetId:music,name:'beat.m4a'});
   expect(added.track.mime).toBe('audio/mp4');expect(Math.abs(added.track.durationMs-20000)).toBeLessThan(200);
   await confirmReelTrackRights(req,marketingProject,itemId,channel,{assetId:music,confirmed:true});
   const beat=(await findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:music})).track.beats as {found:boolean;bpm:number;steady:boolean};
   expect(beat.found,JSON.stringify(beat)).toBe(true);expect(beat.steady).toBe(true);expect(Math.abs(beat.bpm-120)).toBeLessThan(0.5);
   const withMusic=await save({cuts:[cut(1,{kind:'take',takeId:one.id},{outMs:2000}),cut(2,{kind:'take',takeId:two.id},{outMs:2000})],sound:{kind:'asset',assetId:music,startMs:0}},saved.edit.revision);
   const second=await queue(withMusic.edit.revision);await processReelRender(second._id);
   const scored=await renderOf(second._id);expect(scored.state,scored.error).toBe('rendered');expect(scored.video).toMatchObject({width:1080,height:1920,audio:true});expect(Math.abs(scored.video.durationMs-4000)).toBeLessThanOrEqual(500);
   const expected=queued.plan.totalMs;expect(expected).toBe(found.available&&found.dissolve?3700:4100);
   expect(done.video.width).toBe(1080);expect(done.video.height).toBe(1920);expect(done.video.audio).toBe(true);expect(Math.abs(done.video.durationMs-expected)).toBeLessThanOrEqual(500);
   // What was stored is a real MP4 that the header reader reads, and nothing is left in the staging path.
   const chunks:Buffer[]=[];for await(const part of new mongoose.mongo.GridFSBucket(db(),{bucketName:'content_media'}).openDownloadStream(new mongoose.mongo.ObjectId(done.assetId)))chunks.push(part as Buffer);
   const stored=Buffer.concat(chunks);expect(readMp4(stored)).toMatchObject({width:1080,height:1920,video:true,audio:true});expect(stored.length).toBe(done.size);expect(stored.length).toBeLessThan(editLimits.outputBytes);
   expect(await leftovers()).toEqual([]);
   if(process.env.REEL_EDIT_KEEP)await writeFile(process.env.REEL_EDIT_KEEP,stored);
   // MP3s made by a real encoder, as people will bring them: whole, and with the last frame cut short as a download that stopped early leaves one.
   // Neither fails the beat search or the render; a damaged last packet is not a reason to refuse the whole video.
   await make(['-f','lavfi','-i',"aevalsrc=exprs='0.8*sin(2*PI*880*t)*lt(mod(t\\,0.5)\\,0.03)':s=44100:d=12",'-c:a','libmp3lame','-b:a','128k','beat.mp3']);
   const whole=await readFile(join(scratch,'beat.mp3')),cutShort=whole.subarray(0,whole.length-137);let editRevision=withMusic.edit.revision;
   for(const [name,bytes] of [['whole.mp3',whole],['cut-short.mp3',cutShort]] as [string,Buffer][]){
    const id=await put(bytes,'audio/mpeg'),track=await addReelTrack(req,marketingProject,itemId,channel,{assetId:id,name});
    expect(track.track.mime,name).toBe('audio/mpeg');expect(Math.abs(track.track.durationMs-12000),name).toBeLessThan(400);
    await confirmReelTrackRights(req,marketingProject,itemId,channel,{assetId:id,confirmed:true});
    const heard=(await findReelTrackBeats(req,marketingProject,itemId,channel,{assetId:id})).track.beats as {found:boolean;bpm:number;steady:boolean};
    expect(heard.found,name+' '+JSON.stringify(heard)).toBe(true);expect(Math.abs(heard.bpm-120),name).toBeLessThan(0.6);
    const edited=await save({cuts:[cut(1,{kind:'take',takeId:one.id},{outMs:2000}),cut(2,{kind:'take',takeId:two.id},{outMs:2000})],sound:{kind:'asset',assetId:id,startMs:name==='cut-short.mp3'?9000:0}},editRevision);editRevision=edited.edit.revision;
    const rendering=await queue(editRevision);await processReelRender(rendering._id);
    const result=await renderOf(rendering._id);expect(result.state,name+' '+result.error).toBe('rendered');expect(result.video,name).toMatchObject({width:1080,height:1920,audio:true});
   }
   // Four videos were made for this reel by now; the first has gone, file and all, and nothing is left in the staging path.
   expect(await db().collection('content_reel_renders').findOne({_id:queued._id as never})).toBeNull();expect(await leftovers()).toEqual([]);
  }finally{await rm(scratch,{recursive:true,force:true});}
 },120000);
 // Run by hand with REEL_EDIT_REAL_TAKES set to a folder of generated takes: whole-take cuts of real clips, whose headers
 // and frames do not always agree to the millisecond, must still add up to the length the render planned for.
 it.skipIf(!process.env.REEL_EDIT_REAL_TAKES)('puts whole real takes together into a video of the planned length',async()=>{
  forgetVideoTools();vi.stubEnv('CONTENT_FFMPEG_PATH',local!);
  const found=await videoTools();expect(found.available,JSON.stringify(found)).toBe(true);
  const folder=process.env.REEL_EDIT_REAL_TAKES!,names=(await readdir(folder)).filter(name=>name.endsWith('.mp4')&&!name.startsWith('real-takes')).sort();
  expect(names.length).toBeGreaterThan(0);
  const real=[];for(const [index,name] of names.entries()){const bytes=await readFile(join(folder,name)),info=readMp4(bytes);real.push({...await take('scene-'+(index+1),info.durationMs/1000,{audio:info.audio,bytes}),ms:info.durationMs});}
  const scratch=await mkdtemp(join(tmpdir(),'reel-edit-real-'));
  try{
   const made=await runProgram(local!,['-nostdin','-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=0x200906:size=1080x1920','-frames:v','1','card.png'],{timeoutMs:60000,cwd:scratch});expect(made.code,made.stderr).toBe(0);
   const card=await put(await readFile(join(scratch,'card.png')),'image/png');
   // Every take whole, twice over, each asked for a little past its end as an edit screen might; then a dissolve into a card.
   const cuts=[...real,...real].map((one,index)=>cut(index+1,{kind:'take',takeId:one.id},{outMs:one.ms+80})),joined=found.available&&found.dissolve;
   const saved=await save({cuts:[...cuts,cut(99,{kind:'image',assetId:card},{outMs:2000,join:joined?'dissolve':'cut',joinMs:400})],sound:{kind:'none'}});
   const queued=await queue(saved.edit.revision),planned=real.reduce((sum,one)=>sum+one.ms,0)*2+2000-(joined?400:0);
   // The plan is held to what each take has, not to what was asked for.
   expect(queued.plan.totalMs).toBe(planned);
   await processReelRender(queued._id);
   const done=await renderOf(queued._id);
   expect(done.state,done.error).toBe('rendered');expect(done.video).toMatchObject({width:1080,height:1920});expect(Math.abs(done.video.durationMs-planned)).toBeLessThanOrEqual(250);
   if(process.env.REEL_EDIT_KEEP){const chunks:Buffer[]=[];for await(const part of new mongoose.mongo.GridFSBucket(db(),{bucketName:'content_media'}).openDownloadStream(new mongoose.mongo.ObjectId(done.assetId)))chunks.push(part as Buffer);await writeFile(process.env.REEL_EDIT_KEEP,Buffer.concat(chunks));}
  }finally{await rm(scratch,{recursive:true,force:true});}
 },180000);
 it('joins hard cuts and then dissolves into an end card, the ordinary shape of an ad',async()=>{
  forgetVideoTools();vi.stubEnv('CONTENT_FFMPEG_PATH',local!);
  const found=await videoTools();
  expect(found.available,JSON.stringify(found)).toBe(true);
  if(!found.available||!found.dissolve)return;
  const scratch=await mkdtemp(join(tmpdir(),'reel-edit-real-'));
  try{
   const make=async(args:string[])=>{const done=await runProgram(local!,['-nostdin','-hide_banner','-loglevel','error','-y',...args],{timeoutMs:60000,cwd:scratch});expect(done.code,done.stderr).toBe(0);};
   await make(['-f','lavfi','-i','testsrc2=size=720x1280:rate=24:duration=3','-c:v','libx264','-pix_fmt','yuv420p','one.mp4']);
   await make(['-f','lavfi','-i','smptebars=size=720x1280:rate=30:duration=3','-c:v','libx264','-pix_fmt','yuv420p','two.mp4']);
   await make(['-f','lavfi','-i','color=c=0x200906:size=1080x1920','-frames:v','1','card.png']);
   await make(['-f','lavfi','-i','color=c=0x741A14:size=1080x1920','-frames:v','1','card.jpg']);
   const one=await take('scene-1',3,{audio:false,bytes:await readFile(join(scratch,'one.mp4'))}),two=await take('scene-2',3,{audio:false,bytes:await readFile(join(scratch,'two.mp4'))}),card=await put(await readFile(join(scratch,'card.png')),'image/png');
   // A JPEG card too: each kind of image is opened by its own reader.
   const photo=await put(await readFile(join(scratch,'card.jpg')),'image/jpeg');
   // Cut, cut, cut, then a dissolve into the card; and a dissolve in the middle with hard cuts on both sides of it.
   const shapes=[
    {cuts:[cut(1,{kind:'take',takeId:one.id},{outMs:1500}),cut(2,{kind:'take',takeId:two.id},{outMs:1500}),cut(3,{kind:'take',takeId:one.id},{inMs:1500,outMs:2500}),cut(4,{kind:'image',assetId:card},{outMs:2000,join:'dissolve',joinMs:400})],ms:5600},
    {cuts:[cut(1,{kind:'take',takeId:one.id},{outMs:1500}),cut(2,{kind:'take',takeId:two.id},{outMs:1500,join:'dissolve',joinMs:400}),cut(3,{kind:'take',takeId:one.id},{inMs:1500,outMs:2500}),cut(4,{kind:'take',takeId:two.id},{inMs:1500,outMs:2500,join:'dissolve',joinMs:300}),cut(5,{kind:'image',assetId:photo},{outMs:1500})],ms:5800}];
   let revision=0;
   for(const shape of shapes){
    const saved=await save({cuts:shape.cuts,sound:{kind:'none'}},revision);revision=saved.edit.revision;
    const queued=await queue(revision);expect(queued.plan.totalMs).toBe(shape.ms);
    await processReelRender(queued._id);
    const done=await renderOf(queued._id);
    expect(done.state,done.error).toBe('rendered');expect(done.video).toMatchObject({width:1080,height:1920,audio:false});expect(Math.abs(done.video.durationMs-shape.ms)).toBeLessThanOrEqual(200);
   }
   expect(await leftovers()).toEqual([]);
  }finally{await rm(scratch,{recursive:true,force:true});}
 },120000);
});
