# Meta, WhatsApp and approved Instagram publishing implementation plan

> **For agentic workers:** Use the existing approved scope and parallel domain assignments; verify each domain and review the combined release.

**Goal:** Connect the company Meta assets and make approved content schedulable to Instagram while providing a verified WhatsApp inbox.

**Architecture:** Reuse the existing company-owned Meta app and OAuth account storage. Integrate the isolated WhatsApp connector into the current release. A separate content publishing queue binds the immutable approved version, project and selected destination, and serves private media through expiring job-scoped links. Legacy unapproved social jobs remain paused.

**Tech stack:** Existing Next.js, Express, TypeScript, MongoDB and private R2. Official Meta APIs only.

**Spec:** User-approved content workflow and connectivity instructions in this chat; existing docs/superpowers/specs/2026-12-01-whatsapp-connector-design.md.

## Constraints
- Preserve scoped custom roles, task review, content review and R2 recovery.
- No public bucket and no secrets in logs, source or chat.
- Credentials remain only on the production server; actual account login can require owner intervention.
- Setup authorization does not identify a test-message recipient or authorize a fabricated public post. Use provider read-only checks and isolated tests; obtain a concrete test recipient/content if needed.
- Do not deploy unrelated changes from the older WhatsApp worktree.

## Review focus
- Cross-project destination use is denied by explicit account/project binding.
- Edits, archive, approval changes and permission revocation invalidate scheduled work.
- Lost provider response cannot trigger duplicate publication.
- Signed media URLs expire, reject tampering and stop working after cancellation.
- Unsigned/oversized/replayed webhook events and revoked sessions cannot expose inbox content or send replies.

## Tasks
- [ ] Integrate the existing WhatsApp connector and dirty corrective work after reviewing it; run webhook, proxy, send, session and access-manifest tests.
- [ ] Implement image, reel, story and carousel publishers against current official Meta docs; test processing, errors, timeouts and ambiguous publication.
- [ ] Add approved-version scheduling, job claims, durable publish-attempt record, private delivery and content UI; test permissions, snapshots and uncertain outcomes.
- [ ] Add owner-controlled project binding for connected accounts and clear connection setup UI.
- [ ] Verify actual privacy/data-deletion pages and configure app domains/callback. Capture credentials securely, configure webhook and intended company account subscription, complete Instagram OAuth.
- [ ] Run full backend checks and production frontend build; inspect UI with isolated data. Release reversibly, preserve original environment/builds and recheck current role/R2/task behavior.
- [ ] Verify live provider identity/subscription; perform explicit end-to-end test only with an identified recipient or approved publishable content. Record remaining provider/user gates honestly.
