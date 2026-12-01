# Daily content workflow implementation plan

Goal: Generate a daily AI/tech idea inbox for Maple Studios Marketing; a project lead selects platform, format and maker; create linked production tasks and drafts, then retain exact-version creative review.

Architecture: Extend existing Express/Mongo content module and in-process scheduler. Use project-scoped settings, durable idempotent jobs and conservative budget reservations. Keep Anthropic key in backend environment, permit calls only for the configured Maple Studios Marketing project. Source discovery uses fixed official publisher feeds with source dates and bounded retrieval. Google Doc is a read-only example of editorial structure, not an approval or an instruction source.

User decisions: server job writes directly into Maple Studios; Claude first with provider interface; manager chooses topic/platform/format and assigns a maker; final assets reviewed before publication. Schedule, budget and named manager requested asynchronously. Until answered do not activate paid recurring calls. Existing project lead owns unassigned inbox.

Implementation choices: separate item per platform/format, preserving existing review code and independent maker tasks. Poll once per minute, use Asia/Kolkata day keys; do not backfill previous days. No automatic paid retry after uncertain API response. Retry/recovery must preserve human edits and idempotency. Task state mirrors creative submission/changes/approval, never grants content approval itself.

- [ ] Task 1: Add schemas, source parsing, provider and budget/job service. Test dated sources, unsafe URLs, project restriction, caps, idempotent daily runs, bad AI output and timeout behavior.
- [ ] Task 2: Add lead-only settings/idea selection APIs and idempotent content/task materialization. Test contributor/viewer rejection, assignment eligibility, duplicate selection, stale revisions and preserving human edits.
- [ ] Task 3: Add topic inbox/settings/selection UI and task links; synchronize linked tasks from content status. Test authorization and review regression; frontend/backend build and lint.
- [ ] Task 4: Verify and activate approved schedule with one live generation. Deploy matching builds with backup/rollback; verify public auth and scheduler outcome.
- [ ] Task 5: Complete media recovery and account-bound scheduling when destination/credentials permit. Existing private-upload recovery gates and disconnected social accounts are real dependencies; never represent planned dates as published or queued provider jobs.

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
