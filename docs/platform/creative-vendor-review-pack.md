# Canva and Figma vendor review pack

Prepared 3 December 2026. This document prepares submission material; it does not submit forms, create reviewer accounts, change access or attest to compliance. The 18 Canva items below reflect the portal tasks reported in this review session, not an independently verified vendor checklist. Confirm each portal field and its current limits before pasting.

## Evidence and scope

The release operator reported both owner OAuth connections working and, during this session, a successful live Canva test using synthetic content: blank-design creation, private design metadata and PNG export. The Maple test item was subsequently archived. Archiving the Maple item does not delete the Canva design, OAuth grant or recovery copies. No paid generation was used. This pack's author verified source behavior; it did not independently repeat those live operations.

The replacement Figma OAuth application is reported as **public, unlisted, Draft**. That is not approval. Connection success for an owner does not establish availability to reviewers or unrelated accounts. No successful live Figma file-metadata request or full plugin round trip is claimed here.

Current product boundaries:

- **Canva:** individuals authorize their own accounts; create a blank design from a content item, open it in Canva, save an existing design link, inspect private metadata with their own authorization, and request an available PNG, MP4 or PDF export. An export does not attach itself to a Maple draft; download and explicit upload remain separate. PNG was tested live; MP4/PDF availability depends on the actual design and provider response.
- **Figma OAuth:** individuals authorize `file_metadata:read` to inspect a linked file's metadata. It does not read the full canvas, modify a Figma file, synchronize edits, or generate artwork.
- **Figma plugin pilot:** a separate local development plugin imports/export JSON for editable carousel text, colors and ordering. It has no network access and is not the OAuth application being reviewed. Its manifest uses a development placeholder ID. Do not present it as a published Figma Community plugin or require its installation for the OAuth review.
- **Maple:** a saved design link is visible to people permitted to read its content item. The link does not grant access to the provider file. Private metadata fetched using one person's OAuth connection is returned to that caller without saving it for other project members.

## Canva listing text

**Current app name:** Maple Studios. Kept unchanged in the vendor draft.

**Portal limits observed:** 50 characters for the short description and 200 for the description. The compact text below was saved in the Canva draft, with **All changes saved** observed. It was not published.

**Short description**

> Create and export designs from Maple Studios

**Saved portal description**

> Connect your Canva account to Maple Studios. Create or link a design, edit it in Canva, and export finished artwork for review. Requires an invited Maple Studios account.

**Longer explanation for reviewer instructions**

> Keep your content brief and working design connected in Maple Studios. Connect your own Canva account, create a blank design or link an existing design to a content item, then open Canva to edit it. Check the linked design using your account and request an available PNG, MP4 or PDF export. Download your finished artwork and upload it to Maple for your team's review.
>
> Maple Studios is an invitation-only workspace. Your Maple permissions determine which projects and content you can access; your Canva permissions determine which designs you can open or export. Connecting Canva does not share your account with other team members. Exports and approvals are explicit actions, and this integration does not publish to social channels automatically.

**Outside-Canva destination / product explanation**

> The destination is the authenticated Maple Studios content workspace. A design link is associated with a selected content item so authorized teammates can find the working design. The user edits in Canva, requests an export, and separately uploads the finished file to the Maple draft. Review and publishing remain separate, permission-controlled steps.

Do not describe blank-design creation as automatic brief-to-design composition, template autofill, AI generation, full Canva editing inside Maple, or automatic delivery of exports.

## Canva's 18 submission items

| # | Reported item | Proposed material / remaining work |
| --- | --- | --- |
| 1 | Short description | Use the short description above; check portal character limit. |
| 2 | Long description | Use the long description above; adapt only for field length. |
| 3 | App icon | Existing brand source: `public/brand/maple-mark.svg` / `.png`. Prepare a correctly sized export using the portal's current specifications; confirm trademark/brand permission. No submission-ready export created here. |
| 4 | Featured image | Create a restrained Maple cream/rose image showing the synthetic brief, Canva link and export step. Use authentic synthetic screenshots; no client names, owner account details, OAuth URLs or provider marks implying endorsement. Dimensions remain to be read from portal. |
| 5 | Outside destination | Proposed `https://maplestudios.ai/admin/content`; use the explanation above. Requires sign-in and reviewer provisioning. |
| 6 | Website URL | Proposed `https://maplestudios.ai/`; final owner confirmation and public availability check required. |
| 7 | Terms URL | **Missing.** No dedicated Terms route was found in the source. Owner must approve actual service terms and a public URL. Do not substitute the privacy notice. |
| 8 | Privacy URL | Existing route: `https://maplestudios.ai/privacy`. Source currently focuses on Meta/WhatsApp and does not explain Canva/Figma OAuth data. Update and approve the notice before relying on it for this submission. |
| 9 | Support URL | Proposed `https://maplestudios.ai/contact`; route exists. Public notice lists `admin@maplestudios.ai`. Owner must confirm monitored support contact, response process and reviewer assistance. No response-time promise is made. |
| 10 | App/platform overview | Use “Reviewer overview” below. |
| 11 | Testing instructions | Use the Canva test below after replacing fixture placeholders and verifying them as the restricted reviewer. |
| 12 | Walkthrough video | Record the storyboard below using synthetic records and a reviewer-equivalent account. Video and accessible private review URL are still missing. |
| 13 | Test login | Supply one temporary Maple account per reviewer through the vendor's protected review channel. No account or credentials created; never paste them into this repository, video or public listing. |
| 14 | Security overview | Use the verified implementation statement below, preserving its limitations. |
| 15 | Data management | Use the data inventory and retention limitations below. The owner must settle actual retention/deletion policy. |
| 16 | Security practices | Use only the controls evidenced below. Operational monitoring, vulnerability management and incident-response assertions need owner evidence. |
| 17 | Detailed security answers | Map the vendor's exact questions to evidence. Key custody, rotation, hosting jurisdiction, backup custody and staff access remain unanswered. |
| 18 | Compliance details | **Owner response required.** Do not claim SOC 2, ISO 27001, GDPR certification/compliance, penetration testing, a DPA, residency guarantees or specific breach timelines without substantiation. |

## Reviewer overview

> Maple Studios is an invitation-only content-production workspace for staff and approved collaborators. Work moves from a brief through script, design and review. Each person connects their own Canva or Figma account in My connections. Those credentials do not grant access to additional Maple projects. Provider actions run only when the signed-in user requests them and both the Maple record permission and the personal connection are valid. The review environment contains synthetic content only. Reviewer access excludes customer, sales, commercial, HR, payroll and publishing data.

The final sentence describes the proposed reviewer setup below; use it only after that setup is implemented and verified. Do not claim a separate hosting environment if the review uses a segregated project in production.

## Restricted reviewer access architecture

**Proposal, not yet provisioned:** use a new synthetic project named `Creative Integration Review` containing only fabricated briefs, captions, two-slide typography artwork and harmless placeholder assets. Do not reuse the owner-connected test item that was archived or grant access to its project merely for convenience.

1. Create a separate non-owner, non-admin Maple account for each vendor/reviewer. Use synthetic employee membership only if required by the platform's project-scope rules; it must contain no real HR/payroll data. Complete account setup before testing. No public signup is required or promised.
2. Assign a custom role, bound to this one named project, with `projects.read` and `content.read`, `content.update`, `content.download`, `content.upload` at project scope. Add the account to the synthetic project. Pre-create the required content items so `content.create` is unnecessary. Verify the exact minimum through the UI; document any additional necessary grant before adding it.
3. Do not grant `generation.run`, generation costs/settings updates, content review/publish, social account/post permissions, company/access administration, employee records, payroll, clients, commercial, leads, enquiries or sales proposals. Personal My connections is available to individual active accounts without owner privileges. A provider connection must not require granting an owner account to the reviewer.
4. Use synthetic provider files in a dedicated provider test workspace with no real client material. Each reviewer authorizes their own Canva/Figma identity. Do not provide the owner account, reuse owner tokens, or share provider passwords. Confirm the vendor's Draft/allowlist rules permit that reviewer before scheduling a test. If a provider-managed test identity is required, arrange it through the vendor review process.
5. Verify using the actual restricted account: only the synthetic project and its items appear; guessed real project/item URLs return denied/not found; Payroll, clients, enquiries, sales, company settings and provider app secrets remain inaccessible. Verify a second person's unconnected account cannot use the first person's connection. Do not expose actual production identifiers in the review evidence.
6. Record the access owner, review end date and cleanup responsibility. On completion, disable the Maple account, remove role/project assignments, disconnect local provider connections, revoke provider grants through the provider account controls, and remove/archive synthetic records according to the approved retention policy. Archival alone is not deletion. Recovery copies follow the separately approved backup lifecycle.

**Before sending credentials:** replace `[REVIEW PROJECT LINK]`, `[CANVA TEST ITEM LINK]` and `[FIGMA TEST ITEM LINK]` with working URLs visible to the restricted account. Keep login secrets in the vendor's protected form, separate from these instructions. The existing authenticated entry is `https://maplestudios.ai/admin/connections`; the Maple sign-in screen appears when there is no session.

## Canva reviewer testing instructions

Paste after provisioning and validating the reviewer account:

1. Open `https://maplestudios.ai/admin/connections`. Sign in with the temporary Maple credentials supplied in the secure reviewer field. The platform has no public signup.
2. Under **Canva**, choose **Connect Canva**. Sign in to your own authorized Canva test account and review the requested scopes. Finish authorization and confirm Maple displays **connected**. The OAuth redirect is `https://maplestudios.ai/admin/content/connectors/canva`.
3. Open `[CANVA TEST ITEM LINK]` in `[REVIEW PROJECT LINK]`. Choose **Design**, then expand **Edit with Canva, Figma or Adobe**. The item contains synthetic content only.
4. Choose **Create blank Canva design**. Maple creates a blank 1080 × 1350 design for the carousel test item and saves its link. Choose **Open design**, add a simple text label such as “Maple integration review” in Canva, and let Canva save. Do not select paid content or use generative features.
5. Return to Maple and choose **Check with my Canva account** on the saved design. Expect the linked design's title and any available page/update information. These private details are not persisted for other Maple users.
6. In the Canva export controls choose **PNG**, then request the export. Use **Check export status** until the result is ready. Download the returned file. If the exact button labels differ, follow the current export/status controls in this same panel. Exports may require a fresh request after their tracking window expires.
7. Optionally upload the downloaded file through the draft's standard upload control and save the draft. The file remains unapproved; do not publish or use any paid generation action.
8. Return to **My connections** and choose **Disconnect**. Confirm Maple no longer shows the account as connected and a metadata/export request requires reconnection. Existing design links and uploaded assets remain. Separately revoke the Maple application in Canva account settings if you want to remove the provider authorization itself.

A linked design that the reviewer cannot access should fail with a connection/access message; do not change a real client's sharing settings to make this test pass. Capture this check with a synthetic inaccessible file if needed.

## Figma listing and testing text

**Proposed short description**

> Check linked Figma file details from your Maple Studios content workspace.

**Proposed application description**

> Maple Studios connects an individual user's Figma account to their permitted content workspace. A user links a Figma file to a content item and checks its name, last-modified information, editor type and version when available. The application requests file metadata access only. It does not edit Figma files or automatically synchronize design content. Design editing takes place in Figma. Maple access and Figma file access are checked separately.

**Reviewer instructions for the public unlisted Draft app**

1. Maple is invitation-only. Use the temporary restricted Maple login provided through the protected review field at `https://maplestudios.ai/admin/connections`; there is no signup step.
2. Choose **Connect Figma**, authorize with your own approved Figma test account, and confirm **connected** on return. Requested scope: `file_metadata:read`. Redirect: `https://maplestudios.ai/admin/content/connectors/figma`.
3. Open `[FIGMA TEST ITEM LINK]` in the synthetic project. In **Design → Edit with Canva, Figma or Adobe**, select **Figma**, paste the URL of an accessible synthetic Figma file and choose **Save link**. The reviewer should own that file or have explicit provider access to it.
4. Choose **Check with my Figma account**. Expect the name and available metadata. Change the synthetic file's name in Figma, then check again to demonstrate a fresh metadata request. Maple does not change the Figma file.
5. If testing access isolation, use a second synthetic file that the current Figma identity cannot read. Expect an actionable access error. Do not use a real restricted client file.
6. Disconnect from **My connections**, then confirm metadata checking asks for a connection. Revoke the grant separately through Figma account settings if desired.

Do not ask the OAuth reviewer to install the local Maple plugin. If demonstrating that separate pilot, label it separately and follow `integrations/maple-content-figma/README.md`; install a valid development plugin ID, manually transfer a synthetic deck and explicitly import edits back into Maple. That demonstration does not prove OAuth file-editing capabilities.

## Walkthrough video storyboard

Aim for a short complete flow; actual vendor duration limits remain to be checked.

- Show the restricted synthetic workspace and **My connections**, without login secrets or developer configuration.
- Connect the relevant provider. Omit passwords, codes, callback query strings and account identifiers from the recording.
- Show one synthetic content item, its Design panel and linked provider file.
- Canva recording: blank design → manual text edit in Canva → metadata check → PNG export → downloaded file → optional explicit upload. State “nothing was published.”
- Figma recording: link accessible synthetic file → check metadata → rename in Figma → check again. State “metadata only; editing occurs in Figma.”
- Disconnect, show the disconnected state, and explain that provider-side revocation and deletion of existing files are separate.

Record each vendor flow independently. The video asset, accessible reviewer URL, captions and poster image remain to be produced.

## Security and data-management answers

### Verified implementation statement

> Maple stores provider access tokens, refresh tokens and developer-app secrets encrypted server-side using AES-256-GCM with a random 12-byte IV per value. The application key is loaded from server configuration. OAuth uses authorization-code flow with PKCE and a one-time state bound to the current individual Maple account. State is valid for ten minutes. Provider actions check current account/session and record permissions; developer-app configuration is owner-only. Provider requests use fixed HTTPS endpoints, timeouts, bounded JSON parsing and disabled redirects. Connector responses use private, no-store caching. Browser sessions use HttpOnly cookies, Secure in production and SameSite=Strict. User-facing responses do not expose stored OAuth token values.

This is a source-backed implementation description, not evidence of key rotation, an audited key-management service, blanket log secrecy, full database encryption, penetration testing or a certified operational program. The logger redacts named authorization/cookie/password/token fields; that is not proof every operational log or reverse-proxy callback URL is secret-free. Confirm production logging and callback-query handling before asserting that no credential-related data is ever logged.

### Data inventory and scope justification

| Data / scope | Purpose and observed handling |
| --- | --- |
| Canva `design:content:write` | Explicit blank-design creation. Maple sends a truncated content title and custom dimensions; it does not send the entire brief in this request. |
| Canva `design:meta:read` | Read the selected linked design's metadata for the caller. |
| Canva `design:content:read` | Discover allowed export formats, request an export and retrieve its status/download URLs. Confirm scope wording against the portal before submission. |
| Figma `file_metadata:read` | Fetch `/v1/files/{key}/meta` for a user-linked file. No canvas nodes or rendering API requested by this OAuth integration. |
| Provider credentials | Encrypted access/refresh values and expiration; scoped to the individual Maple actor and app configuration revision. Figma may store the provider account ID returned during authorization. |
| OAuth request state | Hashed state identifier, actor/config binding, encrypted PKCE verifier, expiry and authorization request ID. Consumed on callback; earlier attempts for that actor/provider are removed when starting again. |
| Linked design references | Provider, canonical design/file URL, project/item, actor, source revision, link version and timestamp. Canva also retains design ID. Readable by authorized content-item users; provider sharing is unchanged. |
| Metadata read results | Canva title/update/page count and Figma name/update/editor/version are returned to the caller; the connector does not persist them for coworkers. |
| Canva export tracking | Actor, project/item/design IDs, job ID, format, source/link revisions and created time. Download URLs are returned transiently, not stored in these records. Exported bytes are not automatically ingested by Maple. |
| Uploaded final media | Only enters Maple through the user's separate upload action. It follows the existing private content storage, review and deletion workflow. |

### Revocation and retention: limits that must remain explicit

- **Disconnect:** verified deletion of the actor's active local connection and pending OAuth state. Neither connector calls a provider token-revocation endpoint. Do not answer “we revoke tokens at the provider on disconnect.” If the vendor requires that behavior, it is a code gap requiring separate implementation/review.
- **Provider files:** disconnect does not delete Canva designs, Figma files, saved Maple links or uploaded assets. Users retain control in the provider and may request Maple data deletion separately.
- **State validity:** ten minutes is enforced when consuming OAuth state. No automatic time-based purge for all expired state rows was found. Validity is not a deletion promise.
- **Export validity:** Maple only resumes/serves tracked Canva export jobs within 24 hours. That is an application access window, not a promise that job rows or provider artifacts are deleted after 24 hours. No automatic purge for all expired export rows was found.
- **Other durable rows:** links, creation-attempt records and configuration records remain until an applicable cleanup/deletion action. A complete connector-specific retention/deletion schedule is not established in the inspected implementation.
- **Backups:** OAuth records are held in `content_studio_settings`, included in database recovery backups. Encrypted backup tooling exists. Its local daily-retention helper keeps seven matching daily archives, while manual/release archives are excluded from that pruning. This does not establish a universal seven-day retention period or confirm all production schedules, remote copies or deletion obligations. Owner must identify every live backup destination, access rule and retention period.
- **Requests:** the current privacy/deletion pages list `admin@maplestudios.ai`. The owner must confirm identity-verification, deletion fulfillment and backup handling for Canva/Figma, and publish a truthful updated notice. No guaranteed completion time is established here.

### Unanswered owner/security decisions

Before submitting security/compliance attestations, resolve:

1. Legal entity and exact app/listing name; service terms and privacy notice applicable to these integrations.
2. Data controller/processor roles, legal basis, geographic hosting/storage locations, subprocessors and any required contractual terms. This pack does not assert legal compliance.
3. Who can access production secrets/backups; where application/backup keys are stored; rotation, emergency revocation and restore-access procedures.
4. Active-row retention, expired OAuth/export cleanup, account deletion behavior and all backup retention schedules; whether provider-side revocation is required for approval.
5. Security contact, monitored support destination, incident response process, patch/dependency practices and evidence of any audits or penetration testing. No certification or response SLA is inferred from code.
6. Reviewer identity and review end date; permission-tested project/account fixtures; provider allowlisting/Draft app access; secure credential delivery.
7. Submission icon/featured images, walkthrough videos and their reviewer-access URLs. Existing brand files are sources, not automatically vendor-compliant assets.

## Source evidence used

- `backend/src/modules/content/creative-connectors.ts`: Canva scopes, individual records, PKCE/state, local disconnect, design creation/metadata/export and access/revision checks.
- `backend/src/modules/content/personal-figma.ts`: Figma metadata-only OAuth, actor isolation, refresh and local disconnect.
- `backend/src/modules/content/creative-connectors.routes.ts`: private/no-store responses and connector routes.
- `backend/src/lib/crypto.ts`: AES-256-GCM encryption implementation.
- `backend/src/lib/logger.ts`, `src/app/api/admin/session/route.ts`: configured log redaction and session-cookie behavior.
- `src/components/pages/admin/settings/PersonalConnections.tsx`, `src/components/pages/admin/content/CreativeHandoff.tsx`: actual controls, explicit operations and disconnect messaging.
- `backend/src/modules/content/studio.ts`, `backend/src/modules/access/catalog.ts`: project/content action checks and scope vocabulary.
- `operations/content/local-backup.mjs`: encrypted archives and limited matching-daily backup pruning.
- `src/app/privacy/page.tsx`, `src/app/data-deletion/page.tsx`: existing public-notice content and contact address, with the creative-provider gaps described above.
- `integrations/maple-content-figma/README.md` and `manifest.json`: separate development plugin limits and network prohibition.

Source review is not a fresh production configuration audit. Public URL availability, actual reviewer-role behavior, final vendor portal limits and all unresolved owner statements need verification before submission.

## Portal draft update

On 3 December, the short description and 170-character app description above were saved to Canva version 1. No review submission, terms acceptance or access changes occurred. The Media page requires a square PNG app icon of at least 512×512 (5 MB maximum), and a 4:3 featured PNG/JPG of at least 2400×1800 (5 MB maximum). The existing repository PNG mark is 240×156 and is not a compliant ready-to-upload icon. Brand artwork must be prepared to those dimensions without stretching the mark.

The three existing Canva scope rationales were subsequently saved, explaining explicit design creation, private linked-design metadata and requested exports. The security contact was set to `aditya@maplestudios.ai`, following the owner's previously designated incident-notice address. All changes saved was observed. Optional claims about SCA, SAST, a bounty/disclosure program or penetration testing were left unselected; compliance/security attestations and retention statements remain unsubmitted.
