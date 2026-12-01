// Explicit isolated integration drill. Requires the installed backend build,
// private server env, MongoDB tools, and a new private output directory.
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {publishBackup,decryptFile} from './local-backup.mjs';
import {backup,verify,inspect} from './media.mjs';
import {transferBackup,retrieveBackup} from './r2-backup.mjs';
import {restoreR2Original,verifyR2Asset} from './r2-media-recovery.mjs';
const require=createRequire(new URL('../../backend/package.json',import.meta.url));
const mongoose=require('mongoose'),{ListObjectsV2Command}=require('@aws-sdk/client-s3'),{MongoMemoryServer}=require('mongodb-memory-server');
const run=promisify(execFile),hash=data=>createHash('sha256').update(data).digest('hex');
const output=resolve(process.argv[2]??'');
if(!process.argv[2]||!output.startsWith('/home/deploy/private/'))throw Error('Use a new private verification directory.');
await mkdir(output,{recursive:false,mode:0o700});
const identity=randomUUID().replaceAll('-',''),database='maple_up_drill_'+identity,restoredName=database+'_restore';
const oldPrefix=process.env.CONTENT_R2_PREFIX??'maple-studios';
process.env.CONTENT_R2_PREFIX=oldPrefix+'/verify-large-'+identity;
process.env.CONTENT_WORKSPACE_ENABLED='true';process.env.CONTENT_MEDIA_STORAGE='r2';process.env.CONTENT_R2_STORAGE_VERIFIED='true';process.env.NODE_ENV='test';process.env.LOG_LEVEL='error';
const primary=process.env.CONTENT_R2_PRIMARY==='true';
process.env.CONTENT_QUOTA_BYTES=String((primary?500:1)*1024**3);
let phase='initialization',server,store,mongo,success=false,report;
const key=randomBytes(32),size=200*1024*1024,partSize=8*1024*1024;
try{
 if(primary){process.env.CONTENT_BACKUP_KEY_FILE=join(output,'media-recovery.key');await writeFile(process.env.CONTENT_BACKUP_KEY_FILE,key,{mode:0o600});}
 mongo=await MongoMemoryServer.create({instance:{args:['--wiredTigerCacheSizeGB','0.25']}});process.env.MONGODB_URI=mongo.getUri();
 const {createApp}=await import('../../backend/dist/app.js');
 const {AdminUser}=await import('../../backend/dist/modules/auth/admin.model.js');
 const {Project}=await import('../../backend/dist/modules/business/business.model.js');
 const {signAccessToken}=await import('../../backend/dist/middleware/auth.js');
 const {db,assets}=await import('../../backend/dist/modules/content/storage.js');
 const {waitForUploadWork}=await import('../../backend/dist/modules/content/chunk-upload.routes.js');
 const {R2Store,r2Config}=await import('../../backend/dist/lib/r2.js');
 store=new R2Store(r2Config());
 phase='isolated database connection';await mongoose.connect(process.env.MONGODB_URI,{dbName:database});
 phase='isolated fixtures';
 const owner=await AdminUser.create({name:'Isolated upload verification',email:`upload-${identity}@example.test`,role:'owner',passwordHash:'unused'});
 const project=await Project.create({kind:'internal',title:'Isolated 200MiB upload verification',status:'draft'});
 server=await new Promise(resolveServer=>{const listener=createApp().listen(0,'127.0.0.1',()=>resolveServer(listener));});
 const origin='http://127.0.0.1:'+server.address().port,token=signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
 async function api(path,method='GET',body,headers={}){
  const response=await fetch(origin+'/api/v1'+path,{method,headers:{Authorization:'Bearer '+token,...(body&&!Buffer.isBuffer(body)?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body),signal:AbortSignal.timeout(180000)});
  if(!response.ok)throw Error('Verification API rejected '+method+' with '+response.status);
  return response.json();
 }
 const item=(await api('/content/projects/'+project.id+'/items','POST',{title:'Synthetic protocol fixture',format:'reel',channels:['instagram']})).item;
 const root='/content/projects/'+project.id+'/items/'+item.id+'/uploads';
 const first=Buffer.alloc(partSize),other=Buffer.alloc(partSize);first.writeUInt32BE(24);first.write('ftyp',4);first.write('isom',8);
 const whole=createHash('sha256');for(let i=0;i<size/partSize;i++)whole.update(i===0?first:other);const sha256=whole.digest('hex');
 const started=await api(root,'POST',{eventId:randomUUID(),mime:'video/mp4',size,sha256}),session=started.upload;
 phase='paused upload';for(let i=0;i<2;i++){const part=i===0?first:other;await api(root+'/'+session.id+'/chunks/'+i,'PUT',part,{'Content-Type':'application/octet-stream','X-Chunk-SHA256':hash(part)});}
 const paused=await api(root+'/'+session.id);if(paused.upload.received.length!==2||await assets().countDocuments())throw Error('Paused upload became reviewable.');
 console.log('Paused 200MiB upload after two verified chunks.');
 async function roundTrip(label,remote){
  const prefix=join(output,label+'.archive.gz');
  const local=await publishBackup(prefix,key,path=>backup(db(),process.env.MONGODB_URI,path,{pauseMs:300000}));
  let archive=local.archive,manifest=local.manifest;
  if(remote){const receipt=await transferBackup(local,store);const retrieved=await retrieveBackup(receipt,join(output,label+'-retrieved'),store);archive=join(retrieved,'archive.enc');manifest=join(retrieved,'manifest.enc');}
  const plain=join(output,label+'.restore.gz'),manifestPath=join(output,label+'.manifest.json');await decryptFile(archive,plain,key);await decryptFile(manifest,manifestPath,key);
  const evidence=JSON.parse(await readFile(manifestPath,'utf8'));
  const restored=mongoose.connection.getClient().db(restoredName);await restored.dropDatabase();
  // URI stays in a0600 config file, never a process argument or log.
  const config=join(output,label+'.mongo.yml');await writeFile(config,JSON.stringify({uri:process.env.MONGODB_URI}),{mode:0o600});
  try{await run('mongorestore',['--config',config,'--archive='+plain,'--gzip','--nsFrom='+database+'.*','--nsTo='+restoredName+'.*'],{timeout:180000,maxBuffer:1024*1024});}finally{await rm(config,{force:true});}
  const checked=await verify(restored,evidence,database);
  await rm(plain,{force:true});await rm(manifestPath,{force:true});
  return {checked,restored,evidence};
 }
 phase='paused encrypted backup restore';const pausedRestore=await roundTrip('paused',false);
 if(await pausedRestore.restored.collection('content_upload_chunks').countDocuments()!==2)throw Error('Paused chunks were lost.');
 if((await pausedRestore.restored.collection('content_control').findOne({_id:'quota'}))?.bytes!==size)throw Error('Paused quota changed.');
 console.log('Encrypted paused-upload backup restored with verified chunks and reserved quota.');
 phase='remaining chunks';for(let i=2;i<size/partSize;i++)await api(root+'/'+session.id+'/chunks/'+i,'PUT',other,{'Content-Type':'application/octet-stream','X-Chunk-SHA256':hash(other)});
 phase='real R2 finalization';const accepted=await api(root+'/'+session.id+'/complete','POST',{});if(accepted.upload.status!=='completing')throw Error('Finalization was not accepted.');
 await waitForUploadWork(session.id);const completed=await api(root+'/'+session.id);if(completed.upload.status!=='complete'||!completed.upload.asset)throw Error('Finalization did not complete.');
 const asset=completed.upload.asset;
 phase='authenticated real R2 download';const download=await fetch(origin+'/api/v1/content/projects/'+project.id+'/assets/'+asset.id,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(180000)});if(download.status!==200)throw Error('Download rejected.');
 let downloaded=0;const readHash=createHash('sha256');for await(const bytes of download.body){downloaded+=bytes.length;readHash.update(bytes);}if(downloaded!==size||readHash.digest('hex')!==sha256)throw Error('Real R2 download mismatch.');
 if((await inspect(db())).bytes!==size)throw Error('Media verification failed.');
 if(primary&&(await db().collection('content_media.files').countDocuments()||await db().collection('content_media.chunks').countDocuments()))throw Error('R2 primary retained local media.');
 if(await db().collection('content_upload_chunks').countDocuments())throw Error('Completed upload staging was retained.');
 console.log(primary?'200MiB completed in private R2 with encrypted recovery and no local media; download hash verified.':'200MiB completed in private R2 and GridFS; download hash verified.');
 phase='completed encrypted R2 backup restore';const completedRestore=await roundTrip('completed',true);
 if(completedRestore.checked.count!==1||completedRestore.checked.bytes!==size)throw Error('Completed backup mismatch.');
 const quota=await completedRestore.restored.collection('content_control').findOne({_id:'quota'});if(quota.bytes!==size||Object.keys(quota.reservations??{}).length)throw Error('Completed quota mismatch.');
 if(primary){
  phase='recovering a missing R2 original';
  const stored=await completedRestore.restored.collection('content_assets').findOne({});
  // This object is a synthetic fixture under this run's random prefix only.
  await store.remove(stored.r2.key);
  const recovered=await restoreR2Original(stored,{store,key});
  if(!recovered.restored)throw Error('Missing original was not restored.');
  await verifyR2Asset(stored,{store,key});
  console.log('Deleted isolated R2 original restored from its encrypted media copy and verified.');
 }
 report={at:new Date().toISOString(),bytes:size,sha256,chunks:size/partSize,pausedChunks:2,pausedBackupRestored:true,completedR2BackupRestored:true,privateDownloadVerified:true,gridfsVerified:!primary,r2Primary:primary,encryptedMediaRecovery:primary,missingOriginalRecovered:primary,quotaBytes:size,stagingChunks:0,isolated:true};success=true;
 console.log('Encrypted completed backup retrieved from R2 and restored with matching media and quota.');
}catch(error){console.error('Verification failed during '+phase+' ('+error.name+', '+String(error.code??'no code')+').');process.exitCode=1;}finally{
 phase='cleanup';let cleaned=true;
 try{if(store){const prefix=process.env.CONTENT_R2_PREFIX+'/';const listed=await store.client.send(new ListObjectsV2Command({Bucket:store.config.bucket,Prefix:prefix,MaxKeys:1000}));if(listed.IsTruncated)throw Error('Unexpected verification object count.');for(const object of listed.Contents??[]){if(!object.Key?.startsWith(prefix))throw Error('Unexpected verification prefix.');await store.remove(object.Key.slice(prefix.length));}store.close();}}catch{cleaned=false;}finally{store?.close();}
 try{if(mongoose.connection.readyState){await mongoose.connection.getClient().db(restoredName).dropDatabase();await mongoose.connection.getClient().db(database).dropDatabase();}}catch{cleaned=false;}finally{await mongoose.disconnect().catch(()=>{cleaned=false;});await mongo?.stop();}
 if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
 // The encrypted drill pair contains only isolated fixtures and uses an ephemeral
 // key. Keep a small evidence receipt, remove the exact drill artifacts.
 for(const name of ['media-recovery.key','paused.archive.gz.backup','completed.archive.gz.backup','completed-retrieved','latest.json','paused.restore.gz','completed.restore.gz','paused.manifest.json','completed.manifest.json'])await rm(join(output,name),{recursive:true,force:true}).catch(()=>{cleaned=false;});
 if(success&&cleaned){await writeFile(join(output,'evidence.json'),JSON.stringify({...report,ownedArtifactsRemoved:true},null,2)+'\n',{mode:0o600});console.log('Isolated verification artifacts removed; evidence receipt retained.');}
 else {console.error('Isolated upload verification failed or needs scoped cleanup.');process.exitCode=1;}
}
