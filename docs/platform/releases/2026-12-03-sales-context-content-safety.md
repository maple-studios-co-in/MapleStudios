# Sales context and Content editing safety

Deployed 3 December 2026 at `804f6612a429f13d726e7d4133f909eb3664bcd0`, from `feature/content-creative-agents`. Previous live revision: `0a795c1bc65517bc094921f7cfbd1afdcfb6b639`.

## Changes

- **Waiting for client** shows open leads whose latest manually recorded follow-up outcome is Waiting. Backdated discussions do not override the order in which outcomes were recorded. Assigned-user filters apply before counts and pagination.
- New assignments require an active account with completed setup and effective permission to read and update its assigned leads. Editing unrelated fields does not invalidate an earlier assignment. Creating a role preset does not apply it to an employee.
- CSV imports record purpose in each applied batch activity. The new wizard requires purpose; older API clients can omit it. Skipped duplicates remain untouched. Purpose does not establish consent or buying interest.
- Sales Rep and Sales Manager starting points include proposal drafting only. Issuing, accepting, exporting, converting and sending remain separate permissions. The manager starting point is explicitly company-wide; named sales-team scope remains unresolved.
- Original enquiries are available through the explicitly linked lead, with original sender and link attribution. This grants no access to unrelated inbox messages.
- Completed conversions preserve accepted scope, contact and source context in a separate client handoff snapshot. Operational client fields and project memberships remain separate. Commercial terms and approval evidence require commercial read access.
- Content keeps typed design URLs through unrelated saves, confirms discarding edits when changing platforms or reel format, guards browser navigation, and requires script text before treating copy as ready. Review and publication are still explicit.

## Verification and release gates

- Local frontend helper and role tests passed 41/41. Independent review found direct-entry and same-path browser-history edge cases plus explicit URL-discard reset; all were fixed with regression checks.
- Assignment/import, proposal, sales-context and recovery tests passed locally. The full isolated backend run passed 92 files: 890 tests passed, 1 skipped. Both production builds passed.
- Schema 8 authenticates client handoff records and validates their parent relationships. The release created the handoff and enquiry lookup indexes without dropping existing indexes.
- Preserve existing encrypted backups and rollback builds. Do not change live employee grants, send outreach, create client approvals, run paid generation or publish social posts as test actions.

## Evidence

Encrypted CMS and database/media backups authenticated before the code swap. Web/API readiness and seven-account live checks passed. The new enquiry/client context checks recorded 2 authorized reads and 12 permission denials; unauthenticated calls were rejected. Existing employee grants were unchanged. The release write pause was cleared.

Live browser checks confirmed the Waiting for client queue, the accepted-sales-handoff client panel, and cancelling Back with a typed design URL preserved the draft. The temporary unsaved URL was explicitly discarded; no saved content, client record, approval or publishing action changed. The Content board retained seven active creatives. Mobile visual testing was not performed.

Evidence: `/home/deploy/private/content-studio-804f6612/` contains the release receipt and access checks; `/home/deploy/private/sales-context-release/` contains build/test/reconciliation logs. Backups: `pre-carousel-804f6612.archive.gz.backup` and `cms-804f6612.enc`. The pre-release database archive uses the previous schema 7 because it predates capsule data; future capsule backups require schema 8. Retained rollback code/builds do not imply older tooling can safely manage newly created capsule data.

Independent review fixed the browser direct-entry/same-path navigation cases, explicit URL-discard reset, and legacy handoff retry retention before client writes. Regression tests cover both deletion/retention race orderings.

A guessed public `/api/healthz` path returned 404; it is not the service health endpoint. Verified loopback API readiness and actual public authenticated application routes passed.

Vendor app publication, Figma first-use Terms acceptance and the sales-manager team-scope decision remain open. Neither vendor app was submitted for review, and the creative privacy addendum remains unpublished.
