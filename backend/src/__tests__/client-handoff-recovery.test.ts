import {afterEach,it,expect} from 'vitest';
import mongoose from 'mongoose';
import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backup,verify} from '../../../operations/content/media.mjs';
import {publishBackup,decryptFile} from '../../../operations/content/local-backup.mjs';
const source=()=>mongoose.connection.getClient().db('client_handoff_source');
const restored=()=>mongoose.connection.getClient().db('client_handoff_restore');
afterEach(async()=>{await source().dropDatabase();await restored().dropDatabase();});
it('authenticates immutable client handoffs and their parent/source links through encrypted recovery',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'handoff-recovery-'));
 try{
  const leadId=new mongoose.Types.ObjectId(),clientId=new mongoose.Types.ObjectId(),enquiryId=new mongoose.Types.ObjectId();
  const h={clientId:String(clientId),requestKey:'saved-key',contactName:'Buyer',email:'buyer@example.test',phone:'',source:'Website enquiry',sourceUrl:'https://example.test/brief',enquiryIds:[String(enquiryId)],acceptedScope:'Agreed scope',proposalReference:'Reviewed proposal',approvalReference:'Evidence',commercialTerms:'',requestedAt:new Date(),requestedBy:'owner@example.test',completedAt:new Date()};
  const lead={_id:leadId,deliveryContextRetained:true,handoff:h};
  const row={_id:String(leadId),leadId:String(leadId),clientId:h.clientId,requestKey:h.requestKey,contact:{name:h.contactName,email:h.email,phone:h.phone},source:h.source,sourceUrl:h.sourceUrl,enquiryIds:h.enquiryIds,acceptedScope:h.acceptedScope,proposalReference:h.proposalReference,approvalReference:h.approvalReference,commercialTerms:'',recordedAt:h.requestedAt,recordedBy:h.requestedBy};
  await source().collection('leads').insertOne(lead);await source().collection('businessclients').insertOne({_id:clientId});await source().collection('inquiries').insertOne({_id:enquiryId,leadId:String(leadId),message:'Original'});await source().collection('client_sales_handoffs').insertOne(row as never);
  const key=randomBytes(32),receipt=await publishBackup(join(directory,'client'),key,(path:string)=>backup(source(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>{
   const records:Record<string,unknown[]>={};for(const collection of await source().listCollections().toArray())records[collection.name]=await source().collection(collection.name).find().toArray();await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),mongoose.mongo.BSON.EJSON.stringify(records));
  }}));
  await decryptFile(receipt.archive,join(directory,'archive'),key);await decryptFile(receipt.manifest,join(directory,'manifest'),key);
  const manifest=JSON.parse(await readFile(join(directory,'manifest'),'utf8'));expect(manifest.schema).toBe(14);expect(manifest.evidence.client_sales_handoffs.count).toBe(1);
  const records=mongoose.mongo.BSON.EJSON.parse(await readFile(join(directory,'archive'),'utf8')) as Record<string,mongoose.mongo.Document[]>;for(const [name,documents] of Object.entries(records))if(documents.length)await restored().collection(name).insertMany(documents);
  await expect(verify(restored(),manifest,source().databaseName)).resolves.toEqual({count:0,bytes:0});
  await expect(verify(restored(),{...manifest,schema:7},source().databaseName)).rejects.toThrow(/Legacy.*client handoff/);
  await restored().collection('leads').deleteOne({_id:leadId});await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/parent lead/);await restored().collection('leads').insertOne(lead);
  await restored().collection('businessclients').deleteOne({_id:clientId});await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/Missing client/);await restored().collection('businessclients').insertOne({_id:clientId});
  await restored().collection('inquiries').updateOne({_id:enquiryId},{$set:{leadId:'other'}});await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/linked enquiry/);await restored().collection('inquiries').updateOne({_id:enquiryId},{$set:{leadId:String(leadId)}});
  await restored().collection('client_sales_handoffs').updateOne({_id:String(leadId) as never},{$set:{acceptedScope:'Tampered'}});await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/snapshot/);
  await restored().collection('client_sales_handoffs').deleteMany({});await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/Missing completed/);
  // Old schema7 data without the new marker/capsule stays restorable.
  await restored().collection('leads').updateOne({_id:leadId},{$unset:{deliveryContextRetained:''}});const legacy={...manifest,schema:7,evidence:{...manifest.evidence}};delete legacy.evidence.client_sales_handoffs;for(const name of ['content_studio_characters','content_studio_character_versions','content_studio_character_sheets'])delete legacy.evidence[name];for(const name of ['content_reel_stills','content_reel_still_runs','content_reel_clips','content_reel_clip_runs','content_reel_edits','content_reel_renders','content_reel_tracks','content_products','content_reel_team_runs','content_reel_reviews'])delete legacy.evidence[name];await expect(verify(restored(),legacy,source().databaseName)).resolves.toEqual({count:0,bytes:0});
 }finally{await rm(directory,{recursive:true,force:true});}
});
