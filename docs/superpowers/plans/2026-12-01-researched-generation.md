# Researched Editorial Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Settings-based model/editorial controls, current web research and a reviewable reference/feedback learning loop.
**Architecture:** Extend durable content jobs with immutable settings/model/reference snapshots, model catalog and usage ledger. Add project-scoped reference/learning collections and guarded settings UI. Continue current production/review workflow.
**Tech Stack:** Existing TypeScript/Express/Mongo/Next; Anthropic Messages/Models and OpenAI Responses where configured.
**Spec:** ../specs/2026-12-01-researched-generation-design.md (approved).

## Global Constraints
- Marketing project 6b0edcdd63642319d8242c9b only; key stays server-side.
- Existing schedule up to10 topics,09:00 Asia/Kolkata,USD10/month remains unchanged.
- Do not auto-publish/approve or auto-activate inferred learning rules.
- No unsupported model parameters, arbitrary endpoints, invented citations or unbounded tool loops.
- Reference disable suspends derived rules and blocks old pending/inflight materialization.
- Access API from parallel RBAC task: async can/assertPermission/canAny(req,resource,action,{projectId?,ownerId?,employeeId?}); root owns integration in automation files.

## Review Focus
- Model switch changes costs/reservations and cannot bypass USD10 cap (Task1).
- Source injection, stale/undated news, duplicate topics and fake citations (Task2).
- Reference disable races paid calls/application or affects a learned rule (Task3).
- A rejected draft or edit is not automatically a permanent rule (Task3).
- Contributor never reads costs/settings or mutates protected configuration through alternate endpoints (Task4).

## Task 1: Catalog, model knobs and immutable runs
**Files:** automation-provider.ts, new model-catalog.ts, generation-settings.ts, automation.ts/routes.ts; tests content-models.test.ts and automation regression tests.
**Interfaces:** model catalog vetted ids/costs/capabilities; resolveModel(provider,id); config includes topicModel/scriptModel, outputLimit, effort and editorial controls. Legacy missing fields default to existing Sonnet5.5/GPT6.2Sol. Job snapshots config and exact selected model. Existing `generate` call remains compatible with injectable test dependency while optional run options carry model/settings.
- [ ] Write failing tests for unsupported model/knob before charge, provider mismatch, default compatibility, token/cache/thinking/tool cost settlement and conservative reservation; observe red.
- [x] Implement current accessible catalog intersection, validated model-compatible settings and request/usage handling; preserve paid retry/idempotency.
- [x] Run relevant suite and lint/build; commit.

## Task 2: Bounded web research and source-backed topic selection
**Files:** new research.ts; automation-sources.ts/provider.ts/automation.ts; tests content-research.test.ts.
**Interfaces:** discoverEvidence(settings,budgetContext) returns validated sources with actual provenance; source schema publication optional/unknown, retrievedAt explicit. Search tool results persist actual citations. Tool settings bounded and budgeted with conservative context/round/output maximums. Default3 searches/12sources/72h, primary-source preference.
- [ ] Test adversarial sources, unsafe URL redirects/private IP, fabricated citation, no evidence, duplicate/syndicated stories, tool errors/limits and charges; observe red.
- [x] Implement research + feed merge/dedup; separate source evidence from authoritative editorial rules, claim uncertainty and per-project recent-topic filtering. Recheck stale evidence for script generation.
- [ ] Test real provider response shapes with fixture and one capped authorized live smoke only after ledger integration; commit.

## Task 3: References, feedback and versioned learning
**Files:** new references.ts, learning.ts, editorial.routes.ts; workflow/content.routes.ts hooks (coordinate RBAC/R2); tests editorial-learning.test.ts.
**Interfaces:** references carry purpose/content/source/revision/enabled; feedback events point at exact idea/item/variant/approved snapshot; rules candidate/active/suspended with supporting ids and version; retrieveContext(project,format,platform) bounded. Invalidation blocks queued jobs and derived rules. Learning once/day or explicitrun when new eligible feedback, minimum3 consistent signals for proposed inferred rules; explicit manager rules no minimum.
- [ ] Test CRUD/revisions/scope, approved-only example retrieval, three-signal proposals, no self-activation, rollback, reference disable invalidation including inflight result, budget and idempotent learning; observe red.
- [x] Implement library safe public URL/paste snapshot import, feedback and bounded proposal job, approval/rollback and meaningful comparative metrics. Existing Doc stays unreviewed candidate.
- [x] Run relevant and regression suites; commit.

## Task 4: Settings UI and clean Content UI
**Files:** create src/components/pages/admin/settings/ContentGenerationSettings.tsx plus focused model/reference/learning panels; modify IdeaInbox.tsx/ContentPlanner.tsx/ItemEditor.tsx.
**Interfaces:** Settings host (RBAC agent) mounts default ContentGenerationSettings; use useAdmin/canAccess helpers; independently fetch project settings only with generation.read. Main inbox returns ideas/delivery status only. Cost/config/jobdiagnostics move to Settings. Topic/script controls include model/provider, supported effort, tone/audience/language/pillars/exclusions/length/format etc. Reference/learning tabs have CRUD/activate/rollback actions based on capability.
- [ ] Add focused permission and config round-trip tests; implement accessible reusable UI, validation, unsaved-state protection and scoped feedback actions.
- [x] Remove generation settings and operational diagnostics from IdeaInbox; keep topics/assignment/evidence and human-readable job status/actions.
- [ ] Full backend suite + frontend lint/build; independent review; production staged migration and live checks coordinated with RBAC/R2.

## Execution ledger
- User approved both design documents and authorized implementation with builder judgment on 2026-12-01.
- Ruling: named project role bindings cap all/own/project grants and reject non-project resources; prevents a broad role leaking across projects.
- Ruling: access role management remains Owner-only; requested owner-managed permission assignment does not require delegating security administration.
- Ruling: direct Social publishing requires linked approved content and is blocked until the bridge exists; user requested approval-before-publication.
- Ruling: user authorized continuing execution, so no repeated plan/implementation confirmation. Independent RBAC and generation code ownership coordinates through the interfaces above; R2 owns assets/storage.

## Verified preparation evidence
- Catalog/research focused suite: 17 tests passed; backend build/lint passed.
- Editorial scope, candidate editing, approved examples and deleted-project reads: 17 focused tests passed. Learning exclusion refreshes the current profile view.
- Generation durability and one-topic preview: focused regression tests passed. Preview request identifiers are retained on timeout so checking the status cannot start a second paid call.
- Full combined pre-upload suite exposed one response-before-editorial-lock-release race (437 passed, one failed, one skipped); corrected in the idea route and awaiting final combined rerun.
- Isolated browser owner Settings check rendered role management and generation/reference/learning controls; a reduced Content Manager grant was saved and persisted. This is not evidence of production rollout or manager/editor browser verification.
- Model availability was verified against the configured Claude API; OpenAI remains unavailable until its separate key is configured. One capped live preview and final production cutover remain pending.

## Production completion

The combined release is live. Full backend suite passed 469 tests; the final
research correction passed 60 focused regressions plus lint/build. A capped live
preview completed using ten sources and generated a sample without adding
production ideas. Settings, references and learning controls follow current
roles; monthly budget remains US$10 and the daily schedule ten topics at 09:00
IST. Exact receipts, initial incomplete-response correction and remaining
publishing/Drive limitations are recorded in
`docs/platform/2026-12-01-access-content-release.md`.
