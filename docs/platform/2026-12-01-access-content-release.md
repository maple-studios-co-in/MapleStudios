# Access, researched content and private upload release

## Scope and operating limits

Owner-managed custom roles use separate CRUD and workflow grants, with own,
project and all-record scopes. Named project bindings cap every grant. Content
Manager access is bound to Marketing; editor/designer access follows assigned
work. Generation controls, research, reference snapshots and the learning library
are in Settings. Main Content navigation contains topics and production work.

The existing daily schedule remains ten topics at 09:00 Asia/Kolkata with a
US$10 monthly platform budget. Claude credentials remain server-side and usable
only for the Marketing project. OpenAI is offered when its separate key is
configured. Inferred learning rules require review and activation; source docs
are snapshots, not a Google Drive synchronization service. Publication still
requires the approved-content/account integration before automatic delivery is
enabled; this release preserves drafts and blocks unlinked publishing.

MP4 uploads support 250 MiB files, split into 8 MiB chunks. Images and PDFs retain
the 25 MiB limit. Checksums cover individual chunks and the complete file. Only a
fully verified asset becomes available to attach for review. A browser checkpoint
contains session metadata, not file bytes; after leaving the page, select the
same original file to resume. Incomplete sessions expire after 24 hours.

The existing workspace quota is 1 GiB total, including reserved incomplete
uploads. R2 stores private objects and encrypted backups; a GridFS recovery copy
remains on the server. This release therefore does not reduce local media usage.
Do not increase the total quota without accounting for local media, seven daily
backup copies and available disk. The R2 credential remains restricted to the
bucket and production server IPv4; client browsers never receive it.

## Release verification and cutover

The final combined source must pass the full backend suite, backend build/lint,
and production frontend build/lint. Verification jobs run sequentially with a
bounded Node heap; a runaway test was terminated during preparation and public
HTTP service was checked afterward. Real 200 MiB upload/readback and paused
upload backup/restore evidence are required before activation.

The production nginx limit was raised by the owner to 26 MiB. Configuration
validation passed and a 3 MiB unauthenticated request reached the application
(401, not 413). Chunk completion returns an asynchronous status; the client polls
while verification and private R2 storage finish, avoiding a single 200 MiB HTTP
request or a long synchronous web-proxy response.

Before migration, retain the matching source, Next/Express build artifacts,
frontend/backend dependencies, environment, cron, encrypted database dump and
encrypted file-backed CMS archive. Confirm there are no queued/running/applying
content jobs or active writes. Stop web/API for the coordinated cutover. Review
the final access dry-run, migrate preserved account/project assignments, record
owner authorization for the existing scheduler, and pause unlinked social jobs.

Start the API with scheduling disabled; verify owner access, manager project
approval, editor own-record editing, payroll/cost/cross-project denial and
private R2 configuration. Enable the existing scheduler and replace only the
nightly backup command with `backup-r2.sh`, retaining its schedule. Then start
Next and verify public pages. No delivery claim is valid until these live checks
have passed.

Rollback must keep the schema, code and dependencies aligned. Before any
migration, artifact/environment rollback is sufficient. Once migration starts,
stop services and reconcile using the matching encrypted database and CMS
snapshot; never serve the old role-only API against newly assigned permissions.
After reopening the site, preserve new writes and reconcile rather than blindly
restoring an older database. See `operations/access/README.md`.

## Evidence status

Preparation and focused checks are recorded in the implementation plans and
private release receipts. This document is a runbook, not a declaration that
production cutover has happened. Record the exact deployed revision and final
results below after they have been observed.

## Observed production result

Deployed on 1 December 2026:
- Main release `49e6985523cafcac393003ca9fdae4c1bcd41af8`.
- Backend research correction `9dca07d9d9b8b0b5d69a3bfce2c9ffa3d9196a1c`; frontend build remains `c8-h_IfG33V9P2awW7l0d`.
- Full backend suite: 469 passed across 49 files, including real Mongo dump/restore. Final large-download proxy regression: seven passed. Research correction: 60 focused tests passed. Backend/frontend lint and builds passed.
- Isolated browser checks: Owner role edit persisted; manager Content navigation and editor selection enabled topic approval, costs and role administration hidden; editor could access assigned script/upload/review controls; Finance could access payroll and was denied Content.
- Real 200 MiB private R2 upload/download matched its checksum; paused and completed encrypted backups restored with correct quota and no leftover staging. Exact synthetic test artifacts were removed.
- Live migration retained seven accounts and protected Owner. Production API checks passed for owner roles, manager review, editor own-record edits, denied cross-project/payroll/cost/admin access, and configured available Claude models.
- Public Settings and Content returned 200; all 20 Content page script URLs returned 200; deployed frontend build identity matched the verified artifact.
- R2 storage is active, the original nightly schedule now runs `backup-r2.sh`, and a manual production encrypted backup uploaded and passed remote read-back verification.
- First live preview rejected an incomplete research response and settled its actual charge. The correction raised bounded research output to 4096 tokens with a matching reservation and retained stop diagnostics. A new capped preview completed with ten sources and one sample topic, without inserting any production ideas. No automatic paid continuation was introduced.

Private receipts: `platform-release-49e69855/release.json`,
`research-release-9dca07d9/release.json`,
`maple-upload-drill-20261201-v4/evidence.json`, and
`content-automation-20261201/live-preview-receipt-v2.json` under
`/home/deploy/private/`. Source rollback ref: `backup/pre-access-20261201`.
The initial 1 GiB workspace quota and the automatic-publishing connection limit
above still apply; successful upload/review does not imply automatic publishing.
