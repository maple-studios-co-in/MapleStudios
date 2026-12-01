import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,readdir,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {transferBackup,retrieveBackup} from './r2-backup.mjs';
const encrypted=Buffer.concat([Buffer.from('MSBKP001'),Buffer.alloc(40)]);
function fakeStore(){const objects=new Map();return {objects,config:{bucket:'private',endpoint:'https://account.r2.cloudflarestorage.com'},async put(key,body,size,sha){const chunks=[];if(Buffer.isBuffer(body))chunks.push(body);else for await(const c of body)chunks.push(c);const bytes=Buffer.concat(chunks);assert.equal(bytes.length,size);assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);objects.set(key,bytes);},async get(key,size,sha){const bytes=objects.get(key);assert.equal(bytes?.length,size);assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);return Readable.from([bytes]);}};}
async function fixture(run){const root=await mkdtemp(join(tmpdir(),'maple-r2-test-'));try{const archive=join(root,'archive.enc'),manifest=join(root,'manifest.enc');await writeFile(archive,encrypted);await writeFile(manifest,encrypted);await run({mode:'local-encrypted',archive,manifest},root);}finally{await rm(root,{recursive:true,force:true});}}
test('publishes latest only after both encrypted objects are read back',()=>fixture(async(receipt,root)=>{
 const store=fakeStore(),remote=await transferBackup(receipt,store);
 assert.equal(store.objects.size,4);assert.deepEqual(JSON.parse(store.objects.get('backups/latest.json')),remote);
 const output=join(root,'retrieved');await retrieveBackup(remote,output,store);assert.deepEqual(await readFile(join(output,'archive.enc')),encrypted);assert.deepEqual(await readFile(join(output,'manifest.enc')),encrypted);
}));
test('failed pair does not overwrite an existing latest pointer',()=>fixture(async receipt=>{
 const store=fakeStore();store.objects.set('backups/latest.json',Buffer.from('previous verified receipt'));const put=store.put.bind(store);store.put=async(key,...args)=>{if(key.endsWith('/manifest.enc'))throw Error('Interrupted');return put(key,...args);};
 await assert.rejects(transferBackup(receipt,store),/Interrupted/);assert.equal(store.objects.get('backups/latest.json').toString(),'previous verified receipt');
}));
test('rejects plaintext rather than sending it to R2',()=>fixture(async receipt=>{
 await writeFile(receipt.archive,'private unencrypted database');const store=fakeStore();await assert.rejects(transferBackup(receipt,store),/Only encrypted/);assert.equal(store.objects.size,0);
}));
test('failed retrieval cleans only its new directory',()=>fixture(async(receipt,root)=>{
 const store=fakeStore(),remote=await transferBackup(receipt,store),get=store.get.bind(store);store.get=async(key,...args)=>{if(key.endsWith('/manifest.enc'))throw Error('Unavailable');return get(key,...args);};
 const output=join(root,'retrieved');await assert.rejects(retrieveBackup(remote,output,store),/Unavailable/);await assert.rejects(access(output));assert((await readdir(root)).includes('archive.enc'));
}));
test('refuses another bucket or mixed backup pair',()=>fixture(async(receipt,root)=>{
 const store=fakeStore(),remote=await transferBackup(receipt,store);await assert.rejects(retrieveBackup({...remote,bucket:'other'},join(root,'other'),store),/destination/);
 remote.manifest.key='backups/20000101T000000Z-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/manifest.enc';await assert.rejects(retrieveBackup(remote,join(root,'mixed'),store),/Mismatched/);
}));
