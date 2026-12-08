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
import {upload} from '../modules/content/assets.js';
import {saveReel} from '../modules/content/reel.js';
import {reelEditWire,saveReelEdit,queueReelRender,processReelRender,recoverReelRenders,sweepRenderFolders,renderArguments,cutLengthMs,editLimits,renderTiming,reelEditSchema} from '../modules/content/reel-edit.js';
import {assumeVideoTools,forgetVideoTools,inspectTools,videoTools,runProgram,requiredFilters,type Runner,type RunOptions,type VideoTools} from '../modules/content/video-tools.js';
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
function standIn(result:{code?:number;timedOut?:boolean;output?:(seconds:number)=>Buffer|null}={}){
 const calls:{file:string;args:string[];options:RunOptions;folder:string[]}[]=[];
 const run:Runner=async(file,args,options)=>{
  calls.push({file,args,options,folder:await readdir(options.cwd!)});
  const seconds=Number(args[args.indexOf('-t',args.indexOf('-filter_complex'))+1]),bytes=result.output?result.output(seconds):mp4({seconds,width:1080,height:1920,fill:4096});
  if(bytes&&!result.timedOut&&!result.code)await writeFile(args.at(-1)!,bytes);
  return {code:result.timedOut?null:result.code??0,signal:result.timedOut?'SIGKILL':null,stdout:'',stderr:result.code?'Error opening input file /tmp/secret-looking-path':'',timedOut:!!result.timedOut};
 };
 return {run,calls};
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
 const listing=(encoders:string[],filters:string[]):Runner=>async(_file,args)=>({code:0,signal:null,timedOut:false,stderr:'',
  stdout:args.includes('-version')?'ffmpeg version 6.1.1-3ubuntu5 Copyright (c) 2000-2023 the FFmpeg developers\nbuilt with gcc 13':args.includes('-encoders')?'Encoders:\n V..... = Video\n ------\n'+encoders.map(name=>` V....D ${name}              some encoder`).join('\n'):'Filters:\n  T.. = Timeline support\n'+filters.map(name=>` TS ${name}             V->V       does something`).join('\n')});
 it('reads the real encoders and filters once, with a list of arguments and no shell',async()=>{
  const seen:string[][]=[],run:Runner=async(file,args,options)=>{seen.push([file,...args]);return listing(['libx264','aac','mpeg4'],[...requiredFilters,'xfade'])(file,args,options);};
  expect(await inspectTools('/usr/bin/ffmpeg',run)).toEqual({available:true,path:'/usr/bin/ffmpeg',version:'6.1.1-3ubuntu5',dissolve:true});
  expect(seen).toEqual([['/usr/bin/ffmpeg','-hide_banner','-version'],['/usr/bin/ffmpeg','-hide_banner','-encoders'],['/usr/bin/ffmpeg','-hide_banner','-filters']]);
  // A build without the dissolve filter is still usable; it joins with hard cuts.
  expect(await inspectTools('/usr/bin/ffmpeg',listing(['libx264','aac'],[...requiredFilters]))).toMatchObject({available:true,dissolve:false});
 });
 it('says in plain words what a build lacks, and that a program which is not ffmpeg is not it',async()=>{
  expect(await inspectTools('/usr/bin/ffmpeg',listing(['aac'],requiredFilters.filter(name=>name!=='overlay')))).toEqual({available:false,path:'/usr/bin/ffmpeg',version:'6.1.1-3ubuntu5',missing:['the libx264 encoder','the overlay filter'],
   reason:'The video tool on this server (ffmpeg 6.1.1-3ubuntu5) lacks the libx264 encoder and the overlay filter, which putting a video together needs.'});
  expect(await inspectTools('/usr/bin/ffmpeg',async()=>({code:0,signal:null,timedOut:false,stdout:'something else 1.0',stderr:''}))).toMatchObject({available:false,reason:'The program found where the video tool should be is not ffmpeg.'});
  expect(await inspectTools('/usr/bin/ffmpeg',async()=>({code:null,signal:null,timedOut:false,stdout:'',stderr:''}))).toMatchObject({available:false,reason:expect.stringMatching(/did not answer/)});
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
   [{cuts:[cut(1,{kind:'image',assetId:elsewhere.toHexString()})],sound:{kind:'none'}},/Cut 1 uses an image that is not one of this item's images/],
   [{cuts:[cut(1,{kind:'image',assetId:a.assetId})],sound:{kind:'none'}},/not one of this item's images/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{outMs:200})],sound:{kind:'none'}},/would last 0\.2 seconds on screen\. A cut lasts 0\.3 to 30 seconds/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{speed:4,outMs:1000})],sound:{kind:'none'}},/would last 0\.3 seconds|A cut lasts/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:a.assetId,fadeMs:0}})],sound:{kind:'none'}},/The overlay of cut 1 is not a PNG image of this item/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{overlay:{assetId:card,fadeMs:1200}})],sound:{kind:'none'}},/fades for longer than the cut lasts/],
   [{cuts:[cut(1,{kind:'take',takeId:a.id},{join:'dissolve'})],sound:{kind:'none'}},/The first cut has nothing before it/],
   [{cuts:[base,cut(2,{kind:'take',takeId:a.id},{join:'dissolve',joinMs:1500})],sound:{kind:'none'}},/dissolve into cut 2 is longer than half of the cuts it joins/],
   [{cuts:[base],sound:{kind:'asset',assetId:card,startMs:0}},/The sound must come from an MP4 of this item/],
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
  const files=new Map([['A','/work/source-0'],['B','/work/source-1'],['O','/work/source-2']]);
  const args=renderArguments({cuts:[{id:'1',kind:'take',assetId:'A',inMs:500,outMs:3500,speed:2,lengthMs:1500,join:'cut',joinMs:0},{id:'2',kind:'image',assetId:'B',inMs:0,outMs:2000,speed:1,lengthMs:2000,overlay:{assetId:'O',fadeMs:300},join:'dissolve',joinMs:400},{id:'3',kind:'take',assetId:'A',inMs:0,outMs:1000,speed:1,lengthMs:1000,join:'cut',joinMs:0}],sound:{assetId:'A',startMs:250},totalMs:4100,inputBytes:1},files,'/work/output.mp4');
  expect(args).toEqual(['-nostdin','-hide_banner','-loglevel','error','-y','-threads','2',
   '-ss','0.500','-t','3.000','-i','/work/source-0','-loop','1','-framerate','30','-t','2.000','-i','/work/source-1','-loop','1','-framerate','30','-t','2.000','-i','/work/source-2','-ss','0.000','-t','1.000','-i','/work/source-0','-ss','0.250','-t','4.100','-i','/work/source-0',
   '-filter_complex',[
    '[0:v]setpts=(PTS-STARTPTS)/2.000,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p,trim=duration=1.500,setpts=PTS-STARTPTS[c0]',
    '[1:v]setpts=(PTS-STARTPTS)/1.000,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p,trim=duration=2.000,setpts=PTS-STARTPTS[c1]',
    '[2:v]scale=1080:1920,format=rgba,fade=t=in:st=0:d=0.300:alpha=1,fade=t=out:st=1.700:d=0.300:alpha=1[o1]','[c1][o1]overlay=0:0:shortest=1,format=yuv420p[c1o]',
    '[3:v]setpts=(PTS-STARTPTS)/1.000,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p,trim=duration=1.000,setpts=PTS-STARTPTS[c2]',
    '[c0][c1o]xfade=transition=fade:duration=0.400:offset=1.100[j1]','[j1][c2]concat=n=2:v=1:a=0[j2]',
    '[4:a]atrim=duration=4.100,asetpts=PTS-STARTPTS,aresample=48000,afade=t=out:st=3.800:d=0.300[sound]'].join(';'),
   '-map','[j2]','-map','[sound]','-c:v','libx264','-preset','veryfast','-crf','21','-maxrate','6000k','-bufsize','12000k','-pix_fmt','yuv420p','-r','30','-c:a','aac','-b:a','160k','-ar','48000','-ac','2',
   '-movflags','+faststart','-t','4.100','-fs',String(25*1024*1024),'-f','mp4','/work/output.mp4']);
  // A long edit gets a lower ceiling, so the file stays under what one stored asset may be; an edit without sound has no sound stream.
  const silent=renderArguments({cuts:[{id:'1',kind:'take',assetId:'A',inMs:0,outMs:30000,speed:1,lengthMs:30000,join:'cut',joinMs:0}],totalMs:170000,inputBytes:1},files,'/work/output.mp4');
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
  expect(call!.args.slice(0,7)).toEqual(['-nostdin','-hide_banner','-loglevel','error','-y','-threads','2']);expect(call!.args.at(-1)).toBe(join(call!.options.cwd!,'output.mp4'));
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
  // A sound file with no sound in it is refused before the tool is run.
  const mute=await take('scene-3',6,{audio:false});
  const saved=await save({cuts:[cut(1,{kind:'take',takeId:a.id})],sound:{kind:'asset',assetId:mute.assetId,startMs:0}},revision);
  await db().collection('content_reel_renders').deleteMany({});
  const queued=await queue(saved.edit.revision),{run,calls}=standIn();await processReelRender(queued._id,{run});
  expect(await renderOf(queued._id)).toMatchObject({state:'failed',error:'The file chosen for the sound has no sound in it. Choose another, or render without sound.'});expect(calls).toHaveLength(0);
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
  await recoverReelRenders();
  expect(await renderOf(queued._id)).toMatchObject({state:'failed',error:'This render stopped before it finished. Render again.'});
  // A folder left by a process that was killed is removed once it is older than any render; a fresh one and anything else are left.
  const old=join(staging,'maple-render-'+'a'.repeat(24)),fresh=join(staging,'maple-render-'+'b'.repeat(24)),foreign=join(staging,'someone-elses-folder');
  for(const path of [old,fresh,foreign]){await mkdir(path);await writeFile(join(path,'file'),'x');}
  const longAgo=new Date(Date.now()-60*60000);await utimes(old,longAgo,longAgo);await utimes(foreign,longAgo,longAgo);
  expect(await sweepRenderFolders()).toBe(1);
  expect((await readdir(staging)).sort()).toEqual(['maple-render-'+'b'.repeat(24),'someone-elses-folder']);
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
   const expected=queued.plan.totalMs;expect(expected).toBe(found.available&&found.dissolve?3700:4100);
   expect(done.video.width).toBe(1080);expect(done.video.height).toBe(1920);expect(done.video.audio).toBe(true);expect(Math.abs(done.video.durationMs-expected)).toBeLessThanOrEqual(500);
   // What was stored is a real MP4 that the header reader reads, and nothing is left in the staging path.
   const chunks:Buffer[]=[];for await(const part of new mongoose.mongo.GridFSBucket(db(),{bucketName:'content_media'}).openDownloadStream(new mongoose.mongo.ObjectId(done.assetId)))chunks.push(part as Buffer);
   const stored=Buffer.concat(chunks);expect(readMp4(stored)).toMatchObject({width:1080,height:1920,video:true,audio:true});expect(stored.length).toBe(done.size);expect(stored.length).toBeLessThan(editLimits.outputBytes);
   expect(await leftovers()).toEqual([]);
   if(process.env.REEL_EDIT_KEEP)await writeFile(process.env.REEL_EDIT_KEEP,stored);
  }finally{await rm(scratch,{recursive:true,force:true});}
 },120000);
});
