# Creative agents release — 3 December 2026

Application deployed: `1534ddbb8e4e3d9caf3b69e9a16002368773557b`.
Branch: `feature/content-creative-agents`.
Previous application: `348b03e821df9f67b2fee68f449356b20d2db039`.

## Delivered

- Project-scoped multi-file Markdown guidance with version history and owner approval.
- Contextual script assistant with request estimate, proposal diff, apply/discard and protection for unsaved work. Applying never saves or approves automatically.
- Revisioned reel scenes and preview, production JSON, approximate SRT captions, and a browser-rendered silent Maple text-card MP4.
- Canva PKCE OAuth, blank design creation, tracked links and export jobs; encrypted server-side credentials and per-user authorization.
- Existing Figma plugin handoff exposed in settings and Design; optional Adobe Express SDK editor configuration.

## Validation

- Frontend/backend type checks, scoped lint, production builds and Figma/frontend tests passed.
- Node 22 with TZ=UTC: full backend run passed 787/791 tests. Four R2 failures were caused by the Mac having less than the required 2 GiB free disk. The entire affected storage test file then passed 5/5 in an isolated VPS candidate without production backend environment. This is combined coverage, not a single clean full-suite run.
- Final targeted reel, connector and renderer suite passed 25/25. Copywriting tests passed 8/8; proxy tests passed 3/3.
- Real Chrome MP4 export verified with ffprobe: H264, 1080x1920, 2.003133 seconds, 46753 bytes. Cancellation returned AbortError.
- Live API checks passed: owner skill access, member denial, unauthenticated denial, reel read and design handoff read; no secrets in connector status.
- Live UI verified multi-file skills, connector setup states, script estimate, pending-prompt save protection, clearing temporary prompt, reel controls and design handoff. No content saved, approvals changed, publishing or paid generation performed.

## Deployment evidence

Verified encrypted local pre-release backup: `pre-carousel-1534ddbb.archive.gz.backup`, authenticated successfully. This does not establish offsite recovery.

Server evidence: `/home/deploy/private/content-studio-1534ddbb/` contains `release.json`, `access-checks.json` and `creative-checks.json`.

Both web/API ready, access checks passed, no dependency swap; release pause cleared. Previous build directories retained for rollback. GitHub remote was not pushed; release used an incremental bundle.

## Activation and remaining work

- No skills imported yet (live count zero).
- Canva app credentials and user connection absent; developer portal awaiting sign-in. Real create/export pilot remains pending.
- Adobe Express not enabled; approved SDK app credentials/domain and real editor pilot remain pending. This is not Photoshop, Premiere or Firefly automation.
- Figma remains a manual plugin handoff, not live two-way sync; company-file pilot pending.
- Downloads from external design tools must be uploaded to the Maple channel before review.
- Reels contain no generated footage or narration audio. ElevenLabs and the editor-specific automation are not implemented in this release; user will supply the workflow.
- No vendor account is marked connected solely because implementation exists.
