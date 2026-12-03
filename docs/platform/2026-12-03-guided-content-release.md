# Guided Content workspace — 3 December 2026

Live application commit: `348b03e821df9f67b2fee68f449356b20d2db039`.
Branch: `feature/content-guided-workspace`.

## Shipped
- Dedicated `/admin/content/settings`: five-area creative playbook, validated project context and unsaved navigation protection. General Settings retains accounts, roles and access audit.
- Production map with counts from saved channel states and scoped stage filters.
- Per-creative Brief → Script → Design → Review → Publish navigation, explicit platform selection, preserved forms and activity history.
- Carousel Create / Edit slides / Results / Export panels. Non-carousel Design exposes uploaded assets; carousel Design also supports manually finished assets.

## Evidence
- 12 focused tests pass, including stage facts and cross-view filter regression. Five route permission assertions pass.
- TypeScript, scoped ESLint, frontend and backend production builds pass. Backend source and dependencies are unchanged.
- Independent code review and frontend deployment review: no remaining important findings.
- Encrypted backup authenticated before release; previous frontend retained. Combined release deferred due a pre-existing queued job. Web-only release preserves API/worker process and job records.
- Live API permission/default checks passed with no generated jobs or provider calls from verification.
- Browser checks: general-settings relocation; project breadcrumb preserved; Back cancel retained edited value; Back confirm and Discard worked; script persisted across stages; selected LinkedIn persisted; Reel upload path and four carousel panels reachable; review snapshot retained; calendar kept its scheduled item and six backlog rows after Production filtering.
- 390px drawer measured 390px outer / 389px scroll width. Temporary viewport reset, all temporary edits discarded. No content saved, approved, scheduled or published by verification.

## Scope
Guided navigation uses existing workflows; it is not a freeform graph executor. External connectors and generation capabilities remain as previously deployed. Publishing still requires the existing connection and approval conditions.
