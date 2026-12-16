import {beforeEach,afterEach,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {finished} from 'node:stream/promises';
import {backup,verify,inspect,reconcileOffline} from '../../../operations/content/media.mjs';
import {productCollections,verifyProducts,reelTemplateReferenced} from '../../../operations/content/source-recovery.mjs';
import {mp4} from './mp4-fixture.js';

/**
 * Backup, verification and offline cleanup know about a project's product library: a product is authenticated, its files
 * are filed under the product and not under a creative, a file the library still names is never reclaimed as an orphan,
 * and one taken out of the library is. The photos a template copied into a creative are kept while the reel names them.
 */
const database=()=>mongoose.connection.getClient().db('product_library_recovery_isolated');
const projectId='111111111111111111111111',itemId='333333333333333333333333',productId='555555555555555555555555',owner='222222222222222222222222',now='2026-12-08T00:00:00.000Z';
let directory:string;
const fresh=async()=>{
 await database().dropDatabase();
 await database().collection('businessprojects').insertOne({_id:new mongoose.mongo.ObjectId(projectId)});
 await database().collection('content_items').insertOne({_id:new mongoose.mongo.ObjectId(itemId),projectId,title:'Reel',format:'reel',variants:[],history:[],revision:1});
};
beforeEach(async()=>{await fresh();directory=await mkdtemp(join(tmpdir(),'product-library-backup-'));});
afterEach(async()=>{await database().dropDatabase();await rm(directory,{recursive:true,force:true});});
async function file(mime:'video/mp4'|'image/png',seed:number,under=productId,createdAt=new Date(0)){
 const bytes=mime==='video/mp4'?mp4({seconds:4,fill:32+seed}):Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452','hex'),Buffer.from([seed])]),assetId=new mongoose.mongo.ObjectId();
 const stream=new mongoose.mongo.GridFSBucket(database(),{bucketName:'content_media'}).openUploadStreamWithId(assetId,String(assetId));stream.end(bytes);await finished(stream);
 await database().collection('content_assets').insertOne({_id:assetId,projectId,itemId:under,mime,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),createdAt});
 await database().collection('content_control').updateOne({_id:'quota' as never},{$inc:{bytes:bytes.length}},{upsert:true});
 return {id:String(assetId),size:bytes.length};
}
const image=(assetId:string,size:number)=>({assetId,mime:'image/png',size,addedBy:owner,addedAt:now});
const clipOf=(assetId:string,size:number,over:Record<string,unknown>={})=>({id:'clip-1',assetId,size,shot:'product',label:'Bar of light',key:'product-ad-fast-cuts:reveal',seconds:4,video:{durationMs:4000,width:720,height:1280,audio:false},from:{itemId,channel:'instagram',takeId:'4'.repeat(24)},addedBy:owner,addedAt:now,...over});
/** A product with a photo, a logo and one kept clip, all filed under the product. */
async function seed(){
 const photo=await file('image/png',1),logo=await file('image/png',2),clip=await file('video/mp4',3);
 await database().collection('content_products').insertOne({_id:productId as never,projectId,name:'Hybrid sunscreen',revision:4,photos:[image(photo.id,photo.size)],logo:image(logo.id,logo.size),clips:[clipOf(clip.id,clip.size)],createdBy:owner,createdAt:now,updatedAt:now});
 return {photo,logo,clip,bytes:photo.size+logo.size+clip.size};
}
let snapshots=0;
async function snapshot(){
 const path=join(directory,`database-${++snapshots}.gz`);
 await backup(database(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),'fixture')});
 return JSON.parse(await readFile(path+'.manifest.json','utf8'));
}

it('authenticates the product library in a backup, and detects tampering and loss',async()=>{
 const {bytes}=await seed();
 const manifest=await snapshot();
 expect(manifest.schema).toBe(14);expect(manifest.evidence.content_products.count).toBe(1);
 // The product's files have no creative as their parent, and that is accepted because the product is theirs.
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:3,bytes});
 await database().collection('content_products').updateOne({},{$set:{name:'Another product'}});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/inventory/);
 await fresh();await seed();
 const again=await snapshot();await database().collection('content_products').deleteMany({});
 // Without the product its files have no parent at all.
 await expect(verify(database(),again,database().databaseName)).rejects.toThrow();
});
it('holds a product to its shape, and every file it names to being its own file of the right kind',async()=>{
 const {photo,clip}=await seed(),products=database().collection('content_products'),stored=(await products.findOne({}))!;
 await expect(verifyProducts(database())).resolves.toBeUndefined();
 const elsewhere=await file('image/png',7,itemId);
 const broken:[Record<string,unknown>,RegExp][]=[
  [{name:''},/Invalid product identity/],[{name:'x'.repeat(81)},/Invalid product identity/],[{revision:0},/Invalid product identity/],[{projectId:'nope'},/Invalid product identity/],[{photos:Array(7).fill(stored.photos[0])},/Invalid product identity/],
  // A creative's image, a clip named as a photo, and a file that is not there are not the product's photos.
  [{photos:[image(elsewhere.id,elsewhere.size)]},/Invalid product image/],[{photos:[image(clip.id,clip.size)]},/Invalid product image/],[{logo:image('9'.repeat(24),1)},/Invalid product image/],
  [{clips:[clipOf(clip.id,clip.size,{shot:'presenter'})]},/Invalid product clip/],[{clips:[clipOf(clip.id,clip.size,{key:'../etc'})]},/Invalid product clip/],[{clips:[clipOf(clip.id,clip.size,{label:''})]},/Invalid product clip/],
  [{clips:[clipOf(photo.id,photo.size)]},/Invalid product clip video/]];
 for(const [change,message] of broken){
  await products.updateOne({},{$set:change});
  await expect(verifyProducts(database()),JSON.stringify(change).slice(0,60)).rejects.toThrow(message);
  await products.replaceOne({},stored);
 }
 await expect(verifyProducts(database())).resolves.toBeUndefined();
});
it('never reclaims a file the library names, reclaims one taken out of it, and keeps the photos and the logo a template copied into a reel',async()=>{
 const {photo,logo,clip}=await seed(),removed=await file('image/png',8),copied=await file('image/png',5,itemId),mark=await file('image/png',4,itemId),stray=await file('image/png',6,itemId);
 await database().collection('content_items').updateOne({},{$set:{reels:{instagram:{revision:2,scenes:[],template:{id:'product-ad-fast-cuts',productId,productAssetIds:[copied.id],logo:{assetId:mark.id,mime:'image/png',size:mark.size}}}}}});
 const item=(await database().collection('content_items').findOne({}))!;
 expect(reelTemplateReferenced(item,{_id:copied.id})).toBe(true);expect(reelTemplateReferenced(item,{_id:mark.id})).toBe(true);expect(reelTemplateReferenced(item,{_id:stray.id})).toBe(false);expect(reelTemplateReferenced(null,{_id:copied.id})).toBe(false);
 // Four removals: the record and the stored file of the photo taken out of the library, and of the creative's stray image.
 expect((await reconcileOffline(database())).removed).toBe(4);
 const kept=(await database().collection('content_assets').find().toArray()).map(asset=>String(asset._id)).sort();
 expect(kept).toEqual([photo.id,logo.id,clip.id,copied.id,mark.id].sort());expect(kept).not.toContain(removed.id);expect(kept).not.toContain(stray.id);
 await expect(inspect(database())).resolves.toMatchObject({count:5});
});
it('does not accept a product library under a manifest that cannot authenticate it',async()=>{
 const manifest=await snapshot();manifest.schema=11;for(const name of [...productCollections,'content_reel_edits','content_reel_renders','content_reel_tracks','content_reel_team_runs','content_reel_reviews'])delete manifest.evidence[name];
 await expect(verify(database(),manifest,database().databaseName)).resolves.toEqual({count:0,bytes:0});
 await database().collection('content_products').insertOne({_id:'untrusted' as never});
 await expect(verify(database(),manifest,database().databaseName)).rejects.toThrow(/Legacy backup does not authenticate product library records/);
});
