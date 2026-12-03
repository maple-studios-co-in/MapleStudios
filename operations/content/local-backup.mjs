import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {readFile,writeFile,appendFile,open,stat,unlink,link,mkdir,mkdtemp,rm,rename,readdir} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {createRequire} from 'node:module';
import {resolve,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const magic=Buffer.from('MSBKP001');
export async function encryptFile(source,target,key){
 const iv=randomBytes(12),header=Buffer.concat([magic,iv]),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(header);
 await writeFile(target,header,{flag:'wx',mode:0o600});
 try {await pipeline(createReadStream(source),cipher,createWriteStream(target,{flags:'a'}));await appendFile(target,cipher.getAuthTag());}
 catch(e){await unlink(target).catch(()=>{});throw e;}
}
export async function decryptFile(source,target,key){
 const size=(await stat(source)).size;if(size<36)throw Error('Invalid encrypted backup');
 const file=await open(source,'r');const header=Buffer.alloc(20),tag=Buffer.alloc(16);
 try {await file.read(header,0,20,0);await file.read(tag,0,16,size-16);}finally{await file.close();}
 if(!header.subarray(0,8).equals(magic))throw Error('Unknown backup format');
 const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(8));decipher.setAAD(header);decipher.setAuthTag(tag);
 const temp=target+'.tmp-'+randomUUID();
 try{await pipeline(createReadStream(source,{start:20,end:size-17}),decipher,createWriteStream(temp,{flags:'wx',mode:0o600}));await link(temp,target);}
 finally{await unlink(temp).catch(()=>{});}
}
export async function publishBackup(target,key,produce,seal=encryptFile){
 const parent=dirname(resolve(target));await mkdir(parent,{recursive:true,mode:0o700});
 const stage=await mkdtemp(join(parent,'.local-backup-'));
 try {
  const plain=join(stage,'plain.gz');await produce(plain);
  await seal(plain,join(stage,'archive.enc'),key);await seal(plain+'.manifest.json',join(stage,'manifest.enc'),key);
  await unlink(plain);await unlink(plain+'.manifest.json');
  const published=resolve(target)+'.backup';await rename(stage,published);
  const receipt={at:new Date().toISOString(),archive:join(published,'archive.enc'),manifest:join(published,'manifest.enc'),mode:'local-encrypted'};
  const receiptTemp=join(parent,'.latest-'+randomUUID());await writeFile(receiptTemp,JSON.stringify(receipt)+'\n',{mode:0o600});await rename(receiptTemp,join(parent,'latest.json'));
  // Only this job's daily archives are retained; manual drills and existing backups are untouched.
  const daily=(await readdir(parent)).filter(n=>/^daily-\d{8}T\d{6}\.archive\.gz\.backup$/.test(n)).sort().reverse();
  for(const old of daily.slice(7))await rm(join(parent,old),{recursive:true,force:true});
  return receipt;
 }finally{await rm(stage,{recursive:true,force:true});}
}
async function main(){
 const [command,target,out]=process.argv.slice(2);const keyFile=process.env.CONTENT_BACKUP_KEY_FILE;
 if(!keyFile)throw Error('CONTENT_BACKUP_KEY_FILE is required');
 if(command==='backup'){
  try{await writeFile(keyFile,randomBytes(32),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
 }
 const key=await readFile(keyFile);if(key.length!==32)throw Error('Invalid backup key');
 if(command==='decrypt'){if(!target||!out)throw Error('Supply encrypted source and empty destination');await decryptFile(target,out,key);return;}
 if(command!=='backup'||!target)throw Error('Use backup ARCHIVE_PREFIX or decrypt SOURCE DESTINATION');
 const require=createRequire(new URL('../../backend/package.json',import.meta.url));const {MongoClient}=require('mongoose').mongo;
 const {backup}=await import('./media.mjs');
 const client=new MongoClient(process.env.MONGODB_URI);await client.connect();
 try {
  await publishBackup(target,key,plain=>backup(client.db(process.env.MONGODB_DB||'maple_studios'),process.env.MONGODB_URI,plain,{pauseMs:300000}));
  console.log('Encrypted local content backup completed.');
 }finally{await client.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('Content backup failed; inspect local recovery configuration and logs.');process.exitCode=1;});
