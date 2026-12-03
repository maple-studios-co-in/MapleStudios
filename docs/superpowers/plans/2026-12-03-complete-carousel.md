# Complete carousel generation Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development to implement the bounded tasks below, with independent review.

**Goal:** Generate a complete editable Maple carousel in one run, with reviewed Markdown style profiles.
**Architecture:** Extend existing studio jobs with a full-deck mode and aggregate budget receipt; add owner-managed style profiles; use fixed layout families for predictable editable rendering.
**Tech Stack:** Existing Next.js/React, Express/TypeScript, MongoDB, Claude/OpenAI providers and Canvas/Figma plugin.
**Spec:** ../specs/2026-12-03-complete-carousel-design.md

## Global Constraints
- Branch feature/complete-carousel-generation; preserve unrelated artifacts/.
- 2–10 slides; default6. 0–6 generated images; default2. Existing $2/image conservative hold and saved budgets unchanged.
- Markdown16KiB UTF8; no execution/tools/remote includes. Owner preview/save; record version.
- Existing permissions and manual approval/publishing remain. No paid provider calls during verification.
- Old slides without layout stay compatible. Existing locked/video slides preserved.

## Review Focus
- Imported instructions that try to override tool, budget or permission policy: profile tests and fixed provider prompt boundary.
- Mid-run crash or cancellation after a paid image: worker fault-injection tests, no automatic retry and persisted cost/heartbeat.
- Long copy, no imagery, Unicode and old saved decks: renderer fit tests and visual inspection.
- Profile/source revision changed after estimate or during generation: context tests and rejected stale apply.
- Backup restoration containing style profiles and partial generated media: schema evidence and protected assets tests.

### Task1: Style profiles (agent)
Files: backend/src/modules/content/studio-styles.ts, studio-style.routes.ts; backend/src/__tests__/studio-styles.test.ts; frontend settings/CarouselStyleSettings.tsx and cms/Settings.tsx.
Interface: exact StyleProfile and resolveStudioStyle from spec; export studioStyleRoutes separately. Root mounts routes/manifests/recovery.
- [x] Tests deny non-owner mutations, enforce16KiB/strict fields, current permission/profileactive/version checks and warnings for executable intent.
- [x] Implement deterministic preview, built-in Maple profile, create/update with explicit confirmation and immutable revision records.
- [x] Settings import/paste, preview warnings, editable tokens/examples, activate/save. Show adaptation is guidance, not training.
- [x] Focused tests/typecheck/lint; report root. No shared-file commits until root integration.

### Task2: Layouts and full-flow UI (agent)
Files: content/CarouselStudio.tsx, new carousel-renderer.ts and tests as appropriate; integrations/maple-content-figma/* for compatible design roundtrip.
Consumes Slide/Profile/job contracts from spec. UI GET styles; existing estimate/jobs with carousel options.
- [x] Implement varied Maple layouts with real logo/footer, safe text fitting, contrast, preview/export parity and preserved legacy slides.
- [x] Add full-flow estimate/start above manual editor, works with zero saved slides, explicit full cost, stage progress, result gallery and one Apply. Manual edits/locks and single-slide refinement remain.
- [x] Extend Figma preserving new design fields; rebuild pluginZIP only after tests.
- [x] Focused renderer/plugin tests and frontend typecheck/lint. No paidcalls or production changes.

### Task3: Full-deck orchestration (root)
Files: studio.ts, studio-jobs.ts, studio.routes.ts, new studio-carousel.ts; tests content-carousel.test.ts.
Consumes resolveStudioStyle; produces Slide design fields and existing job endpoints extended exactly as spec.
- [x] Add schemas/context/options; allow blank saved deck, deterministic IDs and protected slot mapping.
- [x] Test full success, aggregate cap before provider, active-context dedupe, protected content, cancellation and uncertainty.
- [x] Persist receipt and progress/cost before subsequent calls; heartbeat prevents false recovery. Validate all source IDs and layout/copy; apply current context only.
- [x] Add style route manifest and recovery evidence/version compatibility; targeted tests.

### Task4: Review, verify and deploy (root + fresh reviewer)
- [x] Independent review final diff against spec and adversarial failure paths; fix concrete findings.
- [ ] Full backend suite TZ=UTC, builds/lint/plugin/renderer checks. Bounded desktop/mobile inspection.
- [ ] Encrypted backup, candidate build, safe deployment, scoped live read-only acceptance. No paid production generation without explicit request.
- [ ] Final record actual deployment state and explain style adaptation versus model training.
