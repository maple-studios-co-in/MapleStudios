import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { AppError } from '../../lib/AppError.js';
import { can, assertPermission, scopeFilter } from '../access/policy.js';
import { withWrite } from '../content/storage.js';
import { unresolved } from '../business/documents.service.js';
import { Lead, type LeadDoc } from './lead.model.js';
import { getLead } from './lead.service.js';
import { SalesProposal, type ProposalVersion, type SalesProposalDoc } from './proposal.model.js';
import type { ProposalInput, ProposalEdit, ProposalAccept } from './proposal.schema.js';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function leadFor(req: Request, leadId: string, action = 'read') {
  const lead = await getLead(leadId, await scopeFilter(req, 'leads', 'read', { owner: 'ownerId' }));
  await assertPermission(req, 'salesProposals', 'read', { ownerId: lead.ownerId });
  if (action !== 'read') await assertPermission(req, 'salesProposals', action, ['create','update'].includes(action) ? { ownerId: lead.ownerId } : {});
  return lead;
}
async function recordFor(req: Request, leadId: string, proposalId: string, action = 'read') {
  const lead = await leadFor(req, leadId, action);
  const proposal = await SalesProposal.findOne({ _id: proposalId, leadId: String(lead._id) });
  if (!proposal) throw AppError.notFound('Proposal not found.');
  return { lead, proposal };
}
async function wire(req: Request, proposal: SalesProposalDoc, lead: LeadDoc) {
  const item = proposal.toObject();
  return { id: String(item._id), leadId: item.leadId, draft: item.draft, status: item.status, revision: item.revision,
    versions: item.versions,
    acceptance: item.acceptance ? { version: item.acceptance.version, evidence: item.acceptance.evidence, acceptedAt: item.acceptance.acceptedAt, recordedAt: item.acceptance.recordedAt, recordedBy: item.acceptance.recordedBy } : null,
    createdAt: item.createdAt?.toISOString(), updatedAt: item.updatedAt?.toISOString(),
    capabilities: Object.fromEntries(await Promise.all(['update','issue','accept','export'].map(async action => [action, await can(req, 'salesProposals', action, action === 'update' ? { ownerId: lead.ownerId } : {}) && (action !== 'accept' || await can(req, 'leads', 'update', { ownerId: lead.ownerId }))]))),
  };
}
export async function listProposals(req: Request, leadId: string) {
  await leadFor(req, leadId);
  const rows = await SalesProposal.find({ leadId }).select('draft.title status revision acceptance.version updatedAt').sort({ createdAt: -1, _id: -1 }).limit(100);
  return rows.map(p => ({ id: String(p._id), title: p.draft.title, status: p.status, revision: p.revision, acceptedVersion: p.acceptance?.version ?? null, updatedAt: p.updatedAt?.toISOString() }));
}
export async function getProposal(req: Request, leadId: string, proposalId: string) {
  const { lead, proposal } = await recordFor(req, leadId, proposalId);
  return wire(req, proposal, lead);
}
export const createProposal = (req: Request, leadId: string, input: ProposalInput) => withWrite(async () => {
  const lead = await leadFor(req, leadId, 'create');
  const retained = await Lead.updateOne({ $and: [{ _id: leadId }, await scopeFilter(req, 'leads', 'read', { owner: 'ownerId' })] }, { $set: { proposalHistoryRetained: true } });
  if (!retained.matchedCount) throw AppError.notFound('That lead no longer exists.');
  const proposal = await SalesProposal.create({ leadId, draft: input, createdBy: req.admin!.email, updatedBy: req.admin!.email });
  return wire(req, proposal, lead);
});
export const editProposal = (req: Request, leadId: string, proposalId: string, input: ProposalEdit) => withWrite(async () => {
  const { lead, proposal } = await recordFor(req, leadId, proposalId, 'update');
  if (proposal.status === 'accepted') throw AppError.conflict('Accepted proposals are frozen. Create a new proposal for a changed agreement.');
  const { revision, ...draft } = input;
  const saved = await SalesProposal.findOneAndUpdate({ _id: proposalId, leadId, revision, status: { $ne: 'accepted' } }, {
    $set: { draft, status: 'draft', updatedBy: req.admin!.email }, $inc: { revision: 1 },
  }, { new: true, runValidators: true });
  if (!saved) throw AppError.conflict('Proposal changed. Reload before saving.');
  return wire(req, saved, lead);
});
export const issueProposal = (req: Request, leadId: string, proposalId: string, revision: number) => withWrite(async () => {
  const { lead, proposal } = await recordFor(req, leadId, proposalId, 'issue');
  const previous = proposal.versions.at(-1);
  if (proposal.status !== 'draft' && previous?.issuedFromRevision === revision) return wire(req, proposal, lead);
  if (proposal.status !== 'draft' || proposal.revision !== revision) throw AppError.conflict('Only the current draft can be issued. Reload first.');
  if (!proposal.draft.scope.trim() || !proposal.draft.commercialTerms.trim()) throw AppError.badRequest('Supply the scope and commercial terms before issuing.');
  if (unresolved(proposal.draft.title, proposal.draft.scope, proposal.draft.commercialTerms).length) throw AppError.badRequest('Resolve all placeholders before issuing.');
  if (proposal.versions.length >= 50) throw AppError.conflict('This proposal has reached its version limit. Previous versions are retained.');
  const content = { version: proposal.versions.length + 1, issuedFromRevision: revision,
    title: proposal.draft.title, scope: proposal.draft.scope, commercialTerms: proposal.draft.commercialTerms,
    recipient: { name: [lead.firstName, lead.lastName].filter(Boolean).join(' '), company: lead.company ?? '', email: lead.email ?? '', phone: lead.phone ?? '' },
    source: { leadId, source: lead.source ?? '', sourceUrl: lead.custom.get('source_url') ?? '', enquiryRefs: lead.activities.map(a => a.ref).filter((ref): ref is string => !!ref?.startsWith('inquiry:')) },
    issuedAt: new Date().toISOString(), issuedBy: req.admin!.email,
  };
  const version: ProposalVersion = { ...content, contentHash: hash(content) };
  const saved = await SalesProposal.findOneAndUpdate({ _id: proposalId, leadId, revision, status: 'draft' }, {
    $set: { status: 'issued', updatedBy: req.admin!.email }, $inc: { revision: 1 }, $push: { versions: version },
  }, { new: true, runValidators: true });
  if (saved) return wire(req, saved, lead);
  const latest = await recordFor(req, leadId, proposalId, 'issue');
  if (latest.proposal.status !== 'draft' && latest.proposal.versions.at(-1)?.issuedFromRevision === revision) return wire(req, latest.proposal, latest.lead);
  throw AppError.conflict('Proposal changed. Reload before issuing.');
});
export const acceptProposal = (req: Request, leadId: string, proposalId: string, input: ProposalAccept) => withWrite(async () => {
  const { lead, proposal } = await recordFor(req, leadId, proposalId, 'accept');
  await assertPermission(req, 'leads', 'update', { ownerId: lead.ownerId });
  const requestKey = hash(input);
  const repeated = proposal.acceptance?.requestKey === requestKey;
  if (!repeated && (proposal.status !== 'issued' || proposal.revision !== input.revision || proposal.versions.at(-1)?.version !== input.version)) throw AppError.conflict('Acceptance must reference the current issued version. Reload first.');
  // Persist the acquisition stop before acceptance, so a failed/reassigned lead
  // write cannot leave an accepted prospect eligible for cold outreach. A later
  // interrupted proposal write may leave outreach paused; retry completes it.
  const stopScope = { $and: [
    await scopeFilter(req, 'leads', 'read', { owner: 'ownerId' }),
    await scopeFilter(req, 'leads', 'update', { owner: 'ownerId' }),
  ] };
  const stopped = await Lead.updateOne({ $and: [{ _id: leadId }, stopScope] }, [{ $set: { acquisitionStoppedAt: { $ifNull: ['$acquisitionStoppedAt', new Date()] } } }]);
  if (!stopped.matchedCount) throw AppError.notFound('The lead is no longer available for this acceptance.');
  if (!repeated) {
    await recordFor(req, leadId, proposalId, 'accept');
    const acceptance = { version: input.version, evidence: input.evidence, acceptedAt: input.acceptedAt, recordedAt: new Date().toISOString(), recordedBy: req.admin!.email, requestKey };
    const updated = await SalesProposal.findOneAndUpdate({ _id: proposalId, leadId, revision: input.revision, status: 'issued' }, {
      $set: { acceptance, status: 'accepted', updatedBy: req.admin!.email }, $inc: { revision: 1 },
    }, { new: true, runValidators: true });
    if (!updated) {
      const latest = await recordFor(req, leadId, proposalId, 'accept');
      if (latest.proposal.acceptance?.requestKey !== requestKey) throw AppError.conflict('Proposal changed. Reload before recording acceptance.');
    }
  }
  // Do not expose a success payload under an assignment that changed mid-write.
  return getProposal(req, leadId, proposalId);
});
export async function issuedVersion(req: Request, leadId: string, proposalId: string, version: number) {
  const { proposal } = await recordFor(req, leadId, proposalId, 'export');
  const issued = proposal.versions.find(v => v.version === version);
  if (!issued) throw AppError.notFound('Issued version not found.');
  return issued;
}
export async function acceptedProposal(req: Request, leadId: string, proposalId: string, version: number) {
  const { proposal } = await recordFor(req, leadId, proposalId);
  const issued = proposal.versions.find(v => v.version === version);
  if (proposal.status !== 'accepted' || !issued || proposal.acceptance?.version !== version) throw AppError.conflict('Choose an accepted proposal version.');
  return { version: issued, acceptance: proposal.acceptance };
}
