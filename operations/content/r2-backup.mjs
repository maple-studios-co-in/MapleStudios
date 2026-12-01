import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {readFile,writeFile,open,mkdir,rename,rm} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {resolve,dirname,basename,join} from 'node:path';
import {pathToFileURL} from 'node:url';
async function digest(file){const hash=createHash('sha256');let size=0;for await(const part of createReadStream(file)){hash.update(part);size+=part.length;}return {size,sha256:hash.digest('hex')};}
async function assertEncrypted(file){const f=await open(file,'r');try{const bytes=Buffer.alloc(8);await f.read(bytes,0,8,0);if(bytes.toString()!=='MSBKP001'||(await f.stat()).size<36)throw Error('Only encrypted content backups can be transferred');}finally{await f.close();}}
export async function transferBackup(receipt,store){
 const archive=resolve(receipt.archive),manifest=resolve(receipt.manifest);
 if(receipt.mode!=='local-encrypted'||basename(archive)!=='archive.enc'||basename(manifest)!=='manifest.enc'||dirname(archive)!==dirname(manifest))throw Error('Invalid encrypted backup pair');
 const prefix='backups/'+new Date().toISOString().replace(/[^0-9TZ]/g,'')+'-'+randomUUID();
 const remote={schema:1,at:new Date().toISOString(),bucket:store.config.bucket,endpoint:store.config.endpoint,archive:null,manifest:null};
 for(const [name,file] of [['archive',archive],['manifest',manifest]]){
  await assertEncrypted(file);const evidence=await digest(file),key=prefix+'/'+name+'.enc';
  await store.put(key,createReadStream(file),evidence.size,evidence.sha256);
  // Verify retrieved bytes, not only caller-supplied metadata.
  for await(const part of await store.get(key,evidence.size,evidence.sha256)){void part;}
  remote[name]={key,...evidence};
 }
 const bytes=Buffer.from(JSON.stringify(remote)+'\n'),sha=createHash('sha256').update(bytes).digest('hex');
 await store.put(prefix+'/receipt.json',bytes,bytes.length,sha,'application/json');
 // Publish the latest pointer only after both encrypted objects were read back successfully.
 await store.put('backups/latest.json',bytes,bytes.length,sha,'application/json',true);
 return remote;
}
export async function retrieveBackup(receipt,output,store){
 if(receipt.schema!==1||receipt.bucket!==store.config.bucket||receipt.endpoint!==store.config.endpoint)throw Error('Backup destination differs from configured private R2');
 const root=resolve(output);await mkdir(root,{recursive:false,mode:0o700});
 try{
  let prefix;
  for(const name of ['archive','manifest']){
   const item=receipt[name];
   if(!item||!new RegExp('^backups/[0-9TZ]+-[a-f0-9-]+/'+name+'\\.enc$').test(item.key))throw Error('Invalid backup object');
   const dir=dirname(item.key);if(prefix&&prefix!==dir)throw Error('Mismatched backup pair');prefix=dir;
   const temp=join(root,'.'+name+'.tmp'),target=join(root,name+'.enc');
   await pipeline(await store.get(item.key,item.size,item.sha256),createWriteStream(temp,{flags:'wx',mode:0o600}));
   await assertEncrypted(temp);await rename(temp,target);
  }
  await writeFile(join(root,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
 }catch(error){await rm(root,{recursive:true,force:true});throw error;}
 return root;
}
async function main(){
 const [command,input,output]=process.argv.slice(2);
 const {r2Config,R2Store}=await import('../../backend/dist/lib/r2.js');
 const config=r2Config();if(!config)throw Error('Private R2 is not configured');const store=new R2Store(config);
 try {
  if(command==='upload'&&input&&output){
   const receipt=await transferBackup(JSON.parse(await readFile(input,'utf8')),store);
   const temp=output+'.tmp-'+randomUUID();await writeFile(temp,JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});await rename(temp,output);console.log('Encrypted R2 backup uploaded and read-back verified.');
  }else if(command==='retrieve'&&input&&output){
   await retrieveBackup(JSON.parse(await readFile(input,'utf8')),output,store);console.log('Encrypted R2 backup retrieved and verified.');
  }else throw Error('Use upload LOCAL_LATEST_JSON RECEIPT_PATH or retrieve RECEIPT_PATH NEW_DIRECTORY');
 }finally{store.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('R2 content backup failed. No unverified backup was marked complete.');process.exitCode=1;});
