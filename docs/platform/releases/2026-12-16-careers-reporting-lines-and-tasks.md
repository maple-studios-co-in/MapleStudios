# Careers page, reporting lines and the redesigned tasks

Deployed 16 December 2026, 09:54 UTC at `a4fd816cf13dd28c244b3363ef50ba548d4410dc`, from `release/2026-12-16-careers-team-tasks`. Previous live revision: `955d7dbf954754d1617a0ac2eb634f78b37d0308` (the carousel picture tools). Full release: both builds swapped, both services restarted. No dependency change and no data migration. Approved by the owner in session ("Yes, release it all").

**The next release must be built on this one.** `955d7db` and this release are not in `feature/content-creative-agents`.

## What is in it

- **Careers** (`careers.md`): `/careers`, a page and form for each role, private applications with resumes, and Job applications in the admin. It publishes the first vacancy, UI/UX Designer. The privacy notice has a new section on applications.
- **Reporting lines** (`reporting-lines.md`): Reports to, the organisation chart, and managers as task reviewers. Nobody has a manager until one is set.
- **Tasks** (`tasks-workspace.md`): the board, list, side panel and My work.

Left out on purpose: `9d73ec7` on the feature branch, whose sample slides would have become public before their page exists.

## Checks

- **Server candidate.** 1,385 backend tests passed, 2 skipped across 124 files, none failed; both builds passed.
- **On the Mac.** 359 frontend tests. Backend: two failures, neither from this change. `content-research.test.ts` expects the computer to be on UTC. One document test lost its connection once and passed three times alone.
- **By hand, in local previews with made-up people**: applying, reviewing and deleting applications; setting managers; dragging, blocking, approving, returning, assigning and adding tasks; two people changing one task; phone widths.
- **Release.** No pending jobs, active writes or reservations; backups authenticated (`pre-carousel-a4fd816c`, `cms-a4fd816c.enc`); live access checks passed. Receipt: `/home/deploy/private/team-tasks-a4fd816c/`. Scripts: `/home/deploy/private/team-tasks-release/`.
- **After the release, from outside.** Public and admin pages answer 200; a missing role 404. The form refuses a missing consent, an incomplete PDF and another site's request. The general proxy refuses the application route. Signed-out requests for applications, tasks and employees get 401. No new web or API error.

## Not verified

- A complete application on the live site: only refused ones were sent, so nothing was stored.
- Any signed-in screen on the live site.

## Limits

- The server has 6.6 GB free. A release refuses to run under 4 GB.
- Production does not build database indexes by itself, so the two on job applications do not exist there. Lists work without them.

## Going back

`955d7db` ignores the new fields and records: managers and applications would be kept but not shown, and `/careers` would be gone.
