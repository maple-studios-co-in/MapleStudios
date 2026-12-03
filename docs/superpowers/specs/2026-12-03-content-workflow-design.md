# Content workflow refinement

The user selected separate Topics, Production, Review and Calendar views and asked to proceed with the working result. Reuse Next/React and the current shadcn components, project-scoped APIs, immutable review snapshots and private media storage. Keep Publishing and Channels accessible as secondary navigation. No new provider connections or paid generation runs are part of this change.

## Findings

The reported submission has one saved MP4, a saved script and format `carousel`. The current server rejects it because carousels require multiple images, but supplies a generic error. Upload storage succeeded. Manual topic creation already exists but is buried in an expanded topic library. Dismissed ideas are hidden without a dedicated recovery view.

## Behavior

- Surface saved submission requirements from the server, next to review assets, with explicit format guidance. Expose a format/platform control to assigned makers. Never silently convert an item or submit their work. Preserve its assets and script when the delivery choice changes; invalidate current approval. Retain historical snapshots/publications. Do not replace an existing destination variant.
- Allow a currently assigned maker with content-update access to hand their item to another active, eligible project maker. This is an item-specific handoff, not a new organization permission. Keep existing general assignment controls for managers. Audit the handoff and synchronize the linked task. Once handed off, the previous maker loses own-item editing unless otherwise authorized.
- Dismiss topics with a revision check and audit history. Keep them in a Dismissed list with Restore. Dismissing an idea does not discard already-created production work, assets or review history. Block dismissals while a generation job is active. Keep legacy archived/removed topics recoverable. No hard deletion.
- Put Add topic in the Topics toolbar. Manual topics use the same selection flow as generated ones, with optional source links, and remain clearly manual. Keep direct New content creation for writing without AI.
- Use compact topic cards, source/state badges, title search, filter tabs and a detail sheet. Long briefs, evidence, generation options and feedback move into the sheet. Production defaults to a compact board with a list option and My work toggle. Review is a focused queue. Calendar remains separate. Filters and project selection remain available; preserve deep links.

## Alternatives

The user chose separate views over a single page of collapsible sections. Replacing the content engine would risk existing approvals and storage and is unnecessary. Keep the current foundation and improve its controls and presentation.

## Validation

Test MP4/carousel mismatch and reel correction; persisted media survives. Test dismissal, stale revision, restore, selected topics, active jobs and permission denials. Test own-item handoff, ineligible targets, stale requests, loss of edit access and unchanged reviewer permissions. Verify desktop/mobile UI, manual topic entry and saved-version feedback. Run backend suite, lint/types and production builds before deployment.
