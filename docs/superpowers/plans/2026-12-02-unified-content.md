# Unified Content Implementation Plan

**Goal:** Merge account management and publishing into the existing content workflow.
**Architecture:** A Content workspace wraps the existing project planner. A scoped read API supplies paginated publishing receipts. Existing item mutations and account APIs remain authoritative.
**Tech stack:** Next 15, React 19, shadcn UI, Express, MongoDB, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-02-unified-content-design.md`

## Constraints and review focus
- Preserve project and own-record visibility before pagination; never expose snapshots or credentials in the list.
- Social-only users must not trigger project/content APIs.
- Preserve OAuth result messages through old URL redirects.
- Preserve selected project and open the right content variant from publishing.
- No provider enablement, data migration or outbound posts.

## Steps
- [x] Add failing API tests to `backend/src/__tests__/content-publishing.test.ts`: project receipt list, own-record visibility, cross-project denial and pagination.
- [x] Add `GET /content/projects/:projectId/publishing` in `publishing.routes.ts`, using the existing policy scope filter before pagination.
- [x] Add ContentWorkspace, Channels and ProjectPublishing components. Reuse the planner/editor for production, approval and scheduling; retain read-only older records.
- [x] Remove duplicate navigation/composer; redirect old URLs and update OAuth/Settings links.
- [x] Run focused publishing/access tests, frontend/backend lint/type checks and builds. Inspect desktop/mobile UI and permission-limited accounts.
- [x] Commit, deploy using the existing protected release approach, and verify live route, API health and assets. Record results.

Execution: continue in the existing isolated `content-production` checkout, implementing inline under the user's existing authorization to use judgment on details.

## Release evidence

- Live implementation revision: `1dbc22c698aaaf920f384d503871ac0eedcbb2b8`; prior revision retained: `4da50fee1996c8b76e3f40264312bed6b515fa3c`.
- Node 22 server suite: 62 files, 581 passed, one skipped; backend lint/build and frontend build passed. Local full-suite failures were a timezone-dependent research expectation (passed with TZ=UTC) and the existing 2 GiB free-disk staging guard (R2 tests passed on the server).
- Isolated browser checks: owner tabs, approved-item editor, refreshing approved/published statuses, no duplicate composer/sidebar, read-only older history, old URL/OAuth-result redirect, mobile width, social-only access without content requests; zero page errors.
- Independent review fixes: no destination metadata for own-only readers without a visible item; publishing refresh reloads content items and receipts together. Both fixes rechecked.
- Production: owner, manager and assigned editor publishing reads passed; unrelated project and anonymous requests denied; existing access, generation and R2 checks passed. Frontend/API healthy after cutover.
- Publishing remains disabled pending provider connection. No content/account data migration or outbound publication.
