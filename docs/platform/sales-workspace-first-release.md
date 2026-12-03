# Sales workspace first release

Deployed 3 December 2026 at `d86ec36`. See [release evidence](releases/2026-12-03-growth-creative-handoffs.md) for builds, 853 passing tests, backup/reconciliation and seven-account live checks.

## Daily use

- **Audience → Enquiries** holds website contact-form submissions. The old Inquiries route remains available, but the sidebar has one entry. These are enquiry records, not a general address book.
- **Growth → Sales workspace** opens leads with overdue, today, upcoming and unassigned queues. India time defines the day. Use list or card view and open a lead drawer for details.
- Select a responsible **account** for assignment. Existing typed owner labels remain reference data and do not establish access. Project responsibilities and client permissions are separate.
- Save the next action and record discussion notes manually. Notes do not imply a mailbox or WhatsApp conversation was synced.
- CSV imports retain their existing preview and duplicate handling. Account assignment does not subscribe anyone to a newsletter.
- **Newsletter** requires opt-in evidence for new active members and respects shared suppression. An opt-out cannot be cleared by deleting/recreating the subscriber.

## Access setup

No employee roles or live assignments are changed automatically by this release. Owners retain full visibility.

For a restricted sales account, use Leads read/update with **Assigned leads** scope. Keep imports, exports, assignment, consent changes, deletion and campaign sends denied unless deliberately granted separately. Broad existing all-record roles remain broad: adding a narrower role does not remove an existing broader grant.

The enquiry page now uses `inquiries` permissions throughout, removing the previous paired `audience.contacts` gate. Review legacy role descriptions and retire obsolete `audience.contacts` grants deliberately; they are not converted into new access automatically.

Sales Rep/Manager starting points now populate a reviewable role form; they grant nothing automatically. Enquiry-to-lead linking, manual follow-up outcomes and idempotent lead-to-client conversion with external proposal references are live. Versioned proposal editing, mailbox synchronization and scoped WhatsApp sales conversations remain separate work.

## Release gate

Historical newsletter opt-outs must be backfilled into campaign suppression before the new flow is considered operational. Use the supplied dry-run migration, reconcile the counts, and follow the migration runbook before restarting campaign processing. Never infer consent from a missing suppression row.

Run the ownership, access, enquiry/export, newsletter preference, campaign, outreach and migration tests, plus frontend/backend builds. Verify with an Owner and representative restricted account before onboarding sales staff. External provider delivery and actual salesperson access are separate from local test results.
