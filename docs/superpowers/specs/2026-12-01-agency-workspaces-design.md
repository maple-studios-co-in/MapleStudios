# Client/project onboarding and content workspace

Date: 1 December 2026
Status: Approved by the founder on 1 December 2026; implementation in progress
Branch: `feature/agency-workspaces`

## Visual implementation update

The founder requested interactive, highly visual screens, then explicitly chose shadcn appearance and an owned reusable component library. Use official shadcn New York/Radix source with its license, neutral tokens and accessible controls. This supersedes the prior warm-palette assumption for these workspaces. Preserve the public website branding. Calendar/board/list views, assignment controls, previews, tabs and review states must perform real actions, with keyboard and mobile support.

## Intent and approach

Maple Studios needs a shared place to onboard clients and products, assign work, and prepare content for review. The founder has selected parallel work on project/client onboarding and content. Extend the existing dashboard and database rather than creating a second application.

Approaches considered:

1. Extend current client/project records and add a private editorial workflow alongside the social publisher. Recommended: preserves existing data and enables independent implementation with shared permissions.
2. Expand the existing social publishing records into the entire editorial system. Not selected: records currently use one caption/media set, global manager access and platform-based account selection, which cannot safely represent client-scoped collaboration.
3. Replace the dashboard with external project/content tools. Not selected: adds subscriptions and fragments the existing document, team and onboarding workflows.

The first approach implements the incremental direction discussed with the founder. Detailed choices below are proposals, not previously confirmed user decisions.

## Existing behavior verified in the checkout

- Clients have contact and billing information. Projects require a client, dates, and flat account assignments.
- Assigned members can access projects and update their own deliverables. Client deliverable approvals are tied to submission versions; preserve this workflow.
- Client documents resolve the project's client. Internal products require explicit handling so document generation cannot use an absent or fabricated client.
- Social has a calendar, composer, OAuth accounts and publishing worker, but is manager-only. Its current platform account selection and supported formats are not suitable for client-scoped automatic publishing.
- CMS media is public. Private creative review must not use that upload path.
- Existing employee records do not automatically create login accounts. Assignment requires an active account and active employee record.

## First release: project/client onboarding

### Client records

Extend existing clients rather than duplicate them. Keep billing and tax details manager-only. Add structured operational contacts (name, role, email, phone; one primary contact) and an onboarding checklist. Suggested checklist: contact confirmed, scope recorded, agreement status reviewed, team assigned, milestones recorded, repository/environment inventory reviewed. Checklist items are explicit records and do not imply legal acceptance or connector verification.

### Project types and inventory

- Distinguish `client` projects from `internal` products. Existing records remain client projects. Internal projects have no clientId; client-facing invoice/agreement generation must reject them clearly.
- Onboarding supports draft records with unknown dates. Starting active work requires an owner, scope and appropriate project dates; no invented dates or contacts.
- Capture objective/scope, project lead, project status, start/target dates, team memberships and onboarding progress.
- Repositories: display name, provider, HTTPS repository URL, owning organization/owner, default branch and notes. One project may have several repositories.
- Environments: name, development/staging/production type, public app URL if known, hosting provider, server/service reference, deployment notes and accountable teammate. Shared servers may be referenced by multiple projects.
- Store inventory only. No tokens, passwords, private keys, connection strings, SSH execution, automatic URL probes or claims of live GitHub/health synchronization. Mark unverified inventory accordingly.
- Inventory entries use stable IDs. Reject credential-bearing URLs and unsafe schemes. Never embed repository/environment notes or secrets into public pages.

### Milestones and tasks

Add milestones and practical work tasks separately from existing contractual deliverables. Tasks have title, description, milestone, assignee, priority, due date, status and blocked reason. Initial statuses: backlog, ready, in progress, in review, done, blocked. A project lead or manager accepts completion; contributors submit their own work for review. Capture simple comments/history and references to relevant PRs or branches as manual evidence. GitHub event synchronization and automatic task transitions are a later connector release.

Show progress from accepted tasks and milestone states, with counts and scope changes visible. Do not calculate employee effort from commit counts or label a task as deployed from a manual PR reference.

## First release: content workspace

### Content records and views

- A content item is attached to a project (including internal Maple marketing), so permissions and client separation are explicit. Project managers create the project; do not silently create fictional clients or production records.
- Fields: title, brief, campaign/theme, audience, format, production deadline, owner/contributors, and channel variants for Instagram, Facebook, LinkedIn and X.
- Each variant has independent caption, ordered assets, intended publication time and publication record. All dates display in Asia/Kolkata initially; store publication instants in UTC. An intended time is not proof of a queued provider job.
- Calendar (week/month), list/board and My work views share the same records. Filters cover project, assignee, channel, date and status. Unscheduled ideas remain accessible in a backlog.
- Workflow: idea, ready, in production, in review, changes requested, approved, archived. Publication is recorded per variant, allowing partial publication without incorrectly marking every channel published.
- Contributors update assigned work, upload assets, comment and submit for review. Project leads and managers review; creators cannot approve their own submission. Owner override, if needed, must be explicit with a reason and audit event.

### Versioned review and publication

Review and approval are per channel variant. Submissions freeze the shared brief revision, variant caption, asset IDs/hashes and order, channel and intended publication time into a review snapshot. Approvals bind to that snapshot. Editing a variant invalidates only that variant's approval; changing the shared brief invalidates all unpublished variants' approvals. Comments alone do not invalidate approval. Use item and variant revision checks to reject stale writes. Already published snapshots remain unchanged when shared fields or another channel change.

Manual publication requires an approved variant and records channel, published URL, publisher, timestamp and approved version. Do not report provider-verified publication. Published snapshots are immutable; revisions create a new working version and do not rewrite the history of a published post.

Do not connect the new workflow to the legacy publishing worker in this release. Existing scheduled posts continue unchanged. New content views must clearly label manual publication tracking. Later connector work must explicitly select an account per project/channel and support only the formats it has verified.

### Private creative uploads

Support JPEG, PNG, WebP, PDF and MP4 review assets with a proposed 25 MiB per-file cap, 10 assets per variant and configurable organization quota. Larger video sources may be referenced by a manually entered HTTPS link; remote links are never fetched automatically or treated as locked, versioned uploaded evidence.

Use authenticated private GridFS storage in the existing Mongo database so database backup/restore includes assets without relying on the public media directory. Stream uploads/downloads with bounded requests, validate file signatures and supported formats, use server-generated storage IDs, and gate every read through current project access. No arbitrary HTML/SVG/executable uploads. PDFs download as attachments; supported images/video may be previewed with safe response headers. No transcoding in this release.

For members, asset access is revoked when project membership is removed or their account/employee record is disabled. Owner/Admin access follows the explicit manager rule below. Uploaded versions referenced by review/publication snapshots cannot be replaced. Interrupted uploads and unreferenced files need bounded cleanup and quota reconciliation.

Production private uploads stay disabled until encrypted off-server backup activation and a verified recovery drill include media and its review/publication references. The integration owner owns this gate; metadata-only project/content planning can be released independently. For the initial standalone database deployment, briefly pause content mutations, uploads and cleanup during the backup consistency window, drain in-flight operations and verify the lock before dumping content metadata and GridFS. Reads remain available. If a safe bounded pause cannot be established, the backup must fail and alert rather than report a valid snapshot. A timeout releases the pause safely and records failure. Include interrupted-upload and linked-asset consistency checks in restore testing. Revisit online snapshot infrastructure if this pause becomes operationally disruptive.

## Shared authorization

Preserve organization Owner/Admin/Member roles. Add project membership roles: lead, contributor and viewer. Only Owner/Admin manage memberships, clients, billing, connector credentials and environment infrastructure details. Project leads manage operational tasks and content review within their project; contributors edit assigned work; viewers read permitted project information. Keep detailed server inventory manager-only initially, exposing only appropriate environment labels/application URLs to project members.

Membership becomes the authoritative project policy across both new and existing project, deliverable, document and asset endpoints in the same release. Existing assigneeIds migrate to contributor memberships without granting lead rights. Do not use assigneeIds as an alternate access grant after migration; if retained for compatibility, derive it from membership only. A member demoted to viewer loses editing rights even to a previously assigned deliverable. Existing contractual client-approval decisions remain Owner/Admin-only; project leads may accept work tasks and review content but cannot record client contractual approval.

Owner/Admin retain organization-wide access without requiring a project membership or Employee record, provided their individual AdminUser account remains active and session is valid. For members, require both active account and eligible employee record on every protected request, plus the relevant project role. Removing a manager from a project does not revoke their organization-wide manager access; the management UI must explain this. Legacy shared-key sessions do not access the new collaborative endpoints.

Enforce permission checks in backend routes, lists, searches, counters, asset downloads and exports, not only navigation. Project membership alone grants no email, payroll, candidate, vault or social-account management access. Membership changes take effect without waiting for a fresh login.

## Migration and rollout

- Additive, repeatable migration with dry-run counts, backup and rollback notes. Preserve original clients, projects, assignments, documents, deliverables, approvals and social publishing records.
- Document compatibility when old code reads records with absent client/date fields; do not deploy a rollback that silently misinterprets new internal/draft projects. Keep new fields optional until migration/code checks pass.
- No onboarding of named real clients/products with guessed facts. Provide usable forms; import confirmed records after repository URLs, owners and environments are supplied or verified.
- No invitations, emails, posts, production changes or connector grants are part of reviewing this design.
- Roll out behind separate project-onboarding and content-workspace flags; verify locally and in staging before a production release decision.

## Parallel implementation boundaries

1. Project stream: client/project models, onboarding forms, project memberships, milestones/tasks and inventory.
2. Content stream: content models/services, private assets, editorial views and versioned review. Consume the shared project-access contract rather than invent a separate client directory.
3. Integration/review stream: shared API/types/navigation, migration, authorization tests, backup/restore checks and release review.

Freeze the membership/access and asset contracts before concurrent code changes. Each worker owns separate files; the integration owner resolves shared edits. Use `feature/`, `bugs/` and `hotfix/` branch prefixes and descriptive commit messages without assistant branding.

## Verification and completion criteria

- Create an internal product and a client project without fabricated values; existing projects/documents continue to work.
- Validate lead/contributor/viewer access, cross-project denial, disabled users, membership revocation, manager-only billing/infrastructure and no legacy-key access.
- Create a milestone/task, assign work, submit and accept it with stale-write protection and audit evidence.
- Plan channel variants, upload and retrieve authorized assets, reject unauthorized reads/oversized or unsupported files, request changes and approve an exact revision.
- Verify edits invalidate approval, self-review restrictions, partial publication, immutable published history and archive behavior.
- Confirm calendar date/time boundaries and keyboard/mobile usability with realistic synthetic records.
- Verify migration repeatability, upload cleanup/quota behavior and media backup/restore. Run relevant regression tests plus frontend/backend lint, type checks and builds.
- Keep existing social schedules, payroll, offers, onboarding and document workflows intact.

## Deferred connectors and features

Live GitHub synchronization, deployment agents, uptime/error integrations, automatic social publishing/analytics, connected mailboxes, recruiting imports and WhatsApp reporting follow this shared foundation. They remain in the roadmap; this release must not present them as functioning integrations.
