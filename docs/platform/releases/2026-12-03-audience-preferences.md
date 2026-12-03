# Audience preferences first slice

Local implementation only; no production records, account permissions or messages were changed.

## Behavior

- Audience Contacts is labelled Enquiries and uses the canonical `inquiries` permission family from navigation through CMS and backend. `/admin/contacts` remains a URL alias. Existing `audience.contacts` grants never bypassed the backend inquiries gate and do not gain new access.
- Exports independently check read/export permission on the server and apply the current search and status filters. Company is searchable in Enquiries; source is searchable in Newsletter.
- Newsletter additions require normalized unique email and explicit opt-in evidence. Email identity is immutable. This release supports unsubscribing, not resubscribing. Lead imports and enquiries never create newsletter membership.
- Newsletter unsubscribes commit a shared address-level block before writing the CMS status. Effective newsletter rows reflect campaign unsubscribe and delivery suppression; preference lookup failure returns an error. Deleting and re-adding records cannot remove a durable opt-out. Legacy unsubscribed records cannot be deleted until their opt-out is preserved.
- Acquisition counts, enrollment and worker eligibility stop after engagement. Lead markers and exact legacy stage/outreach activities preserve that decision when a lead advances to Proposal or moves back. Existing stopIfReplied settings cannot override the stop.

## Required release sequence

Newsletter rows remain in the existing CMS JSON store; campaign suppression is in MongoDB. **Do not enable the new worker or campaign sends until the historical opt-out backfill succeeds.**

1. Pause the existing campaign worker and prevent campaign starts. Freeze newsletter edits during the snapshot and migration window.
2. Take a retained backup of the actual frontend `data/cms/newsletter.json` and the database. Use the production file, not a seed, development file or empty replacement. If the file does not exist, explicitly verify there were no historical subscribers.
3. From `backend`, with the intended database configuration, run `npx tsx src/scripts/backfill-newsletter-suppressions.ts /absolute/path/to/newsletter.json --dry-run`. Validate the source-row and opt-out counts. Any invalid source aborts without writes.
4. Run the same command with `--execute`. This preserves only unsubscribed emails, is repeatable, and never subscribes active rows or overwrites the first suppression reason. A dry run afterward must report `toPreserve: 0`.
5. Deploy the frontend bridge and backend together. Verify a historical unsubscribe is effective, an unsubscribed row cannot be re-added, and an already queued test recipient is skipped with the mail provider stubbed/disabled. Resume edits and worker only after these checks.

The migration defaults to dry run when no mode flag is given. No migration was executed on live data during implementation. If deployment fails, keep campaign sends paused; retain the suppression records when rolling back application code.

## Deliberately deferred

Purpose/channel-specific preferences and an evidenced resubscribe workflow; moving newsletter membership out of the single-process JSON store; server-paginated inbox search; real mailbox reply synchronization. Consent evidence is an operator-supplied reference and recorded timestamp, not independently verified consent. Production permission onboarding remains a separate verification step.
