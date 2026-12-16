import {beforeEach,describe,it,expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Project} from '../modules/business/business.model.js';
import {migrateAccess} from '../modules/access/migrate.js';
import {signAccessToken} from '../middleware/auth.js';
import {db} from '../modules/content/storage.js';
import {marketingProject} from '../modules/content/automation.js';
import {projectBrand,brandSlides} from '../modules/content/project-brand.js';
import {carouselDeckPdf} from '../modules/content/carousel-deck-pdf.js';
import {slideSchema,type Slide} from '../modules/content/studio.js';
import {layoutIds,composeSlide,slideBrand,slideFooter} from '../../../shared/carousel-layout.mjs';
const app=createApp(),owner='100000000000000000000001',auth='Bearer '+signAccessToken({sub:owner,email:'o@test.com',role:'owner',ver:0});
const slide=(id:string,more:object={})=>({id,type:'image',heading:'A clear point',body:'Supporting copy.',visualPrompt:'',background:'#faf8f9',textColor:'#202024',locked:false,sourceIds:[],...more});
const call=(method:'get'|'put'|'post',url:string)=>request(app)[method]('/api/v1/content'+url).set('Authorization',auth);
let client:string;
const deckOf=async(projectId:string)=>{const made=await call('post','/projects/'+projectId+'/items').send({title:'Deck',format:'carousel',channels:['instagram']});expect(made.status,JSON.stringify(made.body)).toBe(201);return '/projects/'+projectId+'/items/'+made.body.item.id+'/studio';};
beforeEach(async()=>{
 for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});
 await AdminUser.create({_id:owner,name:'Owner',email:'o@test.com',passwordHash:'unused',role:'owner'});
 await Project.create({_id:marketingProject,title:'Maple Studios Marketing',kind:'internal',status:'active'});
 client=(await Project.create({title:'Juniper & Co',kind:'internal',status:'active'})).id;await migrateAccess({apply:true});
});
const brandSettings=(brand:object)=>db().collection('content_studio_settings').insertOne({_id:'creative:'+client as never,projectId:client,profile:{brand}});
describe('whose name a project\'s slides carry',()=>{
 it('is the brand in creative settings, then the project title, and nothing for Maple\'s own project',async()=>{
  expect(await projectBrand(marketingProject)).toBeNull();expect(await projectBrand(client)).toEqual({name:'Juniper & Co',footer:'Juniper & Co'});
  await brandSettings({name:'Juniper',website:'https://www.juniper.example/shop'});expect(await projectBrand(client)).toEqual({name:'Juniper',footer:'juniper.example'});
  // A name in a script the deck file cannot draw never stops the file; emoji are left out of the name itself.
  await Project.updateOne({_id:client},{$set:{title:'Café 🍜 餐厅'}});await db().collection('content_studio_settings').deleteMany({});expect((await projectBrand(client))!.name).toBe('Café 餐厅');
  const file=await carouselDeckPdf({title:'Deck',slides:[slide('a',{brand:'Café 餐厅',footer:'cafe.example',layout:'editorial'}),slide('b',{brand:'餐厅',footer:'cafe.example',layout:'headline'})].map(s=>slideSchema.parse(s)),images:new Map()});expect(file.pages).toBe(2);
  expect(await projectBrand(new mongoose.mongo.ObjectId().toHexString())).toEqual({name:'',footer:''});
 });
 it('names the brand on a new deck however it was sent, and tells the editor whose deck it is',async()=>{
  const base=await deckOf(client);expect((await call('get',base)).body.brand).toEqual({name:'Juniper & Co',footer:'Juniper & Co'});
  const saved=await call('put',base).send({revision:0,slides:[slide('a'),slide('b',{footer:'maplestudios.ai'}),slide('c',{footer:'Summer sale'}),slide('d',{footer:''})]});expect(saved.status,JSON.stringify(saved.body)).toBe(200);
  expect(saved.body.deck.slides.map((s:Slide)=>[s.brand,s.footer])).toEqual([['Juniper & Co','Juniper & Co'],['Juniper & Co','Juniper & Co'],['Juniper & Co','Summer sale'],['Juniper & Co','']]);
  // An editor or design tool that does not know the field cannot drop it.
  const again=await call('put',base).send({revision:saved.body.deck.revision,slides:saved.body.deck.slides.map(({brand:_b,...s}:Slide)=>{void _b;return s;})});
  expect(again.body.deck.slides.every((s:Slide)=>s.brand==='Juniper & Co')).toBe(true);
  // Nor can it write another: what the sender says the brand is does not count.
  const forged=await call('put',base).send({revision:again.body.deck.revision,slides:[...again.body.deck.slides.map((s:Slide)=>({...s,brand:'Maple Studios'})),slide('e',{brand:'Maple Studios'})]});
  expect(forged.body.deck.slides.every((s:Slide)=>s.brand==='Juniper & Co')).toBe(true);
  expect(JSON.stringify((await call('get',base+'/export')).body)).not.toMatch(/maple/i);
 });
 it('leaves Maple\'s own decks, and every deck saved before, as they were',async()=>{
  const base=await deckOf(marketingProject),own=await call('put',base).send({revision:0,slides:[slide('a'),slide('b')]});
  expect(own.body).not.toHaveProperty('brand');expect(own.body.deck.slides.some((s:Slide)=>'brand' in s||'footer' in s)).toBe(false);
  expect(brandSlides([{id:'old'},{id:'new'}],[{id:'old'}],{name:'J',footer:'j.example'})).toEqual([{id:'old'},{id:'new',brand:'J',footer:'j.example'}]);
  expect(brandSlides([{id:'a',brand:'Someone'}],[],null)).toEqual([{id:'a'}]);
  // An earlier version brought back over a branded deck takes the name and the footer together.
  expect(brandSlides([{id:'a',footer:'maplestudios.ai'}],[{id:'a'},{id:'a',brand:'J',footer:'j.example'}],{name:'J',footer:'j.example'})).toEqual([{id:'a',brand:'J',footer:'j.example'}]);
  // A footer someone typed on a slide that already had the name is theirs, whatever it says.
  expect(brandSlides([{id:'a',brand:'J',footer:'maplestudios.ai'}],[{id:'a',brand:'J',footer:'j.example'}],{name:'J',footer:'j.example'})).toEqual([{id:'a',brand:'J',footer:'maplestudios.ai'}]);
  expect(()=>slideSchema.parse(slide('a',{brand:'Two\nlines'}))).toThrow();
 });
 it('offers a project the built-in styles with its own footer, and the settings screen the styles themselves',async()=>{
  const footers=async(query:string)=>new Set((await call('get','/studio/styles'+query)).body.styles.map((s:{tokens:{footer:string}})=>s.tokens.footer));
  expect(await footers('?projectId='+client)).toEqual(new Set(['Juniper & Co']));
  expect(await footers('')).toEqual(new Set(['Maple Studios','maplestudios.ai']));expect(await footers('?projectId='+marketingProject)).toEqual(new Set(['Maple Studios','maplestudios.ai']));
 });
 it('draws no Maple name or mark on a brand\'s slides in any layout, finish or file',async()=>{
  const measure={wrap:(text:string)=>[text],width:(text:string,size:number)=>text.length*size*0.5};
  for(const brand of ['Juniper',''])for(const surface of [undefined,'soft','rich'])for(const layout of layoutIds)for(const index of [0,1]){
   const value=slide('a',{brand,layout,surface,body:'One\n\nTwo'}) as never,ops=composeSlide(value,index,2,false,measure as never)?.ops??[];
   expect(JSON.stringify(ops),`${layout} ${surface}`).not.toMatch(/maple/i);expect(ops.some(op=>op.op==='logo')).toBe(false);
  }
  expect(slideBrand({brand:' Juniper '})).toEqual({name:'Juniper',mark:false});expect(slideBrand({})).toEqual({name:'MAPLE STUDIOS',mark:true});expect(slideFooter({brand:'Juniper'})).toBe('Juniper');expect(slideFooter({})).toBe('Maple Studios');
  const slides=[...layoutIds].slice(0,6).map((layout,i)=>slideSchema.parse(slide('s'+i,{layout,brand:'Juniper'}))),file=await carouselDeckPdf({title:'Deck',slides,images:new Map()});
  expect(JSON.stringify(file.texts)).not.toMatch(/maple/i);expect(JSON.stringify(file.texts)).toContain('Juniper');
  const raw=file.bytes.toString('latin1');expect(raw).not.toContain('/Subtype /Image');expect(raw).not.toMatch(/maple/i);
  expect((await carouselDeckPdf({title:'Deck',slides:slides.map(({brand:_b,...s})=>{void _b;return s;}),images:new Map()})).bytes.toString('latin1')).toContain('/Subtype /Image');
 });
});

it('uses the onboarded internal brand only after planning setup and preserves it on saved slides', async () => {
 const collection = db().collection<{_id:string;profile:{brand:{name:string};planning?:{themes:string[]}}}>('content_studio_settings');
 const _id='creative:'+marketingProject;
 await collection.insertOne({_id,profile:{brand:{name:'Roastery'}}});
 expect(await projectBrand(marketingProject)).toBeNull();
 await collection.updateOne({_id},{$set:{'profile.planning':{themes:['Brewing']}}});
 const brand=await projectBrand(marketingProject);
 expect(brand).toEqual({name:'Roastery',footer:'Roastery'});
 const saved=brandSlides([{id:'new'},{id:'original'}],[{id:'original'}],brand);
 expect(saved).toEqual([{id:'new',brand:'Roastery',footer:'Roastery'},{id:'original'}]);
 expect(brandSlides([{id:'new',brand:'Changed'}],saved,null)[0]?.brand).toBe('Roastery');
});
