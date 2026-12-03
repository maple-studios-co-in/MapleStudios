import { afterEach, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, verify } from '../../../operations/content/media.mjs';
import { publishBackup, decryptFile } from '../../../operations/content/local-backup.mjs';

const source=()=>mongoose.connection.getClient().db('proposal_backup_source');
const restored=()=>mongoose.connection.getClient().db('proposal_backup_restore');
afterEach(async()=>{await source().dropDatabase();await restored().dropDatabase();});
it('authenticates issued and accepted proposals through encrypted isolated restore',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'proposal-recovery-'));
  try {
    const proposal={_id:new mongoose.Types.ObjectId(),leadId:'111111111111111111111111',status:'accepted',revision:2,draft:{title:'Website',scope:'Agreed scope',commercialTerms:'Customer supplied terms'},versions:[{version:1,scope:'Agreed scope',commercialTerms:'Customer supplied terms',contentHash:'a'.repeat(64)}],acceptance:{version:1,evidence:'Acceptance email',recordedBy:'owner@example.test'}};
    const client={_id:new mongoose.Types.ObjectId(),name:'Converted client'};
    const lead={_id:new mongoose.Types.ObjectId(proposal.leadId),proposalHistoryRetained:true,handoff:{proposalId:String(proposal._id),proposalVersion:1,proposalContentHash:'a'.repeat(64),acceptedScope:'Agreed scope',commercialTerms:'Customer supplied terms',approvalReference:'Acceptance email',clientId:String(client._id),completedAt:new Date()}};
    await source().collection('leads').insertOne(lead);await source().collection('businessclients').insertOne(client);
    await source().collection('sales_proposals').insertOne(proposal);
    const key=randomBytes(32);
    const receipt=await publishBackup(join(directory,'proposal'),key,(path:string)=>backup(source(),'mongodb://127.0.0.1',path,{dump:async(args:string[])=>{
      // Exercise the encrypted archive/manifest path with a lossless local BSON
      // fixture, then restore into a different database. No external tools/data.
      const records:Record<string,unknown[]>={};for(const collection of await source().listCollections().toArray())records[collection.name]=await source().collection(collection.name).find().toArray();
      await writeFile(args.find(a=>a.startsWith('--archive='))!.slice(10),mongoose.mongo.BSON.EJSON.stringify(records));
    }}));
    await decryptFile(receipt.archive,join(directory,'archive'),key);await decryptFile(receipt.manifest,join(directory,'manifest'),key);
    const manifest=JSON.parse(await readFile(join(directory,'manifest'),'utf8'));
    expect(manifest.evidence.sales_proposals.count).toBe(1);
    const records=mongoose.mongo.BSON.EJSON.parse(await readFile(join(directory,'archive'),'utf8')) as Record<string,mongoose.mongo.Document[]>;
    for(const [name,documents] of Object.entries(records))if(documents.length)await restored().collection(name).insertMany(documents);
    await expect(verify(restored(),manifest,source().databaseName)).resolves.toEqual({count:0,bytes:0});
    expect((await restored().collection('sales_proposals').findOne({_id:proposal._id}))?.acceptance.evidence).toBe('Acceptance email');
    await restored().collection('leads').deleteOne({_id:lead._id});
    await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/parent lead/);
    await restored().collection('leads').insertOne(lead);
    await restored().collection('leads').updateOne({_id:lead._id},{$set:{'handoff.acceptedScope':'Changed handoff scope'}});
    await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/handoff/);
    await restored().collection('leads').replaceOne({_id:lead._id},lead);
    await restored().collection('businessclients').deleteOne({_id:client._id});
    await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/client/);
    await restored().collection('businessclients').insertOne(client);
    await restored().collection('sales_proposals').updateOne({_id:proposal._id},{$set:{'versions.0.scope':'Tampered scope'}});
    await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/inventory|handoff/);
    await restored().collection('sales_proposals').deleteMany({});
    await expect(verify(restored(),manifest,source().databaseName)).rejects.toThrow(/inventory|handoff/);
    await restored().collection('sales_proposals').insertOne(proposal);
    await expect(verify(restored(),{...manifest,schema:6},source().databaseName)).rejects.toThrow(/Legacy backup.*proposal/);
  } finally { await rm(directory,{recursive:true,force:true}); }
});
