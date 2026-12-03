# Sales context and Content editing safety

Status: implementation and verification in progress on `feature/content-creative-agents`. This document is not a deployment claim. The current live application remains `0a795c1` until the release evidence below is completed.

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
- Assignment/import, proposal, sales-context and recovery tests passed locally. Full integrated backend tests, both production builds and live smoke checks remain required.
- The client handoff collection requires explicit encrypted-backup inventory and restore validation. The release must create its indexes without dropping existing indexes.
- Preserve existing encrypted backups and rollback builds. Do not change live employee grants, send outreach, create client approvals, run paid generation or publish social posts as test actions.

## Evidence

To be completed after immutable-candidate verification and rollout. Vendor app publication and Figma first-use setup remain separate from this application release.
