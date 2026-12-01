# Platform Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Owner-configurable custom roles with complete action and record enforcement throughout Maple Studios.
**Architecture:** Mongo role definitions and explicit scope-bound account assignments, one permission resolver, Express and Next enforcement, server-derived UI capabilities. Preserve protected Owner and existing data/workflow invariants.
**Tech Stack:** Existing TypeScript/Express/Mongoose/Next/React/Vitest; no external identity vendor.
**Spec:** ../specs/2026-12-01-platform-access-design.md (approved).

## Global Constraints
- Owner alone manages access-control operations. No per-person overrides.
- Multiple role grants union per action; named-project bindings cap every grant, including all/own.
- Reject named-project assignments for resources with no project relationship.
- Protect current owner, final active owner, pending invitations and immediate revocation.
- All protected API routes, files, exports, mixed-action bodies and aggregates need authorization.
- No production deployment/migration without parent coordination and verified rollback.
- Generation worker/UI is handled by parent; R2 assets/storage by r2_setup. Do not overwrite those files.

## Review Focus
- A broad read grant must not broaden narrow write scope (Task 1).
- Role replacement or account disable during a request/job must block later effects (Tasks 1,2).
- Nested child ids, exports and dashboard counts must not leak outside scope (Task 2).
- Publishing or assignment encoded in PATCH must require its action (Task 2).
- Member content navigation must become usable without granting HR/payroll access (Task 3).

## Task 1: Central policy, persistence and owner management
**Files:** create backend/src/modules/access/{catalog,model,policy,routes,migrate}.ts; modify auth/admin.model.ts, auth.routes.ts, middleware/auth.ts, routes.ts; tests backend/src/__tests__/access-policy.test.ts and access-routes.test.ts.
**Interfaces:** export async `can(req,resource,action,context?)`, `assertPermission(req,resource,action,context?)`, `canAny(req,resource,action)` from modules/access/policy.ts. Context `{projectId?:string,ownerId?:string,employeeId?:string}`. Resolve current project membership server-side, never from caller claims. Catalog action keys include generation.read/update/run/costs, references.read/create/update/delete, learning.read/propose/activate/rollback, content.read/create/update/delete/review/assign/upload/download/submit, ideas.read/create/update/delete/select, plus all spec module actions. `req` has authenticated admin. API /auth/me/adminWire includes `permissions:Record<string,string[]>` coarse available action summaries for navigation only; server still scopes each request.
- [x] Write and observe failing tests for role CRUD, own/project/all, binding intersection, multi-role action isolation, invalid grants, last-owner race, assigned-role deletion, immediate revocation and audits.
- [x] Implement role/policy schemas, CAS mutations with durable audit, read/action helpers, versioned idempotent baseline migration and owner-only role/assignment API.
- [x] Run focused tests and backend lint/typecheck; commit only task files.
- [ ] Verify the final integrated backend build (release gate retained in Task 4).

## Task 2: Enforce resources and complete CRUD lifecycles
**Files:** business/team/growth/studio/social route/services, new lifecycle helpers; Next CMS guard and handlers; tests access-coverage.test.ts and domain regression tests. Inventory docs/platform/rbac-route-inventory.md.
**Interfaces:** consume Task1 policy; expose exact route/action manifest and explicit public exceptions. Generation routes/assets files coordinated with parent/R2 rather than edited concurrently.
- [x] Add negative integration tests for each module plus mixed publish/schedule fields, child-id substitution, bulk side effects, file downloads and aggregate leakage; observe failures.
- [x] Replace legacy broad role gates with resource/action checks and scoped list filters/field redaction; check every existing protected endpoint.
- [x] Add missing mutable CRUD/archive/restore operations with dependencies, immutable/final-record restrictions and revisions. Explicitly represent unsupported immutable operations.
- [x] Recheck actors in workers/OAuth completion; block unlinked unapproved social publishing and audit queued migration pauses without deleting drafts/history.
- [ ] Run full backend suite and CMS access tests, lint/build, commit task files.

## Task 3: Settings, permission editor and permission-aware navigation/actions
**Files:** AdminShell.tsx, cms/Settings.tsx, src/lib/admin/{permissions,access-policy}.ts, new settings/{AccessSettings,RoleEditor}.tsx and affected admin components.
**Interfaces:** `canAccess(account,resource,action):boolean` in src/lib/admin/permissions.ts uses account.permissions; Owner returns true. Settings mounts default `ContentGenerationSettings` from ../settings/ContentGenerationSettings (parent owns this file), conditionally via generation.read capability. Use headings Settings; Your account; People & access; Roles & permissions; Content generation; References & learning; Integrations. Parent generation component may render its own tabs for latter reference/learning sections.
- [x] Add tests for permission-derived navigation/direct page gates and denied write controls; observe failure.
- [x] Build role CRUD/duplicate/assignment/editor/preview with reusable components and record scope controls; settings sections authorized individually.
- [x] Rename nav Content and Publishing, fix member Content visibility with capabilities; replace module hardcoded role checks and hide denied actions before fetching forbidden data.
- [ ] Frontend lint/typecheck/build and live-like owner/content manager/editor/finance UI checks; commit.

## Task 4: Migration and integration release
- [x] Inventory production accounts/project roles and preserve intended access in a read-only dry-run report; no unrelated privilege expansion.
- [ ] Backup DB/CMS and pause relevant mutations for cutover.
- [ ] Integrate parent generation and R2 changes, run full suite/build, independent whole-branch review and fix material findings.
- [ ] Coordinate source/artifact/policy migration with parent, verify rollback and live owner/member/denial paths, then enable.
- [x] Document exact coverage and remaining external account/auth blockers. Never claim full RBAC for a partial route inventory.

## Verified implementation checkpoint

Commits: `d161696` central roles/policy/migration, `e752cdf` Settings/navigation/record controls, `f709374` scoped domain enforcement and lifecycle evidence. Independent growth, editorial and CMS contributions are tracked in the branch history and `docs/platform/access-coverage.md`.

A frozen isolated snapshot passed backend typecheck/lint and 93 focused domain/access tests. The final catalog cleanup passed policy/migration/manifest tests (10 tests). Frontend full lint/typecheck passed. New bounded upload proxy regression tests passed 4/4 after observed failures; proxy backend/frontend typechecks and focused lint passed (`00d8069`). The first synthetic negative-stream test was corrected to be finite; an orphan test worker caused memory pressure and was terminated by the release coordinator, who verified public HTTP 200 recovery. It is not part of the production implementation.

The coordinator's combined suite before the final upload additions reported 437 passed, one failed and one skipped; that failed editorial-lock fixture is being addressed. This is not a final suite pass. The five new resumable upload endpoints passed the exact-manifest check (2/2 tests): 243 registered endpoints, 233 protected and 10 explicit public. Final combined suite/build, whole-branch release review, live-like role UI smoke, backup/rollback verification and production migration remain unchecked above. The production access dry run was read-only; no migration or deployment was performed by this workstream.

## Production completion

The parent completed the combined release and live permission checks. See
`docs/platform/2026-12-01-access-content-release.md` for exact revisions, 469-test
full-suite evidence, final targeted regressions, role UI checks, backups,
migration and production denials. The pre-access source ref and matching
artifacts/database/CMS backups are retained. Publishing connection limitations
remain explicit in the release record.
