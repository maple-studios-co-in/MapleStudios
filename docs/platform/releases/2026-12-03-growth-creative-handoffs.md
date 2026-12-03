# Growth and creative handoffs

Implementation candidate, not yet deployed.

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
