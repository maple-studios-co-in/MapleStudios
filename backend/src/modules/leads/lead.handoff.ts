import {withWrite} from '../content/storage.js';
import {preserveClientHandoff} from '../business/client-sales-handoff.js';
import {Inquiry} from '../inquiries/inquiry.model.js';
import crypto from 'node:crypto';
import { Types } from 'mongoose';
import type { Request } from 'express';
import { AppError } from '../../lib/AppError.js';
import { assertPermission, scopeFilter } from '../access/policy.js';
import { Client } from '../business/business.model.js';
import { checklistKeys, clientInput } from '../business/business.schema.js';
import { requireOnboarding } from '../business/onboarding.js';
import { Lead, type LeadHandoff } from './lead.model.js';
import { acceptedProposal } from './proposal.service.js';
import { getLead } from './lead.service.js';
import type { ConvertLeadInput, FollowUpInput } from './lead.schema.js';

export async function logFollowUp(req: Request, id: string, input: FollowUpInput) {
  const scope = await scopeFilter(req, 'leads', 'update', { owner: 'ownerId' });
  const lead = await getLead(id, scope);
  const at = new Date();
  const updated = await Lead.findOneAndUpdate({ $and: [{ _id: id }, scope] }, [{
    $set: {
      nextAction: { $literal: input.nextAction },
      lastContactedAt: { $max: ['$lastContactedAt', input.occurredAt] },
      // Only an explicitly connected discussion establishes engagement. Failed
      // attempts or waiting for a response must not be treated as replies.
      ...(input.outcome === 'connected' ? { acquisitionStoppedAt: { $ifNull: ['$acquisitionStoppedAt', at] } } : {}),
      followUps: { $concatArrays: [{ $ifNull: ['$followUps', []] }, { $literal: [{ ...input, at, by: req.admin!.email, ownerId: lead.ownerId }] }] },
      activities: { $concatArrays: [{ $ifNull: ['$activities', []] }, { $literal: [{ at, type: 'follow_up', summary: `Manually logged ${input.channel} · ${input.outcome}: ${input.summary}`.slice(0, 400) }] }] },
    },
  }], { new: true });
  if (!updated) throw AppError.notFound('That lead no longer exists.');
  return updated;
}

/** Reserve the target on the lead before writing another collection. The target ID
 * is durable, so a crash before/after client insertion can be retried safely on a
 * standalone MongoDB as well as a replica set. No project rights are inferred. */
export const convertLead=(req:Request,id:string,input:ConvertLeadInput)=>withWrite(()=>convertLeadWithinGate(req,id,input));
async function convertLeadWithinGate(req: Request, id: string, input: ConvertLeadInput) {
  const authorize=async()=>{
    await assertPermission(req,'leads','convert');
    await assertPermission(req,'clients','read');
    await assertPermission(req,'clients',input.mode==='new'?'create':'update');
    if(input.mode==='new'){requireOnboarding();await assertPermission(req,'commercial','update');}
    return {$and:[await scopeFilter(req,'leads','read',{owner:'ownerId'}),await scopeFilter(req,'leads','update',{owner:'ownerId'})]};
  };
  let scope=await authorize();
  let lead = await getLead(id, scope);
  const requestKey = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const selected = 'proposalId' in input ? await acceptedProposal(req, id, input.proposalId, input.proposalVersion) : null;
  const acceptance = selected ? {
    proposalReference: `Proposal ${'proposalId' in input ? input.proposalId : ''} · v${selected.version.version}`,
    acceptedScope: selected.version.scope,
    approvalReference: selected.acceptance.evidence,
    commercialTerms: selected.version.commercialTerms,
    proposalContentHash: selected.version.contentHash,
  } : 'acceptedScope' in input ? { proposalReference: input.proposalReference, acceptedScope: input.acceptedScope, approvalReference: input.approvalReference } : null;
  if (!acceptance) throw AppError.badRequest('Choose a recorded acceptance.');
  if (!lead.handoff) {
    if (lead.stage !== 'won') throw AppError.conflict('Mark this lead Won after approval before converting it.');
    const existing = input.mode === 'existing'
      ? await Client.findOne({ _id: input.clientId, status: 'active', deleted: { $ne: true }, archived: { $ne: true } }) : null;
    if (input.mode === 'existing' && !existing) throw AppError.badRequest('Choose an active client.');
    const handoff: LeadHandoff = {
      ...input, ...acceptance, clientId: input.mode === 'existing' ? input.clientId : new Types.ObjectId().toHexString(),
      clientName: input.mode === 'new' ? input.clientName : existing!.name,
      requestedAt: new Date(), requestedBy: req.admin!.email, requestedById:req.admin!.id, enquiryIds:(await Inquiry.find({leadId:String(lead._id)}).select("_id").lean()).map(row=>String(row._id)), requestKey,
      contactName: [lead.firstName, lead.lastName].filter(Boolean).join(' ').slice(0, 160),
      email: lead.email ?? '', phone: lead.phone ?? '', source: lead.source ?? '', sourceUrl: lead.custom.get('source_url') ?? '',
    };
    lead = await Lead.findOneAndUpdate({ $and: [{ _id: id, stage: 'won', handoff: null }, scope] }, { $set: { handoff,deliveryContextRetained:true } }, { new: true }) ?? await getLead(id, scope);
  }
  const handoff = lead.handoff;
  if (!handoff) throw AppError.conflict('The lead changed. Refresh before converting.');
  if (handoff.requestKey !== requestKey) throw AppError.conflict('This lead already has a different client handoff. Use the saved handoff.');


  // Recheck current grants and row access before cross-collection writes.
  scope=await authorize();
  await getLead(id, scope);
  // Older pending handoffs predate retention. Reserve their parent atomically
  // against deletion before creating any client or capsule on a retry.
  const reserved=await Lead.updateOne({$and:[{_id:id,'handoff.requestKey':requestKey},scope]},{$set:{deliveryContextRetained:true}});
  if(!reserved.matchedCount)throw AppError.notFound('The lead is no longer available.');
  if(handoff.completedAt&&!await Client.exists({_id:handoff.clientId,deleted:{$ne:true}}))throw AppError.conflict('The completed handoff client is unavailable. Review it before retrying.');
  if (handoff.mode === 'new') {
    const notes = handoff.proposalId ? [
      `Sales source: /admin/leads?lead=${id}`,
      `Proposal reference: ${handoff.proposalReference}`, `Accepted scope: ${handoff.acceptedScope}`,
      `Commercial terms: ${handoff.commercialTerms}`, `Approval evidence: ${handoff.approvalReference}`,
    ].join('\n') : [
      `Sales source: /admin/leads?lead=${id}`, `Source: ${handoff.source}`, handoff.sourceUrl,
      `Proposal reference: ${handoff.proposalReference}`, `Accepted scope: ${handoff.acceptedScope}`,
      `Approval evidence: ${handoff.approvalReference}`, `Recorded by: ${handoff.requestedBy}`,
    ].filter(Boolean).join('\n');
    const data = clientInput.parse({ name: handoff.clientName, contactName: handoff.contactName,
      email: handoff.email, phone: handoff.phone, contacts: [{ name: handoff.contactName, email: handoff.email, phone: handoff.phone, primary: true }],
      checklist: checklistKeys.map(key => ({ key, done: false })), notes });
    // $setOnInsert cannot overwrite a client that delivery staff edited after a
    // successful insert but before the lead completion update was acknowledged.
    try {
      await Client.findOneAndUpdate({ _id: handoff.clientId }, { $setOnInsert: { ...data, updatedBy: handoff.requestedBy } }, { upsert: true, new: true, runValidators: true });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      // A simultaneous retry won the unique _id insert. Verify it below.
    }
  }
  if (!await Client.exists({ _id: handoff.clientId, status: 'active', deleted: { $ne: true }, archived: { $ne: true } })) {
    throw AppError.conflict('The selected client is no longer active. Restore it before resuming this handoff.');
  }
  scope=await authorize();
  const retained=await Lead.updateOne({$and:[{_id:id},scope]},{$set:{deliveryContextRetained:true}});
  if(!retained.matchedCount)throw AppError.notFound("The lead is no longer available.");
  await preserveClientHandoff(String(lead._id),handoff);
  if(handoff.completedAt)return getLead(id,await authorize());
  const at = new Date();
  await Lead.updateOne({ $and: [{ _id: id, 'handoff.requestKey': requestKey, 'handoff.completedAt': null }, scope] }, {
    $set: { 'handoff.completedAt': at },
    $push: { activities: { at, type: 'conversion', summary: `Client handoff completed: ${handoff.clientName}`, ref: handoff.clientId } },
  });
  return getLead(id, await authorize());
}
