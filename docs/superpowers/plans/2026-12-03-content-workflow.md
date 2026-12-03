# Content Workflow Implementation Plan

**Goal:** Unblock creative review and simplify content planning and collaboration.
**Architecture:** Reuse content/idea collections and scoped access; add narrow item operations and server-derived readiness. Existing shadcn components render separate workflow views.
**Tech stack:** Next.js, React, Express, MongoDB, Vitest.
**Spec:** ../specs/2026-12-03-content-workflow-design.md

The user authorized proceeding with the selected view structure and working result. Implement in this session, then review and deploy after verification.

## Constraints and review focus

- No hard deletion, media loss, automatic submission or broadened review/publish permissions.
- Preserve revision conflicts and historical approvals when changing format/platform.
- Handoff authorization must use the pre-change owner, then remove former own-only edit access.
- Dismissal must not race generation or change an already-created production item.
- Restore legacy dismissed topics; filter before pagination; keep manual input across failed saves.
- Keep upload/unsaved-change feedback visible and preserve content deep links.

## Tasks

- [x] Add failing integration tests for readiness and corrected format, dismiss/restore concurrency and handoff/delivery permissions.
- [x] Implement `submissionIssues(item, variant)` in content/workflow.ts and expose `reviewReadiness` in item responses. Add item delivery and handoff endpoints, update route inventory and linked task synchronization.
- [x] Extend idea-crud.routes.ts with revisioned dismiss/restore and paginated state/search filters; retire the old unversioned dismiss route.
- [x] Replace long topic inbox with compact cards and a topic detail sheet; primary Add topic, Dismissed/Restore, editable manual brief and history/feedback.
- [x] Separate workflow views in ContentWorkspace/ContentPlanner; improve review queue and production cards. Add maker controls and actionable readiness in ItemEditor.
- [x] Run focused regression tests, full backend suite, frontend/backend lint and builds. Review permissions and conflict paths.
- [ ] Build an isolated server candidate, retain rollback builds, deploy and verify live health, read-only data and visible UI.

Local validation: 64 backend suites / 592 tests pass on Node 22; frontend/backend lint, types and builds pass. Independent review findings (retry locking, global unsaved state, request sequencing, pagination, successful-save refresh errors) resolved. Project overview simplification included and checked. Production verification pending.
