import {createHash} from 'node:crypto';
import {Agent} from 'node:https';
import {Readable,Transform} from 'node:stream';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdtemp,rm,unlink} from 'node:fs/promises';
import {once} from 'node:events';
import {pipeline} from 'node:stream/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {S3Client,PutObjectCommand,GetObjectCommand,HeadObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';

type Environment=Record<string,string|undefined>;
export type R2Config={endpoint:string;bucket:string;accessKeyId:string;secretAccessKey:string;prefix:string};
export function r2Config(env:Environment=process.env):R2Config|null {
 const values=[env.CONTENT_R2_ENDPOINT,env.CONTENT_R2_BUCKET,env.CONTENT_R2_ACCESS_KEY_ID,env.CONTENT_R2_SECRET_ACCESS_KEY];
 if(values.every(v=>!v))return null;
 if(values.some(v=>!v))throw Error('Incomplete private R2 configuration');
 const endpoint=new URL(env.CONTENT_R2_ENDPOINT!);
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.port||endpoint.pathname!=='/'||endpoint.search||endpoint.hash||! /^[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(endpoint.hostname))throw Error('Invalid private R2 endpoint');
 const bucket=env.CONTENT_R2_BUCKET!,prefix=env.CONTENT_R2_PREFIX||'maple-studios';
 if(!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)||! /^[a-z0-9][a-z0-9/_-]{0,99}$/.test(prefix)||prefix.endsWith('/')||prefix.includes('//'))throw Error('Invalid private R2 configuration');
 return {endpoint:endpoint.origin,bucket,prefix,accessKeyId:env.CONTENT_R2_ACCESS_KEY_ID!,secretAccessKey:env.CONTENT_R2_SECRET_ACCESS_KEY!};
}
export function mediaObjectKey(projectId:string,itemId:string,assetId:string) {
 if(![projectId,itemId,assetId].every(v=>/^[a-f0-9]{24}$/.test(v)))throw Error('Invalid media identity');
 return `assets/${projectId}/${itemId}/${assetId}`;
}
export function verifiedStream(source:Readable,size:number,sha256:string):Readable {
 if(!Number.isSafeInteger(size)||size<0||! /^[a-f0-9]{64}$/.test(sha256))throw Error('Invalid stored media digest');
 let bytes=0;const hash=createHash('sha256');
 const verify=new Transform({
  transform(chunk:Buffer,_encoding,done){bytes+=chunk.length;if(bytes>size){done(Error('Remote object size mismatch'));return;}hash.update(chunk);done(null,chunk);},
  flush(done){done(bytes!==size?Error('Remote object size mismatch'):hash.digest('hex')!==sha256?Error('Remote object digest mismatch'):undefined);},
 });
 source.on('error',error=>verify.destroy(error));
 verify.on('close',()=>source.destroy());
 return source.pipe(verify);
}
export type StoredObject={key:string;bucket:string;endpoint:string};
export class R2Store {
 readonly client:S3Client;
 constructor(readonly config:R2Config,client?:S3Client){
  this.client=client??new S3Client({region:'auto',endpoint:config.endpoint,forcePathStyle:true,maxAttempts:1,requestHandler:{httpsAgent:new Agent({family:4})},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',credentials:{accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey}});
 }
 private key(key:string){
  if(!/^(?:assets|backups)\/[A-Za-z0-9/_\-.]+$/.test(key)||key.length>500||key.split('/').some(v=>!v||v==='.'||v==='..'))throw Error('Invalid private R2 object key');
  return this.config.prefix+'/'+key;
 }
 async put(key:string,body:Readable|Buffer,size:number,sha256:string,contentType='application/octet-stream',replace=false):Promise<StoredObject>{
  if(!Number.isSafeInteger(size)||size<0||! /^[a-f0-9]{64}$/.test(sha256))throw Error('Invalid object metadata');
  try {
  await this.client.send(new PutObjectCommand({Bucket:this.config.bucket,Key:this.key(key),Body:body,ContentLength:size,ContentType:contentType,ChecksumSHA256:Buffer.from(sha256,'hex').toString('base64'),Metadata:{sha256},...(replace?{}:{IfNoneMatch:'*'})}),{abortSignal:AbortSignal.timeout(120000)});
  const result=await this.head(key);
  if(result.size!==size||result.sha256!==sha256)throw Error('Remote object verification failed');
  return {key,bucket:this.config.bucket,endpoint:this.config.endpoint};
  } finally { if(body instanceof Readable)body.destroy(); }
 }
 async head(key:string){
  const result=await this.client.send(new HeadObjectCommand({Bucket:this.config.bucket,Key:this.key(key)}),{abortSignal:AbortSignal.timeout(30000)});
  return {size:result.ContentLength,sha256:result.Metadata?.sha256,etag:result.ETag};
 }
 async get(key:string,size:number,sha256:string):Promise<Readable>{
  const result=await this.client.send(new GetObjectCommand({Bucket:this.config.bucket,Key:this.key(key)}),{abortSignal:AbortSignal.timeout(120000)});
  const source=result.Body;
  if(!(source instanceof Readable))throw Error('Remote object body unavailable');
  if(result.ContentLength!==size||result.Metadata?.sha256!==sha256){source.destroy();throw Error('Remote object metadata mismatch');}
  // A streaming checksum alone is insufficient for HTTP Content-Length responses:
  // the browser can finish before the stream's final checksum is evaluated.
  let directory:string|undefined,file:ReturnType<typeof createReadStream>|undefined;
  try {
   directory=await mkdtemp(join(tmpdir(),'maple-r2-read-'));
   const path=join(directory,'verified-object');
   await pipeline(verifiedStream(source,size,sha256),createWriteStream(path,{flags:'wx',mode:0o600}));
   file=createReadStream(path);await once(file,'open');
   // The production host is Linux: unlink the verified file after opening it.
   // Its private descriptor remains readable and the OS frees it on close/crash.
   await unlink(path);await rm(directory,{recursive:true,force:true});
   return file;
  }catch(error){source.destroy();file?.destroy();if(directory)await rm(directory,{recursive:true,force:true});throw error;}
 }
 async remove(key:string){await this.client.send(new DeleteObjectCommand({Bucket:this.config.bucket,Key:this.key(key)}),{abortSignal:AbortSignal.timeout(30000)});}
 close(){this.client.destroy();}
}
export function contentR2Store():R2Store|null {
 if(process.env.CONTENT_MEDIA_STORAGE!=='r2')return null;
 if(process.env.CONTENT_R2_STORAGE_VERIFIED!=='true')throw Error('Private R2 storage verification is required');
 const config=r2Config();if(!config)throw Error('Private R2 storage configuration is required');
 return new R2Store(config);
}
