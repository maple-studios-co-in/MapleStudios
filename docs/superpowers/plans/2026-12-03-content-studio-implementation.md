# Content studio implementation ledger

Approved spec: ../specs/2026-12-03-content-studio-ai-design.md
Branch: feature/content-studio. Baseline 3629858.

## Delivery tasks
1. Bounded reference imports with preview and explicit topic confirmation; private visual references.
2. Versioned carousel deck on existing content item, editable slides, manual locks, assets, PNG composition and Figma manifests.
3. Durable storyboard/image jobs: current permissions at every boundary, budget holds, explicit result application, no automatic publishing. Owner settings for image adapter and encrypted OpenAI key; Claude uses existing configured text route.
4. Mixed-media review consistency; company Figma plugin with supported-field revision handoff.
5. Clients and My workspace refinement using existing Maple visual language.
6. Full test/type/build verification, fresh independent review, safe backed-up deployment, desktop/mobile checks.

## Decisions
- Initial AI/reference generation remains scoped to Maple Studios Marketing. Existing project content deck editing remains project/record-scoped. Client AI expansion requires separate scoped configuration, not a shared company corpus.
- PDF OCR is not silently invented: scanned files with no extractable text need a text version in this release.
- Figma handoff initially uses explicit local manifest import/export through the company plugin; no unattended account connector or arbitrary design round-trip is claimed.
- Reuse existing access, private media, Mongo storage, generation budgets and scheduler. No additional paid infrastructure.
- Provider calls are user-triggered. New image generation defaults disabled until owner enters key and enables it within existing caps. No paid generation during development/tests.
- Refinement covers Clients and My workspace now; preserve access behavior and existing data. Wider screens can adopt the shared surfaces in subsequent passes.

## Status
Implementation complete; backed-up deployment and browser acceptance are next.

- Reference import/source security and private media linkage implemented.
- Carousel editing, locks, last-ten saved versions, JPEG/PNG exports, explicit AI preview/apply and Figma handoff implemented.
- Receipt-first budget holds, active-context dedupe, two-job admission, permission rechecks, durable unsent/sent recovery and restored-job fencing implemented.
- Mixed Instagram JPEG/MP4 review rules and Clients/My workspace refinements implemented.
- Sales analysis is complete in the Growth/Audience review and sales-workspace-direction spec. It is a proposal; no sales data, assignments or sends were changed.

## Verification before release
- Backend full suite: 72 files / 688 tests passed with TZ=UTC (3 December 2026).
- After the final approved-creative guard, focused studio suites: 23 tests passed, including the added guard regression.
- Frontend production build and scoped frontend lint passed.
- Backend production compilation, scoped lint and typecheck passed before the final guard; candidate compilation is required before release.
- Figma plugin: 8 tests passed.
- Recovery tests include actual Mongo dump/restore, encrypted R2 media, source quota accounting, historical slides and restored-job fencing.
- Independent parallel review found generation-output permission leakage, a reservation boundary race, non-atomic admission, unsafe receipt ordering, raster export reauthorization and R2 source-parent compatibility. All were fixed with targeted validation.
- Compatible dependency patches applied. One pre-existing high-severity Zod advisory remains and requires a tested major upgrade; see content-studio operations note.
- No paid provider calls or outbound messages performed in verification.
