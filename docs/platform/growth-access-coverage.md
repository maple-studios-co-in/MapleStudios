# Growth, Studio and Publishing access

Implementation evidence for the approved 1 December 2026 platform-access spec.

All registered protected routes in campaigns, leads, templates, outreach,
inquiries, slots, summary and social authenticate the current account and check
an explicit resource/action. `growth-access.test.ts` enumerates the actual Express
router stacks and requires a grant-less admin to receive 403 on every declaration.
Public forms/available-slot listing, signed delivery webhook, unsubscribe tokens,
and the OAuth callback remain explicit exceptions. OAuth state records its actor;
the callback rechecks current connect permission before exchange and storage.

The legacy Growth and Studio records have no authenticated project or owner
relationship. Their supported scope is organization-wide `all`. Lead `owner` is
an operator-entered label, never an authenticated owner id. Unsupported `own` or
`project` grants cannot expose these records. Social accounts/posts also remain
global until real approved-content and destination relationships are implemented.

Resource/action mapping follows the route declaration's requirePermission guard.
Additional required unions:

- CSV export: resource read plus export. Lead import: import plus create, update
  for dedupe-update, assign if the mapped CSV can change owner.
- Lead consent/suppression/unsubscribe fields: consent. Owner edits: assign.
- Campaign audience counts/previews/messages: leads.read; preview also
  templates.read. Campaign create/reference edits check referenced resources.
  Schedule fields require schedule. Start/resume require send and schedule,
  templates.read and leads.read, and persist the actor and policy revision.
- Template render/test: referenced lead read; test-send also templates.test/read.
- Outreach stage changes require advance; next-action dates require schedule;
  referenced leads/templates require their read grants. Outreach is a manual
  activity tracker and does not provide a provider-send action.
- Inquiries replied/archive/restore status transitions require reply/archive/
  restore in addition to update. Inbound identity/message fields are immutable.
- Free-only booking cancellation requires bookings.cancel; forced slot deletion
  also requires availability.delete. A bookings.read-only view shows booked slots
  only. Availability read redacts booking contact fields without bookings.read.
  Added atomic update for unbooked slots; a concurrent booking blocks the move.
- Suppression add/remove also require leads.consent because they alter eligibility.
  Added mutable note update; email and inbound suppression reason stay immutable.
- Overview.read composes only permitted inquiry, availability and booking sections.
  Next Studio compatibility endpoints delegate to the same backend authorization.

Mutable records expose their actual supported CRUD; unsupported archive/restore,
import/export and workflow checkboxes were removed from this catalog subset rather
than offering ineffective grants. Inquiry archive/restore is supported. Bookings
are public-origin records with read/cancel only; account connection has
read/connect/disconnect only. Suppressions expose read/create/update-note/delete.
Campaign deletion is allowed only for unused drafts with no message evidence.
Published, partial and uncertain Social history cannot be edited/deleted.

## Publishing boundary

Scheduling and publishing are deliberately blocked at service entry (including
mixed create/PATCH scheduledAt) until immutable approved content, project and
exact destination account linkage exist. This is the approved interim boundary,
not an implementation of the content-to-publishing integration. Draft CRUD,
account connection and history reading continue. The UI explains the limitation
and never sends a scheduling field while saving a draft.

`pauseUnlinkedSocialQueue()` is read-only by default and returns record ids,
previous state and reason. `{apply:true}` writes durable access-audit records and
pauses queued/interrupted records without deleting content. The worker applies
this boundary itself; it cannot reach a publisher. Interrupted provider outcomes
remain locked for manual reconciliation. No production migration was run here.

Campaign workers revalidate the persisted actor before each send. Disabled or
revoked actors pause work. Generic provider errors are uncertain and do not retry
automatically; accepted sends are never turned back into queued messages after a
bookkeeping failure. The API's provider adapter does not offer authoritative
reconciliation yet; operators must verify those failed outcomes with the provider.

## Verification and limitations

Focused authorization tests were observed failing before changes, including
admin bypasses, mixed-field checks, unlinked publication and history erasure.
Availability update and suppression-note update had failing endpoint tests.
An additional worker test demonstrated two sends after an uncertain error before
automatic retries were removed. Existing provider-adapter tests remain intact;
legacy tests expecting unlinked publishing now assert the approved blocked state.

These changes do not assert whole-platform RBAC delivery, production migration,
live owner/member verification, or content-publishing integration completion.
Mutable legacy services retain their existing concurrency semantics; this portion
does not add a blanket revision/CAS protocol to every CRUD record.
