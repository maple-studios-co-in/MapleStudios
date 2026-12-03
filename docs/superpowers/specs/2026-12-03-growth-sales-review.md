# Growth and sales workflow review

3 December 2026. **Source-only review** of `/Users/adityaagrawal/dev/maple-content-production`, `feature/content-studio`, working tree around HEAD `3629858`. Other agents are editing this checkout. This review did not inspect production records, login as the salesperson, verify live role assignments, check provider/account health, send messages, or implement the proposed sales changes. Contacts/newsletter overlap is reviewed separately.

## Current workflow and evidence

| Area | Implemented in the inspected source | Evidence |
|---|---|---|
| Leads | Nine stages: new, contacted, replied, qualified, meeting, proposal, won, lost, unsubscribed. Contact normalization/deduplication, notes/activity, tags, source, free-text owner and one next action. Sales handoff includes service interest, observed fit, source URL and verification date as custom fields. | `backend/src/modules/leads/lead.model.ts:3`, `lead.schema.ts:63`; `src/components/pages/admin/growth/LeadDrawer.tsx:306`, `leadHandoff.ts:4` |
| Imports | CSV preview and column mapping; skip duplicates or fill empty fields; import batch provenance, tags/source, normalized contact matching. Import, create, update and assignment permissions are checked separately as applicable. | `backend/src/modules/leads/lead.routes.ts:87`; `lead.schema.ts:207`; `lead.service.ts`; `src/components/pages/admin/growth/ImportWizard.tsx:234` |
| Outreach | Manual LinkedIn tracker with its own stages, notes, template rendering, due list and optional lead link. It does not send LinkedIn messages. Replies update the linked lead’s stage; contact actions update last contact; other transitions append activity. | `backend/src/modules/outreach/outreach.model.ts:3`; `outreach.service.ts:79`, `:132`, `:147`; `src/components/pages/admin/growth/Outreach.tsx:34` |
| Campaigns | Email sequences with audience selection, previews, send windows, daily caps, per-step stop-if-replied, suppression/unsubscribe checks, delivery receipts and worker permission rechecks. Outbound provider events handle delivery/bounce/complaint. | `backend/src/modules/campaigns/campaign.schema.ts`; `campaign.service.ts:363`, `:515`, `:625`, `:692`; `campaign.routes.ts:171` |
| WhatsApp | Signed inbound webhooks, encrypted conversation storage, delivery state, provider checks and guarded replies within the application’s 24-hour inbound window. The admin router requires an individual Owner account. | `backend/src/modules/whatsapp/routes.ts:26`, `:34`, `:41`, `:62`; `reply.ts:19`; `model.ts` |
| Clients/projects | Client contacts/checklist/notes and linked projects exist. Project roles/memberships are separate from sales. Business document kinds include onboarding/update/invoice/confidentiality. | `backend/src/modules/business/business.model.ts:18`, `:58`; `documents.schema.ts:5`; `src/components/pages/admin/business/ClientDetail.tsx` |

## Gaps that affect daily sales work

1. **Ownership is descriptive, not an access boundary.** `Lead.owner` is a string and the UI asks the user to use the same name as the owner filter. The access catalog permits only `all` scope for leads, segments, outreach, templates and campaigns; endpoints query the global lead book. An owner filter does not establish assigned-only access. The baseline role migration has no dedicated Sales role; a custom role may exist in production, but that was not checked. Evidence: `lead.model.ts:122`, `LeadDrawer.tsx:311`, `backend/src/modules/access/catalog.ts:27`, `migrate.ts:12`.

2. **Stage and follow-up state can diverge.** Lead `nextAction` and Outreach `nextActionAt` are separate. Only Outreach has a due endpoint; the lead list schema has no due filter or next-action sort. Advancing Outreach replaces/clears its next-action date. Outreach won/lost/meeting writes lead activity but does not synchronize that Lead stage. There is no shared discussion outcome or next-action completion record. Evidence: `lead.schema.ts:158`, `outreach.service.ts:79`, `:140`, `:147`.

3. **A reply is not a durable campaign stop.** Campaign eligibility checks the current lead stage. Moving a replied lead to qualified/meeting/proposal can make a queued follow-up eligible again because those later stages are absent from `CLOSED_STAGES`. Setting stop-if-replied false also permits replying leads by design. A LinkedIn won transition alone leaves the lead’s previous stage intact. Treat these as workflow hazards requiring product decisions and regression tests, not as verified live sends. Evidence: `lead.model.ts:17`, `campaign.service.ts:363`, `outreach.service.ts:147`. No inbound email-reply classifier was found in the inspected campaign webhook handlers.

4. **Discussion evidence is fragmented.** Lead and Outreach notes are useful but not a shared call/meeting/discussion record. WhatsApp conversations have no lead association in the inspected model, and sales members cannot use the Owner-only inbox. A salesperson cannot see one reliable cross-channel history or own the next step from these surfaces alone.

5. **Won does not create a durable client handoff.** No lead-to-client conversion endpoint or source-lead link was found in the inspected lead/business modules. Client/project creation is separate. `proposal` is a stage label; no versioned proposal, acceptance evidence, amount/expiry or conversion idempotency was found. Existing onboarding documents should be reused after conversion, not mistaken for a sales proposal.

6. **Imports create contacts, not a qualified sales queue.** CSV import covers contact/source/owner fields but does not create a verified account assignment, qualification decision, due task or conversion link. Assigning all imported rows to a free-text name can look complete without giving an employee a usable work queue.

## Proposed streamlined experience

**Lead → Qualified → Discussion → Proposal → Won → Client / Project**, with Lost and Nurture as explicit exits. Keep consent/suppression separate from sales stage. Preserve legacy stages in history; map contacted/replied/meeting to channel activities and discussion outcomes rather than deleting historical facts.

| Step | Minimum useful record and next action |
|---|---|
| Lead | Stable contact/company identity, source evidence, account-linked owner, service hypothesis, next action/date. New imports land in a review queue. |
| Qualified | Record confirmed need, service fit, contact/decision-maker and relevant budget/timing information; distinguish unknown from confirmed. Require an owner and next action. |
| Discussion | Log call/meeting/message outcome, participants, requirements, objections and agreed follow-up. Attach channel events to the same timeline. Once engaged, stop acquisition sequences independently of later stage changes. |
| Proposal | Versioned scope, deliverables, price/terms, expiry, owner approval and sent/accepted/rejected evidence. Prepare without sending; sending remains an explicit permissioned action. |
| Won | Record accepted version and evidence. An authorized action creates or links one client and optionally a project, preserving the lead/timeline and preventing duplicate conversion. |
| Client / Project | Carry contacts, agreed scope and source links into onboarding; choose delivery lead/team, dates and initial milestones/tasks. Sales history remains accessible under its own permissions. |

Make **My sales** the daily entry point: overdue, due today, unassigned needing triage and waiting for client. Each row should open the same sales record with contact details, current stage, discussion timeline, next action and contextual actions. Outreach becomes a LinkedIn activity view; Campaigns remains the bulk email tool; WhatsApp becomes an authorized conversation view. Keep send capability/provider health visible at the action that needs it.

## Permission design

| Role | Intended permissions | Boundaries |
|---|---|---|
| Sales representative | Read/update assigned leads, log discussions, complete/schedule own follow-ups, draft proposals; view approved relevant templates and linked client context. | No global export/delete, consent resets, reassignment of other reps, bulk campaign send, integration secrets or unrelated company/HR data. Assigned-only access requires backend scope work first. |
| Sales manager | Team pipeline, assignment, qualification/conversion review, controlled import/export, proposal approval and explicit campaign controls where granted. | Bulk sends, consent changes and commercial access remain distinct grants; team visibility must not be inferred from free-text owner names. |
| Delivery lead | Read accepted scope and assigned project/client onboarding context; manage delivery under project grants. | No automatic full lead-book or conversation access. |
| Owner / connector administrator | Configure/revoke connectors and access roles; resolve exceptional business decisions. | Routine sales work should not require an Owner account. Replace WhatsApp’s hard Owner gate only after defining conversation read/reply scopes and testing them. |

Add stable `ownerId`, lead/team scopes and shared authorization helpers before presenting “assigned to me” as restricted access. Separate conversation read/reply, proposal approve/send, conversion, imports/exports and consent actions. Reauthorize at send time and conversion time, preserve activity provenance and require explicit user action for external sends. Review existing global roles before migration; do not silently change their meaning.

## Delivery order and verification

1. Agree canonical stages and ownership; add stable ownership plus a unified due queue and next-action history. Migrate free-text owners through an explicit mapping/review.
2. Link channel activity/discussions to the sales record; make engagement a durable campaign stop. Test replied→qualified→proposal, LinkedIn won/lost and changing consent while messages are queued.
3. Add proposal records and idempotent Won→Client/Project handoff; reuse onboarding and project membership controls.
4. Add scoped sales WhatsApp access only after the record/permissions design; verify company account readiness separately. Coordinate contact/newsletter deduplication and permissioned handoff with the audience review.

Observed local test evidence from the existing suite run: leads (35), outreach (16), campaigns (20), growth access (30), WhatsApp (10), WhatsApp send (13) and WhatsApp access (1) passed. The overall run was **not green**: concurrent studio/source-import changes and one unrelated timezone fixture produced 4 failed files / 7 failed tests plus a suite load failure. No additional tests were run for this documentation-only review. None of this establishes production behavior, salesperson login/access, delivery success or the current quality of lead data.
