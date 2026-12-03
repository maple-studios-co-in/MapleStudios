# Maple sales workspace direction

3 December 2026. Proposed next implementation, based on the separate source reviews of Growth and Audience. Production account permissions and provider readiness remain to be verified before onboarding sales staff.

## Daily experience

**My Sales** opens on Follow-ups, Pipeline, Enquiries and Imports. A compact lead row opens one detail drawer: contact/company, current stage, owner, next step, discussion timeline and linked client/project. Keep long notes in the timeline, not the list. Owner and sales-manager views add unassigned work, team workload and overdue handoffs.

```mermaid
flowchart LR
  A[Website enquiries] --> C[Intake and identity matching]
  B[CSV or manual leads] --> C
  C --> D[Assign salesperson and next step]
  D --> E[Lead]
  E --> F[Qualified]
  F --> G[Discussion]
  G --> H[Proposal]
  H --> I[Won]
  I --> J[Link or create client]
  J --> K[Onboarding checklist and project]
  E --> L[Nurture or lost]
  G --> L
```

Newsletter membership and contact preferences stay separate from the sales stage. Keep original enquiries, source evidence and legacy stage history; do not auto-subscribe imported contacts or overwrite suppression.

## First release

1. Real account-linked assignment, backend assigned/team scopes and Sales Rep / Sales Manager roles. Owner sees all. Import, export, reassignment, sending, consent and conversion remain distinct permissions.
2. One enquiry inbox with one permission family; link an enquiry to a lead without losing repeated enquiries or creating duplicate people.
3. Follow-up queue: overdue, today, waiting and unassigned. Log call/email/meeting outcome with the next action and owner. Clearly distinguish manually logged activity from system-observed messages.
4. Keep import preview and mapping; add responsible account, source/purpose and review results. Never treat a free-text owner as an access boundary.
5. Durable engagement stop for acquisition campaigns, plus shared suppression respected by newsletter and campaigns. A replied lead moved to Proposal must not restart automated prospecting.

## Second release

Versioned proposals and explicit approved conversion into an existing/new client. Carry accepted scope, contacts and source links into the current onboarding checklist; choose project delivery lead and team separately from salesperson ownership. Conversion must be idempotent.

## Later connectors

Connect mailbox and WhatsApp discussions to the lead timeline after scoped conversation permissions exist. Verify provider readiness separately. Keep direct sending an explicit action, with current authorization and consent checks. LinkedIn remains an activity tracker until supported provider access is established.

## Verification before staff onboarding

Use a representative sales account to prove cross-rep isolation, denied exports/reassignment/sends, owner visibility and client handoff boundaries. Test unsubscribe/reimport and replied-to-proposal transitions against queued campaigns. Check enquiry aliases and permissions, duplicate import handling and repeat conversion. No sales permissions or outbound messages were changed by this review.

Detailed evidence: [Growth review](2026-12-03-growth-sales-review.md), [Audience review](2026-12-03-audience-sales-review.md).
