import {readFile,writeFile,mkdir,mkdtemp,chmod,unlink,rm,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {encryptFile,decryptFile} from './local-backup.mjs';
const execute=promisify(execFile);
async function fingerprint(path){const hash=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(path)){hash.update(chunk);bytes+=chunk.length;}return {bytes,sha256:hash.digest('hex')};}

// Full legacy database/configuration coverage, with no historical-copy pruning.
// Dependencies allow failure-path tests without a real database or credentials.
export async function encryptedLegacyBackup({base='/home/deploy',destination=join(base,'backups/maple-studios'),keyFile=join(base,'private/content-local-backup.key'),run=execute,parseEnv,seal=encryptFile,now=()=>new Date() }={}){
 const key=await readFile(keyFile);if(key.length!==32)throw Error('Invalid existing backup key');
 const source=join(base,'maplestudios-site');
 if(!parseEnv){const require=createRequire(join(source,'backend/package.json'));parseEnv=require('dotenv').parse;}
 const env=parseEnv(await readFile(join(source,'backend/.env')));
 if(!env.MONGODB_URI)throw Error('Missing database configuration');
 await mkdir(destination,{recursive:true,mode:0o700});await chmod(destination,0o700);
 const stage=await mkdtemp(join(destination,'.encrypted-growth-'));await chmod(stage,0o700);
 try{
  const config=join(stage,'mongo-config.yml');
  await writeFile(config,'uri: '+JSON.stringify(env.MONGODB_URI)+'\n',{mode:0o600,flag:'wx'});
  const dump=join(stage,'mongo.archive.gz'),files=join(stage,'files.tar.gz');
  await run(join(base,'.local/opt/mongodb-database-tools-ubuntu2404-x86_64-100.20.1/bin/mongodump'),['--config',config,'--db','maple_studios','--archive='+dump,'--gzip'],{maxBuffer:1024*1024});
  await unlink(config);
  await run('/usr/bin/tar',['-czf',files,'-C',base,'maple-studios-data','maplestudios-site/.env.local','maplestudios-site/backend/.env'],{maxBuffer:1024*1024});
  const revision=(await run('/usr/bin/git',['-C',source,'rev-parse','HEAD'],{maxBuffer:4096})).stdout.trim();
  const createdAt=now().toISOString(),manifest={schema:1,createdAt,revision,database:'maple_studios',files:['maple-studios-data','maplestudios-site/.env.local','maplestudios-site/backend/.env'],archives:[]};
  const ciphertext=[];
  const verifiedSeal=async path=>{
   await seal(path,path+'.enc',key);
   const verified=path+'.verified';await decryptFile(path+'.enc',verified,key);
   if(JSON.stringify(await fingerprint(verified))!==JSON.stringify(await fingerprint(path)))throw Error('Backup read-back mismatch');
   await unlink(verified);await unlink(path);
  };
  for(const [name,path] of [['mongo.archive.gz',dump],['files.tar.gz',files]]){
   const digest=await fingerprint(path);if(digest.bytes===0)throw Error('Empty backup archive');
   manifest.archives.push({name,...digest});
   await verifiedSeal(path);
   ciphertext.push({name:name+'.enc',...await fingerprint(path+'.enc')});
  }
  const manifestFile=join(stage,'manifest.json');await writeFile(manifestFile,JSON.stringify(manifest)+'\n',{mode:0o600,flag:'wx'});
  await verifiedSeal(manifestFile);
  ciphertext.push({name:'manifest.json.enc',...await fingerprint(manifestFile+'.enc')});
  const receipt={schema:1,mode:'legacy-full-encrypted',createdAt,archives:ciphertext};
  await writeFile(join(stage,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600,flag:'wx'});
  // mkdtemp's suffix also avoids collisions when manually verifying a nightly job.
  const published=join(destination,'encrypted-'+createdAt.replace(/[^0-9TZ]/g,'')+'-'+stage.split('-').at(-1)+'.backup');
  await rename(stage,published);
  return {directory:published,...receipt};
 }finally{await rm(stage,{recursive:true,force:true});key.fill(0);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 process.umask(0o077);
 encryptedLegacyBackup().then(result=>console.log(JSON.stringify({mode:result.mode,directory:result.directory,createdAt:result.createdAt}))).catch(()=>{console.error('Encrypted Growth backup failed; no new backup was published.');process.exitCode=1;});
}
