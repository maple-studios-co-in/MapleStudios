import { Lead } from '../leads/lead.model.js';
import { Inquiry } from './inquiry.model.js';
import { AppError } from '../../lib/AppError.js';

/** Explicit intake action, never newsletter enrollment. Original submissions stay intact. */
export async function linkInquiryToLead(id: string, actor?: {id:string;email:string}) {
  const inquiry = await Inquiry.findById(id);
  if (!inquiry) throw AppError.notFound('That enquiry no longer exists.');
  if (inquiry.leadId) {
    if (!(await Lead.updateOne({ _id: inquiry.leadId },{$set:{inquiryHistoryRetained:true}})).matchedCount) throw AppError.conflict('The linked lead is unavailable. Review this enquiry before creating another lead.');
    return { leadId: inquiry.leadId, alreadyLinked: true };
  }
  const email = inquiry.email.trim().toLowerCase();
  // Email is already validated at public intake. Do not fuzzy-match names or companies.
  if (!email) throw AppError.conflict('This enquiry needs a valid email before it can be linked.');
  const now = new Date();
  let lead;
  try {
    lead = await Lead.findOneAndUpdate({ email }, { $setOnInsert: {
      firstName: inquiry.name, email, company: inquiry.company,
      source: 'Website enquiry', stage: 'new', acquisitionStoppedAt: now,
    } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
  } catch (error) {
    // Concurrent submissions can race the unique email index. Reuse its winner.
    if ((error as { code?: number }).code !== 11000) throw error;
    lead = await Lead.findOne({ email });
    if (!lead) throw error;
  }
  if (!lead) throw AppError.conflict('The lead could not be linked. Retry this enquiry.');
  const leadId = String(lead._id);
  // Atomic with normal deletion's retention predicate: if deletion won, never
  // publish the enquiry link; if this wins, the original parent stays available.
  const retained=await Lead.updateOne({_id:lead._id},{$set:{inquiryHistoryRetained:true}});
  if(!retained.matchedCount)throw AppError.conflict('The lead was removed while linking. Reload before retrying.');
  // Only one timeline entry per submission, even after partial failure/retry.
  const ref = `inquiry:${String(inquiry._id)}`;
  await Lead.updateOne({ _id: lead._id, 'activities.ref': { $ne: ref } }, {
    $push: { activities: { at: now, type: 'note', ref, summary: `Website enquiry: ${inquiry.service}. Original submission retained in Enquiries.` } },
  });
  // An inbound enquiry must not trigger cold acquisition, including existing leads.
  await Lead.updateOne({ _id: lead._id, acquisitionStoppedAt: null }, { $set: { acquisitionStoppedAt: now } });
  if (!await Lead.exists({ _id: lead._id })) throw AppError.conflict('The lead was removed while linking. Reload before retrying.');
  const linked = await Inquiry.findOneAndUpdate({ _id: id, leadId: null }, {
    $set: { leadId, leadLinkedAt: now, ...(actor?{leadLinkedBy:actor.email,leadLinkedById:actor.id}:{}) },
  }, { new: true });
  if (!linked) {
    const current = await Inquiry.findById(id);
    if (current?.leadId === leadId) return { leadId, alreadyLinked: true };
    throw AppError.conflict('The enquiry changed while linking. Reload before retrying.');
  }
  return { leadId, alreadyLinked: false };
}
