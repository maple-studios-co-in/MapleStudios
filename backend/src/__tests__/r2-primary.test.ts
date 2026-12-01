import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {Readable} from 'node:stream';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {signAccessToken} from '../middleware/auth.js';
import {db,assets,reserve,settle} from '../modules/content/storage.js';
import {waitForUploadWork} from '../modules/content/chunk-upload.routes.js';
import * as r2 from '../lib/r2.js';
const app=createApp(),hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)]);
const saved=new Map<string,Buffer>();
let directory:string,key:Buffer,item:string,root:string,auth:string;
const storePut=async(k:string,source:Readable,size:number,sha:string)=>{const parts:Buffer[]=[];for await(const p of source)parts.push(p);const bytes=Buffer.concat(parts);expect(bytes.length).toBe(size);expect(hash(bytes)).toBe(sha);saved.set(k,bytes);return {key:k,bucket:'private',endpoint:'https://example.r2.cloudflarestorage.com'};};
const fake={config:{bucket:'private',endpoint:'https://example.r2.cloudflarestorage.com'},close:vi.fn(),remove:vi.fn(async(k:string)=>{saved.delete(k);}),put:vi.fn(storePut),get:vi.fn(async(k:string,size:number,sha:string)=>{const bytes=saved.get(k)!;expect(bytes.length).toBe(size);expect(hash(bytes)).toBe(sha);return Readable.from([bytes]);})};
beforeEach(async()=>{
 for(const name of ['content_items','content_assets','content_control','content_media.files','content_media.chunks','content_upload_sessions','content_upload_chunks'])await db().collection(name).deleteMany({});
 saved.clear();vi.clearAllMocks();fake.put.mockReset().mockImplementation(storePut);vi.spyOn(r2,'contentR2Store').mockReturnValue(fake as unknown as r2.R2Store);
 directory=await mkdtemp(join(tmpdir(),'maple-primary-test-'));key=randomBytes(32);await writeFile(join(directory,'key'),key,{mode:0o600});
 vi.stubEnv('CONTENT_R2_PRIMARY','true');vi.stubEnv('CONTENT_BACKUP_KEY_FILE',join(directory,'key'));vi.stubEnv('CONTENT_QUOTA_BYTES',String(500*1024**3));
 const owner=await AdminUser.create({name:'Owner',email:'owner@example.test',role:'owner',passwordHash:'unused'});auth='Bearer '+signAccessToken({sub:owner.id,email:owner.email,role:'owner',ver:0});
 const project=await Project.create({kind:'internal',title:'Primary R2',status:'draft'});root='/api/v1/content/projects/'+project.id;
 const response=await request(app).post(root+'/items').set('Authorization',auth).send({title:'Primary R2 test',format:'reel',channels:['instagram']});expect(response.status).toBe(201);item=root+'/items/'+response.body.item.id;
});
afterEach(async()=>{vi.restoreAllMocks();vi.unstubAllEnvs();await rm(directory,{recursive:true,force:true});});
it('publishes an encrypted recoverable R2 asset without permanent GridFS bytes',async()=>{
 const response=await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(png);expect(response.status).toBe(201);
 const stored=await assets().findOne({_id:new mongoose.mongo.ObjectId(response.body.asset.id)});
 expect(stored).toMatchObject({storage:'r2',r2Recovery:{size:png.length+36}});
 expect(await db().collection('content_media.files').countDocuments()).toBe(0);expect(await db().collection('content_media.chunks').countDocuments()).toBe(0);
 const encrypted=saved.get(stored!.r2Recovery!.key)!;expect(encrypted.subarray(0,8).toString()).toBe('MSBKP001');
 // @ts-expect-error operational recovery helper is JavaScript
 const {decryptFile}=await import('../../../operations/content/local-backup.mjs');
 await writeFile(join(directory,'recovery.enc'),encrypted);await decryptFile(join(directory,'recovery.enc'),join(directory,'restored'),key);expect(await readFile(join(directory,'restored'))).toEqual(png);
 const result=await request(app).get(root+'/assets/'+response.body.asset.id).set('Authorization',auth);expect(result.body).toEqual(png);
 expect((await db().collection('content_control').findOne({_id:'quota'}))?.bytes).toBe(png.length);
});
it('does not publish an asset or release a successful receipt when recovery upload fails',async()=>{
 fake.put.mockImplementationOnce(async(k,source,_size,_sha)=>{for await(const _ of source){/* drain */}return {key:k,bucket:fake.config.bucket,endpoint:fake.config.endpoint};}).mockRejectedValueOnce(Error('Recovery storage failed'));
 const response=await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(png);expect(response.status).toBe(503);
 expect(await assets().countDocuments()).toBe(0);expect(await db().collection('content_media.files').countDocuments()).toBe(0);expect((await db().collection('content_control').findOne({_id:'quota'}))?.bytes).toBe(0);
});
it('bounds concurrent upload reservations independently of a library above the old 1GiB limit',async()=>{
 await db().collection('content_control').insertOne({_id:'quota' as never,bytes:10*1024**3,reservations:{}});
 const amount=250*1024**2;const results=await Promise.allSettled(Array.from({length:4},(_,i)=>reserve('pending'+i,amount)));
 expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(2);expect(results.filter(r=>r.status==='rejected')).toHaveLength(2);
 const quota=await db().collection('content_control').findOne({_id:'quota'});expect(quota?.bytes).toBe(10*1024**3+2*amount);
 for(const ticket of Object.keys(quota!.reservations))await settle(ticket,amount,0);
 await expect(reserve('next',amount)).resolves.toBeUndefined();
});
it('completes a resumable reel into R2 without leaving staging or GridFS media',async()=>{
 const file=Buffer.alloc(1024);file.writeUInt32BE(24);file.write('ftyp',4);file.write('isom',8);
 const started=await request(app).post(item+'/uploads').set('Authorization',auth).send({eventId:randomUUID(),mime:'video/mp4',size:file.length,sha256:hash(file)});expect(started.status).toBe(201);const path=item+'/uploads/'+started.body.upload.id;
 expect((await request(app).put(path+'/chunks/0').set('Authorization',auth).set('Content-Type','application/octet-stream').set('X-Chunk-SHA256',hash(file)).send(file)).status).toBe(200);
 expect((await request(app).post(path+'/complete').set('Authorization',auth).send({})).status).toBe(202);await waitForUploadWork(started.body.upload.id);
 const completed=await request(app).get(path).set('Authorization',auth);expect(completed.body.upload.status).toBe('complete');
 expect(await db().collection('content_upload_chunks').countDocuments()).toBe(0);expect(await db().collection('content_media.files').countDocuments()).toBe(0);expect(await db().collection('content_media.chunks').countDocuments()).toBe(0);
 expect(await assets().findOne({})).toMatchObject({storage:'r2',r2Recovery:{size:file.length+36}});
});
it('keeps cancelled in-flight finalization reserved until its worker and temporary files drain',async()=>{
 const file=Buffer.alloc(1024);file.writeUInt32BE(24);file.write('ftyp',4);file.write('isom',8);
 vi.stubEnv('CONTENT_STAGING_QUOTA_BYTES',String(file.length));
 const started=await request(app).post(item+'/uploads').set('Authorization',auth).send({eventId:randomUUID(),mime:'video/mp4',size:file.length,sha256:hash(file)});expect(started.status).toBe(201);const path=item+'/uploads/'+started.body.upload.id;
 await request(app).put(path+'/chunks/0').set('Authorization',auth).set('Content-Type','application/octet-stream').set('X-Chunk-SHA256',hash(file)).send(file);
 let release!:()=>void,entered!:()=>void;const waiting=new Promise<void>(r=>{release=r;}),ready=new Promise<void>(r=>{entered=r;});
 const original=storePut;
 fake.put.mockImplementationOnce(async(...args)=>{const result=await original(...args);entered();await waiting;return result;});
 const completing=request(app).post(path+'/complete').set('Authorization',auth).send({}).then(r=>r);
 let timer:ReturnType<typeof setTimeout>;
 const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Test worker did not reach R2 PUT')),3000);});
 try{await Promise.race([ready,timeout]);}catch(error){release();await completing;await waitForUploadWork(started.body.upload.id);throw error;}finally{clearTimeout(timer!);}
 try{
  expect((await request(app).delete(path).set('Authorization',auth)).status).toBe(200);
  const quota=await db().collection('content_control').findOne({_id:'quota'});expect(quota?.reservations[started.body.upload.id]).toBe(file.length);
  await expect(reserve('replacement',file.length)).rejects.toThrow(/staging/);
 }finally{release();}
 expect((await completing).status).toBe(202);await waitForUploadWork(started.body.upload.id);
 expect((await db().collection('content_control').findOne({_id:'quota'}))?.bytes).toBe(0);
 expect(await assets().countDocuments()).toBe(0);expect(await db().collection('content_media.files').countDocuments()).toBe(0);expect(await db().collection('content_upload_chunks').countDocuments()).toBe(0);
 await expect(reserve('replacement',file.length)).resolves.toBeUndefined();
});
