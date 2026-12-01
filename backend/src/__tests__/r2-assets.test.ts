import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {Readable} from 'node:stream';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {signAccessToken} from '../middleware/auth.js';
import {db,assets,bucket} from '../modules/content/storage.js';
import * as r2 from '../lib/r2.js';
import {S3Client} from '@aws-sdk/client-s3';
const app=createApp(),owner=new mongoose.mongo.ObjectId().toHexString();
const auth='Bearer '+signAccessToken({sub:owner,email:'owner@example.test',role:'owner',ver:0});
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)]);
let root:string,item:string;
const saved=new Map<string,Buffer>();
const fake={config:{bucket:'private',endpoint:'https://example.r2.cloudflarestorage.com'},close:vi.fn(),remove:vi.fn(async(key:string)=>{saved.delete(key);}),put:vi.fn(async(key:string,source:Readable)=>{const chunks=[];for await(const c of source)chunks.push(c);saved.set(key,Buffer.concat(chunks));return {key,bucket:'private',endpoint:'https://example.r2.cloudflarestorage.com'};}),get:vi.fn(async(key:string)=>Readable.from([saved.get(key)!]))};
beforeEach(async()=>{
 for(const name of ['content_items','content_assets','content_control','content_media.files','content_media.chunks'])await db().collection(name).deleteMany({});
 saved.clear();vi.clearAllMocks();vi.spyOn(r2,'contentR2Store').mockReturnValue(fake as unknown as r2.R2Store);
 await AdminUser.create({_id:owner,name:'Owner',email:'owner@example.test',role:'owner',passwordHash:'unused'});
 const project=await Project.create({kind:'internal',title:'Private R2',status:'draft',memberships:[]});root='/api/v1/content/projects/'+project.id;
 const response=await request(app).post(root+'/items').set('Authorization',auth).send({title:'R2 test',channels:['instagram']});expect(response.status).toBe(201);item=root+'/items/'+response.body.item.id;
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();});
describe('private R2 creative uploads',()=>{
 it('writes R2 after validation, retains GridFS recovery copy, and reads through authenticated proxy',async()=>{
  const response=await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(png);expect(response.status).toBe(201);
  const id=response.body.asset.id;const stored=await assets().findOne({_id:new mongoose.mongo.ObjectId(id)});
  expect(stored?.r2?.key).toBe(`assets/${root.split('/').at(-1)}/${item.split('/').at(-1)}/${id}`);
  const chunks=[];for await(const part of bucket().openDownloadStream(new mongoose.mongo.ObjectId(id)))chunks.push(part);expect(Buffer.concat(chunks)).toEqual(png);
  const read=await request(app).get(root+'/assets/'+id).set('Authorization',auth);expect(read.status).toBe(200);expect(read.body).toEqual(png);expect(fake.get).toHaveBeenCalledOnce();
  expect((await request(app).get(root+'/assets/'+id)).status).toBe(401);
 });
 it('rolls back local metadata and quota when R2 upload fails',async()=>{
  fake.put.mockRejectedValueOnce(Error('Unavailable'));
  const response=await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(png);expect(response.status).toBe(503);
  expect(await assets().countDocuments()).toBe(0);expect(await db().collection('content_media.files').countDocuments()).toBe(0);
  expect((await db().collection('content_control').findOne({_id:'quota'}))?.bytes).toBe(0);
 });
 it('does not complete an HTTP 200 download before a delayed remote checksum failure',async()=>{
  const upload=await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(png);expect(upload.status).toBe(201);
  const stored=await assets().findOne({_id:new mongoose.mongo.ObjectId(upload.body.asset.id)});expect(stored).not.toBeNull();
  let started=false;const damaged=Buffer.from(png);damaged[damaged.length-1]=1;
  const remote=new Readable({read(){if(started)return;started=true;this.push(damaged);setTimeout(()=>this.push(null),100);}});
  const client=new S3Client({region:'auto'});vi.spyOn(client,'send').mockResolvedValueOnce({ContentLength:png.length,Metadata:{sha256:stored!.sha256},Body:remote} as never);
  const store=new r2.R2Store({...fake.config,prefix:'maple-studios',accessKeyId:'unused',secretAccessKey:'unused'},client);
  fake.get.mockImplementationOnce((key:string)=>store.get(key,png.length,stored!.sha256));
  try{const response=await request(app).get(root+'/assets/'+upload.body.asset.id).set('Authorization',auth);await new Promise(resolve=>setTimeout(resolve,120));expect(response.status).toBe(503);expect(response.body).not.toEqual(damaged);}finally{store.close();}
 });
 it('rechecks revoked access after fetching private R2 bytes and closes the staged stream',async()=>{
  const upload=await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(png);expect(upload.status).toBe(201);
  const staged=Readable.from([png]);
  fake.get.mockImplementationOnce(async()=>{await AdminUser.updateOne({_id:owner},{$set:{active:false}});return staged;});
  const response=await request(app).get(root+'/assets/'+upload.body.asset.id).set('Authorization',auth);
  expect(response.status).toBe(403);expect(response.body).not.toEqual(png);expect(staged.destroyed).toBe(true);
 });
 it('never uploads media with an invalid file signature',async()=>{
  expect((await request(app).post(item+'/assets').set('Authorization',auth).set('Content-Type','image/png').send(Buffer.alloc(72))).status).toBe(400);
  expect(fake.put).not.toHaveBeenCalled();
 });
});
