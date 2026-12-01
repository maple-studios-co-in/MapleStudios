# Daily content workflow implementation plan

Goal: Generate a daily AI/tech idea inbox for Maple Studios Marketing; a project lead selects platform, format and maker; create linked production tasks and drafts, then retain exact-version creative review.

Architecture: Extend existing Express/Mongo content module and in-process scheduler. Use project-scoped settings, durable idempotent jobs and conservative budget reservations. Keep Anthropic key in backend environment, permit calls only for the configured Maple Studios Marketing project. Source discovery uses fixed official publisher feeds with source dates and bounded retrieval. Google Doc is a read-only example of editorial structure, not an approval or an instruction source.

User decisions: server job writes directly into Maple Studios; Claude first with provider interface; manager chooses topic/platform/format and assigns a maker; final assets reviewed before publication. Approved settings: 10 topics at 09:00 Asia/Kolkata, USD 10 monthly cap, Aditya Thakur as content manager with the existing owner retaining access.

Implementation choices: separate item per platform/format, preserving existing review code and independent maker tasks. Poll once per minute, use Asia/Kolkata day keys; do not backfill previous days. No automatic paid retry after uncertain API response. Retry/recovery must preserve human edits and idempotency. Task state mirrors creative submission/changes/approval, never grants content approval itself.

- [x] Task 1: Add schemas, source parsing, provider and budget/job service. Test dated sources, unsafe URLs, project restriction, caps, idempotent daily runs, bad AI output and timeout behavior.
- [x] Task 2: Add lead-only settings/idea selection APIs and idempotent content/task materialization. Test contributor/viewer rejection, assignment eligibility, duplicate selection, stale revisions and preserving human edits.
- [x] Task 3: Add topic inbox/settings/selection UI and task links; synchronize linked tasks from content status. Test authorization and review regression; frontend/backend build and lint.
- [x] Task 4: Verify and activate approved schedule with one live generation. Deploy matching builds with backup/rollback; verify public auth and scheduler outcome.
- [x] Task 5a: Enable the user-approved local encrypted media backup mode and verify retrieval/decryption/isolated restore. Keep off-server verification false pending R2.
- [ ] Task 5b: Finish account-bound social publishing adapters and connect destination accounts. Never represent planned dates as published or queued provider jobs.

Review focus: duplicate/concurrent runs, project and credential scope, human edits racing AI completion, stale news and invented links, budget accounting after crashes. Runtime failures shown in inbox; empty news results never fabricate a batch. Secrets never serialized or logged.

## Execution evidence and scope decisions

- Topic/job/assignment tests were observed failing before implementation, then passed.
- Review fixes: explicit lead-only retry/reassignment; key/prompt preflight before
  budget reservation; fair generated-job ordering; task-only status edits blocked;
  rotating reconciliation beyond 200 items; persisted item owner used on recovery.
- Task UI now links directly to its production item and disables delegated controls.
- Full suite: 274 passed, 1 tool-dependent recovery test initially skipped; follow-up
  with Mongo tools on PATH exercised the real dump/restore successfully.
- Live Claude trial: six sourced topics, estimated USD 0.028724. A disposable draft
  fixture produced script and linked task, estimated USD 0.022626, then was removed.
- User explicitly approved invitation for aditya.thakur@maplestudios.ai; sent using
  the configured sender. Account remains inactive until password setup.
- User chose local server media/backups now, Cloudflare R2 later. Keep off-server
  recovery flag false; add explicit local verified mode and exercise encrypted
  archive retrieval/decryption plus isolated approved-media restore.
- Publishing remains externally blocked: no Meta/X/LinkedIn app credentials or
  connected social accounts. Do not label a calendar date as a queued social post.
- New local-backup review fixes: only atomically published encrypted directory pairs
  become the latest backup; failed attempts clean private plaintext staging. Tested
  authenticated round-trip, tamper rejection and simulated second-file failure.
- Employee-edit review fix: preserve unknown contract dates in API/UI; signed
  contracts and payroll require a confirmed start. Regression test failed then passed.
- Two real encrypted local backup/retrieval/decryption/isolated restore drills passed
  with a known approved 68-byte PNG and all content inventory digests. Off-server
  verification remains false by design, following the user's local-only decision.

## Production verification — 2026-12-01

- Deployed application revision `78b3ac3`; API ready and web/API processes online.
- Final backend suite: 278 tests passed across 25 files, no skips. Frontend and
  backend lint/build passed.
- Daily generation enabled: up to 10 sourced topics at 09:00 Asia/Kolkata, Claude,
  USD 10 monthly cap. Next scheduled batch: 2026-12-02.
- Seven inbox entries: six generated topics plus the imported, unapproved Google
  Doc reference. No ongoing Drive sync is configured.
- Production authenticated API and public proxy checks passed. Anonymous and
  pending-account requests rejected; contributors cannot select topics or edit
  automation settings. Disposable PNG upload/download/submission/approval passed,
  and verification records/assets were cleaned afterward.
- Browser rendered the content planner sign-in page; signed-in visual inspection
  was unavailable in the current browser session.
- Thakur invitation sent; password setup remains pending.
- Nightly local encrypted backup installed at 20:45 UTC / 02:15 IST, preserving
  existing cron entries. First deployed-wrapper backup completed; encrypted
  archive and manifest are mode 0600. Seven scheduled daily copies retained.
- Same-server backup is the approved interim setup; off-server verification is
  false. R2 migration and social account/publishing integration remain outstanding.
