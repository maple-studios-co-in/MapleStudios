// Maple's real export route -> the Figma plugin's own code -> Maple's real import route.
// The plugin runs against integrations/maple-content-figma/figma-mock.mjs, a stand-in for the
// Plugin API, so this proves the two sides agree on the contract. It does not run Figma.
import {beforeEach,describe,it,expect} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {createApp} from '../app.js';
import {AdminUser} from '../modules/auth/admin.model.js';
import {Employee} from '../modules/team/team.model.js';
import {Project} from '../modules/business/business.model.js';
import {migrateAccess} from '../modules/access/migrate.js';
import {signAccessToken} from '../middleware/auth.js';
import {runtime} from '../../../integrations/maple-content-figma/figma-mock.mjs';
const app=createApp(),owner='100000000000000000000001',member='100000000000000000000002';
const auth=()=>'Bearer '+signAccessToken({sub:owner,email:owner+'@test.com',role:'owner',ver:0});
const layouts=['cover','split','editorial','quote','steps','closing'] as const;
type Slide={id:string;heading:string;body:string;background:string;textColor:string;accent?:string;footer?:string;layout?:string;font?:string;locked:boolean;sourceIds:string[];visualPrompt:string};
const generated=(count=6):Slide[]=>Array.from({length:count},(_,i)=>({id:`auto-${i+1}`,type:'image',heading:`Point ${i+1}`,body:'Supporting copy for this slide.',visualPrompt:'An editorial illustration',sourceIds:i===1?['source-1']:[],background:'#FBF0F3',textColor:'#48232E',accent:'#B75B77',font:'sans',footer:'Maple Studios',locked:false,layout:layouts[i%layouts.length]!}));
let base:string,itemId:string;
beforeEach(async()=>{
 for(const collection of await mongoose.connection.db!.collections())await collection.deleteMany({});
 for(const id of [owner,member])await AdminUser.create({_id:id,name:id,email:id+'@test.com',passwordHash:'unused',role:id===owner?'owner':'member'});
 await Employee.create({name:member,email:member+'@test.com',status:'active',contractStart:'2026-12-01'});
 const project=await Project.create({title:'Figma round trip',kind:'internal',status:'draft',memberships:[{userId:member,role:'contributor'}]});await migrateAccess({apply:true});
 const created=await request(app).post('/api/v1/content/projects/'+project.id+'/items').set('Authorization',auth()).send({title:'Carousel round trip',format:'carousel',ownerId:member,channels:['instagram']});
 expect(created.status,JSON.stringify(created.body)).toBe(201);itemId=created.body.item.id;base='/api/v1/content/projects/'+project.id+'/items/'+itemId+'/studio';
});
async function exported(slides:Slide[]){
 const saved=await request(app).put(base).set('Authorization',auth()).send({revision:0,slides});expect(saved.status,JSON.stringify(saved.body)).toBe(200);
 const deck=await request(app).get(base+'/export').set('Authorization',auth());expect(deck.status).toBe(200);
 const figma=runtime(),imported=await figma.send({type:'import',json:JSON.stringify(deck.body)});
 expect(imported,JSON.stringify(imported)).toMatchObject({type:'status'});
 return {figma,deck:deck.body,frames:figma.figma.currentPage.selection as {x:number}[]};
}
const returned=async(figma:ReturnType<typeof runtime>)=>figma.send({type:'export',fileKey:'https://www.figma.com/design/UMZ5fy6LKp9JGOxBJs5yQA/Synthetic'});
const post=(manifest:unknown)=>request(app).post(base+'/figma').set('Authorization',auth()).send(manifest as object);
describe('Figma plugin round trip against the Maple deck routes',()=>{
 it('accepts every exported layout, and an untouched return changes nothing but the lock',async()=>{
  const slides=generated(),{figma,deck}=await exported(slides);
  expect(deck.revision).toBe(1);expect(deck.slides[0]).not.toHaveProperty('sourceIds');
  const result=await returned(figma);expect(result.type,JSON.stringify(result)).toBe('manifest');expect(result.notes).toEqual([]);
  expect(result.manifest).toMatchObject({schemaVersion:1,deckId:itemId,revision:1,fileKey:'UMZ5fy6LKp9JGOxBJs5yQA'});
  const saved=await post(result.manifest);expect(saved.status,JSON.stringify(saved.body)).toBe(200);
  expect(saved.body.deck.revision).toBe(2);
  // The first save named this project's brand on its slides, in place of Maple's footer; the return keeps that.
  expect(saved.body.deck.slides).toEqual(slides.map(slide=>({...slide,brand:'Figma round trip',footer:'Figma round trip',locked:true})));
  expect(saved.body.deck.figma).toMatchObject({fileKey:'UMZ5fy6LKp9JGOxBJs5yQA'});
  expect(saved.body.deck.figma.nodes.map((n:{slideId:string})=>n.slideId)).toEqual(slides.map(s=>s.id));
 });
 it('returns copy, restyled colours, footer and frame order, and keeps what Figma cannot change',async()=>{
  const slides=generated(),{figma,frames}=await exported(slides);
  figma.role(frames[0],'heading')[0].characters='Rewritten in Figma';
  figma.role(frames[2],'body')[0].characters='A tighter supporting line.';
  figma.role(frames[5],'footer')[0].characters='maplestudios.ai';
  // One style edit restyles the whole deck.
  for(const [name,color] of [['Carousel/Background',{r:0,g:0,b:0}],['Carousel/Text',{r:1,g:1,b:1}],['Carousel/Accent',{r:1,g:0,b:0}]] as const)[...figma.styles.values()].find((style:{name:string})=>style.name===name).paints=[{type:'SOLID',color}];
  [frames[1]!.x,frames[2]!.x]=[frames[2]!.x,frames[1]!.x];
  const result=await returned(figma);expect(result.type,JSON.stringify(result)).toBe('manifest');
  const saved=await post(result.manifest);expect(saved.status,JSON.stringify(saved.body)).toBe(200);
  const deck=saved.body.deck.slides as Slide[];
  expect(deck.map(s=>s.id)).toEqual(['auto-1','auto-3','auto-2','auto-4','auto-5','auto-6']);
  expect(deck[0]!.heading).toBe('Rewritten in Figma');expect(deck[1]!.body).toBe('A tighter supporting line.');expect(deck[5]!.footer).toBe('maplestudios.ai');
  for(const slide of deck)expect(slide).toMatchObject({background:'#000000',textColor:'#ffffff',accent:'#ff0000',font:'sans',locked:true,visualPrompt:'An editorial illustration'});
  expect(deck.map(s=>s.layout)).toEqual(['cover','editorial','split','quote','steps','closing']);
  expect(deck[2]!.sourceIds).toEqual(['source-1']);
 });
 it('carries the full-bleed and newer typographic layouts through both real routes, with spec line and button edits',async()=>{
  const style={type:'image',visualPrompt:'',sourceIds:[],locked:false,background:'#F7F4EF',textColor:'#1B1B1F',accent:'#C2410C',font:'sans',footer:'maplestudios.ai',panelShape:'curve',accentStyle:'both'};
  const slides=[
   {...style,id:'n1',layout:'panel-left',heading:'Aurora desk lamp',body:'Warm light that follows your day.',spec:'Synthetic spec',button:'See the range'},
   {...style,id:'n2',layout:'panel-bottom',heading:'Built for small teams',body:'Automate the hand-offs.',button:'Book a walkthrough',headingCase:'upper'},
   {...style,id:'n3',layout:'band-top',heading:'Meet the field kit',body:'Everything a site visit needs.',spec:'Synthetic spec'},
   {...style,id:'n4',layout:'list',heading:'Three checks first',body:'Write the steps down\nRemove what nobody needs\nGive it one owner'},
   {...style,id:'n5',layout:'stat',heading:'One',body:'idea per slide.'},
   {...style,id:'n6',layout:'compare',heading:'Before and after',body:'Before\nThree people chase one update\n\nAfter\nOne person owns the hand-off'},
   {...style,id:'n7',layout:'testimonial',heading:'We got our Fridays back.',body:'Synthetic example'},
  ] as unknown as Slide[];
  const {figma,deck,frames}=await exported(slides);
  expect(deck.slides[0]).toMatchObject({layout:'panel-left',spec:'Synthetic spec',button:'See the range',panelShape:'curve',accentStyle:'both'});
  // Untouched, everything returns as it was sent, and only the lock changes.
  const untouched=await returned(figma);expect(untouched.type,JSON.stringify(untouched)).toBe('manifest');expect(untouched.notes).toEqual([]);
  figma.role(frames[0],'spec')[0].characters='Now with a dimmer';figma.role(frames[1],'button')[0].parent.remove();figma.role(frames[2],'spec')[0].characters='';
  figma.role(frames[5],'body-right')[0].characters='One owner\nOne place for decisions';
  const edited=await returned(figma);expect(edited.type,JSON.stringify(edited)).toBe('manifest');
  const saved=await post(edited.manifest);expect(saved.status,JSON.stringify(saved.body)).toBe(200);
  const result=saved.body.deck.slides as (Slide&{spec?:string;button?:string})[];
  expect(result.map(s=>s.layout)).toEqual(slides.map(s=>s.layout));
  expect(result[0]).toMatchObject({spec:'Now with a dimmer',button:'See the range',panelShape:'curve',accentStyle:'both',locked:true});
  // A deleted button and an emptied spec line are removed from the slide.
  expect(result[1]).not.toHaveProperty('button');expect(result[1]).toMatchObject({headingCase:'upper'});expect(result[2]).not.toHaveProperty('spec');
  expect(result[3]!.body).toBe(slides[3]!.body);expect(result[5]!.body).toBe('Before\nThree people chase one update\n\nAfter\nOne owner\nOne place for decisions');
  // Maple refuses a return that puts a line break in a single-line field.
  const bad=await request(app).put(base).set('Authorization',auth()).send({revision:2,slides:result.map((s,i)=>i?s:{...s,spec:'two\nlines'})});expect(bad.status).toBe(400);
 });
 it('rejects a return once the Maple draft has moved on, and a manifest that omits a slide',async()=>{
  const slides=generated(3),{figma,frames}=await exported(slides);
  const result=await returned(figma);
  // The plugin refuses a partial selection before the designer leaves Figma.
  figma.figma.currentPage.selection=frames.slice(0,2);
  expect((await returned(figma)).text).toMatch(/has 3 slides and 2 are selected/);
  // Maple refuses it as well if the manifest is trimmed by hand.
  expect((await post({...result.manifest,frames:result.manifest.frames.slice(0,2)})).status).toBe(400);
  const edited=await request(app).put(base).set('Authorization',auth()).send({revision:1,slides:slides.map(slide=>({...slide,heading:'Edited in Maple'}))});expect(edited.status).toBe(200);
  const stale=await post(result.manifest);expect(stale.status).toBe(409);expect(JSON.stringify(stale.body)).toMatch(/older or different deck/);
  const current=await request(app).get(base).set('Authorization',auth());expect(current.body.deck.slides[0].heading).toBe('Edited in Maple');
 });
 it('accepts the longest copy Maple allows, in a non-Latin script, within the request size limit',async()=>{
  const {figma,frames}=await exported(generated(10).map(slide=>({...slide,visualPrompt:'界'.repeat(3000)})));
  for(const frame of frames){figma.role(frame,'heading')[0].characters='界'.repeat(160);figma.role(frame,'body')[0].characters='界'.repeat(800);figma.role(frame,'footer')[0].characters='界'.repeat(60);}
  const result=await returned(figma);expect(result.type,JSON.stringify(result).slice(0,300)).toBe('manifest');
  // CarouselStudio refuses a returned file above 100 KB before uploading it.
  expect(Buffer.byteLength(JSON.stringify(result.manifest,null,2))).toBeLessThanOrEqual(100*1024);
  const saved=await post(result.manifest);expect(saved.status,JSON.stringify(saved.body).slice(0,300)).toBe(200);
  expect(saved.body.deck.slides[9].body).toHaveLength(800);
 });
});
