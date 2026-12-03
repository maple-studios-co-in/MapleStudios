# Audience and sales workflow review

Date: 3 December 2026. Scope: read-only source review of Audience (Contacts and Newsletter), with the relevant Growth, permissions, and client handoff boundaries. Repository: `/Users/adityaagrawal/dev/maple-content-production`, branch `feature/content-studio`. Application code was not changed for this review. The findings below describe current source; production data, deployed behavior, active account grants, delivery providers, and consent records were not inspected or verified live.

## What exists now

| Surface | Implemented behavior | Evidence |
| --- | --- | --- |
| Contacts | A view of actual public contact-form enquiries, with name/email/company/service/budget/message, status filtering, local text search, CSV export, status changes, deletion and an external email reply link. | `src/components/pages/admin/cms/Contacts.tsx:25-103,109-123,175-237`; `src/lib/admin/cms/contacts.ts:20-60` |
| Enquiry storage | Contacts and Studio → Inquiries share the same records. `listInquiries()` fetches every backend page; the underlying model is MongoDB Inquiry. There is no separate Contacts JSON collection. | `src/lib/inquiries.ts:19-32`; `src/app/api/admin/cms/[resource]/route.ts:41-43`; `backend/src/modules/inquiries/inquiry.model.ts:37-63` |
| Public intake | The website form posts to `/api/inquiries`, which forwards to the backend validated, rate-limited create endpoint. The record has no sales owner, follow-up, lead ID or client ID. | `src/app/api/inquiries/route.ts:4-9`; `backend/src/modules/inquiries/inquiry.routes.ts:20-33`; `backend/src/modules/inquiries/inquiry.model.ts:6-19` |
| Newsletter | Manually add email/source as active, search email, filter active/unsubscribed, change status, delete, export CSV, display counts and top source. There is no campaign composer in this screen. | `src/components/pages/admin/cms/Newsletter.tsx:43-71,82-109,134-204,229-275` |
| Newsletter storage | A separate generic CMS file-backed collection. Subscriber fields are email, source, status plus timestamps/ID. No person/lead/client linkage or structured consent evidence. | `src/lib/admin/cms/types.ts:179-183`; `src/app/api/admin/cms/[resource]/route.ts:45-54,75-86`; `src/lib/admin/cms/store.ts:30-32,69-80,155-175` |
| Growth overlap | Leads already have owner, next action, notes, activity, tags/source, custom fields, normalized email/phone and dedupe indexes. Campaign audiences resolve Leads by IDs, filters or saved segments. | `backend/src/modules/leads/lead.model.ts:46-71,141-148`; `backend/src/modules/campaigns/campaign.leads.ts:24-50` |
| Import | CSV upload/paste → sample/mapping → skip or fill-empty duplicates → import results with row errors. Supports source/tags/owner/custom fields, normalized email and phone, database plus within-file dedupe. Audience itself has no import screen. | `src/components/pages/admin/growth/ImportWizard.tsx:58-100,125-176`; `backend/src/modules/leads/lead.service.ts:193-196,276-316,391-405,419-485` |
| Permissions | Audience actions are checked in the UI and CMS server gate. Newsletter create/status changes carry consent permission; Contacts status transitions have reply/archive/restore checks. | `src/lib/admin/access-policy.ts:49-71`; `src/lib/admin/cms/guard.ts:4-18`; `src/components/pages/admin/cms/Newsletter.tsx:41-46`; `src/app/api/admin/cms/[resource]/[id]/route.ts:41-52` |

## Gaps that affect the sales team

### 1. The same enquiry inbox has two names and two permission families

The sidebar exposes Studio → Inquiries and Audience → Contacts (`src/components/pages/admin/AdminShell.tsx:68-96`). This is navigation duplication, not duplicate storage. Contacts reads are first authorized as `audience.contacts.read`, then forwarded with the user's session to the backend `/admin/inquiries`, which requires `inquiries.read`. The equivalent two gates apply to mutations. The Contacts page/navigation checks only `audience.contacts.read`.

**Consequence:** a custom sales role can see Contacts and still fail to load or update the inbox. Role onboarding needs both permission families today. Evidence: `src/lib/admin/permissions.ts:7-9`; `src/lib/admin/cms/guard.ts:4-18`; `src/lib/growth-server.ts:26-38`; `src/lib/inquiries.ts:24-27,54-56`; `backend/src/modules/inquiries/inquiry.routes.ts:40-46,73-95`.

**Suggestion:** expose one clearly named Enquiries inbox and use one authoritative permission family, retaining an alias/redirect for the other route. Until then, document and provision the paired permissions together.

### 2. Enquiries do not become a sales conversation record

Contacts allows only status edits. Reply by email opens `mailto:`; it neither sends through the platform nor captures replies, outcomes or timestamps. “Replied” is a manually chosen status. No assignment, due follow-up, discussion thread, lead conversion or linked-client action exists in the reviewed Contacts component/API. Lead notes and activity exist separately.

Evidence: `src/lib/admin/cms/contacts.ts:50-55`; `src/components/pages/admin/cms/Contacts.tsx:175-194,229-237`; `backend/src/modules/inquiries/inquiry.model.ts:6-19`; `backend/src/modules/leads/lead.model.ts:32-44,60-68`.

**Suggestion:** add “Link to lead / Create lead” on an enquiry. Preserve the original enquiry and link its ID; do not turn repeated enquiries from one address into discarded duplicates. Require an accountable salesperson and next action for an accepted handoff. Use the existing lead notes/activity for manual call/email/meeting outcomes before building inbox synchronization.

### 3. Newsletter status and campaign eligibility are disconnected

Newsletter status updates write generic CMS JSON. Growth campaign eligibility checks Lead email/suppression/unsubscribe state and the MongoDB Suppression collection; it never reads the Newsletter collection. Campaign unsubscribe handling updates Leads; it does not update the Newsletter view. No public newsletter subscription endpoint/form or Newsletter-to-Growth bridge was found in the reviewed `src` and `backend/src` code paths.

**Consequence:** “Mark unsub” in Newsletter does not stop a separately existing Lead from receiving a Growth campaign. Conversely, the Newsletter screen can still label a campaign-unsubscribed address active. This is source-level behavior, not a claim that a message was actually sent.

Evidence: `src/components/pages/admin/cms/Newsletter.tsx:169-179`; `src/app/api/admin/cms/[resource]/[id]/route.ts:75-79`; `src/lib/admin/cms/store.ts:166-175`; `backend/src/modules/campaigns/campaign.leads.ts:39-57,93-101`; `backend/src/modules/campaigns/suppression.model.ts:24-48`.

**Suggestion:** establish a shared, purpose/channel-aware contact preference record and an explicit newsletter sending eligibility rule. Surface the same effective suppression state everywhere. Keep enquiry response, sales outreach and newsletter subscription separate purposes; an enquiry or imported email alone should not silently create newsletter subscription. Retain unsubscribe evidence across deletion, reimport and merging.

### 4. Consent permissions exist; evidence and data constraints are thin

Newsletter's add form collects only email and free-text source; create makes it active. Resubscribe is a one-click status toggle. The Subscriber type has no consent timestamp, evidence reference, method, purpose or actor. The generic POST/PATCH routes apply server validation only to SEO/redirect collections, and the generic store appends/merges rows without newsletter-specific email normalization, enum checks or duplicate prevention. The UI validates email with a regex, but this is not a server invariant.

Evidence: `src/components/pages/admin/cms/Newsletter.tsx:169-179,200-204,229-269`; `src/lib/admin/cms/types.ts:179-183`; `src/app/api/admin/cms/[resource]/route.ts:75-86`; `src/app/api/admin/cms/[resource]/[id]/route.ts:58-79`; `src/lib/admin/cms/store.ts:155-175`.

CMS mutations do produce a generic audit trail, so there is not “no audit”: it is best-effort, capped at 500 entries across resources, and does not constitute a structured per-contact preference history (`src/lib/admin/cms/audit.ts:5-6,34-55`).

**Suggestion:** validate and normalize subscriber identities server-side, enforce uniqueness, and require structured evidence for a subscription/resubscription change. Separate read, subscribe/resubscribe, unsubscribe, import/export and administrative deletion as needed by the actual operating policy. This is a product/data recommendation, not a legal compliance assessment.

### 5. CSV is not a safe cross-module migration today

Both Audience exports export the whole loaded collection even when the UI is filtered: Contacts maps `data`, Newsletter maps `all`, not `rows` (`Contacts.tsx:55-67,83-99`; `Newsletter.tsx:55-61,92-103`). Thus exporting an “active” Newsletter view also includes unsubscribed records.

Newsletter CSV has email/source/status/joined but no name. The Lead importer rejects new records missing a name. If someone enriches those rows with a name, the default mapping treats `status` as a custom field and new Leads use stage `new`; an unsubscribed Newsletter row does not become a suppressed/unsubscribed Lead. Existing Lead unsubscribe state is not overwritten by the fill-empty importer, but Newsletter status does not establish or update that state either.

Evidence: `src/components/pages/admin/cms/Newsletter.tsx:97-102`; `backend/src/modules/leads/lead.schema.ts:207-221`; `backend/src/modules/leads/lead.service.ts:203-249,352-360,391-405,457-480`.

**Suggestion:** one import entry point with explicit destination/purpose, name requirements, field mapping, normalized identity matches, suppression preservation, and a precommit result preview. Support enquiry → lead linking directly rather than making sales export/reimport. Make “Export filtered results” and “Export all” explicit choices. Do not repurpose a generic `custom:status` value as consent evidence.

### 6. Search and activity do not span the relationship

Contacts searches name/email/message/project, but not the displayed company; Newsletter searches email only. Neither includes lead notes, campaign history, source filters or client linkage. Contacts loads every backend page and filters locally. Newsletter reads the entire JSON collection, so list rendering and search are not paginated. Its “Total ever signed up” metric is the current row count and decreases on deletion, so the historical label is misleading.

Evidence: `src/components/pages/admin/cms/Contacts.tsx:55-67`; `src/components/pages/admin/cms/Newsletter.tsx:55-71,115-116`; `src/lib/inquiries.ts:19-32`; `src/app/api/admin/cms/[resource]/route.ts:43-54`.

**Suggestion:** searchable person/company identity with linked enquiries, leads, campaign events and client relationship; server-side pagination/filtering; a timeline that clearly distinguishes externally logged activity from system-observed sends/replies. In the near term, add company search, filtered totals and truthful current-count labels.

### 7. Sales assignment is not team access control

Audience, enquiries, leads and clients currently support organization-wide `all` scope. Lead owner is a string, not a user relationship or record-isolation boundary. The built-in roles include Legacy Admin/Member and production/HR/finance roles, but no dedicated sales baseline. A role grant is distinct from creating an employee record or typing an owner name.

Evidence: `backend/src/modules/access/catalog.ts:5,12,25-29,40-41`; `backend/src/modules/leads/lead.model.ts:60-61,122-123`; `backend/src/modules/access/migrate.ts:8-17`; `docs/platform/2026-12-02-sales-lead-handoff.md:41-45`.

**Suggestion:** start with an explicit shared-pipeline Sales Rep role and Sales Manager role. Reps need the paired Contacts/Inquiry read/update/reply permissions while the split remains, plus lead read/create/update; grant import, export, assign, delete, consent and campaign send deliberately. Managers can own distribution and campaign approval. If private assigned leads are required, implement account IDs and backend own/team scoping first; changing the owner label is insufficient. Verify active account/session and effective grants with a real representative test account before onboarding staff.

### 8. Client onboarding is a separate handoff

Business Clients already has its own contact details, operational contacts and checklist, but the reviewed Lead and Client schemas have no standard lead-to-client conversion link. A won Lead does not itself produce a client onboarding record. This creates another place to re-enter the same person/company details.

Evidence: `backend/src/modules/leads/lead.model.ts:46-71`; `backend/src/modules/business/business.model.ts:18-49`; `src/components/pages/admin/business/ClientDetail.tsx` (checklist, contacts and linked projects); `backend/src/modules/leads/lead.routes.ts:93-124` (read/update/delete/notes, no conversion route).

**Suggestion:** from a qualified/won lead, confirm the existing-or-new client match and transfer agreed business/contact context with source links; launch the existing client onboarding checklist. Keep billing/private commercial information under its existing separate permissions. Preserve the enquiry and sales history as references, rather than copying conversation text into unrelated fields.

## Proposed operating flow (not implemented by this review)

1. **Intake:** one Enquiries inbox for inbound website briefs; CSV/manual imports create sales leads through the existing import workflow, with source and purpose explicit.
2. **Triage:** link the enquiry to an existing identity/lead or create one, assign a real sales account, set the first follow-up, and retain the original brief.
3. **Work:** a salesperson sees a queue of unassigned/assigned, due/overdue and awaiting-response records; notes capture channel, outcome and next step; system campaign events appear alongside them without claiming external replies were observed.
4. **Contact preferences:** newsletter membership is explicit and independently evidenced; all send paths respect shared effective suppression/preferences. Imported records are not automatically subscribed.
5. **Convert:** a qualified/won opportunity links to a client, then opens the existing onboarding checklist and project setup with contacts and context carried forward.
6. **Manage:** sales managers review ownership, overdue follow-ups, blocked handoffs and import errors; permission setup is separate from ownership and clearly states shared versus restricted visibility.

## Suggested sequence

- **First:** document/fix the paired permission trap; label Audience correctly; make filtered exports explicit; close the Newsletter-to-campaign suppression gap before presenting it as a connected mailing list.
- **Next:** enquiry-to-lead linking, source-preserving identity matching, accountable assignment and a next-action queue. Reuse existing Lead notes/activity and importer.
- **Then:** client conversion/handoff, shared identity/preferences, richer contact activity and server-side Audience search/pagination. Add private/team lead scopes only if required by the operating model.

No implementation or live verification is claimed. No application code, production records, account permissions, import data or outbound communication was modified for this audit.
