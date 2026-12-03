# Maple creative settings

User approved the five-area setup in chat: Brand & styles, Creative defaults, Models & budget, Review rules, Approved learning. Build on current permissions and generation controls.

Approach: a project-scoped creative profile plus one tabbed settings workspace. Reuse existing model/budget and access editors rather than introduce competing controls. Existing paid generation remains restricted to Maple Marketing. Client profiles can be prepared independently; UI must state this boundary. No Runpod, ComfyUI, paid connector activation, provider calls or budget increases.

Brand profiles hold name, voice, website and labelled HTTPS asset references (links, not copied/uploaded files). Three built-in art-direction presets reflect the supplied retro editorial, cinematic big-caption and minimal explainer examples; these are guidance presets, not exact new renderer templates. Defaults include preferred format, slide count, caption length, image treatment, style and new illustration count. Reuse-first preserves supplied deck imagery and defaults to zero paid illustrations.

Profiles and explicit feedback proposals are project-scoped; read/update use generation permissions, proposal/activation use learning permissions. Proposals never enter prompts before activation. Scoped rules can be suspended. Revisions and compare-and-swap prevent stale edits; changes invalidate estimates/jobs. Store creative records under distinct IDs in the already backed-up content_studio_settings collection, never expose company credentials. UI displays effective review capabilities and links to the existing role editor.

Generation consumes current creative profile and only active guidance authorized to the caller. Defaults initialize carousel controls and are authoritative when omitted in API input. Reuse is limited to assets attached to the current item, keeping project boundaries intact. Brand assets are reference links only and not automatically downloaded or included as visual inputs.

Validation: scoped read/write and forged-role denial, stale revisions, candidate exclusion and revocation, deleted/archived projects, URL validation, backup coverage, defaults and cache invalidation, copy/layout-only reuse, builds and browser smoke checks.
