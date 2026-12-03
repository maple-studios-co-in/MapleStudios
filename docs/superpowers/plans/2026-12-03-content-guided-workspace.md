# Guided Content Workspace Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation and a fresh whole-branch review.

**Goal:** Separate creative configuration and make production a visual, guided process.
**Architecture:** Keep existing backend workflow and React editors. Add permission-aware settings route, stage navigation around the existing item editor and persistent carousel panels.
**Tech Stack:** Next.js, React, existing Maple/Radix components, TypeScript.
**Spec:** docs/superpowers/specs/2026-12-03-content-guided-workspace-design.md

## Global constraints
No provider calls or publishing in tests. No new dependencies or permissions. Preserve media, existing drafts, dirty-state guards and all mutation handlers. Branch feature/content-guided-workspace. Existing artifacts are unrelated.

## Review focus
- Multi-platform creative: switching stage must keep the selected channel.
- Unsaved script/settings: switching panels preserves edits and leaving warns.
- Read-only and scoped members: navigation cannot grant API access.
- Non-carousel creative: Design opens assets rather than forcing a carousel.
- Approved/published data: stage labels must not imply approval based on render success.

### Task 1: Dedicated creative settings
Files: app/admin/content/settings/page.tsx; settings/CreativeSettings.tsx; cms/Settings.tsx; content/ContentWorkspace.tsx; lib/admin/permissions.ts.
- [x] Move creative forms into a dedicated route, restore company role editor to general Settings, add permission-aware links.
- [x] Preserve validated project context and protect unsaved navigation.
- [x] Typecheck and verify permission routing with scoped account fixtures.

### Task 2: Guided creative stages
Files: content/CreativeFlow.tsx; content/creative-flow.ts; content/ItemEditor.tsx; content/ContentPlanner.tsx.
Interfaces: CreativeStage = brief | script | design | review | publish; stage facts derive from selected Variant and saved Item, not estimates.
- [x] Add pure stage facts tests for empty/multi-channel/non-carousel/review/published cases, observe failure.
- [x] Implement flow and drawer navigation; retain editor form mounts, selected channel and workflow actions.
- [x] Add real production stage counters without inferring unavailable script/asset fields.
- [x] Run targeted tests and typecheck.

### Task 3: Carousel panels
Files: content/CarouselStudio.tsx.
- [x] Group existing code into Create, Edit slides, Results and Export; keep inactive sections mounted and all controls reachable.
- [x] Show job transitions and route queued results to Results; save/apply remain explicit.
- [x] Run existing carousel UI tests, lint and production build.

### Task 4: Review and release
- [x] Fresh independent review; fix important findings.
- [x] Candidate build, guarded backup/release, permission/live checks.
- [x] Browser check settings relocation, stage routing, preserved edits and narrow layout; record release evidence.

## Execution ledger
Approval: user said “start it then” after the written design. Native implementation continues the established execution method; no additional process approval required.
Ruling: presentation-only routing uses real saved facts; no new backend state machine.

Verification: 12 focused tests, 5 route-access checks, TypeScript, scoped lint and both production builds passed. Independent review identified and verified fixes for cross-view filters, Back navigation and project context. Browser confirmed settings separation, dirty Back cancellation/confirmation, discard, preserved script across stages, non-carousel uploads, carousel panels, LinkedIn selection, retained calendar data and a 390px drawer without overflow. No saved production edits or paid calls were made.
Ruling: pending content job blocked combined release; verified frontend/docs-only diff permits web-only deployment while preserving API/worker processes. This narrower release was independently reviewed.
