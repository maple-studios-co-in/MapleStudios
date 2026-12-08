import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import type {Request} from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import {createApp} from '../app.js';
import {signAccessToken} from '../middleware/auth.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {AccessRole} from '../modules/access/model.js';
import {Project} from '../modules/business/business.model.js';
import {items,assets,db} from '../modules/content/storage.js';
import {createItem} from '../modules/content/workflow.js';
import {settings,marketingProject} from '../modules/content/automation.js';
import {upload} from '../modules/content/assets.js';
import {encrypt} from '../lib/crypto.js';
import {saveReel,readReel} from '../modules/content/reel.js';
import {reelClipsEstimate,reelClipsWire,reelClipPrompt,clipHash} from '../modules/content/reel-clips.js';
import {reelEditWire} from '../modules/content/reel-edit.js';
import {reelStillsWire,reelStillsEstimate} from '../modules/content/reel-stills.js';
import {listProducts,createProduct,renameProduct,addProductImage,addProductClip,removeProductFile,productLimits} from '../modules/content/product-library.js';
import {reelTemplates,reelTemplate,templateCost,fillTemplate,listReelTemplates,applyReelTemplate} from '../modules/content/reel-templates.js';
import {createCharacter,characterSheetEstimate,queueCharacterSheet,processCharacterSheet,chooseCharacterReferences,setCharacterStatus,realPersonPhrase} from '../modules/content/studio-characters.js';
import {clipPlanFor,type ReelScene} from '../modules/content/reel-schema.js';
import {encodePng,type Picture} from '../modules/content/png-lite.js';
import type {PolicyRequest} from '../modules/access/policy.js';
import {mp4} from './mp4-fixture.js';

/**
 * The product library of a project and the templates a reel is started from: what is kept and how it gets there, what a
 * template makes of a reel, what it reuses, and who may do what. Nothing here sends anything to a provider or spends.
 * The product and the wording are made up for the tests.
 */
const owner='100000000000000000000001',maker='100000000000000000000002',channel='instagram' as const,other='200000000000000000000009';
const req:PolicyRequest={admin:{id:owner,email:'owner@test.com',role:'owner',tokenVersion:0}};
const member:PolicyRequest={admin:{id:maker,email:'maker@test.com',role:'member',tokenVersion:0}};
const scene=(n:number):ReelScene=>({id:'scene-'+n,durationMs:4000,onScreenText:'',narration:'',visualDirection:'A tidy shelf '+n});
const picture=(n:number,width=96,height=144)=>encodePng({width,height,data:new Uint8Array(width*height*3).fill(20*n)} as Picture);
let itemId:string;
const put=async(bytes:Buffer,mime='image/png',to=itemId)=>{const body=Readable.from([bytes]) as unknown as Request;body.get=((name:string)=>name==='content-type'?mime:name==='content-length'?String(bytes.length):undefined) as Request['get'];return (await upload(body,marketingProject,to,async()=>{},{readAsMp4:true})).id;};
/** A stored take of a scene, as the clip runner leaves one. */
async function take(sceneId:string,seconds:number,over:{kind?:'silent'|'talking';audio?:boolean;hash?:string;item?:string}={}){
 const of=over.item??itemId,audio=over.audio??false,assetId=await put(mp4({seconds,audio,fill:512+Math.floor(Math.random()*64)}),'video/mp4',of),_id=new mongoose.mongo.ObjectId();
 const reel=(await items().findOne({_id:new mongoose.mongo.ObjectId(of)}))!.reels![channel]!,scene=reel.scenes.find((one:ReelScene)=>one.id===sceneId);
 const hash=over.hash??(scene?clipHash(scene,clipPlanFor(scene,reel.clipPlan),reel.clipPlan?.look):'a'.repeat(64));
 await db().collection('content_reel_clips').insertOne({_id,kind:'take',projectId:marketingProject,itemId:of,channel,sceneId,assetId,storyboardRevision:reel.revision,clipHash:hash,runId:'r',requestId:randomUUID(),provider:'gemini-omni-flash',model:'m',clipKind:over.kind??'silent',seconds,totalSeconds:seconds,step:0,
  video:{durationMs:seconds*1000,width:720,height:1280,audio},checks:{shape:true,length:true},references:{product:[]},createdBy:owner,createdAt:new Date().toISOString()} as never);
 return {id:_id.toHexString(),assetId};
}
const pid='5'.repeat(24),sid=(key:string,of:{id:string})=>'t-'+key+'-'+of.id.slice(-6);
const grant=(names:string[])=>names.map(g=>({resource:g.split('.')[0],action:g.split('.')[1],scope:'all'}));
const product=async(name='Hybrid sunscreen',photos=1)=>{
 let made=(await createProduct(req,marketingProject,{name})).product;
 for(let n=0;n<photos;n++)made=(await addProductImage(req,marketingProject,made.id,{revision:made.revision,itemId,assetId:await put(picture(n+1)),as:'photo'})).product;
 return made;
};
const adWording={action:'squeezes a little cream onto two fingertips',hook:'Sunscreen you will want to wear',benefit1:'No white cast',benefit2:'Light, never greasy',benefit3:'Made for our weather',closing:'Out now',name:'Hybrid Sunscreen'};
const talkWording={action:'dots a little cream on one cheek and blends it in',opening:'Sunscreen that feels heavy? Try this one.',what:'It is a light hybrid sunscreen.',why:'It is hydrating and never greasy.',how:'Put it on fifteen minutes before you step out.',close:'Sun protection you will want to wear.',name:'Hybrid Sunscreen'};
const stored=async()=>(await items().findOne({_id:new mongoose.mongo.ObjectId(itemId)}))!;
const apply=async(o:Record<string,unknown>,as=req)=>applyReelTemplate(as,marketingProject,itemId,channel,{revision:(await stored()).revision,setting:'A bright terrace with green plants in late-morning sun',confirmed:true,...o});
async function character(){
 const description={ageRange:'about 24',build:'slim',hair:'long straight black hair',clothing:'a beige gingham top and light jeans',palette:'warm neutrals',personality:'calm and warm',drawingStyle:'photographic'};
 const draft=await createCharacter(req,marketingProject,{name:'Mira',description,inventedFigure:true});
 const e=await characterSheetEstimate(req,marketingProject,draft.id,{count:2}),sheet=await queueCharacterSheet(req,marketingProject,draft.id,{revision:e.revision,eventId:randomUUID(),count:e.count,imageSize:e.image.size,imageQuality:e.image.quality,contextToken:e.contextToken,confirmed:true});
 let n=10;await processCharacterSheet(sheet._id,{generateImage:vi.fn(async()=>({bytes:picture(++n),costMicros:200,usage:{input_tokens:10,output_tokens:5},model:'test'})) as never});
 const candidates=(await db().collection<{candidates:{assetId:string}[]}>('content_studio_character_sheets').findOne({_id:sheet._id as never}))!.candidates;
 const chosen=await chooseCharacterReferences(req,marketingProject,draft.id,{revision:1,references:candidates.slice(0,2).map(c=>({sheetId:sheet._id,assetId:c.assetId}))});
 return {draft,approve:async()=>setCharacterStatus(req,marketingProject,draft.id,{revision:chosen.revision,status:'approved'})};
}
const fetchMock=vi.fn(async()=>new Response('nothing may be sent',{status:500}));
beforeEach(async()=>{
 for(const c of await mongoose.connection.db!.collections())await c.deleteMany({});
 fetchMock.mockClear();vi.stubGlobal('fetch',fetchMock);vi.stubEnv('OPENAI_API_KEY','unit-test');
 await AdminUser.create([{_id:owner,name:'Owner',email:'owner@test.com',role:'owner',passwordHash:'unused'},{_id:maker,name:'Maker',email:'maker@test.com',role:'member',passwordHash:'unused'}]);
 await Project.create([{_id:marketingProject,title:'Marketing',kind:'internal',status:'draft'},{_id:other,title:'Another project',kind:'internal',status:'draft'}]);
 await settings().insertOne({_id:marketingProject,revision:1,enabled:true,provider:'anthropic',time:'09:00',count:1,monthlyUsd:20,managerId:owner,brief:'Brief',generation:{perRunUsd:5}});
 await db().collection('content_studio_settings').insertOne({_id:'company' as never,revision:1,imageEnabled:true,imageModel:'gpt-image-2.5-flare'});
 await db().collection('content_studio_settings').insertOne({_id:'video-user:'+owner as never,kind:'video-connection',actor:owner,provider:'gemini-omni-flash',keyEnc:encrypt(JSON.stringify({person:owner,key:'unit-test-owner-video-key-000000'})),addedAt:'2026-12-08T00:00:00.000Z',testedAt:'2026-12-08T00:00:00.000Z',test:{ok:true,modelListed:true}});
 itemId=(await items().insertOne(createItem(marketingProject,{title:'A sunscreen you will want to wear',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
 await saveReel(req,marketingProject,itemId,channel,0,{scenes:[scene(1),scene(2)]});
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('a project keeps its products: a name, photos, a logo and the clips already made',()=>{
 it('starts empty, is named, renamed, and guards every change with the revision the person saw',async()=>{
  expect(await listProducts(req,marketingProject)).toEqual({products:[],limits:productLimits,capabilities:{manage:true,add:true,download:true}});
  const made=(await createProduct(req,marketingProject,{name:'  Hybrid sunscreen  '})).product;
  expect(made).toEqual({id:expect.stringMatching(/^[a-f0-9]{24}$/),name:'Hybrid sunscreen',revision:1,photos:[],clips:[],updatedAt:expect.any(String)});
  expect((await renameProduct(req,marketingProject,made.id,{revision:1,name:'Hybrid sunscreen SPF 50'})).product).toMatchObject({name:'Hybrid sunscreen SPF 50',revision:2});
  await expect(renameProduct(req,marketingProject,made.id,{revision:1,name:'Stale'})).rejects.toMatchObject({statusCode:409});
  for(const name of ['','x'.repeat(81),'two\nlines'])await expect(createProduct(req,marketingProject,{name})).rejects.toThrow();
  await expect(createProduct(req,marketingProject,{name:'A',photos:[{assetId:'1'.repeat(24)}]})).rejects.toThrow();
  // A product belongs to its project: it is not found through another.
  await expect(renameProduct(req,other,made.id,{revision:2,name:'Elsewhere'})).rejects.toMatchObject({statusCode:404});
  expect((await listProducts(req,other)).products).toEqual([]);
 });
 it('keeps a photo and a logo as copies filed under the product, checked as any product image is',async()=>{
  const made=(await createProduct(req,marketingProject,{name:'Hybrid sunscreen'})).product,source=await put(picture(1));
  const withPhoto=(await addProductImage(req,marketingProject,made.id,{revision:1,itemId,assetId:source,as:'photo'})).product;
  expect(withPhoto.photos).toEqual([{assetId:expect.stringMatching(/^[a-f0-9]{24}$/),mime:'image/png',size:expect.any(Number)}]);expect(withPhoto.photos[0]!.assetId).not.toBe(source);
  // The copy is the product's own file: the item's image can go and the library still has its photo.
  const copy=await assets().findOne({_id:new mongoose.mongo.ObjectId(withPhoto.photos[0]!.assetId)});expect(copy).toMatchObject({projectId:marketingProject,itemId:made.id,mime:'image/png'});
  const withLogo=(await addProductImage(req,marketingProject,made.id,{revision:2,itemId,assetId:await put(picture(2)),as:'logo'})).product;
  expect(withLogo.logo).toEqual({assetId:expect.any(String),mime:'image/png',size:expect.any(Number)});expect(withLogo.photos).toHaveLength(1);
  // A second logo replaces the first.
  const replaced=(await addProductImage(req,marketingProject,made.id,{revision:3,itemId,assetId:await put(picture(3)),as:'logo'})).product;expect(replaced.logo!.assetId).not.toBe(withLogo.logo!.assetId);
  // Not an image, an image too small to be a reference, one that is not this item's, and a stale revision are all refused, and nothing is filed.
  const before=await assets().countDocuments({itemId:made.id});
  await expect(addProductImage(req,marketingProject,made.id,{revision:4,itemId,assetId:await put(mp4({seconds:2}),'video/mp4'),as:'photo'})).rejects.toMatchObject({statusCode:400});
  await expect(addProductImage(req,marketingProject,made.id,{revision:4,itemId,assetId:await put(picture(4,32,32)),as:'photo'})).rejects.toMatchObject({statusCode:400});
  const elsewhere=(await items().insertOne(createItem(marketingProject,{title:'Another creative',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  await expect(addProductImage(req,marketingProject,made.id,{revision:4,itemId:elsewhere,assetId:source,as:'photo'})).rejects.toMatchObject({statusCode:400});
  await expect(addProductImage(req,marketingProject,made.id,{revision:1,itemId,assetId:source,as:'photo'})).rejects.toMatchObject({statusCode:409});
  expect(await assets().countDocuments({itemId:made.id})).toBe(before);
  expect((await listProducts(req,marketingProject)).products[0]).toMatchObject({revision:4,photos:[{assetId:withPhoto.photos[0]!.assetId}]});
 });
 it('holds up to six photos, and a photo, the logo or a clip is taken out by name',async()=>{
  let made=await product('Hybrid sunscreen',productLimits.photos);
  await expect(addProductImage(req,marketingProject,made.id,{revision:made.revision,itemId,assetId:await put(picture(9)),as:'photo'})).rejects.toMatchObject({statusCode:409,message:expect.stringContaining('up to 6 photos')});
  made=(await removeProductFile(req,marketingProject,made.id,{revision:made.revision,assetId:made.photos[0]!.assetId})).product;expect(made.photos).toHaveLength(5);
  await expect(removeProductFile(req,marketingProject,made.id,{revision:made.revision,assetId:'f'.repeat(24)})).rejects.toMatchObject({statusCode:404});
  // The file itself is left for the offline cleanup, as any file nothing names is.
  expect(await assets().countDocuments({itemId:made.id})).toBe(6);
 });
 it('keeps a stored take as a clip of the product when a person chooses to, and decides on the server what the clip is',async()=>{
  const made=await product(),silent=await take('scene-1',4),talking=await take('scene-2',10,{kind:'talking',audio:true}),old=await take('scene-1',4,{hash:'b'.repeat(64)});
  // A take of a reel that was not started from a template is kept as a clip with no shot of its own.
  const kept=(await addProductClip(req,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:silent.id,label:'A shelf'})).product;
  expect(kept.clips).toEqual([{id:expect.any(String),assetId:expect.stringMatching(/^[a-f0-9]{24}$/),size:expect.any(Number),shot:'other',label:'A shelf',seconds:4,durationMs:4000,audio:false,addedAt:expect.any(String)}]);
  expect(kept.clips[0]!.assetId).not.toBe(silent.assetId);expect(await assets().findOne({_id:new mongoose.mongo.ObjectId(kept.clips[0]!.assetId)})).toMatchObject({itemId:made.id,mime:'video/mp4'});
  expect((await db().collection<{clips:{clipHash:string}[]}>('content_products').findOne({}))!.clips[0]!.clipHash).toMatch(/^[a-f0-9]{64}$/);
  await expect(addProductClip(req,marketingProject,made.id,{revision:kept.revision,itemId,channel,takeId:talking.id})).rejects.toMatchObject({statusCode:400,message:expect.stringContaining('talking take')});
  await expect(addProductClip(req,marketingProject,made.id,{revision:kept.revision,itemId,channel,takeId:'e'.repeat(24)})).rejects.toMatchObject({statusCode:404});
  // A take whose scene or plan changed after it was made is not what the scene asks for any more, and is not kept.
  await expect(addProductClip(req,marketingProject,made.id,{revision:kept.revision,itemId,channel,takeId:old.id})).rejects.toMatchObject({statusCode:409,message:expect.stringContaining('outdated')});
  // What a clip is filed under is never taken from the request.
  for(const bad of [{shot:'presenter'},{label:''},{key:'product-ad-fast-cuts:reveal'},{clipHash:'c'.repeat(64)}])await expect(addProductClip(req,marketingProject,made.id,{revision:kept.revision,itemId,channel,takeId:silent.id,...bad})).rejects.toThrow();
  expect((await listProducts(req,marketingProject)).products[0]!.clips).toHaveLength(1);
 });
 it('is read by anyone who reads the project\'s content and changed only by someone who may change it',async()=>{
  const made=await product(),role=await AccessRole.create({name:'Reader',grants:grant(['content.read','content.download'])});
  await expect(listProducts(member,marketingProject)).rejects.toMatchObject({statusCode:403});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  expect(await listProducts(member,marketingProject)).toMatchObject({products:[{id:made.id}],capabilities:{manage:false,add:false,download:true}});
  await expect(listProducts(member,other)).rejects.toMatchObject({statusCode:403});
  await expect(createProduct(member,marketingProject,{name:'Mine'})).rejects.toMatchObject({statusCode:403});
  await expect(renameProduct(member,marketingProject,made.id,{revision:made.revision,name:'Mine'})).rejects.toMatchObject({statusCode:403});
  await expect(removeProductFile(member,marketingProject,made.id,{revision:made.revision,assetId:made.photos[0]!.assetId})).rejects.toMatchObject({statusCode:403});
  await AccessRole.updateOne({_id:role._id},{$set:{grants:grant(['content.read','content.update','content.download'])}});
  expect((await renameProduct(member,marketingProject,made.id,{revision:made.revision,name:'Renamed'})).product.name).toBe('Renamed');
  expect((await listProducts(member,marketingProject)).capabilities).toEqual({manage:true,add:false,download:true});
 });
 it('fetches a product\'s file only with the right to download, and stores one only with the right to add files',async()=>{
  let made=await product();const silent=await take('scene-1',4),source=await put(picture(6));
  const role=await AccessRole.create({name:'Reader',grants:grant(['content.read'])}),give=(names:string[])=>AccessRole.updateOne({_id:role._id},{$set:{grants:grant(names)}});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  const token=signAccessToken({sub:maker,email:'maker@test.com',role:'member',ver:0}),file=()=>request(createApp()).get(`/api/v1/content/projects/${marketingProject}/products/${made.id}/files/${made.photos[0]!.assetId}`).auth(token,{type:'bearer'});
  // Reading the library is not fetching its files: that needs the download right, as it does for a creative's file.
  expect(await listProducts(member,marketingProject)).toMatchObject({capabilities:{manage:false,add:false,download:false}});
  expect((await file()).status).toBe(403);
  await give(['content.read','content.download']);
  expect((await file()).status).toBe(200);expect((await listProducts(member,marketingProject)).capabilities).toEqual({manage:false,add:false,download:true});
  // Changing the library is not adding a file to it: keeping a photo or a clip stores bytes and needs the right to add files.
  await give(['content.read','content.download','content.update']);
  expect((await listProducts(member,marketingProject)).capabilities).toEqual({manage:true,add:false,download:true});
  const files=await assets().countDocuments({itemId:made.id});
  await expect(addProductImage(member,marketingProject,made.id,{revision:made.revision,itemId,assetId:source,as:'photo'})).rejects.toMatchObject({statusCode:403});
  await expect(addProductClip(member,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:silent.id})).rejects.toMatchObject({statusCode:403});
  expect(await assets().countDocuments({itemId:made.id})).toBe(files);
  // Keeping a take makes a copy of it, so it needs the download right on the reel the take is from, not only to read it.
  await give(['content.read','content.update','content.upload']);
  await expect(addProductClip(member,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:silent.id})).rejects.toMatchObject({statusCode:403});
  await expect(addProductImage(member,marketingProject,made.id,{revision:made.revision,itemId,assetId:source,as:'photo'})).rejects.toMatchObject({statusCode:403});
  expect(await assets().countDocuments({itemId:made.id})).toBe(files);
  await give(['content.read','content.download','content.update','content.upload']);
  made=(await addProductImage(member,marketingProject,made.id,{revision:made.revision,itemId,assetId:source,as:'photo'})).product;
  made=(await addProductClip(member,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:silent.id})).product;
  expect(made.photos).toHaveLength(2);expect(made.clips).toHaveLength(1);expect((await listProducts(member,marketingProject)).capabilities).toEqual({manage:true,add:true,download:true});
 });
 it('serves a product\'s file over its own route, to a reader, and nothing that is not the product\'s',async()=>{
  const made=await product(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0}),base=`/api/v1/content/projects/${marketingProject}/products`;
  const got=await request(createApp()).get(`${base}/${made.id}/files/${made.photos[0]!.assetId}`).auth(token,{type:'bearer'});
  expect(got.status).toBe(200);expect(got.headers['content-type']).toBe('image/png');expect(got.headers['x-content-type-options']).toBe('nosniff');
  // An item's own image is not a product's file, and a product's file is not found through another project.
  expect((await request(createApp()).get(`${base}/${made.id}/files/${await put(picture(7))}`).auth(token,{type:'bearer'})).status).toBe(404);
  expect((await request(createApp()).get(`/api/v1/content/projects/${other}/products/${made.id}/files/${made.photos[0]!.assetId}`).auth(token,{type:'bearer'})).status).toBe(404);
  expect((await request(createApp()).get(`${base}/${made.id}/files/${made.photos[0]!.assetId}`)).status).toBe(401);
  const list=await request(createApp()).get(base).auth(token,{type:'bearer'});expect(list.status).toBe(200);expect(list.headers['cache-control']).toBe('private, no-store');expect(list.body.products).toHaveLength(1);
  const created=await request(createApp()).post(base).auth(token,{type:'bearer'}).send({name:'A second product'});expect(created.status).toBe(201);
  expect((await request(createApp()).patch(`${base}/${created.body.product.id}`).auth(token,{type:'bearer'}).send({revision:1,name:'Renamed'})).body.product.name).toBe('Renamed');
 });
});

describe('the two templates',()=>{
 it('are a product ad cut to music and a presenter who talks, each priced before anything is made',async()=>{
  const {templates}=await listReelTemplates(req,marketingProject);
  expect(templates.map(t=>[t.id,t.name,t.presenter,t.sound])).toEqual([['product-ad-fast-cuts','Product ad, fast cuts to music','optional','track'],['presenter-talks','Presenter talks about the product','required','talking']]);
  const [ad,talk]=templates as [typeof templates[number],typeof templates[number]];
  // Thirty-one seconds are generated for a video of about twenty: seven of the eight takes are cut from twice.
  expect(ad.generatedSeconds).toBe(31);expect(ad.cuts).toBe(15);expect(ad.lengthSeconds).toBeGreaterThan(19);expect(ad.lengthSeconds).toBeLessThan(24);
  expect(ad.shots.filter(s=>s.kind!=='card').map(s=>s.cuts)).toEqual([2,2,2,1,2,2,2,1]);expect(ad.shots.filter(s=>s.reuse).map(s=>s.key)).toEqual(['reveal','detail','turn','place','hero']);
  expect(ad.estimateMicros).toBe(templateCost(reelTemplate('product-ad-fast-cuts')!).estimateMicros);expect(ad.estimateMicros/1e6).toBeCloseTo(31*0.0695,1);
  // The talking take is one conversation of two requests; the second is charged for the first's video as input.
  expect(talk.generatedSeconds).toBe(38);expect(talk.shots.find(s=>s.key==='talk')).toMatchObject({kind:'talking',seconds:25,cuts:4});expect(talk.lengthSeconds).toBeGreaterThan(24);expect(talk.lengthSeconds).toBeLessThan(28);
  expect(talk.estimateMicros).toBeGreaterThan(38*5792*12);expect(talk.rate).toEqual({perSecondUsd:0.07,readOn:'2026-12-08'});
  const role=await AccessRole.create({name:'None',grants:grant(['leads.read'])});await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  await expect(listReelTemplates(member,marketingProject)).rejects.toMatchObject({statusCode:403});
 });
 it('carry the wording that fixed the first videos, and none of it reads as a real person',()=>{
  for(const template of reelTemplates){
   const filled=fillTemplate(template,{setting:'A bright terrace with green plants',wording:template.id==='presenter-talks'?talkWording:adWording,presenter:true,productId:pid});
   for(const one of filled.scenes){expect(realPersonPhrase(one.visualDirection),one.id).toBeNull();expect(one.visualDirection).not.toMatch(/[{}]/);}
   expect(realPersonPhrase(template.look)).toBeNull();expect(template.look).toContain('No other maker\'s logo, name or lettering');
   // The name of the product is drawn by Maple and is in nothing a model is asked for.
   // Nor is it in the storyboard's on-screen text, which is sent to the image model as scene data when stills are generated: the end card's words are in the cut list only.
   for(const one of filled.scenes)expect(one.visualDirection+one.narration+one.onScreenText).not.toContain('Hybrid Sunscreen');
   expect(filled.scenes.at(-1)!.onScreenText).toBe('');expect(filled.cuts.at(-1)).toMatchObject({kind:'card',text:'Hybrid Sunscreen'});
   // Every cut is inside the take it is cut from, and every shot is cut from at least once.
   for(const cut of template.cuts){const shot=template.shots.find(s=>s.key===cut.shot)!;expect(cut.from).toBeGreaterThanOrEqual(0);expect(cut.to).toBeLessThanOrEqual(shot.seconds);expect(cut.to-cut.from).toBeGreaterThanOrEqual(0.5);}
   expect(template.shots.every(shot=>template.cuts.some(cut=>cut.shot===shot.key))).toBe(true);
  }
  const ad=fillTemplate(reelTemplate('product-ad-fast-cuts')!,{setting:'A bright terrace.',wording:adWording,presenter:false,productId:pid}),by=(key:string)=>ad.scenes.find(s=>s.id==='t-'+key+'-555555')!.visualDirection;
  for(const key of ['reveal','detail','turn','hero']){expect(by(key)).toContain('an empty black void with nothing behind the subject: no people, no figures, no silhouettes');expect(by(key)).toContain('Only one product in the frame');expect(by(key)).toMatch(/Keep the (upper|lower) third of the frame clean and uncluttered, because text is laid over it later\./);}
  for(const key of ['reveal','pickup','use','person','hero'])expect(by(key)).toContain('do not invent what any other side is');
  for(const key of ['pickup','use','person'])expect(by(key)).toContain('Hands only: no face and no body in the frame.');
  expect(by('place')).toBe('A bright terrace. A calm establishing shot of the place, with no people in it and no product. Natural light. Keep the upper third of the frame clean and uncluttered, because text is laid over it later.');
  expect(by('use')).toContain('with the product from the product reference pictures: squeezes a little cream onto two fingertips.');
  // With a presenter the same shot shows the presenter, not hands.
  expect(fillTemplate(reelTemplate('product-ad-fast-cuts')!,{setting:'A terrace',wording:adWording,presenter:true,productId:pid}).scenes.find(s=>s.id==='t-person-555555')!.visualDirection).toContain('Medium shot of the presenter holding the product');
 });
 it('fill a storyboard, a clip plan and a cut list from the blanks, and refuse blanks that are missing, too long or name a person',()=>{
  const ad=reelTemplate('product-ad-fast-cuts')!,filled=fillTemplate(ad,{setting:'  A bright   terrace.  ',wording:{...adWording,hook:'  Sunscreen you will\n want to wear '},presenter:false,productId:pid});
  expect(filled.setting).toBe('A bright terrace');expect(filled.wording.hook).toBe('Sunscreen you will want to wear');
  expect(filled.scenes.map(s=>[s.id,s.durationMs])).toEqual([['t-reveal-555555',4000],['t-detail-555555',4000],['t-turn-555555',4000],['t-place-555555',3000],['t-pickup-555555',4000],['t-use-555555',4000],['t-person-555555',4000],['t-hero-555555',4000],['t-end-555555',2000]]);
  expect(filled.scenes[0]!.onScreenText).toBe('Sunscreen you will want to wear');expect(filled.scenes.at(-1)).toMatchObject({onScreenText:'',visualDirection:expect.stringContaining('drawn by Maple, not generated')});
  expect(filled.plan.scenes.at(-1)).toEqual({sceneId:'t-end-555555',kind:'none'});expect(filled.plan.scenes[3]).toEqual({sceneId:'t-place-555555',kind:'silent',seconds:3,motion:'A slow sideways drift.'});expect(filled.plan.look).toBe(ad.look);
  expect(filled.cuts[0]).toEqual({sceneId:'t-reveal-555555',kind:'take',fromMs:400,toMs:2000,speed:1,text:'Sunscreen you will want to wear',place:'upper',join:'cut'});
  expect(filled.cuts.at(-1)).toEqual({sceneId:'t-end-555555',kind:'card',fromMs:0,toMs:2000,speed:1,text:'Hybrid Sunscreen',place:'lower',join:'dissolve',joinMs:400});expect(filled.sound).toBe('track');expect(filled).not.toHaveProperty('talkingSceneId');
  const talk=fillTemplate(reelTemplate('presenter-talks')!,{setting:'A sunlit room',wording:talkWording,presenter:true,productId:pid});
  expect(talk.plan.scenes[0]).toEqual({sceneId:'t-talk-555555',kind:'talking',motion:expect.any(String),voice:'A warm, clear, friendly voice at a natural, unhurried pace.',steps:[{seconds:15,lines:[talkWording.opening,talkWording.what,talkWording.why]},{seconds:10,lines:[talkWording.how,talkWording.close]}]});
  expect(talk.scenes[0]!.narration).toBe([talkWording.opening,talkWording.what,talkWording.why,talkWording.how,talkWording.close].join(' '));expect(talk.talkingSceneId).toBe('t-talk-555555');expect(talk.sound).toBe('talking');
  // The talking take's cuts start where the video has got to, so the lips stay with the voice that runs under everything.
  let at=0;for(const cut of talk.cuts){if(cut.sceneId==='t-talk-555555')expect(cut.fromMs).toBe(at);at+=cut.toMs-cut.fromMs;}
  const fill=(over:Record<string,unknown>)=>()=>fillTemplate(ad,{setting:'A terrace',wording:adWording,presenter:false,productId:pid,...over});
  expect(fill({wording:{...adWording,hook:''}})).toThrow('Fill in “Opening line”.');expect(fill({wording:{...adWording,benefit1:'x'.repeat(33)}})).toThrow('up to 32 characters');expect(fill({wording:{...adWording,action:'does {setting}'}})).toThrow('braces');
  expect(fill({setting:' . '})).toThrow('Say where the video is set.');expect(fill({setting:'The terrace of Shah Rukh Khan'})).toThrow('may not name or describe a real person');expect(fill({wording:{...adWording,action:'smiles like Taylor Swift'}})).toThrow('may not name or describe a real person');
  expect(()=>fillTemplate(reelTemplate('presenter-talks')!,{setting:'A room',wording:talkWording,presenter:false,productId:pid})).toThrow('needs a presenter');
  // The words Maple draws are held to the same rule as the words a model is sent: they are written into the storyboard.
  expect(fill({wording:{...adWording,closing:'As worn by Taylor Swift'}})).toThrow('“Closing line” may not name or describe a real person');
  // What a person typed is put in as it is, dollar signs and all.
  const odd=fillTemplate(ad,{setting:'A terrace $& with $$ and $\' signs',wording:{...adWording,action:'pays $1 and $& for it'},presenter:false,productId:pid});
  expect(odd.scenes.find(s=>s.id==='t-place-555555')!.visualDirection).toMatch(/^A terrace \$& with \$\$ and \$' signs\. A calm establishing shot/);expect(odd.scenes.find(s=>s.id==='t-use-555555')!.visualDirection).toContain('with the product from the product reference pictures: pays $1 and $& for it.');
 });
});

describe('starting a reel from a template',()=>{
 it('replaces the storyboard and clip plan, copies the product\'s photos into the item, records the recipe, and generates nothing',async()=>{
  const made=await product('Hybrid sunscreen',4),before=(await stored()).revision;
  const result=await apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording});
  expect(result.applied).toMatchObject({template:{id:'product-ad-fast-cuts',name:'Product ad, fast cuts to music'},scenes:9,reused:[],toGenerate:{shots:8,seconds:31},mayGenerate:true});
  // It answers as any write to the reel does, so the page shows the new storyboard without asking again.
  expect(result.reel).toMatchObject({revision:before+2,scenes:expect.any(Array),template:{id:'product-ad-fast-cuts',productId:made.id,productName:'Hybrid sunscreen',setting:'A bright terrace with green plants in late-morning sun',wording:adWording}});expect(result.capabilities).toMatchObject({edit:true,upload:true});
  // At most three photos travel with a clip, so three are copied; they are the item's own files.
  expect(result.applied.productAssetIds).toHaveLength(3);expect(await assets().countDocuments({itemId,_id:{$in:result.applied.productAssetIds.map(one=>new mongoose.mongo.ObjectId(one))}})).toBe(3);
  const reel=(await readReel(req,marketingProject,itemId,channel)).reels![channel]!;
  expect(reel.scenes.map(s=>s.id)).toEqual([sid('reveal',made),sid('detail',made),sid('turn',made),sid('place',made),sid('pickup',made),sid('use',made),sid('person',made),sid('hero',made),sid('end',made)]);expect(reel.clipPlan!.scenes).toHaveLength(9);
  expect(reel.template).toMatchObject({id:'product-ad-fast-cuts',version:1,productId:made.id,productName:'Hybrid sunscreen',setting:'A bright terrace with green plants in late-morning sun',wording:adWording,productAssetIds:result.applied.productAssetIds,sound:'track',appliedBy:owner});expect(reel.template!.cuts).toHaveLength(15);expect(reel.template).not.toHaveProperty('characterId');
  expect((await stored()).revision).toBe(before+2);expect((await stored()).history.at(-1)).toMatchObject({action:'reel_template_apply',channel,actor:owner,reason:'Started from the template “Product ad, fast cuts to music”'});
  expect(fetchMock).not.toHaveBeenCalled();expect(await db().collection('content_reel_clip_runs').countDocuments()).toBe(0);expect(await db().collection('content_ai_calls').countDocuments()).toBe(0);
  // This product has no logo, so the recipe names none.
  expect(reel.template).not.toHaveProperty('logo');
  // The clips screen is told what the template chose, and the edit screen gets the recipe.
  const clips=await reelClipsWire(req,marketingProject,itemId,channel);expect(clips.suggested).toEqual({productAssetIds:result.applied.productAssetIds});
  expect(clips.library).toEqual({templateId:'product-ad-fast-cuts',productId:made.id,productName:'Hybrid sunscreen',shots:[['reveal','product'],['detail','product'],['turn','product'],['place','scenery'],['hero','product']].map(([key,shot])=>({sceneId:sid(key!,made),shot,label:expect.any(String),key:'product-ad-fast-cuts:'+key}))});
  expect((await reelEditWire(req,marketingProject,itemId,channel)).template).toMatchObject({id:'product-ad-fast-cuts',cuts:expect.any(Array)});
 });
 it('copies the product\'s logo into the item for the end card, as a file of the item the edit screen can read',async()=>{
  let made=await product();
  made=(await addProductImage(req,marketingProject,made.id,{revision:made.revision,itemId,assetId:await put(picture(7,160,96)),as:'logo'})).product;
  await apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording});
  const recipe=(await reelEditWire(req,marketingProject,itemId,channel)).template!;
  expect(recipe.logo).toEqual({assetId:expect.stringMatching(/^[a-f0-9]{24}$/),mime:'image/png',size:made.logo!.size});expect(recipe.logo!.assetId).not.toBe(made.logo!.assetId);
  // It is the item's own file, served by the item's ordinary asset route to someone who can read the item.
  expect(await assets().findOne({_id:new mongoose.mongo.ObjectId(recipe.logo!.assetId)})).toMatchObject({itemId,projectId:marketingProject,mime:'image/png'});
  const token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0});
  expect((await request(createApp()).get(`/api/v1/content/projects/${marketingProject}/assets/${recipe.logo!.assetId}`).auth(token,{type:'bearer'})).status).toBe(200);
  // The end card's words are in the recipe; the logo is never part of what a model is asked for.
  expect(recipe.cuts.at(-1)).toMatchObject({kind:'card',text:'Hybrid Sunscreen'});expect(fetchMock).not.toHaveBeenCalled();
 });
 it('leaves a reel that the ordinary estimate accepts as it is: eight clips, the product\'s photos with each, and the wording in what is sent',async()=>{
  const made=await product('Hybrid sunscreen',2),result=await apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording});
  const quote=await reelClipsEstimate(req,marketingProject,itemId,channel,{productAssetIds:result.applied.productAssetIds});
  expect(quote.clips.map(c=>[c.sceneId,c.kind,c.seconds])).toEqual([[sid('reveal',made),'silent',4],[sid('detail',made),'silent',4],[sid('turn',made),'silent',4],[sid('place',made),'silent',3],[sid('pickup',made),'silent',4],[sid('use',made),'silent',4],[sid('person',made),'silent',4],[sid('hero',made),'silent',4]]);
  // The product's two photos travel with every clip but the one of the place alone, which shows no product.
  expect(quote.totals).toMatchObject({requests:8,seconds:31});expect(quote.clips.map(c=>c.requests[0]!.images)).toEqual([2,2,2,0,2,2,2,2]);expect(quote.notices.productLeftOut).toEqual([4]);
  expect((await readReel(req,marketingProject,itemId,channel)).reels![channel]!.template!.shots.filter(shot=>shot.product===false).map(shot=>shot.sceneId)).toEqual([sid('place',made)]);
  // No still is offered for the end card, which Maple draws: eight scenes may have one, and the ninth is marked.
  const stills=await reelStillsWire(req,marketingProject,itemId,channel);
  expect(stills.scenes.map(row=>'drawn'in row)).toEqual([false,false,false,false,false,false,false,false,true]);expect(stills.scenes[8]!.sceneId).toBe(sid('end',made));
  expect((await reelStillsEstimate(req,marketingProject,itemId,channel,{})).stills.map(row=>row.position)).toEqual([1,2,3,4,5,6,7,8]);
  const reel=(await readReel(req,marketingProject,itemId,channel)).reels![channel]!,first=reel.scenes[0]!;
  const prompt=reelClipPrompt(first,clipPlanFor(first,reel.clipPlan),{title:'A sunscreen you will want to wear',look:reel.clipPlan!.look},{seconds:4,images:{character:0,product:2,still:false}});
  expect(prompt).toContain('an empty black void with nothing behind the subject');expect(prompt).toContain('No other maker\'s logo, name or lettering');expect(prompt).not.toContain('Hybrid');
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it('takes an approved character as the presenter and nothing else, and the talking template needs one',async()=>{
  const made=await product(),figure=await character();
  await expect(apply({templateId:'presenter-talks',productId:made.id,wording:talkWording})).rejects.toMatchObject({statusCode:400,message:expect.stringContaining('needs a presenter')});
  // A character that has not been approved is not a presenter.
  await expect(apply({templateId:'presenter-talks',productId:made.id,characterId:figure.draft.id,wording:talkWording})).rejects.toMatchObject({statusCode:expect.any(Number)});
  expect((await readReel(req,marketingProject,itemId,channel)).reels![channel]!.scenes.map(s=>s.id)).toEqual(['scene-1','scene-2']);
  const approved=await figure.approve(),result=await apply({templateId:'presenter-talks',productId:made.id,characterId:approved.id,wording:talkWording});
  expect(result.applied).toMatchObject({scenes:5,toGenerate:{shots:4,seconds:38}});
  const reel=(await readReel(req,marketingProject,itemId,channel)).reels![channel]!;expect(reel.template).toMatchObject({characterId:approved.id,sound:'talking',talkingSceneId:sid('talk',made)});
  expect((await reelClipsWire(req,marketingProject,itemId,channel)).suggested).toEqual({characterId:approved.id,productAssetIds:result.applied.productAssetIds});
  const quote=await reelClipsEstimate(req,marketingProject,itemId,channel,{characterId:approved.id,productAssetIds:result.applied.productAssetIds});
  expect(quote.clips[0]).toMatchObject({sceneId:sid('talk',made),kind:'talking',seconds:25});expect(quote.clips[0]!.requests.map(r=>r.seconds)).toEqual([15,10]);expect(quote.totals).toMatchObject({requests:5,seconds:38});
 });
 it('fills a shot from the product\'s library only with a clip made for exactly that shot, and never copies it twice',async()=>{
  let made=await product();const reelOf=async(id:string)=>(await readReel(req,marketingProject,id,channel)).reels![channel]!;
  // The first video: started from the template, its takes made, and two of them kept for the product.
  await apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording});
  const reveal=await take(sid('reveal',made),4),place=await take(sid('place',made),3),hands=await take(sid('pickup',made),4);
  made=(await addProductClip(req,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:reveal.id})).product;
  made=(await addProductClip(req,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:place.id})).product;
  // The server files each under the template's shot, with the shot's kind and name. A shot the template does not reuse has no shot of its own.
  made=(await addProductClip(req,marketingProject,made.id,{revision:made.revision,itemId,channel,takeId:hands.id,shot:'product',label:'Mine'})).product;
  expect(made.clips.map(c=>[c.shot,c.key,c.label])).toEqual([['product','product-ad-fast-cuts:reveal','A bar of light reveals the product'],['scenery','product-ad-fast-cuts:place','The place, with nobody in it'],['product',undefined,'Mine']]);
  // A take that came from the library is not kept a second time.
  const second=(await items().insertOne(createItem(marketingProject,{title:'The second video',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  const start=(id:string,over:Record<string,unknown>={})=>applyReelTemplate(req,marketingProject,id,channel,{revision:0,templateId:'product-ad-fast-cuts',productId:made.id,setting:'A bright terrace with green plants in late-morning sun',wording:adWording,confirmed:true,...over});
  const result=await start(second);
  // The second video, in the same place: both shots are filled, and six clips are left to pay for.
  expect(result.applied.reused).toEqual(['reveal','place']);expect(result.applied.toGenerate).toEqual({shots:6,seconds:24});
  const rows=await db().collection('content_reel_clips').find({kind:'take',provider:'library'}).sort({_id:1}).toArray();
  expect(rows.map(r=>[r.sceneId,r.totalSeconds,r.runId,r.clipKind,r.checks])).toEqual([[sid('reveal',made),4,'library:'+made.id,'silent',{shape:true,length:true}],[sid('place',made),3,'library:'+made.id,'silent',{shape:true,length:true}]]);
  // Each is a copy that belongs to the item, so a render reads the item's own file and the library is never read by one.
  for(const row of rows)expect(await assets().findOne({_id:new mongoose.mongo.ObjectId(String(row.assetId))})).toMatchObject({itemId:second,mime:'video/mp4'});
  const wire=await reelClipsWire(req,marketingProject,second,channel),filled=wire.scenes.find(s=>s.sceneId===sid('reveal',made))!;
  expect(filled.takes).toHaveLength(1);expect(filled.takes[0]).toMatchObject({outdated:false,seconds:4,provider:'library'});
  await expect(addProductClip(req,marketingProject,made.id,{revision:made.revision,itemId:second,channel,takeId:filled.takes[0]!.id})).rejects.toMatchObject({statusCode:400,message:expect.stringContaining('already kept')});
  const quote=await reelClipsEstimate(req,marketingProject,second,channel,{productAssetIds:result.applied.productAssetIds});
  expect(quote.clips.map(c=>c.sceneId)).toEqual(['detail','turn','pickup','use','person','hero'].map(key=>sid(key,made)));expect(quote.totals).toMatchObject({requests:6,seconds:24});
  // Started again from the same template, the reel keeps the takes it has: nothing is copied a second time.
  const videos=await assets().countDocuments({itemId:second,mime:'video/mp4'});
  const again=await start(second,{revision:(await items().findOne({_id:new mongoose.mongo.ObjectId(second)}))!.revision});
  expect(again.applied.reused).toEqual(['reveal','place']);expect(await assets().countDocuments({itemId:second,mime:'video/mp4'})).toBe(videos);expect(await db().collection('content_reel_clips').countDocuments({kind:'take',provider:'library',itemId:second})).toBe(2);
  // A third video set somewhere else: the clip of the terrace is not that place, so only the product shot is filled.
  const third=(await items().insertOne(createItem(marketingProject,{title:'The third video',format:'reel',channels:[channel]},owner))).insertedId.toHexString();
  const elsewhere=await start(third,{setting:'A sunlit bathroom shelf'});
  expect(elsewhere.applied.reused).toEqual(['reveal']);expect(elsewhere.applied.toGenerate).toEqual({shots:7,seconds:27});
  expect((await reelOf(third)).scenes.find(s=>s.id===sid('place',made))!.visualDirection).toContain('A sunlit bathroom shelf');
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it('gives a reel started again for another product scenes of its own, so the first product\'s takes and choices are not shown as theirs',async()=>{
  const first=await product('Hybrid sunscreen'),other=await product('Night cream');
  await apply({templateId:'product-ad-fast-cuts',productId:first.id,wording:adWording});
  const shot=await take(sid('reveal',first),4);
  await db().collection('content_reel_clips').insertOne({_id:new mongoose.mongo.ObjectId(),kind:'choice',projectId:marketingProject,itemId,channel,sceneId:sid('reveal',first),takeId:shot.id,chosenBy:owner,chosenAt:new Date().toISOString()} as never);
  expect((await reelClipsWire(req,marketingProject,itemId,channel)).scenes[0]).toMatchObject({sceneId:sid('reveal',first),chosenTakeId:shot.id,takes:[{outdated:false}]});
  // The same template, the same words, another product. The black-studio shot is asked for in the same words, so only the
  // scene's own ID keeps the first product's take from standing in for the second's.
  const again=await apply({templateId:'product-ad-fast-cuts',productId:other.id,wording:{...adWording,name:'Night Cream'}});
  expect(again.applied.toGenerate).toEqual({shots:8,seconds:31});
  const view=await reelClipsWire(req,marketingProject,itemId,channel);
  expect(view.scenes.map(s=>s.sceneId)).toEqual(['reveal','detail','turn','place','pickup','use','person','hero','end'].map(key=>sid(key,other)));
  expect(view.scenes.every(s=>s.takes.length===0&&!s.chosenTakeId)).toBe(true);
  expect((await reelEditWire(req,marketingProject,itemId,channel)).takes.filter(t=>t.position!==null)).toEqual([]);
  const quote=await reelClipsEstimate(req,marketingProject,itemId,channel,{productAssetIds:again.applied.productAssetIds});expect(quote.totals).toMatchObject({requests:8,seconds:31});
  // The take is still stored; it is the first product's, and comes back with it.
  expect(await db().collection('content_reel_clips').countDocuments({kind:'take',itemId})).toBe(1);
 });
 it('writes nothing while a backup or restore has writes paused, and takes its copies away again when a later step fails',async()=>{
  const made=await product('Hybrid sunscreen',2),images=()=>assets().countDocuments({itemId,mime:'image/png'}),quota=async()=>(await db().collection<{_id:string;bytes:number;reservations?:Record<string,number>}>('content_control').findOne({_id:'quota'}))!;
  const before={images:await images(),bytes:(await quota()).bytes,revision:(await stored()).revision};
  // A backup is under way: nothing is copied and the reel is as it was.
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'in_progress'}},{upsert:true});
  await expect(apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording})).rejects.toMatchObject({statusCode:503,message:expect.stringMatching(/paused by a backup or restore/)});
  expect(await images()).toBe(before.images);expect((await stored()).revision).toBe(before.revision);
  // Writes are paused outright: the same.
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{lastBackup:'reconciled',pauseUntil:new Date(Date.now()+60000)}});
  await expect(apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording})).rejects.toMatchObject({statusCode:503});
  expect(await images()).toBe(before.images);expect((await quota()).bytes).toBe(before.bytes);
  await db().collection('content_control').updateOne({_id:'gate' as never},{$set:{pauseUntil:new Date(0)}});
  // The storage has room for the first photo's copy and not the second's. The first copy is taken away again: no file is left
  // behind on the quota, and nothing is held.
  const size=(await assets().findOne({itemId:made.id,mime:'image/png'}))!.size;
  vi.stubEnv('CONTENT_QUOTA_BYTES',String(before.bytes+size+8));
  await expect(apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording})).rejects.toMatchObject({statusCode:413});
  expect(await images()).toBe(before.images);expect(await quota()).toMatchObject({bytes:before.bytes});expect((await quota()).reservations??{}).toEqual({});
  expect((await readReel(req,marketingProject,itemId,channel)).reels![channel]!.template).toBeUndefined();
  expect(await db().collection('content_media.files').countDocuments()).toBe(await assets().countDocuments());
  // With room again it goes through, and the gate is left with nobody in it.
  vi.unstubAllEnvs();vi.stubEnv('OPENAI_API_KEY','unit-test');
  const done=await apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording});expect(done.applied.productAssetIds).toHaveLength(2);
  expect((await db().collection<{_id:string;active:string[]}>('content_control').findOne({_id:'gate'}))!.active).toEqual([]);
 });
 it('needs a confirmation, the revision the person saw, a product with a photo, and a template there is',async()=>{
  const made=await product(),bare=(await createProduct(req,marketingProject,{name:'No photos yet'})).product,revision=(await stored()).revision;
  const base={revision,templateId:'product-ad-fast-cuts',productId:made.id,setting:'A terrace',wording:adWording};
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,base)).rejects.toMatchObject({statusCode:400,message:expect.stringContaining('Confirm')});
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,{...base,confirmed:'yes'})).rejects.toMatchObject({statusCode:400});
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,{...base,confirmed:true,revision:revision-1})).rejects.toMatchObject({statusCode:409});
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,{...base,confirmed:true,templateId:'made-up'})).rejects.toMatchObject({statusCode:400});
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,{...base,confirmed:true,productId:bare.id})).rejects.toMatchObject({statusCode:409,message:expect.stringContaining('at least one photo')});
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,{...base,confirmed:true,productId:'d'.repeat(24)})).rejects.toMatchObject({statusCode:404});
  await expect(applyReelTemplate(req,marketingProject,itemId,channel,{...base,confirmed:true,look:'mine'})).rejects.toThrow();
  // None of the refusals changed the reel or copied a file into the item.
  expect((await stored()).revision).toBe(revision);expect(await assets().countDocuments({itemId,mime:'image/png'})).toBe(1);
 });
 it('needs the right to change the item and to add files to it, and never a generation right',async()=>{
  const made=await product(),role=await AccessRole.create({name:'Reader',grants:grant(['content.read','content.download'])});
  await AdminUser.updateOne({_id:maker},{$set:{accessRoles:[{roleId:String(role._id),projectIds:[marketingProject]}]}});
  await expect(apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording},member)).rejects.toMatchObject({statusCode:403});
  await AccessRole.updateOne({_id:role._id},{$set:{grants:grant(['content.read','content.update','content.download'])}});
  await expect(apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording},member)).rejects.toMatchObject({statusCode:403});
  expect((await stored()).revision).toBe(1);
  await AccessRole.updateOne({_id:role._id},{$set:{grants:grant(['content.read','content.update','content.upload','content.download'])}});
  const result=await apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording},member);
  expect(result.applied.mayGenerate).toBe(false);expect((await readReel(req,marketingProject,itemId,channel)).reels![channel]!.template).toMatchObject({appliedBy:maker});
 });
 it('is not offered where generating video is not switched on, because a template exists to plan clips',async()=>{
  const made=await product();
  vi.stubEnv('CONTENT_VIDEO_CLIPS_ENABLED','');
  expect(await listReelTemplates(req,marketingProject)).toEqual({enabled:false,templates:[]});
  await expect(apply({templateId:'product-ad-fast-cuts',productId:made.id,wording:adWording})).rejects.toMatchObject({statusCode:409,message:expect.stringMatching(/not switched on for this workspace yet/)});
  expect((await stored()).revision).toBe(1);expect(await assets().countDocuments({itemId,mime:'image/png'})).toBe(1);
  // The library itself sends nothing anywhere and stays readable.
  expect((await listProducts(req,marketingProject)).products).toHaveLength(1);
  vi.stubEnv('CONTENT_VIDEO_CLIPS_ENABLED','true');expect((await listReelTemplates(req,marketingProject)).enabled).toBe(true);
 });
 it('is reached over its route, with the templates listed beside it',async()=>{
  const made=await product(),token=signAccessToken({sub:owner,email:'owner@test.com',role:'owner',ver:0});
  const list=await request(createApp()).get(`/api/v1/content/projects/${marketingProject}/reel-templates`).auth(token,{type:'bearer'});
  expect(list.status).toBe(200);expect(list.headers['cache-control']).toBe('private, no-store');expect(list.body.templates.map((t:{id:string})=>t.id)).toEqual(['product-ad-fast-cuts','presenter-talks']);
  const url=`/api/v1/content/projects/${marketingProject}/items/${itemId}/reel/${channel}/template`,body={revision:(await stored()).revision,templateId:'product-ad-fast-cuts',productId:made.id,setting:'A terrace',wording:adWording,confirmed:true};
  expect((await request(createApp()).post(url).send(body)).status).toBe(401);
  const done=await request(createApp()).post(url).auth(token,{type:'bearer'}).send(body);expect(done.status).toBe(200);expect(done.body).toMatchObject({reel:{storyboardRevision:expect.any(Number)},applied:{scenes:9,toGenerate:{shots:8,seconds:31}}});
 });
});
