import { z } from 'zod';
const id = z.string().regex(/^[a-f\d]{24}$/i).transform(value => value.toLowerCase());
const revision = z.number().int().min(0).max(10000);
export const proposalLeadParams = z.object({ id });
export const proposalParams = z.object({ id, proposalId: id });
export const proposalVersionParams = proposalParams.extend({ version: z.coerce.number().int().min(1).max(50) });
export const proposalInput = z.object({ title: z.string().trim().min(1).max(200), scope: z.string().trim().max(2000).default(''), commercialTerms: z.string().trim().max(1500).default('') }).strict();
export const proposalEdit = proposalInput.extend({ revision }).strict();
export const proposalIssue = z.object({ revision }).strict();
export const proposalAccept = z.object({
  revision, version: z.number().int().min(1).max(50), evidence: z.string().trim().min(1).max(500),
  acceptedAt: z.string().datetime({ offset: true }).transform(value => new Date(value).toISOString()).refine(value => new Date(value).getTime() <= Date.now() + 300_000, 'Acceptance cannot be in the future.'),
}).strict();
export const proposalExport = z.object({ format: z.enum(['html','docx']) }).strict();
export type ProposalInput = z.infer<typeof proposalInput>;
export type ProposalEdit = z.infer<typeof proposalEdit>;
export type ProposalAccept = z.infer<typeof proposalAccept>;
