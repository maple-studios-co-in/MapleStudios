import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {encryptedLegacyBackup} from './legacy-growth-backup.mjs';
import {decryptFile,encryptFile} from './local-backup.mjs';
async function fixture(t){
 const base=await mkdtemp(join(tmpdir(),'maple-backup-contract-'));t.after(()=>rm(base,{recursive:true,force:true}));
 await mkdir(join(base,'maplestudios-site/backend'),{recursive:true});await mkdir(join(base,'private'));await mkdir(join(base,'backups/maple-studios'),{recursive:true});
 const key=randomBytes(32),keyFile=join(base,'private/content-local-backup.key');await writeFile(keyFile,key,{mode:0o600});
 await writeFile(join(base,'maplestudios-site/backend/.env'),'test fixture only');
 const destination=join(base,'backups/maple-studios');await writeFile(join(destination,'historical.archive.gz'),'preserve');
 const calls=[];
 const run=async(file,args)=>{
  calls.push({file,args});
  if(file.endsWith('/mongodump')){
   const config=await readFile(args[1],'utf8');assert.ok(config.includes('synthetic-password'));
   assert.equal((await stat(args[1])).mode&0o777,0o600);assert.ok(args.includes('maple_studios'));
   await writeFile(args.find(a=>a.startsWith('--archive=')).slice(10),'synthetic database');
  }else if(file.endsWith('/tar')){
   assert.deepEqual(args.slice(4),['maple-studios-data','maplestudios-site/.env.local','maplestudios-site/backend/.env']);
   await writeFile(args[1],'synthetic configuration and files');
  }
  return {stdout:file.endsWith('/git')?'abcdef123\n':''};
 };
 return {base,destination,key,keyFile,calls,run,parseEnv:()=>({MONGODB_URI:'mongodb://synthetic:synthetic-password@example.invalid/maple_studios'})};
}
test('publishes only authenticated encrypted archives with complete recovery metadata',async t=>{
 const f=await fixture(t),result=await encryptedLegacyBackup(f);
 assert.equal(result.mode,'legacy-full-encrypted');
 assert.deepEqual((await readdir(result.directory)).sort(),['files.tar.gz.enc','manifest.json.enc','mongo.archive.gz.enc','receipt.json']);
 assert.equal((await stat(result.directory)).mode&0o777,0o700);
 const recovered=join(f.base,'recovered.json');await decryptFile(join(result.directory,'manifest.json.enc'),recovered,f.key);const manifest=JSON.parse(await readFile(recovered,'utf8'));
 assert.equal(manifest.database,'maple_studios');assert.equal(manifest.revision,'abcdef123');assert.equal(manifest.files.length,3);
 for(const item of manifest.archives){
  const path=join(f.base,item.name);await decryptFile(join(result.directory,item.name+'.enc'),path,f.key);const bytes=await readFile(path);
  assert.equal(bytes.length,item.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
 }
 for(const item of result.archives)assert.equal((await stat(join(result.directory,item.name))).mode&0o777,0o600);
 assert.equal(await readFile(join(f.destination,'historical.archive.gz'),'utf8'),'preserve');
 assert.equal(f.calls.length,3);
});
test('a source command failure leaves no partial backup or configuration',async t=>{
 const f=await fixture(t);await assert.rejects(encryptedLegacyBackup({...f,run:async()=>{throw Error('synthetic failure');}}));
 assert.deepEqual(await readdir(f.destination),['historical.archive.gz']);
});
test('ciphertext corruption fails read-back and cannot publish a backup',async t=>{
 const f=await fixture(t);await assert.rejects(encryptedLegacyBackup({...f,seal:async(from,to,key)=>{await encryptFile(from,to,key);const bytes=await readFile(to);bytes[24]^=1;await writeFile(to,bytes);}}));
 assert.deepEqual(await readdir(f.destination),['historical.archive.gz']);
});
test('missing or invalid existing key prevents all source commands and creates no replacement key',async t=>{
 const f=await fixture(t);await rm(f.keyFile);await assert.rejects(encryptedLegacyBackup(f));assert.equal(f.calls.length,0);
 await writeFile(f.keyFile,'wrong');await assert.rejects(encryptedLegacyBackup(f),/Invalid existing backup key/);assert.equal(f.calls.length,0);
 assert.equal(await readFile(f.keyFile,'utf8'),'wrong');assert.deepEqual(await readdir(f.destination),['historical.archive.gz']);
});
