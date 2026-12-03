# Content creative agents implementation plan

**Goal:** Deliver the next working content flow with multiple approved writing skills, contextual script proposals, reusable reel scenes and creative-tool connections.

**Architecture:** Extend the existing scoped content API, revision checks, provider budgets and Maple UI. Reuse the current backed-up settings collection for skill/config records. External credentials remain server-only. No GPU hosting, ComfyUI runtime, imported Opuscar prompts, or execution of generated code.

**Authorization:** User requested parallel implementation on 3 December 2026. The prior discussion is the accepted direction; implementation proceeds while the editor supplies their exact workflow.

## Parallel tasks

- [x] Backend: multiple Markdown skills, bounded version history, explicit approval; contextual copywriting proposals using existing provider/budget controls. Test permissions, stale revisions, disabled skills and malformed output.
- [x] Frontend: multi-file skill import and management; script assistant with preview/apply/discard and dirty-state protection. No automatic save or approval.
- [x] Reels: editable scenes, timings, narration, visual directions, preview, revisioned persistence and production/caption exports. Explicitly distinguish previews and production packages from rendered video.
- [x] Connectors: owner-managed configuration, individual Canva OAuth with PKCE and encrypted tokens, scoped design creation/linking/export controls; improve Figma handoff discoverability; Adobe integration gated by actual SDK credentials.
- [x] Integration: test frontend/backend builds, existing Figma tests and backend suite; review access boundaries, stale edits and secret handling; deploy only tested build with backup and job-drain checks.

## Acceptance and dependencies

- Skills are plain guidance, not executable code or model training. Project scope and active approved versions are enforced server-side.
- Assistant replies propose changes; applying updates a local draft and normal Save remains authoritative.
- The editor's exact workflow remains pending and can be added later as guidance.
- Provider app credentials, authorization and live vendor checks are external activation requirements, never represented as connected based solely on configuration.
- No paid generation or public publishing is required for verification. Connector tests use mocked provider responses until an authorized account is available.
- Retain unrelated artifacts and avoid changing existing roles, company content or approvals during verification.

## Release

Implemented and deployed application commit `1534ddb`. See [release evidence](../../platform/releases/2026-12-03-creative-agents.md). Vendor activation and the editor-specific workflow remain pending as described above.
