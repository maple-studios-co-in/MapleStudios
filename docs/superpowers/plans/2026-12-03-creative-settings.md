# Maple Creative Settings Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation with a final independent review.

**Goal:** Set up the five approved creative settings areas with real generation behavior and permission boundaries.
**Architecture:** Project profiles and explicit learning rules in content_studio_settings; existing global providers/budget and RBAC editors remain authoritative.
**Tech Stack:** Express, MongoDB, Zod, Next/React and existing Maple components.
**Spec:** docs/superpowers/specs/2026-12-03-creative-settings-design.md

## Global constraints
No paid calls, no new infrastructure, no budget increases. Preserve existing untracked artifacts. Use feature branches. Project controls never grant permissions.

## Review focus
Cross-project leakage; pending learning entering prompts; stale setting/job races; accidental paid images from defaults; misleading client-generation or template availability.

### Task 1: Scoped creative profiles and approved guidance
- [x] Add backend creative-settings module and routes with strict validation, current RBAC checks, project state checks and optimistic revisions.
- [x] Test cross-project authorization, candidate/active/suspended rules, invalid URLs and stale updates.
- [x] Add three built-in reference art directions.

### Task 2: Generation wiring
- [x] Apply saved defaults, scoped context and guidance to carousel jobs; preserve reusable assets; hash profile changes.
- [x] Test settings context, empty paid-image default and protection of existing media.

### Task 3: Five-area settings workspace
- [x] Implement scoped project selector, brand/default forms, learning proposal/review, effective review permissions and existing model/budget editors.
- [x] Initialize carousel UI from saved defaults, retaining user changes after load.

### Task 4: Verification and release
- [ ] Focused tests, full backend suite, frontend/backend builds, lint, independent review.
- [ ] Reuse guarded encrypted backup/deployment procedure if available; verify current release and browser behavior. Otherwise report the exact blocker.
