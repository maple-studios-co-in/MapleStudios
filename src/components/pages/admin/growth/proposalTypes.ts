export type ProposalText = { title: string; scope: string; commercialTerms: string };
export type ProposalSummary = { id: string; title: string; status: 'draft' | 'issued' | 'accepted'; revision: number; acceptedVersion: number | null; updatedAt?: string };
export type ProposalVersion = ProposalText & {
  version: number; issuedFromRevision: number; issuedAt: string; issuedBy: string; contentHash: string;
  recipient: { name: string; company: string; email: string; phone: string };
  source: { leadId: string; source: string; sourceUrl: string; enquiryRefs: string[] };
};
export type SalesProposal = {
  id: string; leadId: string; draft: ProposalText; status: ProposalSummary['status']; revision: number;
  versions: ProposalVersion[];
  acceptance: { version: number; evidence: string; acceptedAt: string; recordedAt: string; recordedBy: string } | null;
  capabilities: { update: boolean; issue: boolean; accept: boolean; export: boolean };
};
