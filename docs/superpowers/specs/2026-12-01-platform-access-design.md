# Maple Studios: configurable access and clear navigation

Status: approved by the user on 1 December 2026; implementation authorized with builder judgment. No production permissions changed by this document.

## Intent and confirmed decisions

The owner needs to decide who can see and act on every platform module. The user chose reusable custom roles with project/record scopes, without per-person overrides. Permissions must cover CRUD plus meaningful workflow actions. Generation configuration belongs in Settings. Content production and social publishing need distinct, intelligible navigation.

This is a platform-wide change: Express serves business/team/content/growth, while Next routes also serve the file-backed website CMS. Both require enforcement. The code currently has fixed owner/admin/member roles, project lead/contributor/viewer roles, and separate sidebar checks. A confirmed defect hides and blocks `/admin/content` for members, including the content manager.

## Approaches

1. **Selected: reusable roles with explicit grants and record scope.** Roles remain understandable, reusable and auditable. Project membership limits records independently of action permissions.
2. Roles plus individual overrides: more exceptions to explain and audit; user did not choose this.
3. Expand the fixed role enum: insufficient for the requested configurable permissions.

Implementation details below are builder proposals; the chosen role/scoping approach is confirmed.

## Permission model

- Owner is a protected system role with full application access, not an editable custom role. Protect against self-lockout and removal of the final active owner; concurrent account changes must preserve this invariant.
- Custom roles have name, description, explicit grants, revision, status, creation/update actor and timestamps. No wildcard grants saved from the browser. Unknown permissions/actions fail closed.
- An account can have multiple reusable roles. Effective grants are their union, with each grant's own scope; combining a broad read grant and a narrow edit grant must never broaden edit access. No per-user overrides or implicit privileges based on job title.
- Each grant names a resource/action and one of the scopes supported by that resource: `all`, `project`, or `own`. `project` means current membership in the record's parent project; `own` means the actual stored owner/assignee or the authenticated employee's own personal record. Creation permission uses the proposed parent project, never a client-supplied owner claim alone.
- Role assignments carry explicit project bindings: organization-wide or a named set of project ids. Every grant, including `all` and `own`, is capped by that assignment binding. Named-project assignments are rejected if the role contains any resource without a project relationship; those roles require an organization-wide assignment. The evaluator and UI apply the same rule. Project-scoped grants are additionally intersected with current membership. A Marketing-only Content Manager assignment gives no manager actions in another project, even if the same person is a viewer there. Existing project-lead/contributor/viewer mappings become separate project-bound assignments.
- Roles do not add project membership. Membership must be managed independently. A member cannot add themselves to a project or reassign ownership to widen access.
- Existing project role names remain descriptive/default-migration inputs; after migration they cannot bypass the explicit action grant. Existing workflow invariants still apply: immutable review snapshots, active assignment eligibility, self-review restrictions, signed/finalized record rules.
- Missing read permission blocks lists, detail, search, counters, exports, downloads and dashboard summaries. Responses omit inaccessible field groups and records before pagination/counts, not after returning them to the browser.
- Sensitive field groups require independent read grants: employee contract details, compensation/payroll, client commercial details, project infrastructure, AI costs/settings, and integration configuration. Normal teammate pickers expose only id/name/title needed for assignment; email or HR status requires an appropriate directory grant.
- Owner alone manages role definitions, role assignments, invitations and owner promotion in this delivery. These protected access-control operations are not delegable custom grants. Ordinary module permissions remain configurable. This matches the owner's request to assign access and avoids making an HR/editor role an implicit access administrator. Delegated role administration is not part of this delivery.
- An assigned role cannot be deleted until users are reassigned; deleting an unassigned custom role archives its definition/history. Removing access or disabling a role takes effect on the next API request. Session grants are never trusted without current account/policy validation.
- Permissions to delete do not authorize erasing immutable audit, published-history, signed-contract or settled-payroll evidence. Mutable records support delete/archive and restore with referential checks. Completed/issued records use explicit cancel/void/archive actions with recorded reason where applicable.

## Settings and permissions UI

`Settings` has sections: Your account; People & access; Roles & permissions; Content generation; References & learning; Integrations. Each section has its own read/edit permission. Personal account/password controls remain available to every signed-in user.

Roles screen: list/search; create; view; edit; duplicate; archive/delete unused custom roles; show assigned users and effective permission summary. The permission editor is a module/action matrix with scope selection only where supported. Offer selective module presets, not a hidden blanket select-all. Saving shows changed grants and affected-user count; concurrency conflicts require refresh. People screen assigns roles, manages activation/invitations, and previews effective access without impersonating a user's session.

Navigation and buttons derive from server-issued capabilities. Direct URLs and API calls are guarded independently. No unauthorized child component should mount and fetch private data while hidden by the outer shell. Permission-denied pages state the missing capability plainly and do not expose forbidden counts or details.

Navigation names:
- **Content** (`/admin/content`): Topics, Production, Review, Calendar. Content Manager is a role, not a duplicate competing page. Add a clear heading/subtitle for the manager's inbox.
- **Publishing** (`/admin/social`): connected accounts and outbound posting status. Explain that approval-to-publishing integration is pending where it is not implemented. Do not imply that a planned content date creates an outbound job.
- **Settings**: automation, model, references, access and integrations controls.

## Resource/action coverage

All existing resources are in scope; the route inventory must be checked against this table. `Read` includes list/detail/search. CRUD actions are independently assignable where data is mutable. Add missing product CRUD workflows for mutable resources rather than displaying ineffective checkboxes. Read-only/fixed resources clearly show unsupported actions.

| Area | Resources | Separately controlled actions beyond CRUD |
| --- | --- | --- |
| Identity | accounts, roles, invitations, assignments | invite/cancel, activate/disable, assign roles, owner promotion, inspect effective access |
| Business | clients, projects, memberships, tasks, milestones, deliverables | assign, manage members, change scope, accept/reject, archive/restore, infrastructure read/edit |
| Documents | company profile, business templates, drafts/invoices | publish template, generate, export, issue/void; singleton profile has read/update only |
| Content | ideas, items, variants, scripts, private assets, comments | select topic, assign, generate/retry, upload/download, submit, approve/request changes, archive/restore |
| AI | generation config, model catalog, budgets, references, learning rules/events | configure, run, research, view costs, promote/disable/rollback learning |
| Team | employee directory/details, attendance, leave, offers, signed files, payroll | own vs all, approve leave/offer, issue/revoke, download, finalize/void, compensation access |
| Studio | inquiries, bookings, availability | mark replied, cancel, import/export; public submissions remain explicitly public |
| Growth | leads, segments, templates, campaigns, outreach, suppressions | import/export, send/test, schedule/pause/cancel, consent/suppression management |
| Social | social accounts, outbound posts | connect/disconnect, schedule/publish/cancel, reconcile uncertain outcomes |
| Website | portfolio, video, blog, services, categories, testimonials, press, recommendations, careers | publish/unpublish, reorder, feature/pin; fixed route entities cannot delete required slugs |
| Audience | contacts, newsletter subscribers | import/export, status/consent management; inbound-origin fields remain immutable |
| Site | homepage, site copy, SEO, redirects, public media, settings | upload/delete media, publish/restore site copy, reorder; public published assets stay public |
| Audit/overview | access audit, CMS audit, dashboard aggregates, history | read/export only; no user create/edit/delete of audit events |

Define exact actions per actual endpoint, including mixed-action bodies (status=published requires publish; changing assignee requires assign). Do not infer all operations from HTTP verbs. A GET initiating OAuth is a connect action. Scheduled/publish flags in create/update requests must require their separate action. Bulk operations and generated exports enforce the union of required actions for every affected record before writing.

### Publishing boundary

The existing Social composer can retain drafts, account connections and history under their respective permissions. Scheduling and publishing require an immutable approved content reference, matching project scope and destination-account binding. Until that integration is implemented, unlinked legacy posts cannot be scheduled/published and the UI says why. Inventory any queued posts before migration and pause unlinked ones with a reversible status and audit record. Do not delete their content. This follows the user's requested approval-before-publication workflow.

## Backend and worker enforcement

A central backend permission service resolves current account roles and evaluates grants/scopes. Express routes require explicit mapped permissions. Next CMS guards request current authorization from the same backend service using exact resource/action; no duplicated permissive role switch. The browser receives only effective capabilities and no credentials.

Maintain a testable route/action inventory: every non-public API endpoint is mapped, including nested routes and dynamic CMS resources; known public endpoints are explicitly listed. New unmapped protected routes fail closed. CMS side effects (category rename propagation, pinning another record, restore, media deletion) check all affected resources. Dashboard aggregates compose only authorized sections.

System workers use explicit limited service capabilities. Human-enqueued jobs persist actor, project, policy/config revision and selected model. Recheck account, action, project and assignee permissions immediately before expensive calls, before materialization and before provider publication. Revocation cancels pending effects; an uncertain already-sent provider call is reconciled rather than retried automatically. Daily automation uses the owner-approved scoped project service identity and revalidates enabled config/project status; it is not tied to a temporary employee session.

Log access mutations with actor, target, before/after grant diff, timestamp and request id. Do not log keys/passwords/private document contents. Audit must not silently fail after reporting an access change successful. Use revision/CAS semantics and a durable mutation record appropriate to the single-server Mongo topology; implementation must not assume replica-set transactions exist.

## Migration and delivery

1. Inventory every route, resource, existing data scope, sidebar and action control; capture current effective access and a recoverable database/CMS backup.
2. Add role definitions and policies without enforcement. Seed Owner, legacy Admin/Member compatibility roles and editable Content Manager, Editor, Designer, HR, Finance and Viewer templates. Do not automatically assign newly privileged templates to unrelated staff.
3. Migrate current intended access conservatively: owner preserved; admin existing access preserved; member own-record and project-member access preserved. Thakur's existing Marketing lead access maps to Content Manager for that project; editor/designer project contributions preserve their scope. No role gets payroll/HR privileges because it manages content. Default Content Manager grants are bound to Marketing only; migration captures exact per-project role differences instead of unioning them into a global grant.
4. Switch Next and Express enforcement together after equivalence/negative tests. Remove old bypasses and stale hardcoded navigation. Use a maintenance window if atomic cutover cannot otherwise be guaranteed; migrations are versioned/idempotent and rollback restores old schema consumers plus matching source/artifacts.
5. Move generation controls and deliver model/research/learning work from its companion spec. R2 proceeds independently, with asset authorization using this central permission service at final integration.

Acceptance: owner can CRUD custom roles and assign/revoke them; changed permission takes effect without stale-token bypass; users see only authorized pages/actions/records; own/project/all scopes hold across nested children/files/exports; no cross-project reads; payroll and secrets remain separate; manager can access Content and review; publisher permission alone cannot bypass approved-version rules; existing Social drafts remain editable with permission, but schedule/publish endpoints reject any post without an approved content version linked to its project and account. Existing unlinked queued work is paused during migration with an audit reason and is never silently published; old users retain intended access; all protected routes have explicit enforcement coverage.

Implementation is a project-sized change. No claim of full RBAC until all modules above, negative access tests, role migration and live owner/member verification pass.
