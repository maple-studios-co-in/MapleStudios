# Sales workspace first release implementation plan

**Goal:** Start the approved Audience/Growth direction with accountable assignments, a usable follow-up queue and durable contact preferences.

**Architecture:** Extend existing Leads and enquiry screens; retain lead stages and original enquiry records. Reuse Mongo campaign suppression from the newsletter CMS through a permissioned server bridge. Owner-wide visibility remains; assigned lead access must be checked by the backend.

**Stack:** Existing Next.js/React Maple UI, Express, MongoDB, Vitest. No new paid service.

**Spec:** ../specs/2026-12-03-sales-workspace-direction.md

User requested parallel implementation on 3 December. This is the first independently testable slice; proposal versioning, client conversion, mailbox timelines and sales WhatsApp permissions remain later work.

## Constraints

- Keep newsletter membership separate from sales stages; never auto-subscribe imports.
- Preserve legacy owners and stages; only stable account IDs establish assignment.
- No new outbound messages, live role grants or live migration as part of local implementation.
- Existing feature branch retained; no assistant branding in branches/commits.

## Tasks

- [x] Growth: extend backend leads model/schema/service/routes and growth Leads/LeadDrawer/ImportWizard with ownerId, validated assignee options and overdue/today/upcoming/unassigned queue filters. Preserve existing drawer and add compact Maple UI navigation. Test calendar boundaries and inactive/invalid assignees.
- [x] Access: allow only explicitly supported assigned read/update grants. Scope list/detail/update/notes/bulk queries. Keep export/import/assign/consent global-only. Review related outreach/segments/campaign/template routes for bypasses; test cross-rep denial and owner visibility.
- [x] Audience: label contact-form data as Enquiries, unify its permission gate, export only the filtered selection with server export checks. Keep legacy routes available.
- [x] Preferences: persist unsubscribe suppression before newsletter mutations, overlay effective preferences, block duplicate/reimport reactivation, and check suppression immediately before campaign send. Supply historical unsubscribe migration with dry-run default.
- [x] Engagement: prevent acquisition follow-ups resuming after replied leads advance stages, including manually logged outreach. Preserve evidence provenance.
- [ ] Integration: review independent diffs, run affected backend tests, frontend/backend builds/typechecks, inspect UI. Report local verification separately from production deployment.

## Review focus

- Foreign-owned lead reached through linked Outreach or template rendering.
- Newsletter unsubscribe while campaign message is queued.
- Historical unsubscribed JSON records before migration.
- Case/whitespace duplicate email and delete/recreate suppression persistence.
- Local day boundaries, missing next-action date, inactive assignee and legacy free-text owner.

Verification: independent diff review, targeted regression suites and both production builds passed. Authenticated visual smoke and production rollout remain pending; no claim of deployed usability.
