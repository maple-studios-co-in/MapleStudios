# Employee workspace release — 1 December 2026

Branch: feature/employee-workspace. Base: deployed b75af64 plus previously approved agency workspace code (3dee7c8). Unfinished WhatsApp connector changes are excluded.

## Decisions and validation

- The user approved existing-login Member workspaces and activation. Project onboarding is enabled because Keeri requires internal, undated projects and task/milestone groups. Content planning and media upload flags remain off.
- Mac disk exhaustion prevented writes. Work was isolated in /home/deploy/maple-employee-workspace on the VPS; no Mac cleanup or deletion was performed. Production stayed unchanged during implementation/testing.
- Backend: 263 tests pass across 24 files, including an actual guarded MongoDB dump/restore, invitation replay/reissue/cancellation/expiry, ownership denial, proxy bounds and personal PDF headers, task/deliverable membership revocation. Lint and TypeScript build pass.
- Frontend: lint and production build pass with project onboarding enabled and content disabled. Running isolated browser preview verifies individual Member sign-in, automatic My workspace landing, limited navigation and assigned task plus deliverable rendering.
- Independent final review found mixed-case upload matching and missing deliverables; both were reproduced by failing tests, corrected and verified. Personal PDF sandbox/nosniff headers were also preserved. Focused re-review has no remaining high/medium findings.
- A private pre-release database archive was restored into an isolated loopback MongoDB instance. All 25 collection counts match; raw BSON digests of employees, offers, accounts and projects match. Membership migration dry-run/apply on that restore found zero eligible rows. This release check is not evidence of off-server encrypted backup activation.
- Current production inventory contains zero projects, so no existing Keeri duplicate was found. The idempotent onboarding script repeats this check before writing and stops on ambiguous matches. It creates 8 Phase 1 milestones / 18 tasks plus a distinct future-phase milestone / 5 backlog tasks; no responsibilities or dates are inferred.
- Employee documents are the existing imported employer-signed files. No offer is treated as employee-accepted. Setup completion is separate from employment acceptance.

## Delivery and rollback

Preserve production builds, dependencies and environment files before switching the matching API/web artifacts. Run readiness/public route checks before onboarding records or issuing links. Preserve database writes on rollback; older project code cannot interpret new internal/undated records safely. Feature flags may be disabled while keeping membership-aware code.

Setup links expire in 48 hours and use a fragment; only hashes are retained by application storage. Account credentials are chosen by each employee. Pending accounts cannot sign in. Owner Settings can cancel/reissue invitations. No invitation emails are sent without explicit send authorization.

Operational receipts and the restricted database archive are kept under /home/deploy/private/employee-onboarding-20261201 on the VPS. No recovery credentials are written to the Mac.
