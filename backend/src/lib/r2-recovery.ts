import {createCipheriv,createHash,randomBytes} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {appendFile,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import type {Readable} from 'node:stream';
import {mediaObjectKey,verifiedStream,type R2Store,type StoredObject} from './r2.js';

export type RecoveryObject=StoredObject & {size:number;sha256:string};
export const r2Primary=()=>process.env.CONTENT_R2_PRIMARY==='true';
export const recoveryObjectKey=(projectId:string,itemId:string,assetId:string)=>
  'backups/media/'+mediaObjectKey(projectId,itemId,assetId).slice('assets/'.length)+'.enc';

/** A separate encrypted immutable object must be durable before local media is released. */
export async function protectMedia(store:R2Store,key:string,source:Readable,size:number,sha256:string):Promise<RecoveryObject>{
 let directory:string|undefined,attempted=false;
 try {
  const keyFile=process.env.CONTENT_BACKUP_KEY_FILE;
  if(!keyFile)throw Error('Private media recovery key is required');
  const secret=await readFile(keyFile);
  if(secret.length!==32)throw Error('Invalid private media recovery key');
  if(!Number.isSafeInteger(size)||size<=0||size>250*1024*1024)throw Error('Invalid recovery object size');
  directory=await mkdtemp(join(tmpdir(),'maple-media-seal-'));
  const path=join(directory,'recovery.enc'),iv=randomBytes(12),header=Buffer.concat([Buffer.from('MSBKP001'),iv]);
  const cipher=createCipheriv('aes-256-gcm',secret,iv);cipher.setAAD(header);
  await writeFile(path,header,{flag:'wx',mode:0o600});
  await pipeline(verifiedStream(source,size,sha256),cipher,createWriteStream(path,{flags:'a'}));
  await appendFile(path,cipher.getAuthTag());
  const hash=createHash('sha256');
  for await(const part of createReadStream(path))hash.update(part);
  const digest=hash.digest('hex'),encryptedSize=size+36;
  attempted=true;
  const object=await store.put(key,createReadStream(path),encryptedSize,digest);
  // R2Store.get stages and checks every byte before returning its private descriptor.
  const verified=await store.get(key,encryptedSize,digest);
  try {for await(const _part of verified){/* Consume and release the verified descriptor. */}}
  finally {verified.destroy();}
  return {...object,size:encryptedSize,sha256:digest};
 }catch(error){
  if(attempted)await store.remove(key).catch(()=>{});
  throw error;
 }finally{
  source.destroy();
  if(directory)await rm(directory,{recursive:true,force:true});
 }
}
