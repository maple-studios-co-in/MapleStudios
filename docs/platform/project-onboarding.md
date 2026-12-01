# Project onboarding rollout

The API reads `PROJECT_ONBOARDING_ENABLED`. The web build reads `NEXT_PUBLIC_PROJECT_ONBOARDING_ENABLED`. In production both require the literal value `true`. Elsewhere they default on unless set to `false`. Set the pair together and rebuild the web app when changing the frontend setting. The shared project membership policy and scoped people lookup continue to operate independently, including when only the content workspace is enabled.

## Migration

Back up the database and validate the restore into an isolated database before applying. From the backend directory, run `npx tsx src/scripts/migrate-project-memberships.ts` to count records missing memberships. Supply the intended MongoDB configuration and use `--apply` to convert each existing flat assignment to a contributor membership. No lead is inferred. Run dry-run again to verify zero eligible records. A concurrent change to an assignment skips that record, so run again if the count remains nonzero. The migration retains original assignment IDs and increments the record revision.

An absent memberships array permits the old contributor lookup. An explicitly empty array revokes access. Only active employees with active individual accounts may participate as members. Organization owners and administrators keep global access, including without employee records. New projects can start as drafts with no dates. A project needs a lead, scope and both dates to start active work. Existing active projects continue to open without a fabricated lead.

## Rollback

Disable the project feature in the API and web build while retaining the membership-aware server. Old application versions assume a client and dates and can grant updates from flat assignment IDs. Before restoring an older build, reconcile internal and undated projects, viewer restrictions and post-migration data against a verified backup. A database restore to the migration snapshot loses later writes unless they are reconciled separately.

## Work routes

Within `/api/v1/business/projects/:id`, GET and POST `/tasks` and `/milestones` list and create work. PATCH `/tasks/:workId` or `/milestones/:workId` requires the current integer revision. Project leads and organization managers plan work. An assigned contributor submits their task by setting status to `in-review`. A lead or manager accepts that revision by setting status to `done`. Comments do not require a status transition. Task references are manual and are never fetched.

Board lists accept `page` and `limit` (default 30, maximum 100). They return summary fields, the total number completed and pagination metadata. GET an individual task or milestone to retrieve editable fields. Append `/history?page=1&limit=10` for newest-first history. Project detail includes revisioned scope changes with the editor, timestamp and previous and updated text.

## Project scope history

Project detail includes the ten most recent scope edits. Older revisions are available to current project readers from `GET /api/v1/business/projects/:id/scope-history?before=<revision>` in descending pages of ten. The project stores the current scope and its newest audit entry in the same revision-checked update. Before pruning its recent history, the server copies previously committed entries to the BusinessScopeArchive collection using a stable project/revision key. An interrupted copy can be retried. Include this collection alongside projects in database backups.
