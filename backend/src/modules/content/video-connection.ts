import {z} from 'zod';
import {AppError} from '../../lib/AppError.js';
import {encrypt,decrypt} from '../../lib/crypto.js';
import {AdminUser} from '../auth/admin.model.js';
import type {PolicyRequest} from '../access/policy.js';
import {db,withWrite} from './storage.js';
import {videoProvider,videoProviders,videoClipsEnabled,videoClipsOff,type VideoProvider} from './video-provider.js';
/**
 * A person's own video connection: one API key of their own, for one video provider.
 *
 * The key is stored encrypted beside the other personal connections, under the person it belongs to. Only that person can
 * add, replace, test or remove it; no route lets an owner or anyone else read, use or change another person's key, and
 * there is no company key for video. No part of the key is ever sent back after it is saved.
 *
 * Holding a key grants nothing in Maple. Generating a clip still needs the generation checks, and a clip is only ever
 * sent with the key of the person who confirmed the run.
 */
type Row={_id:string;kind:'video-connection';actor:string;provider:string;keyEnc:string;addedAt:string;testedAt:string;test:{ok:boolean;modelListed?:boolean;message?:string}};
const rows=()=>db().collection<Row>('content_studio_settings');
const rowKey=(person:string)=>'video-user:'+person;
/**
 * The stored value carries the person it belongs to inside the encryption, so a value copied from one person's row into
 * another's by someone who can write to the database does not open as that other person's key.
 */
const seal=(person:string,key:string)=>encrypt(JSON.stringify({person,key}));
function open(person:string,stored:string):string|null{
 try{const value=JSON.parse(decrypt(stored)) as {person?:unknown;key?:unknown};return value.person===person&&typeof value.key==='string'&&value.key?value.key:null;}
 catch{return null;}
}
/** A current individual account. The same rule as the personal Figma connection: no content or generation grant is needed to hold a key. */
async function actor(req:PolicyRequest){
 const a=req.admin;
 if(!a||a.legacy||!/^[a-f0-9]{24}$/i.test(a.id))throw AppError.forbidden('Sign in with your individual account.');
 const current=await AdminUser.findById(a.id);
 if(!current||current.active===false||current.setupPending||(a.tokenVersion!==undefined&&a.tokenVersion!==current.tokenVersion))throw AppError.forbidden('Your session is no longer active.');
 return a.id;
}
const providersWire=()=>Object.values(videoProviders).map(p=>({id:p.id,name:p.name,model:p.model,account:p.account,rate:{perSecondUsd:p.rates.perSecondUsd,readOn:p.rates.readOn,source:p.rates.source}}));
const testNote=(provider:VideoProvider,test:Row['test'])=>!test.ok?test.message??'Google did not accept this key when it was last tested.'
 :test.modelListed===false?`Google accepted this key, and ${provider.model} is not listed for it. The model needs a project on the paid tier.`
 :`Google accepted this key and lists ${provider.model} for it. The test is free and cannot show whether the project is on the paid tier or has credit; the first clip shows that.`;
const wire=(row:Row|null)=>{
 const provider=row?videoProvider(row.provider):undefined;
 return {enabled:videoClipsEnabled(),providers:providersWire(),connection:row&&provider?{provider:row.provider,providerName:provider.name,account:provider.account,addedAt:row.addedAt,testedAt:row.testedAt,test:{ok:row.test.ok,...(row.test.modelListed!==undefined?{modelListed:row.test.modelListed}:{}),note:testNote(provider,row.test)}}:null};
};
export async function videoConnectionStatus(req:PolicyRequest){const who=await actor(req);return wire(await rows().findOne({_id:rowKey(who),kind:'video-connection'}));}
const saveInput=z.object({provider:z.string().refine(v=>!!videoProvider(v),'Choose a video provider Maple supports.'),
 // No whitespace or control characters; long enough to be a key and short enough to store.
 apiKey:z.string().trim().min(20,'Paste the whole API key.').max(300).regex(/^[\x21-\x7E]+$/,'An API key has no spaces or line breaks.')}).strict();
/**
 * Adds or replaces this person's key. The key is tested first with a call that costs nothing; one the provider refuses, or
 * that cannot be tested because the provider is unreachable, is not saved.
 */
export async function saveVideoConnection(req:PolicyRequest,value:unknown){
 const who=await actor(req),input=saveInput.parse(value),provider=videoProvider(input.provider)!;
 // Switched off, no key is taken and none is sent anywhere to be tested. A key saved earlier can still be removed.
 if(!videoClipsEnabled())throw AppError.conflict(videoClipsOff);
 const tested=await provider.validate(input.apiKey);
 if(!tested.ok)throw tested.reason==='refused'?AppError.badRequest(tested.message+' The key was not saved.'):AppError.unavailable(tested.message+' The key was not saved.');
 return withWrite(async()=>{
  await actor(req);
  const now=new Date().toISOString(),row:Row={_id:rowKey(who),kind:'video-connection',actor:who,provider:provider.id,keyEnc:seal(who,input.apiKey),addedAt:now,testedAt:now,test:{ok:true,modelListed:tested.modelListed}};
  await rows().replaceOne({_id:row._id},row,{upsert:true});
  return wire(row);
 });
}
/** Tests the saved key again with the same free call. A refusal is recorded and the key is kept, for its owner to replace or remove. */
export async function testVideoConnection(req:PolicyRequest){
 const who=await actor(req),row=await rows().findOne({_id:rowKey(who),kind:'video-connection'}),provider=row?videoProvider(row.provider):undefined;
 if(!videoClipsEnabled())throw AppError.conflict(videoClipsOff);
 if(!row||!provider)throw AppError.conflict('Add your video connection first.');
 const stored=open(who,row.keyEnc);
 if(!stored)throw AppError.conflict('Your saved key cannot be read. Add your API key again.');
 const tested=await provider.validate(stored);
 if(!tested.ok&&tested.reason==='unreachable')throw AppError.unavailable(tested.message);
 return withWrite(async()=>{
  await actor(req);
  const test:Row['test']=tested.ok?{ok:true,modelListed:tested.modelListed}:{ok:false,message:tested.message},testedAt=new Date().toISOString();
  // Matched on the stored key, so a test that began before the key was replaced does not describe the new one.
  const saved=await rows().findOneAndUpdate({_id:row._id,keyEnc:row.keyEnc},{$set:{test,testedAt}},{returnDocument:'after'});
  if(!saved)throw AppError.conflict('Your video connection changed. Reload.');
  return wire(saved);
 });
}
export async function removeVideoConnection(req:PolicyRequest){
 const who=await actor(req);
 return withWrite(async()=>{await rows().deleteOne({_id:rowKey(who),kind:'video-connection'});return {...wire(null),removed:true};});
}
/** Whether this person holds a key, and for which provider. Nothing of the key. */
export async function videoConnectionOf(person:string){
 const row=await rows().findOne({_id:rowKey(person),kind:'video-connection'},{projection:{provider:1,test:1,addedAt:1}});
 return row&&videoProvider(row.provider)?{provider:row.provider,tested:row.test.ok,addedAt:row.addedAt}:null;
}
/**
 * The key of one person, for a request that person confirmed. Used by the clip runner only, with the run's own person:
 * there is no other way to a key, and none that takes a different person's.
 */
export async function videoKeyOf(person:string,providerId:string):Promise<string|null>{
 if(!/^[a-f0-9]{24}$/i.test(person))return null;
 const row=await rows().findOne({_id:rowKey(person),kind:'video-connection',provider:providerId});
 return row?open(person,row.keyEnc):null;
}
/**
 * Removes the key of a person who can no longer use it. Called when an account is deactivated, and again by a sweep, so a
 * key that can never be used does not stay stored or travel in backups.
 */
export async function forgetVideoConnection(person:string){
 if(!/^[a-f0-9]{24}$/i.test(person))return;
 await withWrite(async()=>{await rows().deleteOne({_id:rowKey(person),kind:'video-connection'});});
}
/** Removes the keys of people whose accounts are no longer active. A backstop for a removal that could not be made at the time. */
export async function sweepVideoConnections(){
 const held=await rows().find({kind:'video-connection'},{projection:{actor:1}}).limit(500).toArray();if(!held.length)return 0;
 const active=new Set((await AdminUser.find({_id:{$in:held.map(row=>row.actor)},active:{$ne:false}},{_id:1}).lean()).map(account=>String(account._id)));
 const gone=held.filter(row=>!active.has(row.actor));
 for(const row of gone)await forgetVideoConnection(row.actor);
 return gone.length;
}
