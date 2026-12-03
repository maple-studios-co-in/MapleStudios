# Content guided workspace — design

## Intent
Give Maple staff a clear visual path from a topic to a reviewed, publishable creative, and separate content creation configuration from company settings. Preserve the current Maple rose, cream and plum design system and existing production data.

## Agreed direction and approaches
The user selected a guided visual flow with stage previews and a side panel. A freeform node graph was considered but would add workflow authoring complexity for the team. Keeping the current long forms with more collapsible sections would not provide a clear production path. ComfyUI informs connected stages, selection and an inspector; Poolday informs brand-first briefs, preview before commitment and targeted revisions. Neither service is installed or connected by this change.

## Settings relocation
Add `/admin/content/settings` with a Content breadcrumb and the existing five-area creative playbook. Show a Creative settings entry in the Content header to accounts with generation.read. Allow direct page access under the same permission, including project-scoped summaries; API checks remain authoritative. General Settings retains account management, company roles/access audit and infrastructure integrations. Remove creative forms there, leaving a compact destination link. Review rules show effective content permissions and link owners to company role management rather than embedding all company roles inside Content.

Keep dirty state across creative tabs, confirm before leaving the settings page with unsaved changes, and carry the selected project in links after validating it against accessible projects. No new permissions or credential migration.

## Guided Content home
Preserve Topics, Production, Review, Calendar, Publishing and Channels as distinct views. Add a compact connected workflow above the production board: Brief → Script → Design → Review → Publish. This is a map of the existing workflow, not a draggable executor or a new state machine. Use actual accessible item/variant data for counters and statuses; avoid fabricated completion percentages.

Production retains board/list and filters. Clicking a creative opens its existing side drawer. A lightweight overview inside the drawer shows stages and their readiness and routes to the appropriate existing editor. Brief maps to the brief form; Script maps to a chosen channel draft; Design maps to Carousel studio for carousels, or existing channel assets for other formats; Review maps to the chosen channel review controls; Publish maps to its existing delivery/publication section. Keep platform selection explicit for items with multiple variants. A separate Activity entry preserves the audit history. A new item must first save its brief before downstream work is available.

## Stage presentation
The selected stage is visually prominent, with a one-line explanation and a clear next action. Existing editors appear only for the selected stage, with their current unsaved-state preservation, validation, focus management and permission checks. Mobile uses a horizontally scrollable step strip and a full-width drawer. Desktop uses a wider drawer with a compact stage rail/strip and a spacious working area. No nested modals for normal editing.

For Carousel studio, organize existing controls into Create, Edit slides, Results and Export panels, keeping work in progress mounted. Create shows the brief/source context, style, slide count, image count, estimated reservation and explicit Generate. Results shows actual jobs and previews, and applying remains a separate action. Edit slides retains current preview, individual slide editing/locks and targeted regeneration. Export retains current files/Figma/delivery controls. Preserve all existing buttons and server endpoints; do not introduce paid automatic execution.

## Data and access boundaries
No backend workflow migrations. Existing content status, variant status, deck revisions, job states and publication history stay authoritative. Readiness indicators describe observable saved data only: a script exists, assets are attached, variant in review/approved/published, etc. A successful render never implies approval or publication. Existing backend RBAC, optimistic revisions, job idempotency, upload protections, budgets and review gates remain unchanged.

## Explicit limits
No freeform graph authoring, new generation providers, ComfyUI runtime, Canva/Adobe connector, autonomous agent chat, reference-image conditioning or new publish integration. Reuse UI concepts without copying proprietary assets or Lemo style prompts. Brand-kit/approved-learning settings already deployed continue to work.

## Verification and release
Typecheck/build and lint changed frontend files; run relevant existing UI pure-function tests. Browser check owner navigation, real item stage routing, selected platform, preserved unsaved form edits across stage switches, settings dirty-leave warning, 390px layout and unchanged role visibility. Do not create paid jobs or publish content as a test. Deploy through the existing guarded release with current-source checks and retained rollback; verify live routes after release.

## Builder choices
Exact spacing/icons and stage grouping may be settled during implementation. Existing drawer and tab primitives should be reused; no new canvas library is necessary. If a stage cannot reliably infer readiness from current fields, display its current status or an explicit unknown rather than guessing. Initial release can use brief/selected-channel/design/review/publish navigation within the drawer rather than editing a graph.
