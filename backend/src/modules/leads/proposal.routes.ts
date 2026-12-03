import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../access/policy.js';
import { validate, body, params, query } from '../../middleware/validate.js';
import { proposalLeadParams, proposalParams, proposalVersionParams, proposalInput, proposalEdit, proposalIssue, proposalAccept, proposalExport } from './proposal.schema.js';
import * as proposals from './proposal.service.js';
import { renderReviewedTextHtml, renderReviewedTextDocx } from '../business/document-export.js';
export const proposalRoutes = Router();
proposalRoutes.use(authenticate);
proposalRoutes.get('/leads/:id/proposals', requireAnyPermission('salesProposals','read'), validate({ params: proposalLeadParams }), async (req,res) => {
  res.json({ items: await proposals.listProposals(req, params(req,proposalLeadParams).id) });
});
proposalRoutes.post('/leads/:id/proposals', requireAnyPermission('salesProposals','create'), validate({ params: proposalLeadParams, body: proposalInput }), async (req,res) => {
  res.status(201).json({ item: await proposals.createProposal(req, params(req,proposalLeadParams).id, body(req,proposalInput)) });
});
proposalRoutes.get('/leads/:id/proposals/:proposalId', requireAnyPermission('salesProposals','read'), validate({ params: proposalParams }), async (req,res) => {
  const p=params(req,proposalParams);res.json({ item: await proposals.getProposal(req,p.id,p.proposalId) });
});
proposalRoutes.patch('/leads/:id/proposals/:proposalId', requireAnyPermission('salesProposals','update'), validate({ params: proposalParams, body: proposalEdit }), async (req,res) => {
  const p=params(req,proposalParams);res.json({ item: await proposals.editProposal(req,p.id,p.proposalId,body(req,proposalEdit)) });
});
proposalRoutes.post('/leads/:id/proposals/:proposalId/issue', requirePermission('salesProposals','issue'), validate({ params: proposalParams, body: proposalIssue }), async (req,res) => {
  const p=params(req,proposalParams);res.json({ item: await proposals.issueProposal(req,p.id,p.proposalId,body(req,proposalIssue).revision) });
});
proposalRoutes.post('/leads/:id/proposals/:proposalId/accept', requirePermission('salesProposals','accept'), validate({ params: proposalParams, body: proposalAccept }), async (req,res) => {
  const p=params(req,proposalParams);res.json({ item: await proposals.acceptProposal(req,p.id,p.proposalId,body(req,proposalAccept)) });
});
proposalRoutes.get('/leads/:id/proposals/:proposalId/versions/:version/export', requirePermission('salesProposals','export'), validate({ params: proposalVersionParams, query: proposalExport }), async (req,res) => {
  const p=params(req,proposalVersionParams), format=query(req,proposalExport).format;
  const version=await proposals.issuedVersion(req,p.id,p.proposalId,p.version);
  const document={title:version.title,reference:`Proposal ${p.proposalId}`,version:version.version,recipient:[version.recipient.name,version.recipient.company].filter(Boolean).join(' · '),issuedAt:version.issuedAt,scope:version.scope,commercialTerms:version.commercialTerms};
  const bytes=format==='docx'?await renderReviewedTextDocx(document):renderReviewedTextHtml(document);
  // Authorization is refreshed after potentially expensive document generation.
  await proposals.issuedVersion(req,p.id,p.proposalId,p.version);
  res.setHeader('cache-control','private, no-store');res.setHeader('x-content-type-options','nosniff');
  res.setHeader('content-disposition',`attachment; filename="maple-proposal-${p.proposalId}-v${p.version}.${format}"`);
  res.type(format==='docx'?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'html').send(bytes);
});
