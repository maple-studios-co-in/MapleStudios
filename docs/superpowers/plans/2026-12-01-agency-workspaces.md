# Agency workspaces implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Deliver project/client onboarding and a visual private editorial workspace with a reusable shadcn-based UI library.
**Architecture:** Extend existing business models and explicit role-safe DTOs. Add content collections, per-variant review snapshots and authenticated GridFS storage. Keep provider publishing separate from editorial status.
**Tech Stack:** Next.js 15, React 19, Tailwind 4, local shadcn/Radix primitives, Express, Mongoose, MongoDB/GridFS, Vitest.
**Spec:** docs/superpowers/specs/2026-12-01-agency-workspaces-design.md (approved 1 December; user subsequently requested shadcn styling and owned reusable UI components).

## Global Constraints
- Use feature/ branches and descriptive commits without assistant branding.
- Preserve existing client documents, approvals, offers/payroll and legacy social schedules.
- No real client records, posts, messages, invitations or production changes from local implementation.
- Individual-account authorization on every route, asset and list. Legacy project assignments become contributors; viewer demotion must remove edit rights.
- Owner/Admin preserve global access; active Member requires active Employee and project membership.
- No secrets in project inventory. All live connector statuses remain unverified/manual.
- Approved UI override: use shadcn neutral/New York conventions and accessible Radix controls; own source in src/components/ui. Scope styles to administration, preserve public site.
- Private assets: JPEG/PNG/WebP/PDF/MP4, 25 MiB cap, at most 10 assets per variant, quota; private uploads disabled in production pending encrypted backup/recovery gate.

## Review Focus
- Old project membership cannot bypass revoked/viewer roles (Task 1).
- Internal projects cannot enter client invoice/agreement generation (Task 1).
- Editing one channel never rewrites another published snapshot (Task 2).
- Upload abort/oversize/revocation cannot leave readable or unaccounted data (Task 2).
- Dialogs, calendars and boards remain usable with keyboard and narrow screens (Tasks 3–4).

## Shared interface contract
Project agent produces exports from business.access.ts:
`projectRole(req, project): 'lead' | 'contributor' | 'viewer'` (call only after projectFor).
`projectFor(req, projectId)` retains existing async accessible-project lookup.
`projectCapabilities(req, project)` returns {managePlan,contribute,reviewContent,manageMembers,viewInfrastructure} booleans.
Existing projects APIs remain /business; project list DTO includes memberships [{userId,role}], kind and capabilities. Global /business/people remains managers only; GET /business/projects/:id/people returns eligible project teammates to members.
Content agent owns backend/src/modules/content/* and exports contentRoutes (mounted /content). It writes docs/platform/content-workspace-api.md with exact DTO/API contract before the UI task.
Root owns routes.ts, app.ts middleware integration, navigation/proxy allowlists and final integration. Agents do not edit those files.
UI library agent owns src/components/ui, components.json, src/lib/utils.ts (preserve existing exports), globals.css scoped tokens, package manifests, component reference docs/demo. Standard shadcn exports Button/Input/Textarea/Label/Badge/Card/Tabs/Dialog/Sheet/Select/Checkbox/Progress/Separator/Table/Tooltip/Skeleton; portal theme inherits neutral tokens without modifying public theme.

### Task 1: Client/project onboarding and daily work
Files: backend/src/modules/business/{business.model,business.schema,business.access,projects.routes,documents.service}.ts; new workspace task/milestone routes/models; src/components/pages/admin/business/{api,Clients,Projects,ProjectDetail}.tsx/ts plus new components; migration and tests.
Consumes shared contract; produces projectRole, projectCapabilities, projectFor, project people endpoint.
- [x] Add failing tests for internal projects, scoped memberships/viewer demotion, active accounts, tasks and inventory safety; run targeted vitest to confirm failures.
- [x] Implement additive contact/checklist/project kind/draft dates/inventory, authoritative membership and role-safe DTOs; internal document guard; milestone/tasks with revision history and explicit completion review.
- [x] Implement repeatable dry-run/apply migration without granting new privileges.
- [x] Extend project/client UI with visual onboarding steps, project summaries, tabs, task board, member-role controls and inventory forms using shared UI primitives. Preserve existing deliverables/documents.
- [x] Run projects/documents/new tests, lint and typecheck. Report exact endpoints and limitations.

### Task 2: Content backend and private review assets
Files: backend/src/modules/content/*; backend/src/__tests__/content*.test.ts; docs/platform/content-workspace-api.md; operations/content/*.
Consumes projectFor and projectRole; produces contentRoutes and API contract.
- [x] Add failing tests for scoped lists, review state machine, self-review denial/owner override reason, variant edits and immutable publication; run tests to see expected failure.
- [x] Implement items/variants, assignees, safe comments/history, per-variant submission snapshots, strict revision checks, manual publication records and archive behavior. Assignment validation checks project membership and active accounts.
- [x] Implement streaming private GridFS uploads/downloads, signatures/type/size limits, reservations/quota, interruption cleanup and access revocation; disabled-by-default production upload gate.
- [x] Implement content-write backup maintenance gate and safe maintenance/restore verification commands; ordinary dumps alone must not claim media consistency.
- [x] Run backend scoped tests and typecheck; document raw upload bypass needs for root integration.

### Task 3: Owned shadcn UI foundation
Files: components.json; package.json/lock; src/components/ui/*; src/lib/utils.ts; src/app/globals.css; docs/ui-library.md; /admin/components demonstration.
- [x] Read official shadcn registry source, preserve upstream license, add only needed accessible primitives/dependencies and scoped neutral theme.
- [x] Provide standard shadcn interfaces named in shared contract; no hand-rolled focus traps or arbitrary theme leaks.
- [x] Build an interactive component demonstration showing controls, states and keyboard behavior.
- [x] Run frontend typecheck/lint and verify public theme unaffected; hand off exports to both workspace workers.

### Task 4: Content workspace UI and integration
Files: src/components/pages/admin/content/*; src/app/admin/content/*; src/components/pages/admin/AdminShell.tsx; src/app/api/admin gateway routes; backend/src/{routes,app}.ts.
Consumes content API contract and standard shared UI library.
- [x] Build calendar month/week with keyboard date controls, board/list/My work, project/channel/assignee/status filters and unscheduled backlog.
- [x] Build item detail/creation forms, channel tabs, editor assignments, comments, previews, upload progress and version-aware review/publication controls. No fake live data or publishing success.
- [x] Integrate member navigation, scoped request proxy, upload limits/binary headers and backend routes. Preserve auth and role checks.
- [x] Test real local synthetic manager/member workflows, cross-project isolation, edit-invalidates-approval, asset permissions and mobile/keyboard flows.
- [x] Run complete backend tests and frontend/backend lint/typecheck/build. Review immutable diff and fix findings. Record rollout flags, migration and remaining operational activation gates.

## Execution rulings
User explicitly asked parallel work and approved implementation. Run disjoint task owners concurrently despite generic skill sequential default; shared integration files belong to root. No further plan approval is needed. Existing linked feature worktree verified. Do not create another checkout or alter unrelated pending work. No production deployment until checks and operational prerequisites are satisfied.

## Verification outcome

Implemented and reviewed on `feature/agency-workspaces`. Final scoped rereview passed, including rollout guard, scope archive and milestone-label fixes. Actual local browser checks covered owner content review, draft retention, contributor task submission, keyboard navigation and narrow layouts. Permission/upload/recovery edge cases are exercised by automated integration tests. No production migration, deployment or provider publishing was performed. See `docs/platform/agency-workspaces-rollout.md` for activation gates.
