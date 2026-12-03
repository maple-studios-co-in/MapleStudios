import { createRequire } from 'node:module';
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { ObjectId } = require('mongoose').mongo;
const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

/** A byte-perfect proposal restore is unusable without its authorized parent.
 * A completed handoff must also retain exactly the accepted version and client. */
export async function verifyProposalParents(db) {
  const proposals = db.collection('sales_proposals');
  for await (const proposal of proposals.find()) {
    if (!validId(proposal.leadId) || !await db.collection('leads').findOne({ _id: new ObjectId(proposal.leadId) }, { projection: { _id: 1 } })) {
      throw Error('Missing parent lead for proposal ' + proposal._id);
    }
    if (proposal.status === 'accepted' && !proposal.versions?.some(version => version.version === proposal.acceptance?.version)) {
      throw Error('Missing accepted proposal version ' + proposal._id);
    }
  }
  for await (const lead of db.collection('leads').find({ 'handoff.proposalId': { $exists: true, $ne: null } })) {
    const handoff = lead.handoff;
    const proposal = validId(handoff.proposalId) ? await proposals.findOne({ _id: new ObjectId(handoff.proposalId), leadId: String(lead._id) }) : null;
    const version = proposal?.versions?.find(item => item.version === handoff.proposalVersion);
    if (!proposal || proposal.status !== 'accepted' || proposal.acceptance?.version !== handoff.proposalVersion || !version ||
      handoff.acceptedScope !== version.scope || handoff.commercialTerms !== version.commercialTerms ||
      handoff.proposalContentHash !== version.contentHash || handoff.approvalReference !== proposal.acceptance.evidence) {
      throw Error('Inconsistent accepted proposal handoff on lead ' + lead._id);
    }
    if (handoff.completedAt && (!validId(handoff.clientId) || !await db.collection('businessclients').findOne({ _id: new ObjectId(handoff.clientId) }, { projection: { _id: 1 } }))) {
      throw Error('Missing completed proposal handoff client on lead ' + lead._id);
    }
  }
}
