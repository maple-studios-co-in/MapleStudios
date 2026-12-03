# Growth, Audience and creative workflow completion

Goal authorised 3 December 2026. Work on `feature/content-creative-agents`; preserve existing records, personal connections and project permissions. A checked implementation item is not a deployment claim.

## Completion checks

- [x] Verify personal Canva and Figma OAuth connections in the live Maple UI. Both show Connected on 3 December.
- [x] Ship assigned sales queues and shared newsletter suppression after historical opt-out reconciliation.
- [x] Link repeat website enquiries to one email-matched lead without replacing submissions or changing consent.
- [x] Log structured manual follow-up outcomes and an explicit next action.
- [x] Convert a won lead to an explicitly selected existing/new client, preserving accepted scope and approval evidence; retries must not duplicate clients.
- [x] Connect proposals to sales handoffs. Clearly distinguish an external proposal reference from a generated/versioned proposal.
- [x] Prove Owner visibility and restricted-account denials; provide sales access presets without automatically granting staff access.
- [x] Improve personal Canva/Figma handoffs: validate explicit design links, private metadata checks, actionable export/retry state, editable Figma plugin workflow.
- [x] Simplify Content into a compact guided Brief → Script → Design → Review → Publish path, choosing the next incomplete saved step without discarding edits.
- [x] Run relevant tests, builds, independent review, migration checks and live read-only smoke checks; record exactly what shipped.

## Delivery order

1. Prepare a production candidate and retained encrypted backup. Reconcile the actual newsletter store; do not substitute an empty seed for historical data. Keep acquisition sending stopped during migration.
2. Integrate the independent enquiry/follow-up/client-handoff slices. Explicit permission checks guard each boundary; salesperson assignment never implies project membership.
3. Integrate creative handoff and UI improvements. Preserve estimates, explicit application, review and publishing boundaries. No paid generation or outbound messaging as a test.
4. Validate and deploy an immutable revision, retaining rollback builds and suppression records. Verify current live state separately from local tests.

## Vendor and later boundaries

Canva and Figma apps remain development apps until their vendor distribution requirements are met. Each employee connects their own account. Canva Pro does not imply Enterprise autofill access; Figma REST metadata access does not imply arbitrary design editing. No paid upgrades or extra OAuth scopes are included implicitly.

Mailbox/WhatsApp timeline sync, LinkedIn APIs, channel-specific re-subscription, automatic return of exported assets require their own reviewed slices. They must not be represented as operational simply because links or manual records exist. Carry unfinished items forward in the goal rather than claiming the entire platform complete.

## 3 December deployment checkpoint

First slice deployed at `d86ec36`, full backend suite 853 passed / 1 skipped, both builds passed, encrypted backups authenticated and seven-account live access checks passed. External proposal references are live; the immutable proposal editor subsequently deployed at `0a795c1`, with 871 passing tests / 1 skip and seven-account live checks. Both owner OAuth connections are verified, while vendor publication, reviewer access and real provider export/plugin pilots are unfinished. Mobile viewport emulation was ineffective; do not report mobile visual verification.

## Remaining connector gates

The core Growth/Audience/Content release is live. Canva owner design creation, private metadata and PNG export passed with a synthetic creative; that Maple test item was archived. Figma OAuth is connected, but opening the company design workspace shows first-use onboarding with Terms acceptance. The terms confirmation question is pending; no agreement was accepted on the owner's behalf at that step.

Employee-wide vendor distribution is unfinished. Canva/Figma app review needs restricted reviewer access, listing artwork/video, appropriate terms/privacy coverage and truthful security/retention answers. See the vendor review pack and privacy addendum draft. No application was submitted for public review, no new scopes were requested, and no paid plan was purchased. Goal stays active for these external setup gates; do not report all employee connections ready.

## Completion audit: work still in progress

The checked items above record the shipped foundations; they do not close every requirement in the original sales direction. A follow-up audit identified these concrete gaps:

- [x] Add a Waiting for client queue based on the latest manually logged outcome, preserving assigned-lead restrictions.
- [x] Validate new assignments against effective sales permissions and account readiness; leave existing assignments unchanged unless explicitly edited.
- [x] Record import purpose in provenance without treating it as consent, and include scoped proposal drafting in sales role starting points without granting those roles to existing users.
- [x] Expose the original enquiry brief only through an explicitly linked, authorized lead.
- [x] Preserve a client-visible, immutable sales handoff for both new and existing clients, with separate commercial access and backup/restore coverage.
- [x] Protect unsaved provider URLs and reel scenes during stage, platform, format and browser-history navigation; require script text before declaring copy ready.
- [ ] Resolve sales-manager team visibility. Current scopes are all/own/project, not sales teams. The owner has been asked whether named sales teams are required initially; no broader access is granted while that choice is pending.
- [x] Verify and release this follow-up slice independently from `0a795c1`.

Figma first-use terms acceptance and vendor distribution remain separate unfinished gates. The owner Canva export pilot is complete; do not include it among untested operations. Automatic provider import, messaging and channel publishing remain outside these shipped capabilities.

Follow-up release `804f661` is live: 890 backend tests passed / 1 skipped, 41 local frontend helper tests, both builds, authenticated encrypted backups and seven-account checks passed. Browser Back cancellation preserved an unsaved link; client context panel and Waiting queue verified. See `docs/platform/releases/2026-12-03-sales-context-content-safety.md`. Goal remains active for the unresolved manager-scope decision and vendor setup/distribution gates.

## Restricted vendor review preparation

A separate synthetic review project and pre-created Canva/Figma items are ready. The owner UI downloaded the Figma fixture's two-slide editable JSON; this is Maple export evidence, not a Figma round-trip claim. Seven-account read checks returned two authorized Owner reads and twelve denied non-owner reads. No reviewer account or live grants were added.

Five local integration tests verify a minimal reviewer role: projects.read plus content.read/update/upload/download, with every role binding restricted to the one synthetic project. No fake Employee, membership or item assignment is necessary. These tests passed independently; they do not replace the eventual reviewer login and provider pilot. Canva's draft now has website, support, destination and synthetic test instructions saved. Listing media, walkthrough, legal coverage, reviewer provisioning and submission remain unfinished. Production remains at `804f661`; these documentation/test additions do not require a new deployment.

## Backup/privacy evidence follow-up

The vendor-data audit identified a legacy Growth cron job producing owner-only but unencrypted full database/configuration archives. Operations-only revision `72693b3` now encrypts new backups, authenticates each file before publication and preserves the original 02:15 UTC schedule. Real gzip/file-bundle checks, authenticated recovery and a MongoDB restore dry run passed; the installed wrapper completed a second real backup. No application restart or production restore occurred. Historical archives remain unchanged pending a separate retention/cleanup decision. A concrete unpublished Workspace Terms draft is also ready. Canva listing artwork still awaits public-logo upload approval; Figma onboarding terms and reviewer/distribution gates remain open.

A further Owner pilot linked a manually edited, company-owned synthetic Canva design to the isolated review item. Private metadata, PNG export/download and a fresh metadata read after a Canva rename all passed. The downloaded artifact was visually checked at 2400×1800. It remains walkthrough material; current listing guidelines require a less text-heavy, focused feature image. No staff permissions, client records, approvals, paid generation, publishing or review submissions changed. Public legal operator/contact/audience clarification is pending alongside the earlier logo-upload, Figma Terms and manager-scope questions.
