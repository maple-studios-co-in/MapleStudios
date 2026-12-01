# Employee Workspace Implementation Plan

> Execute inline with superpowers:executing-plans; independently review the completed security boundary before deployment.

**Goal:** Give each invited employee private login, personal work/attendance/documents, and onboard Keeri Phase 1 using existing project fields.
**Architecture:** Extend existing Express auth and team routes. Add a Member workspace in Next.js. Use existing BusinessWork milestones/tasks and memberships. Hashed, single-use setup tokens activate matching Member accounts; no automatic email sending.
**Tech Stack:** TypeScript, Next.js, Express, MongoDB/Mongoose, bcrypt, Vitest.
**Spec:** docs/superpowers/specs/2026-12-01-employee-workspace-design.md (approved December 1).

## Constraints and review focus
- 48-hour setup expiry, >=12-character passwords, fragment token and POST consumption, server-side ownership on every file.
- Test replay/concurrent use, reissue, deactivated employee, foreign document IDs, manager-note exposure, and inactive session revocation.
- Keep employee acceptance distinct from employer signatures. Only confirmed send state is recorded.
- Keeri is internal; memberships, dates and assignees unset. No GitHub issues. Content/media and WhatsApp stay disabled.
- Ruling: Mac storage refuses writes. Use isolated VPS checkout /home/deploy/maple-employee-workspace; production is not modified until verified. Include previously approved agency project feature because internal projects and undated tasks require it.

## Tasks
- [ ] Auth: add setup token fields to AdminUser; owner-only issue endpoint and single-use consume endpoint. Tests in employee-workspace.test.ts demonstrate expired/replayed/reissued token denial and no existing-password replacement.
- [ ] Personal data: add /team/self summary and /team/self/offers/:id/pdf|signed endpoints. Resolve employee by authenticated email; verify ownership and lifecycle before bytes. Exclude manager notes and history. Test cross-user denial and permitted PDF access; retain pending acceptance on upload.
- [ ] UI: /account/setup and /admin/my-workspace; profile, assigned task links, document downloads/returned-copy upload, onboarding progress and attendance link. Member navigation/landing uses this workspace. Owner Settings exposes setup-link issue/reissue; URLs never logged.
- [ ] Verification/release: backend integration tests/lint/build; frontend lint/build; independent review; production backup/isolated restore, project membership migration dry run/apply, release flags for project onboarding only, production health and authorization probes. Retain rollback artifacts.
- [ ] Data: deduplicate Keeri by title/repository; add 8 milestone groups with broad design/development tasks, expected outcomes, blank dates/assignees and future backlog. Create pending Member invitations for the two employees after release; keep links in protected files and prepare email drafts for explicit send approval.

## Evidence ledger
- Read Keeri architecture.md and rollout.md at main 6aac8e5 through signed-in GitHub UI; connector and CLI lack repository access.
- Source branch feature/employee-workspace is isolated from unfinished WhatsApp edits.
