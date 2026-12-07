# Canva and Figma vendor review pack

Prepared 3 December 2026. This document prepares submission material; it does not submit forms, create reviewer accounts, change access or attest to compliance. The 18 Canva items below reflect the portal tasks reported in this review session, not an independently verified vendor checklist. Confirm each portal field and its current limits before pasting.

## Evidence and scope

The release operator reported both owner OAuth connections working and, during this session, a successful live Canva test using synthetic content: blank-design creation, private design metadata and PNG export. The Maple test item was subsequently archived. Archiving the Maple item does not delete the Canva design, OAuth grant or recovery copies. No paid generation was used. This pack's author verified source behavior; it did not independently repeat those live operations.

The replacement Figma OAuth application remains **Draft**. That is not approval. Connection success for an owner does not establish availability to reviewers or unrelated accounts. Later on 3 December, the operator accepted the explicitly authorized Figma Terms, completed free Starter onboarding, and successfully fetched metadata for the synthetic file `UMZ5fy6LKp9JGOxBJs5yQA` through Maple. No full plugin round trip is claimed. See [latest continuation handoff](2026-12-03-claude-handoff.md) for the file and fixture links.

Current product boundaries:

> **Updated 4 December:** two explicit Canva actions were added — sending a saved carousel deck to Canva as an editable design, and attaching a finished export to a draft — plus JPG export. The owner approved the matching Terms (version 1.1), privacy and listing wording the same day, and the statements below include it. See `canva-deck-import.md` for the behaviour, what was verified and what was not. Evidence sections further down describe tests run before this change.

- **Canva:** individuals authorize their own accounts; create a blank design from a content item, send a saved carousel deck (two to ten slides) to their own Canva account as a new editable design, open it in Canva, save an existing design link, inspect private metadata with their own authorization, and request an available PNG, JPG, MP4 or PDF export. An export does not attach itself to a Maple draft; the person either chooses **Attach** for a finished PNG, JPG or PDF export, or downloads it and uploads it. PNG export was tested live; JPG/MP4/PDF availability depends on the actual design and provider response. The deck send and a JPG attach were run live once on 4 December on a synthetic two-slide carousel; other cases are covered by mocked tests.
- **Figma OAuth:** individuals authorize `file_metadata:read` to inspect a linked file's metadata and, from 6 December 2026, `file_content:read` so that, on their explicit request, Maple can ask Figma for rendered images of the slide frames they returned with the Maple Content plugin. Maple does not list pages or read layers, modify a Figma file, synchronize edits, or generate artwork.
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

> Keep your content brief and working design connected in Maple Studios. Connect your own Canva account, create a blank design, send a saved carousel deck as an editable design, or link an existing design to a content item, then open Canva to edit it. Check the linked design using your account and request an available PNG, JPG, MP4 or PDF export. Attach your finished export to the draft, or download it and upload it yourself, for your team's review.
>
> Maple Studios is an invitation-only workspace. Your Maple permissions determine which projects and content you can access; your Canva permissions determine which designs you can open or export. Connecting Canva does not share your account with other team members. Exports and approvals are explicit actions, and this integration does not publish to social channels automatically.

**Outside-Canva destination / product explanation**

> The destination is the authenticated Maple Studios content workspace. A design link is associated with a selected content item so authorized teammates can find the working design. The user edits in Canva, requests an export, and then chooses to attach the finished file to the Maple draft or uploads it. Review and publishing remain separate, permission-controlled steps.

Do not describe blank-design creation or the deck send as automatic brief-to-design composition, template autofill, AI generation, full Canva editing inside Maple, or automatic delivery of exports. The deck send copies slides the person already saved in Maple, and only when they choose it.

## Canva's 18 submission items

| # | Reported item | Proposed material / remaining work |
| --- | --- | --- |
| 1 | Short description | Use the short description above; check portal character limit. |
| 2 | Long description | Use the long description above; adapt only for field length. |
| 3 | App icon | **Done 4 December.** The 512×512 PNG exported from design `DAHcsrPW5mw` (SHA-256 `e50fabd5…3b0a50`, mark centered on white) is uploaded on the Draft listing's Media page; **All changes saved** observed. |
| 4 | Featured image | **Done 4 December.** A 2400×1800 PNG (SHA-256 `7e7797ca…9c557`) composed from authentic crops of the synthetic Canva item's handoff panel (create, linked-design check, export) is uploaded as the App featured image; saved on the Draft. It names no other provider and shows no account identifiers. Local copy: `artifacts/canva-listing/` (untracked). Additional featured images are optional and not added. |
| 5 | Outside destination | Saved `https://maplestudios.ai/admin/content` with Outside Canva selected. Requires sign-in and reviewer provisioning. |
| 6 | Website URL | Saved `https://maplestudios.ai/` in the vendor draft. |
| 7 | Terms URL | **Built locally 4 December, not deployed.** `src/app/terms/page.tsx` serves `/terms` (version 1.0). Enter `https://maplestudios.ai/terms` in the portal only after the release is live and the owner has read the page. |
| 8 | Privacy URL | Existing route `https://maplestudios.ai/privacy`. The local update adds the operator, a Canva/Figma section, Resend and the current AI provider; the live page still lacks these until deployed. |
| 9 | Support URL | Saved `https://maplestudios.ai/contact` in the vendor draft; route exists. Public notice lists `admin@maplestudios.ai`. Owner must confirm monitored support contact, response process and reviewer assistance. No response-time promise is made. |
| 10 | App/platform overview | Use “Reviewer overview” below. |
| 11 | Testing instructions | The overview was saved earlier; the **Testing steps** field was found empty on 4 December and is now saved (990 of 1,000 characters) with the synthetic Canva item URL. Login details stay empty until a reviewer account is approved and provisioned. Verify as that reviewer before submission. |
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

**Synthetic fixtures prepared; reviewer access not provisioned.** A separate internal draft project, **Creative Integration Review — synthetic only**, now contains a synthetic Canva image post and a two-slide typography carousel. Neither has staff assignments, approvals, schedules or publication history. No reviewer account or provider file was created by this preparation. The earlier owner-connected marketing test item remains archived and is not reused.

- [Review workspace](https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c)
- [Canva test item](https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c&item=6b1184766a3e7a56fe8ace3b)
- [Figma test item](https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c&item=6b1184766a3e7a56fe8ace71)

Owner browser verification opened the Figma fixture and downloaded its two-slide, revision-2 editable JSON. This verifies Maple's export, not Figma rendering or a plugin round trip. The deck contains synthetic typography and no attached media or provider credentials. Live read checks across seven active accounts recorded two Owner reads and twelve denied non-owner reads, with no grant changes. No restricted reviewer account exists yet, so these checks do not prove the proposed reviewer experience. The server receipt is `/home/deploy/private/connector-review/fixtures.json`; access evidence is adjacent `access-checks.json`.

The instructions below remain prerequisites for provisioning a reviewer; fixture creation alone grants no reviewer access.

1. Create a separate non-owner, non-admin Maple account for each vendor/reviewer. No Employee record, project membership or item assignment is required. Complete account setup before testing. No public signup is required or promised.
2. Assign a custom role with exactly `projects.read`, `content.read`, `content.update`, `content.download` and `content.upload`. Each grant uses `scope: "all"`, but its account role binding MUST set `projectIds: ["6b1184766a3e7a56fe8ace1c"]`; an unbounded binding would be excessive. This scope vocabulary is not a company-wide access recommendation. Pre-created items remove the need for `content.create`. Five local integration tests verify this exact boundary without an Employee record, project membership or assignment; still verify the actual account and UI before reviewer delivery.
3. Do not grant `generation.run`, generation costs/settings updates, content review/publish, social account/post permissions, company/access administration, employee records, payroll, clients, commercial, leads, enquiries or sales proposals. Personal My connections is available to individual active accounts without owner privileges. A provider connection must not require granting an owner account to the reviewer.
4. Use synthetic provider files in a dedicated provider test workspace with no real client material. Each reviewer authorizes their own Canva/Figma identity. Do not provide the owner account, reuse owner tokens, or share provider passwords. Confirm the vendor's Draft/allowlist rules permit that reviewer before scheduling a test. If a provider-managed test identity is required, arrange it through the vendor review process.
5. Verify using the actual restricted account: only the synthetic project and its items appear; guessed real project/item URLs return denied/not found; Payroll, clients, enquiries, sales, company settings and provider app secrets remain inaccessible. Verify a second person's unconnected account cannot use the first person's connection. Do not expose actual production identifiers in the review evidence.
6. Record the access owner, review end date and cleanup responsibility. On completion, disable the Maple account, remove role/project assignments, disconnect local provider connections, revoke provider grants through the provider account controls, and remove/archive synthetic records according to the approved retention policy. Archival alone is not deletion. Recovery copies follow the separately approved backup lifecycle.

**Before sending credentials:** use the prepared fixture links above and verify them as the actual restricted reviewer account. Keep login secrets in the vendor's protected form, separate from these instructions. The existing authenticated entry is `https://maplestudios.ai/admin/connections`; the Maple sign-in screen appears when there is no session.

## Canva reviewer testing instructions

Paste after provisioning and validating the reviewer account:

1. Open `https://maplestudios.ai/admin/connections`. Sign in with the temporary Maple credentials supplied in the secure reviewer field. The platform has no public signup.
2. Under **Canva**, choose **Connect Canva**. Sign in to your own authorized Canva test account and review the requested scopes. Finish authorization and confirm Maple displays **connected**. The OAuth redirect is `https://maplestudios.ai/admin/content/connectors/canva`.
3. Open `https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c&item=6b1184766a3e7a56fe8ace3b` in `https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c`. Choose **Design**, then expand **Edit with Canva, Figma or Adobe**. The item contains synthetic content only.
4. Choose **Create blank Canva design**. Maple creates a blank 1080 × 1350 design for the synthetic image test item and saves its link. Choose **Open design**, add a simple text label such as “Maple integration review” in Canva, and let Canva save. Do not select paid content or use generative features.
5. Return to Maple and choose **Check with my Canva account** on the saved design. Expect the linked design's title and any available page/update information. These private details are not persisted for other Maple users.
6. In the Canva export controls choose **PNG**, then request the export. Use **Check export status** until the result is ready. Download the returned file. If the exact button labels differ, follow the current export/status controls in this same panel. Exports may require a fresh request after their tracking window expires.
7. Optionally upload the downloaded file through the draft's standard upload control and save the draft, or choose **Attach this file to the draft** beside the ready export. The file remains unapproved; do not publish or use any paid generation action.
   Optional, on a synthetic carousel item with two to ten saved slides: choose **Send saved deck to Canva**, then **Check Canva import** until Maple reports the design is linked. Expect a new editable design in your Canva account holding the slide text and still images. The test item in step 3 is an image post, so this needs a synthetic carousel item prepared for the reviewer first.
8. Return to **My connections** and choose **Disconnect**. Confirm Maple no longer shows the account as connected and a metadata/export request requires reconnection. Existing design links and uploaded assets remain. Separately revoke the Maple application in Canva account settings if you want to remove the provider authorization itself.

A linked design that the reviewer cannot access should fail with a connection/access message; do not change a real client's sharing settings to make this test pass. Capture this check with a synthetic inaccessible file if needed.

## Figma listing and testing text

**Proposed short description**

> Check linked Figma file details from your Maple Studios content workspace.

**Proposed application description**

> Maple Studios connects an individual user's Figma account to their permitted content workspace. A user links a Figma file to a content item and checks its name, last-modified information, editor type and version when available. On the user's explicit request, Maple also renders the slide frames of that file as images and attaches them to the content item. The application does not edit Figma files or automatically synchronize design content. Design editing takes place in Figma. Maple access and Figma file access are checked separately.

**Reviewer instructions for the Draft app**

1. Maple is invitation-only. Use the temporary restricted Maple login provided through the protected review field at `https://maplestudios.ai/admin/connections`; there is no signup step.
2. Choose **Connect Figma**, authorize with your own approved Figma test account, and confirm **connected** on return. Requested scope: `file_metadata:read`. Redirect: `https://maplestudios.ai/admin/content/connectors/figma`.
3. Open `https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c&item=6b1184766a3e7a56fe8ace71` in the synthetic project. In **Design → Edit with Canva, Figma or Adobe**, select **Figma**, paste the URL of an accessible synthetic Figma file and choose **Save link**. The reviewer should own that file or have explicit provider access to it.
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
| Canva `design:content:write` | Explicit blank-design creation, and, on explicit request, importing the user's saved carousel deck as a new editable design. For a blank design Maple sends a truncated content title and custom dimensions. For a deck send it sends one file with the saved slides' text, colours, layout and still images, and the truncated title. Neither request sends the brief. |
| Canva `design:meta:read` | Read the selected linked design's metadata for the caller. |
| Canva `design:content:read` | Discover allowed export formats, request an export and retrieve its status/download URLs. When the user chooses Attach, Maple downloads those files without the Canva token and stores them as private review assets. Confirm scope wording against the portal before submission. |
| Figma `file_metadata:read` | Fetch `/v1/files/{key}/meta` for a user-linked file. |
| Figma `file_content:read` | On the user's request only: `GET /v1/images/{key}` for the slide frames named in the manifest the user returned from the Maple Content plugin. The rendered JPG or PNG files are stored as review assets of the content item. No page list, node tree or layer data is requested or stored. |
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

The website, support and outside-Canva destination URLs were also saved in the version-1 draft. Testing instructions now point to the synthetic Canva item above and explicitly disclose that reviewer credentials are not yet provisioned. The saved overview distinguishes external Canva editing, manual export upload and no automatic publishing or paid generation. Credentials, walkthrough video, Terms and updated privacy fields remain incomplete. No app was submitted.

The portal identifies `integrations-support@canva.com` as its review identity where a Canva connection is needed. This is not authorization to invite it or share account credentials. Use the vendor's protected review process after provisioning is approved; do not disable owner MFA or share recovery codes.

Local reviewer contract: `backend/src/__tests__/vendor-reviewer-access.test.ts` passed all five tests, with zero provider calls. It covers project-bounded listing/editing, saved handoffs, editable export, upload/download, personal connection status and denial of unrelated projects, HR, payroll, sales, access settings, generation, approval and publishing. The legacy project connector-settings endpoint still requires `generation.read`; the current handoff UI uses the personal connector endpoint, so no extra grant is needed. No live reviewer account or role was created by these tests.

## Follow-up preparation and backup correction

A company-account 512×512 icon working copy is prepared at https://www.canva.com/design/DAHcr2ecXg0/R5VH6y2iVIy91nHf7eFK5Q/edit . It still contains the vendor guide and is not a finished listing asset. The company account's Uploads pane is empty; uploading the existing public Maple SVG awaits the specific browser upload approval. The separate Canva plugin could not read the known company pilot design; no listing material was created through that plugin.

`workspace-terms-draft.md` now contains concrete unpublished Terms for owner review, with three remaining decisions. No public Terms route or acceptance flow was activated.

A live backup audit found an older scheduled full-database/configuration job publishing unencrypted gzip files. Operations revision `72693b3` now encrypts and authenticates new backups before atomic publication, with a real archive recovery check and MongoDB restore dry run passed. Older owner-only unencrypted copies remain untouched. Consult `legacy-growth-backup-recovery.md` for coverage, schedule and evidence; this supersedes any inference that all historical backups were encrypted. It does not establish a full retention policy or an isolated full restore.

## Completed synthetic-design handoff check

On 3 December, a new company-owned 2400×1800 Canva design was created and manually edited: [Maple Studios — connector walkthrough sample](https://www.canva.com/design/DAHcr5koaMs/mdaVaGHzK-NGwVvk3UsICw/edit). It uses synthetic instructional copy and no paid assets. Its link was explicitly saved on the synthetic Canva item above; provider file sharing was not changed. Maple retrieved private metadata through the Owner's connection, requested a PNG export, reached Export ready and downloaded the actual artifact. After the design was renamed in Canva, a new metadata check in Maple returned the updated title.

Downloaded API artifact: `/Users/adityaagrawal/Downloads/0001-9087662269697011406.png`, PNG 2400×1800, 245,849 bytes, SHA-256 `ffe17b0afcf90c7ab2c4e05656a7a3f31d6f064b3c2bb36712be5e1c8e3901bd`. The native-editor export is also retained in Downloads under its earlier working title. No export URL or credential is stored in this document. The file was visually inspected; it was not uploaded back to Maple, approved, scheduled or published. This is an Owner handoff test, not a restricted reviewer test or employee-wide availability claim.

The text-led draft is walkthrough material, **not submission-ready featured artwork**. The [current featured-image guidelines](https://www.canva.dev/docs/apps/app-listing-guidelines/featured-image/), checked 3 December, call for minimal copy and an accurate finished design or focused product view. Prepare the final listing with a real synthetic design/handoff view, keep the product recognizable and omit account identifiers and temporary download URLs. The icon/logo upload, final featured composition, restricted-reviewer walkthrough and listing uploads remain pending. No app submission occurred.

## 4 December continuation — verified portal state

Browser evidence from the company accounts (`admin@maplestudios.ai`) in the in-app browser; the owner's Maple session was used separately for live checks. Nothing was submitted and both apps remain **Draft**.

**Canva (`AAHOGC6tFLc`).** Icon and featured image are uploaded and saved (items 3–4 above). Testing steps saved. App status lists **9 required actions**, down from 10, none of which can be completed without owner decisions or approvals: Terms and conditions URL; Privacy policy URL; walkthrough video link; reviewer login details; Privacy and data management fields; Security requirements fields; developer details; and the two owner attestations (authority to sign agreements, compliance with applicable laws). Those attestation checkboxes were deliberately left unticked.

**Figma (`Maple Studios Platform`).** The Publish form autosaves. Saved on the Draft: the application description above, a `file_metadata:read` scope explanation, and six reviewer testing steps pointing at the synthetic Figma item. Audience shows **Public** preselected with Community listing unticked; Figma states the audience cannot be changed after publishing, so confirm it before submission. Testing credentials and the optional video URL are empty. **Review and submit** was not opened. The older `Maple Studios` Figma app is untouched and also Draft.

**Live owner checks on the synthetic fixtures (production `804f661`).**

- Canva item: **Check with my Canva account** returned the linked design's title, page count and update time.
- Figma item: **Check with my Figma account** returned the synthetic file's name and update time.
- Inaccessible file: a syntactically valid, non-existent Figma file link was saved on the Figma item and checked. Maple showed "Your Figma account could not access this resource. Check file sharing and reconnect if needed." and no file details. The original synthetic link was then saved back and re-checked successfully. This raises the item's link version; no other fixture content changed.
- Access roles: 7 accounts, all active, one owner. The **Sales**, **Finance** and **Legacy Admin** roles have zero assignments, and no reviewer role or reviewer account exists. Sales data therefore remains owner-only.

These are owner-account checks. They do not prove a non-owner's individual connection, disconnect/reconnect, or the Figma plugin round trip, all of which still need a non-owner Maple account with its own provider identity.

**Subprocessor and hosting evidence (read-only).** The integrations endpoint reports Resend and Anthropic configured; OpenAI, xAI, X OAuth and LinkedIn OAuth not configured. The production host is an Ubuntu 24.04 KVM virtual server on UTC; the hosting company and region are not identifiable from the machine and need the owner's billing record. The server also hosts unrelated applications with their own backup jobs. The 57 legacy plaintext archives and two encrypted full backups are present as previously recorded; nothing was deleted. R2 lifecycle rules were not inspected.

## Public policy pages — local build, 4 December

`/terms` is new; `/privacy` and `/data-deletion` gain Canva/Figma coverage. Shared facts live in `src/lib/legal.ts`. Typecheck and lint pass and all three pages were viewed on the local dev server at desktop and 375px widths. **None of this is deployed**; production still serves the 2 December privacy text and has no `/terms`.

The owner asked for the pages without answering the earlier decision prompts, so the text uses these defaults, each of which the owner should confirm by reading the pages before release:

- **Operator and address:** taken from the production Company & templates record (legal name and address as saved by the owner), stated as a sole proprietorship trading as Maple Studios. It matches the earlier GST evidence and the WhatsApp notice draft.
- **Contact:** `admin@maplestudios.ai`, already published on the live privacy and deletion pages. Whether it is monitored is still unconfirmed.
- **Audience:** invited adults (18+) in a professional capacity; the page says no separate age verification is run.
- **Acceptance:** notice-based. Version 1.0 applies from its effective date or first access; changes are announced before taking effect. No click-through acceptance is implemented or claimed.
- **Retention:** current behaviour only — disconnect removes active credentials, other connector records have no fixed automatic deletion period and can be reviewed on request. No purge job was added.
- **Deliberately absent:** governing law, dispute forum, liability cap, indemnity, response-time or deletion deadlines. Signed agreements are stated to prevail.

The effective and updated dates in `src/lib/legal.ts` are set to 4 December 2026; change them if the release goes out on another day.

## After the 4 December release

`/terms`, the updated `/privacy` and `/data-deletion` are live at `1d5afea`; see `releases/2026-12-04-policy-pages-content-mobile.md`. This supersedes "not deployed" in the two sections above.

On the Canva Draft, the Links page had vendor placeholder values (`example.com`) for Terms and Privacy; both now hold `https://maplestudios.ai/terms` and `https://maplestudios.ai/privacy` and the section no longer appears under required actions. The three **Privacy and data management** answers (storage, retention, removal) are saved from the published notice and that section shows Completed; they state no hosting region because it is unverified. **Security requirements** was left untouched: its "I've reviewed" and "I confirm" checkboxes are the owner's attestations, although the four technical points it lists (redirect validation, minimal scopes, state validation, encrypted credentials) match the source evidence above.

Canva now lists **7 required actions**: walkthrough video link, reviewer login details, Security requirements, developer details and the two attestation checkboxes. No app was submitted.

## Reviewer role and account provisioned — 4 December

Approved by the owner in session. Created through the owner's Settings page, so both changes are in the access audit.

- **Role:** `Vendor Reviewer` (`6b11bf286a3e7a56fe8b029e`), active, exactly five grants: `projects.read`, `content.read`, `content.update`, `content.upload`, `content.download`, each scope `all`.
- **Account:** `Vendor Reviewer (synthetic review only)`, sign-in `admin@maplestudios.ai` (the owner's choice; `aditya@maplestudios.ai` is already the owner's sign-in), base role member, active, no Employee record. The owner typed the initial password; it is not recorded anywhere in this repository or session.
- **Binding:** one assignment, Vendor Reviewer on named project `6b1184766a3e7a56fe8ace1c` only. The form's automatic `Legacy Member` organization-wide assignment (which includes `directory.read`) was replaced in the same step, before the password was shared with anyone.
- **Verified from the owner session:** the access API shows that single project-bound assignment, and the account's effective permissions are `projects: read` and `content: read, update, upload, download` with nothing else.

This supersedes "No reviewer account or grant exists" above. One account now serves both vendors, rather than one per reviewer as step 1 proposed; and its sign-in address is also the published support contact and the company Canva/Figma identity, so do not confuse the Maple password with those providers' passwords.

**Not yet verified as the reviewer:** nobody has signed in with this account. Step 5 (only the synthetic project visible, guessed URLs denied, HR/payroll/sales/settings unreachable, connect, check, export, disconnect) still has to be run in a reviewer session before the login is entered in either vendor's protected field. Record the review end date and disable the account when both reviews close.

## Reviewer-session verification — 4 December

Run on production `1d5afea` with the owner signed in as the reviewer account in the in-app browser. Provider identity for these tests was the company Canva/Figma account, so they prove a non-owner Maple account's individual connection, not that an unrelated provider user can authorize a Draft app.

**Access boundary (step 5).** The project list returned only `6b1184766a3e7a56fe8ace1c`; its two items were readable with capabilities update, upload and download only (assign, submit, review, publish, archive, delete and handoff all false). The three other live projects, their item lists and a real item from another project returned 404, including when addressed through the synthetic project. Twenty restricted endpoints returned 403: access roles/audit/integrations/catalog, company, clients, document templates, employees, attendance, payroll, offers, leads, lead assignees, enquiries, campaigns, templates, social accounts, WhatsApp status and studio settings. Connection status showed `manage: false` with no client ID. The sidebar offered Projects, Content, My workspace, My connections and Settings; Settings showed only the reviewer's own account and the Payroll page showed the no-permission notice.

**Canva.** Connect (consent listed exactly the three scopes) → metadata check returned title, page count and update time → PNG export requested and reached a download link on Canva's export host (not downloaded) → a non-existent design link returned "Your Canva account cannot access this design or operation. Check its sharing and your permissions." with no details → original link restored and re-checked → Disconnect made the check return 409 → reconnect restored it. The owner's Canva connection kept working throughout.

**Figma.** Connect (consent listed only "Read metadata of files you can access") → metadata check returned the synthetic file's name → non-existent file link returned the access error → original link restored and re-checked → Disconnect made the check return 409 → reconnect restored it.

**Finding: one live Figma grant per Figma user.** After the reviewer account authorized with the same Figma identity the owner had used, the owner's Figma check began returning the access error while Maple still showed the owner as connected; the owner's Canva check was unaffected. Maple's credentials are stored per Maple account and were not touched, so the cause is on Figma's side: a new grant for the same Figma user and app appears to invalidate the earlier token. Consequences: never connect one Figma identity from two Maple accounts; the owner must reconnect Figma to restore their check; and Maple currently reports "connected" for a token Figma has revoked. A real vendor reviewer uses their own Figma account, so this does not affect the review flow itself.

**End state.** Both of the reviewer's connections were disconnected in Maple, so the login that will be shared with vendors holds no connection to the company Canva or Figma accounts; both checks return 409 for it. The fixture links are the original synthetic files (link versions increased). The provider-side authorizations for the company account remain and are the same ones the owner uses.

**Rough edge.** My workspace is offered to the reviewer but shows "Your employee profile is unavailable" because the account deliberately has no Employee record. It exposes nothing; tell reviewers to ignore it or hide the link for accounts without a profile.

**Owner Figma connection restored (4 December).** The owner signed back in to the in-app browser and reconnected Figma there with the company Figma identity. The owner's Figma check on the synthetic item returns the file name again and the owner's Canva check still succeeds. The reviewer account remains without any provider connection.

## Walkthrough videos drafted — 4 December

Two draft videos exist locally in `artifacts/vendor-walkthroughs/` (untracked): `maple-canva-walkthrough.mp4` (15 steps, about 92 seconds) and `maple-figma-walkthrough.mp4` (10 steps, about 62 seconds), 1280×720 H.264. They are **not hosted and no link has been entered in either portal**; the owner has not yet approved them.

They are assembled from real step-by-step captures of the reviewer account on production `1d5afea`, with a caption panel and click markers added. They are not continuous screen recordings, and the source captures are 800 pixels wide. Passwords, codes and callback addresses do not appear; the Canva and Figma consent screens show the company address `admin@maplestudios.ai`.

Recording side effects, all on synthetic or company test assets:

- Canva: one new design, `DAHcs89FEE4`, titled "Canva connection review — synthetic post", was created in the company Canva account through Maple and given one line of text; a PNG export of it reached a download link. The synthetic item's link was then set back to the original design `DAHcr5koaMs`.
- Figma: the synthetic file was renamed to "Maple connector review - renamed in Figma" and back to its original name; the item's link is unchanged.
- The reviewer account was disconnected from both providers afterwards and holds no connection.
- As expected from the single-grant finding, authorizing Figma from the reviewer account invalidated the owner's Figma token again; the owner must reconnect.

## Walkthrough videos hosted and linked — 4 December

The owner approved both drafts. They are public at `https://maplestudios.ai/walkthroughs/canva-connection.mp4` and `https://maplestudios.ai/walkthroughs/figma-connection.mp4` (release `0b37e8d`; see `releases/2026-12-04-walkthrough-videos.md`). This supersedes "not hosted" above.

- **Canva:** the link is saved under Testing instructions. App status now lists **5 required actions**: reviewer login details; the Security requirements confirmations; developer details; and the two owner attestation checkboxes.
- **Figma:** the link is saved as the Testing video URL and persisted after reload. Still empty: testing credentials. Audience (Public) and Review and submit are untouched.
- The owner's Figma connection was reconnected again after the recording and verified; the reviewer account holds no provider connection.

Everything left on both listings is the owner's to enter or attest: the reviewer password, the confirmations, and the submit action.

## Figma frame attachment approved (6 December 2026)

The owner approved turning on frame attachment and the wording for it on 6 December 2026: privacy notice, Terms version 1.2, the listing description above and a `file_content:read` scope explanation. Still to redo before the Figma listing is submitted: the six reviewer testing steps and the walkthrough video, which show a consent screen with the metadata permission only. See `figma-frame-render-decision.md` for the rollout record.

## Listing submissions: what is left (7 December 2026)

The owner asked on 7 December for the parked listing work to be completed. Nothing was submitted and both apps are still Draft. What can be prepared without the owner is below; the rest is the owner's to enter or attest.

**Why this matters now.** Figma's documentation says a Draft OAuth app can be authorized only by its creator and the plan's admins, not by other people, including people in the same team. So a designer cannot connect their own Figma account to Maple until the app is published: as private (the company's Figma organization only, no review) or as public (anyone, after Figma's review). Canva's documentation does not say who may authorize a public integration before review; it has not been tried with an account outside the company's Canva team. The Maple Content plugin for Figma and the Canva deck file do not use these connections and work with any account today.

**Canva: five required actions, all the owner's.** Reviewer login details (the reviewer account's password, entered by the owner in Canva's protected field); the Security requirements confirmations; developer details; and the two attestation checkboxes (authority to sign, compliance with applicable laws). Then Submit.

**Figma: revised reviewer steps (draft, not yet saved on the listing or run as the reviewer).** These replace the six steps above, which describe a metadata-only connection.

1. Maple is invitation-only. Sign in at `https://maplestudios.ai/admin/connections` with the temporary restricted login supplied in the protected field; there is no signup.
2. Choose **Connect Figma** and authorize with your own Figma test account. The consent screen lists two permissions: read file metadata, and read file contents. Confirm **Connected** on return.
3. Open `https://maplestudios.ai/admin/content?project=6b1184766a3e7a56fe8ace1c&item=6b1184766a3e7a56fe8ace71`. In **Design**, open **Export**, choose **Figma**, paste the URL of a Figma Design file you own and choose **Save link**.
4. Choose **Check with my Figma account**. Expect the file's name and update time. Rename the file in Figma and check again to see a fresh read. Maple does not change the file.
5. To see the second permission in use: download `https://maplestudios.ai/downloads/maple-content-figma.zip`, import its `manifest.json` in the Figma desktop app (Plugins → Development → Import plugin from manifest), download the deck file from Maple's Export dialog, run the plugin in your file and import the deck, then use the plugin's return action and upload the returned file in Maple.
6. Choose **Attach Figma frames**. Expect one image for each slide frame attached to the draft. Maple requests images of those frames only, and only when this button is pressed.
7. To test isolation, save the link of a file your Figma account cannot read and check it. Expect an access error and no file details.
8. Choose **Disconnect** in My connections, then confirm that checking asks for a connection. Revoke the grant in your Figma account settings if you wish.

Before these are saved on the listing: run them once as the reviewer account (the owner signs in as that account in the browser pane; connecting the company Figma identity there invalidates the owner's own Figma connection, which the owner then reconnects), and re-record the walkthrough video, whose consent screen still shows one permission. The video is optional on Figma's form; the alternative is to remove its link. Then the owner enters the testing credentials, confirms the audience (it cannot be changed after publishing) and submits.
