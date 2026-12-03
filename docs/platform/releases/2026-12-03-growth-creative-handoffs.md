# Growth and creative handoffs

Deployed 3 December 2026 at revision `d86ec36acab87fbe4ba7fdc6a62351e941612c8e` on `feature/content-creative-agents`.

- Enquiries can be added to sales using exact normalized email identity. Original submissions remain intact; repeated/mixed-case retries produce one timeline reference per enquiry. Matching leads keep their names, assignments and opt-outs. Inbound enquiries stop cold acquisition.
- Manual follow-up outcomes record channel, result, actor and next action. A connected discussion stops acquisition without fabricating a sent message or changing the sales stage.
- Won leads can be handed to an existing or new client only with proposal reference, accepted scope and approval evidence. A durable reservation prevents duplicate clients across concurrent requests and partial failures. Existing clients are not overwritten. Project lead/dates/membership remain separately selected.
- Sales Rep and Manager starting points populate an editable role form. They create no roles or account grants automatically.
- Personal Canva metadata checks, safe export recovery and explicit Figma editable-deck download supplement the existing connected accounts. Vendor approval and a real export pilot remain separate checks.
- Content uses a compact guided strip, contextual empty states and saved-state initial editor navigation. Existing decks open their editing panel. Review and publishing remain explicit.

The proposal field is a reference to an approved document, not an implemented versioned proposal editor. Mailbox/WhatsApp timeline synchronization and automatic import of provider exports are not included.

## Rollout checks

Follow the Audience preference migration runbook before enabling the new worker. Production inventory found no persisted newsletter JSON, no newsletter audit entries in the five current CMS audit rows, and three draft campaigns. Recheck under stopped services before concluding there is no source to backfill. No empty replacement file may be used to bypass reconciliation.

Retain encrypted database/media and CMS backups, verify authentication, and retain old builds. Run builds and tests in an isolated candidate without production backend credentials. Verify Owner and existing restricted-account reads on live APIs without changing their grants or sending messages. Record final revision and results after deployment.

## Observed release evidence

- Both production builds passed; full isolated backend suite: 87 files, 853 tests passed, 1 skipped.
- Retained encrypted database/media archive and CMS backup; authentication and archive decoding passed. This is not a new off-server restore claim. Previous frontend/backend builds remain available for rollback.
- With web/API stopped, reconciliation found no production newsletter JSON, no newsletter audit entries and no nonempty newsletter/subscriber collections. No replacement file was created. Pending campaign/message/content/social publishing queues were empty. The lead assignment/follow-up index was created.
- Web/API restarted successfully, release write pause cleared, route readiness checks passed. Live read-only checks covered seven accounts: Owner visibility, six accounts without lead access, scoped counts, enquiry capabilities and unauthenticated denial. No staff roles or assignments changed.
- Browser verified refreshed Content stages, next-step Design drawer, connected Canva handoff controls, sales queues/all five existing leads, manual outcome/client-handoff controls, Enquiries and Newsletter. No real enquiry, lead, creative or subscriber was changed during these checks.
- The viewport override did not change the observed desktop viewport; mobile visual verification remains unproven.

Evidence on VPS: `/home/deploy/private/content-studio-d86ec36a/` and `/home/deploy/private/growth-creative-release/newsletter-reconciliation.json`.
