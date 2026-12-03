# Lead-bound sales proposals

Deployed 3 December 2026 at `0a795c1bc65517bc094921f7cfbd1afdcfb6b639`, following the Growth/Audience release at `d86ec36`.

## Workflow

Open a lead and use **Proposals** to create a text draft. Enter a title, scope and commercial terms. Drafts may be incomplete; freezing a reviewed version requires nonempty scope and terms and no unresolved `{{placeholders}}`. The application supplies no price, currency, tax rate, payment clause or legal boilerplate.

**Freeze reviewed version** saves an immutable snapshot of the text, lead contact/company, source references, actor and time. This action does not send the proposal, sign it or imply that the customer received it. Historical issued versions can be downloaded as Word or HTML. Editing an issued proposal starts a new draft while retaining all issued versions; unsaved draft edits are not issued versions. Each proposal retains up to 50 issued versions.

An authorized person can record client acceptance only against the latest issued version, with an acceptance date and evidence identifying the relevant email or signed document. An outstanding newer draft must be reviewed and issued first. The acquisition stop is persisted before the acceptance record; an interrupted acceptance can therefore leave outreach paused until a retry completes. Acceptance locks the proposal and preserves who recorded the evidence without claiming any message was sent. A changed agreement requires a new proposal; amendments and electronic signatures are outside this slice.

After saving the lead as Won, choose the accepted proposal in **Client onboarding handoff** and explicitly select a new or existing client. The API accepts proposal ID/version, resolves scope, terms and evidence from the accepted server snapshot, and retains those values on the handoff. New clients receive the scope and supplied commercial terms in their commercial notes. Existing clients are linked without overwriting their current records. Existing external/manual-reference handoffs remain supported. Conversion still uses a durable client reservation and idempotent retries. It does not create a delivery project or infer delivery-team membership.

Proposal drafting does not require a client or project. The existing `BusinessDraft` requirement for a client project is unchanged. Proposal exports use explicit reviewed-text rendering functions in the existing document exporter; they do not fabricate a client/project or consume stored company banking/tax details. Reusable proposal templates are not introduced by this slice.

## Access

Every operation requires read access to the current parent lead and `salesProposals.read`; proposal ownership is resolved from the current lead assignment, never a cached salesperson label.

- `salesProposals.read`, `create`, `update`: all records or assigned-lead scope.
- `salesProposals.issue`, `accept`, `export`: explicit all-record grants only. The parent lead's read restriction still applies.
- Acceptance also requires current lead update permission for the durable acquisition stop.
- Conversion retains separate `leads.convert`, scoped lead read/update, client read/create or update, and commercial update for creation. Reading the accepted proposal remains required.

No roles or accounts are assigned grants automatically. Owner authority permits the lifecycle initially; the legacy Admin migration excludes this new resource. An Owner may deliberately grant supported actions through access settings. Scoped authoring alone cannot issue, record acceptance, export, convert or create projects.

The lead is retained once proposal creation is reserved, including when insertion is interrupted. This fences concurrent hard deletion of the proposal's source. A lead with retained proposal history cannot be permanently deleted through the lead API.

## Data and recovery

`sales_proposals` holds the editable draft, revision counter, append-only issued snapshots and acceptance record. Revision checks reject stale edits; concurrent identical issuance and acceptance retries do not create additional versions or replace evidence. Request bodies cannot write snapshot, actor or acceptance fields directly.

Proposal mutations participate in the existing backup write gate. Encrypted database backups use manifest schema 7 to authenticate the proposal namespace by sorted BSON digest and count. Schema 1–6 manifests are supported only when there are no proposal records; they cannot authenticate new proposal data. The full Mongo dump contains the parent lead and its reserved/finished handoff along with the proposal records. Other existing modules retain their documented consistency boundaries.

The recovery test performs an encrypted archive/manifest round trip using a lossless BSON fixture and restores it into an isolated Mongo database. It verifies intact acceptance evidence and rejects edited or missing proposals, missing parent leads, inconsistent accepted handoffs and missing clients for completed handoffs. It is not a production `mongodump`/`mongorestore` drill.

## Verification

Focused suites cover draft authoring without project/company/commercial access, current-assignee restrictions including privileged proposal grants, stale edits, simultaneous issue/accept retries, issued snapshot exports after later changes, missing terms/placeholders, forged actor/scope input, accepted-version conversion, manual handoff compatibility, acquisition stop, parent retention, backup pause and encrypted recovery. Existing business-document and access-manifest suites remain part of the regression gate.

Before staff rollout, verify an Owner and representative assigned author against the deployed revision. A full application build, full backend suite, deployed permissions and an operational recovery drill are separate checks from these local tests.

## Production verification

Both production builds passed. The full isolated backend run passed 89 files, 871 tests and one skip. Independent UI/backend/recovery review findings were fixed and rechecked. A stale Webpack directory-hash cache caused the first frontend attempt to fail; moving only the candidate cache aside allowed an unchanged-source build to pass. The old cache was retained.

The first deployment attempt stopped at the CMS backup destination allowlist before code/build swaps. Rollback restored healthy services with no cleanup errors. The exact backup destination was corrected and staged builds retained before retry. The second attempt authenticated encrypted CMS and database/media backups, created the non-dropping proposal index, deployed the verified revision, passed readiness and permission checks, and cleared the release write pause.

Live read-only checks covered seven accounts: Owner proposal reads succeeded; six other accounts without proposal grants were denied; unauthenticated access was denied. Browser verification opened the new proposal form without saving or changing a real lead. Actual proposal lifecycle and assigned-author cases were exercised in isolated automated tests, not by fabricating client approvals in production.

Evidence is retained at `/home/deploy/private/content-studio-0a795c1b/`; build/test and reconciliation logs are under `/home/deploy/private/proposals-release/`. The pre-release encrypted archive is `pre-carousel-0a795c1b`. No employee grants, outreach messages or client approvals were created.

After proposal records exist, retain schema 7 recovery tooling when planning any future application rollback. Earlier schema tooling does not authenticate the new namespace. The pre-release archive predates proposal records; routine new backups use the deployed schema 7 code. This release did not perform a new production restore drill.
