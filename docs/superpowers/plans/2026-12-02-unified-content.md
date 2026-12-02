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
- [ ] Add failing API tests to `backend/src/__tests__/content-publishing.test.ts`: project receipt list, own-record visibility, cross-project denial and pagination.
- [ ] Add `GET /content/projects/:projectId/publishing` in `publishing.routes.ts`, using the existing policy scope filter before pagination.
- [ ] Add ContentWorkspace, Channels and ProjectPublishing components. Reuse the planner/editor for production, approval and scheduling; retain read-only older records.
- [ ] Remove duplicate navigation/composer; redirect old URLs and update OAuth/Settings links.
- [ ] Run focused publishing/access tests, frontend/backend lint/type checks and builds. Inspect desktop/mobile UI and permission-limited accounts.
- [ ] Commit, deploy using the existing protected release approach, and verify live route, API health and assets. Record results.

Execution: continue in the existing isolated `content-production` checkout, implementing inline under the user's existing authorization to use judgment on details.
